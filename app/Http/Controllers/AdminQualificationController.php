<?php

namespace App\Http\Controllers;

use App\Models\TesdaQualification;
use App\Models\TesdaQualificationReview;
use App\Models\User;
use App\Services\NotificationRecorder;
use App\Support\TesdaRegistryDestination;
use Illuminate\Contracts\Encryption\DecryptException;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\Storage;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;
use Inertia\Inertia;

class AdminQualificationController extends Controller
{
    private function page(Request $request, string $view, array $props = [])
    {
        Inertia::encryptHistory();
        return Inertia::render('AdminQualifications', ['view' => $view] + $props)
            ->toResponse($request)->header('Cache-Control', 'private, no-store');
    }

    public function overview(Request $request)
    {
        $counts = TesdaQualification::where('awaiting_provider_confirmation', false)->whereDoesntHave('replacementFor')->selectRaw("
            COUNT(*) AS total,
            COUNT(CASE WHEN verification_status = 'pending' AND processing_status <> 'withdrawn' THEN 1 END) AS pending,
            COUNT(CASE WHEN processing_status = 'needs_clarification' THEN 1 END) AS clarification,
            COUNT(CASE WHEN verification_status = 'registry_match' THEN 1 END) AS matched,
            COUNT(CASE WHEN verification_status = 'unconfirmed' THEN 1 END) AS unconfirmed
        ")->first()->getAttributes();
        $recent = TesdaQualification::with('repairerProfile.user', 'latestConsent', 'clarificationResponse')
            ->where('awaiting_provider_confirmation', false)
            ->whereDoesntHave('replacementFor')
            ->whereIn('verification_status', ['pending', 'follow_up'])
            ->whereNotIn('processing_status', ['processing', 'withdrawn'])
            ->whereHas('repairerProfile', fn (Builder $query) => $query->where('user_id', '!=', $request->user()->user_id))
            ->latest()->orderByDesc('id')->limit(6)->get()->map($this->summary(...));

        return $this->page($request, 'overview', ['counts' => array_map('intval', $counts), 'recent' => $recent]);
    }

    public function account(Request $request)
    {
        return $this->page($request, 'account', ['googleLinked' => (bool) $request->user()->google_subject]);
    }

    public function history(Request $request)
    {
        $filters = $request->validate([
            'q' => 'nullable|string|max:100',
            'outcome' => ['nullable', Rule::in(['registry_match', 'unconfirmed', 'follow_up'])],
            'from' => 'nullable|date_format:Y-m-d',
            'to' => 'nullable|date_format:Y-m-d',
        ]);
        $reviews = TesdaQualificationReview::with(['reviewer:user_id,name', 'qualification.repairerProfile.user'])
            ->when($filters['outcome'] ?? null, fn (Builder $query, $outcome) => $query->where('outcome', $outcome))
            ->when($filters['from'] ?? null, fn (Builder $query, $from) => $query->whereDate('reviewed_at', '>=', $from))
            ->when($filters['to'] ?? null, fn (Builder $query, $to) => $query->whereDate('reviewed_at', '<=', $to))
            ->when($filters['q'] ?? null, function (Builder $query, string $term) {
                $query->where(fn (Builder $match) => $match
                    ->whereHas('qualification', fn (Builder $item) => $this->search($item, $term))
                    ->orWhereHas('reviewer', fn (Builder $reviewer) => $reviewer->where('name', 'like', '%'.$term.'%')));
            })
            ->orderByDesc('reviewed_at')->orderByDesc('id')->paginate(20)->withQueryString()
            ->through(fn (TesdaQualificationReview $review) => $this->reviewEntry($review) + [
                'qualification' => $this->summary($review->qualification),
            ]);

        return $this->page($request, 'history', ['reviews' => $reviews, 'filters' => $filters]);
    }

    public function index(Request $request)
    {
        $filters = $request->validate([
            'q' => 'nullable|string|max:100',
            'screening' => ['nullable', Rule::in(TesdaQualification::SCREENING_STATUSES)],
            'review' => ['nullable', Rule::in(TesdaQualification::REVIEW_STATUSES)],
            'privacy' => ['nullable', Rule::in(['deletion_requested'])],
            'qualification' => 'nullable|integer|min:1',
        ]);
        $qualifications = TesdaQualification::with('repairerProfile.user', 'latestConsent', 'clarificationResponse.replacement.latestConsent')
            ->where('awaiting_provider_confirmation', false)
            ->whereDoesntHave('replacementFor')
            ->when($filters['q'] ?? null, $this->search(...))
            ->when($filters['screening'] ?? null, fn (Builder $query, $status) => $query->where('processing_status', $status))
            ->when($filters['review'] ?? null, fn (Builder $query, $status) => $query->where('verification_status', $status))
            ->when($filters['privacy'] ?? null, fn (Builder $query, $status) => $query
                ->whereHas('latestConsent', fn (Builder $consent) => $consent->where('action', $status)))
            ->orderByDesc('created_at')->orderByDesc('id')
            ->paginate(20)->appends($request->except('qualification'));
        $selected = isset($filters['qualification'])
            ? TesdaQualification::with('repairerProfile.user', 'latestConsent', 'clarificationResponse.replacement.latestConsent')
                ->where('awaiting_provider_confirmation', false)
                ->whereDoesntHave('replacementFor')->findOrFail($filters['qualification'])
            : $qualifications->getCollection()->first();
        $document = $selected?->reviewDocument();
        $detail = $selected ? $this->summary($selected) + $selected->only([
            'reviewed_at', 'review_note', 'registry_source',
            'registry_reference', 'registry_checked_on', 'registry_result', 'image_removed_at',
        ]) + $document->only(['extracted_details', 'provider_confirmed_details', 'provider_confirmed_at', 'issues', 'failure_reason']) + [
            'transcription_source' => $document->transcriptionSource(),
            'own_submission' => (int) $selected->repairerProfile->user_id === (int) $request->user()->user_id,
            'image_available' => ! $selected->consentWithdrawn() && $this->imageAvailable($document),
            'qr_allowed' => $selected->hasConsent('qualification_review') && $document->hasConsent('qualification_review'),
            'consent_withdrawn' => $selected->consentWithdrawn() || $document->consentWithdrawn(),
            'screening_active' => $document->screeningIsActive(),
            'document_id' => $document->id,
            'original_image_available' => $document->id !== $selected->id && $this->imageAvailable($selected),
            'clarification_response' => $selected->consentWithdrawn() ? null : $selected->clarificationResponse?->only(['explanation', 'created_at', 'replacement_id']),
            'review_history' => $selected->reviewHistory()->with('reviewer:user_id,name')->get()->map($this->reviewEntry(...)),
        ] : null;
        if ($detail && $detail['consent_withdrawn']) {
            $detail = array_replace($detail, ['extracted_details' => null, 'transcription_source' => null, 'provider_confirmed_details' => null, 'issues' => [], 'failure_reason' => null]);
        }

        return $this->page($request, 'review', [
            'qualifications' => $qualifications->through($this->summary(...)),
            'selected' => $detail, 'filters' => $filters,
        ]);
    }

    private function search(Builder $query, string $term): Builder
    {
        return $query->where(function (Builder $match) use ($term) {
            $match->where(fn (Builder $title) => $title->where('processing_status', '!=', 'withdrawn')
                ->where(fn (Builder $details) => $details->where('provider_confirmed_details->qualification_title', 'like', '%'.$term.'%')
                    ->orWhere('extracted_details->qualification_title', 'like', '%'.$term.'%')))
                ->orWhereHas('repairerProfile.user', fn (Builder $user) => $user->where('name', 'like', '%'.$term.'%'));
            if (ctype_digit($term)) {
                $match->orWhere('id', (int) $term);
            }
        });
    }

    private function summary(TesdaQualification $item): array
    {
        $document = $item->relationLoaded('clarificationResponse') && $item->clarificationResponse?->relationLoaded('replacement')
            ? $item->reviewDocument() : $item;
        return $item->only(['id', 'created_at', 'verification_status']) + [
            'processing_status' => $document->processing_status,
            'provider_name' => $item->repairerProfile?->user?->name,
            'qualification_title' => $item->processing_status === 'withdrawn' ? null
                : ($document->provider_confirmed_details['qualification_title'] ?? $document->extracted_details['qualification_title'] ?? null),
            'consent_state' => $item->relationLoaded('latestConsent') ? $item->latestConsent?->action : null,
            'needs_updated_consent' => $item->relationLoaded('latestConsent') && $item->needsUpdatedConsent(),
            'provider_responded' => $item->relationLoaded('clarificationResponse') && (bool) $item->clarificationResponse,
        ];
    }

    private function reviewEntry(TesdaQualificationReview $review): array
    {
        return $review->only([
            'id', 'reviewer_id', 'outcome', 'registry_source', 'registry_reference',
            'registry_checked_on', 'registry_result', 'review_note', 'reviewed_at', 'evidence_method', 'qualification_evidence',
        ]) + ['reviewer_name' => $review->reviewer?->name];
    }

    public function image(Request $request, TesdaQualification $qualification)
    {
        abort_if($qualification->awaiting_provider_confirmation || $qualification->replacementFor()->exists() || $qualification->consentWithdrawn(), 404);
        $document = $request->boolean('original') ? $qualification : $qualification->reviewDocument();
        abort_unless($this->imageAvailable($document), 404);

        return Storage::disk('local')->response($document->image_path, null, [
            'Content-Type' => $document->image_mime,
            'Cache-Control' => 'private, no-store',
            'X-Content-Type-Options' => 'nosniff',
            'Content-Security-Policy' => "default-src 'none'",
        ]);
    }

    private function imageAvailable(TesdaQualification $document): bool
    {
        return ! $document->consentWithdrawn() && ! $document->image_removed_at
            && Storage::disk('local')->exists($document->image_path);
    }

    public function validateQr(Request $request, TesdaQualification $qualification)
    {
        abort_if((int) $qualification->repairerProfile->user_id === (int) $request->user()->user_id, 403);
        abort_if($qualification->awaiting_provider_confirmation || $qualification->replacementFor()->exists(), 404);
        $document = $qualification->reviewDocument();
        $data = $request->validate([
            'document_id' => 'nullable|integer|min:1',
            'source' => 'nullable|in:certificate_qr,record_link',
        ]);
        $source = $data['source'] ?? 'certificate_qr';
        abort_if(isset($data['document_id']) && (int) $data['document_id'] !== $document->id, 409);
        abort_unless($qualification->hasConsent('qualification_review') && $document->hasConsent('qualification_review')
            && $this->imageAvailable($document), 403);
        $url = $request->input('destination');
        $host = is_string($url) ? ($source === 'record_link'
            ? TesdaRegistryDestination::learnerHost($url)
            : TesdaRegistryDestination::host($url)) : null;
        if (! $host) {
            return response()->json(['status' => 'unsupported'], 200, ['Cache-Control' => 'private, no-store']);
        }
        $proof = Crypt::encryptString(json_encode([
            'qualification' => $qualification->id, 'reviewer' => $request->user()->user_id,
            'document' => $document->id, 'consent' => $document->latestConsent->id,
            'host' => $host, 'source' => $source, 'until' => now()->addMinutes(30)->timestamp,
        ], JSON_THROW_ON_ERROR));
        return response()->json(['status' => 'detected', 'destination' => $url, 'host' => $host, 'source' => $source, 'proof' => $proof],
            200, ['Cache-Control' => 'private, no-store']);
    }

    public function review(Request $request, TesdaQualification $qualification, NotificationRecorder $notifications)
    {
        abort_if((int) $qualification->repairerProfile->user_id === (int) $request->user()->user_id, 403);
        abort_if($qualification->awaiting_provider_confirmation || $qualification->replacementFor()->exists(), 404);
        $method = $request->input('evidence_method') ?? 'manual_registry';
        $linkEvidence = in_array($method, ['certificate_qr', 'record_link'], true);
        $legacyEvidence = $method === 'manual_registry';
        $validated = $request->validate([
            'status' => ['required', Rule::in(['registry_match', 'unconfirmed', 'follow_up'])],
            'note' => ['required_unless:status,registry_match', 'nullable', 'string', 'min:5', 'max:1000', 'not_regex:~https?://~i'],
            'evidence_method' => ['nullable', Rule::in(['certificate_qr', 'record_link', 'unavailable', 'manual_registry'])],
            'qr_proof' => [Rule::requiredIf($linkEvidence), 'nullable', 'string', 'max:2048'],
            'document_id' => 'nullable|integer|min:1',
            'registry_source' => [Rule::requiredIf($legacyEvidence), 'nullable', Rule::in(['2017_onward', '2016_earlier'])],
            'registry_reference' => ['bail', Rule::requiredIf($legacyEvidence), 'nullable', 'url', 'max:500', function ($attribute, $value, $fail) {
                if (! in_array(TesdaRegistryDestination::host($value), ['tesda.gov.ph', 'www.tesda.gov.ph'], true)) {
                    $fail('Use an official HTTPS tesda.gov.ph registry page reference.');
                }
            }],
            'registry_checked_on' => ['nullable', 'date_format:Y-m-d', 'before_or_equal:'.now('Asia/Manila')->toDateString()],
            'registry_result' => ['required', Rule::in(['match_found', 'no_match', 'unavailable', 'expired', 'needs_follow_up'])],
            'credential_title' => ['required_if:status,registry_match', 'nullable', 'string', 'max:160', 'not_regex:~https?://~i'],
            'credential_type' => ['required_if:status,registry_match', 'nullable', Rule::in(['NC', 'COC'])],
            'credential_scope' => ['required_if:status,registry_match', 'nullable', 'string', 'max:160', 'not_regex:~https?://~i'],
            'assessment' => ['required_if:status,registry_match', 'nullable', Rule::in(['competent', 'not_shown'])],
            'validity' => ['required_if:status,registry_match', 'nullable', Rule::in(['current', 'renewal_confirmed'])],
            'valid_until' => ['nullable', 'date_format:Y-m-d'],
            'holder_and_issuance_confirmed' => ['nullable', 'boolean'],
        ]);
        if (($validated['status'] === 'registry_match' || $linkEvidence) && ! $request->boolean('holder_and_issuance_confirmed')) {
            throw ValidationException::withMessages(['holder_and_issuance_confirmed' => 'Confirm the holder, issuance, and specific credential before recording a match.']);
        }

        $compatible = [
            'registry_match' => ['match_found'],
            'unconfirmed' => ['no_match', 'unavailable'],
            'follow_up' => ['expired', 'needs_follow_up', 'unavailable'],
        ];
        if (! in_array($validated['registry_result'], $compatible[$validated['status']], true)
            || ($method === 'unavailable' && $validated['registry_result'] !== 'unavailable')) {
            throw ValidationException::withMessages(['registry_result' => 'Choose a registry result consistent with the review outcome.']);
        }

        DB::transaction(function () use ($qualification, $request, $validated, $notifications, $method, $linkEvidence) {
            $reviewer = User::lockForUpdate()->find($request->user()->user_id);
            abort_unless($reviewer?->is_admin && $reviewer->hasVerifiedEmail(), 403);
            $item = TesdaQualification::whereKey($qualification->id)->lockForUpdate()->firstOrFail();
            abort_if((int) $item->repairerProfile->user_id === (int) $request->user()->user_id, 403);
            abort_if($item->consentWithdrawn(), 409);
            $document = $item->reviewDocument();
            if ($document->id !== $item->id) {
                $document = TesdaQualification::lockForUpdate()->findOrFail($document->id);
            }
            if ((int) ($validated['document_id'] ?? $item->id) !== $document->id) {
                throw ValidationException::withMessages(['status' => 'The provider submitted a replacement. Refresh to review the current certificate.']);
            }
            if ($method === 'manual_registry' && $document->provider_confirmed_at) {
                throw ValidationException::withMessages(['evidence_method' => 'Use the certificate QR or validate the official learner record link.']);
            }
            $host = $linkEvidence ? $this->qrEvidenceHost($item, $document, $reviewer, $validated['qr_proof'], $method) : null;
            $source = $method === 'manual_registry' ? $validated['registry_source'] : null;
            $reference = $method === 'manual_registry' ? preg_replace('/[?#].*$/', '', $validated['registry_reference']) : null;
            $evidence = array_intersect_key($validated, array_flip([
                'credential_title', 'credential_type', 'credential_scope', 'assessment', 'validity', 'valid_until', 'holder_and_issuance_confirmed',
            ])) + ['source_host' => $host, 'document_id' => $document->id];
            $allowed = match ($item->verification_status) {
                'pending' => ['registry_match', 'unconfirmed', 'follow_up'],
                'follow_up' => ['registry_match', 'unconfirmed'],
                default => [],
            };
            if (! in_array($validated['status'], $allowed, true) || $document->screeningIsActive() || $document->consentWithdrawn()) {
                throw ValidationException::withMessages(['status' => 'This qualification cannot move to that review outcome.']);
            }
            $reviewedAt = now();
            $item->update([
                'verification_status' => $validated['status'],
                'review_note' => $validated['note'] ?? null,
                'reviewed_by' => $request->user()->user_id,
                'reviewed_at' => $reviewedAt,
                'registry_source' => $source,
                'registry_reference' => $reference,
                'registry_checked_on' => $validated['registry_checked_on'] ?? $reviewedAt->copy()->timezone('Asia/Manila')->toDateString(),
                'registry_result' => $validated['registry_result'],
            ]);
            $reviewId = DB::table('tesda_qualification_reviews')->insertGetId([
                'tesda_qualification_id' => $item->id,
                'reviewer_id' => $request->user()->user_id,
                'outcome' => $validated['status'],
                'registry_source' => $source,
                'registry_reference' => $reference,
                'registry_checked_on' => $item->registry_checked_on,
                'registry_result' => $validated['registry_result'],
                'review_note' => $validated['note'] ?? '',
                'evidence_method' => $method,
                'qualification_evidence' => json_encode($evidence, JSON_THROW_ON_ERROR),
                'reviewed_at' => $reviewedAt,
            ]);
            $notifications->qualificationDecision($item, $reviewId);
        });

        return back()->with('message', 'SkillLink review outcome recorded.');
    }

    private function qrEvidenceHost(TesdaQualification $item, TesdaQualification $document, User $reviewer, string $token, string $method): string
    {
        try {
            $proof = json_decode(Crypt::decryptString($token), true, flags: JSON_THROW_ON_ERROR);
        } catch (DecryptException | \JsonException) {
            $proof = null;
        }
        if (! $item->hasConsent('qualification_review') || ! $document->hasConsent('qualification_review')
            || ! $this->imageAvailable($document)
            || ($proof['until'] ?? 0) <= now()->timestamp
            || ($proof['qualification'] ?? null) !== $item->id
            || ($proof['document'] ?? $item->id) !== $document->id
            || ($proof['reviewer'] ?? null) !== $reviewer->user_id
            || ($proof['source'] ?? 'certificate_qr') !== $method
            || ($proof['consent'] ?? null) !== $document->latestConsent->id) {
            throw ValidationException::withMessages(['qr_proof' => 'Scan this certificate again or revalidate its TESDA learner record link.']);
        }
        return $proof['host'];
    }
}
