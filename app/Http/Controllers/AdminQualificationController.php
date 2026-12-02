<?php

namespace App\Http\Controllers;

use App\Models\TesdaQualification;
use App\Models\TesdaQualificationReview;
use App\Models\User;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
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
        $counts = TesdaQualification::query()->selectRaw("
            COUNT(*) AS total,
            COUNT(CASE WHEN verification_status = 'pending' THEN 1 END) AS pending,
            COUNT(CASE WHEN processing_status = 'needs_clarification' THEN 1 END) AS clarification,
            COUNT(CASE WHEN verification_status = 'registry_match' THEN 1 END) AS matched,
            COUNT(CASE WHEN verification_status = 'unconfirmed' THEN 1 END) AS unconfirmed
        ")->first()->getAttributes();
        $recent = TesdaQualification::with('repairerProfile.user')
            ->whereIn('verification_status', ['pending', 'follow_up'])
            ->where('processing_status', '!=', 'processing')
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
            'qualification' => 'nullable|integer|min:1',
        ]);
        $qualifications = TesdaQualification::with('repairerProfile.user')
            ->when($filters['q'] ?? null, $this->search(...))
            ->when($filters['screening'] ?? null, fn (Builder $query, $status) => $query->where('processing_status', $status))
            ->when($filters['review'] ?? null, fn (Builder $query, $status) => $query->where('verification_status', $status))
            ->orderByDesc('created_at')->orderByDesc('id')
            ->paginate(20)->appends($request->except('qualification'));
        $selected = isset($filters['qualification'])
            ? TesdaQualification::with('repairerProfile.user')->findOrFail($filters['qualification'])
            : $qualifications->getCollection()->first();
        $detail = $selected ? $this->summary($selected) + $selected->only([
            'extracted_details', 'issues', 'failure_reason', 'reviewed_at', 'review_note', 'registry_source',
            'registry_reference', 'registry_checked_on', 'registry_result', 'image_removed_at',
        ]) + [
            'own_submission' => (int) $selected->repairerProfile->user_id === (int) $request->user()->user_id,
            'image_available' => ! $selected->image_removed_at && Storage::disk('local')->exists($selected->image_path),
            'review_history' => $selected->reviewHistory()->with('reviewer:user_id,name')->get()->map($this->reviewEntry(...)),
        ] : null;

        return $this->page($request, 'review', [
            'qualifications' => $qualifications->through($this->summary(...)),
            'selected' => $detail, 'filters' => $filters,
        ]);
    }

    private function search(Builder $query, string $term): Builder
    {
        return $query->where(function (Builder $match) use ($term) {
            $match->where('extracted_details->qualification_title', 'like', '%'.$term.'%')
                ->orWhereHas('repairerProfile.user', fn (Builder $user) => $user->where('name', 'like', '%'.$term.'%'));
            if (ctype_digit($term)) {
                $match->orWhere('id', (int) $term);
            }
        });
    }

    private function summary(TesdaQualification $item): array
    {
        return $item->only(['id', 'created_at', 'processing_status', 'verification_status']) + [
            'provider_name' => $item->repairerProfile?->user?->name,
            'qualification_title' => $item->extracted_details['qualification_title'] ?? null,
        ];
    }

    private function reviewEntry(TesdaQualificationReview $review): array
    {
        return $review->only([
            'id', 'reviewer_id', 'outcome', 'registry_source', 'registry_reference',
            'registry_checked_on', 'registry_result', 'review_note', 'reviewed_at',
        ]) + ['reviewer_name' => $review->reviewer?->name];
    }

    public function image(Request $request, TesdaQualification $qualification)
    {
        abort_unless(! $qualification->image_removed_at && Storage::disk('local')->exists($qualification->image_path), 404);

        return Storage::disk('local')->response($qualification->image_path, null, [
            'Content-Type' => $qualification->image_mime,
            'Cache-Control' => 'private, no-store',
            'X-Content-Type-Options' => 'nosniff',
            'Content-Security-Policy' => "default-src 'none'",
        ]);
    }

    public function review(Request $request, TesdaQualification $qualification)
    {
        abort_if((int) $qualification->repairerProfile->user_id === (int) $request->user()->user_id, 403);
        $validated = $request->validate([
            'status' => ['required', Rule::in(['registry_match', 'unconfirmed', 'follow_up'])],
            'note' => ['required', 'string', 'min:5', 'max:1000'],
            'registry_source' => ['required', Rule::in(['2017_onward', '2016_earlier'])],
            'registry_reference' => ['required', 'url', 'max:500', function ($attribute, $value, $fail) {
                $parts = parse_url($value);
                if (! is_array($parts) || strtolower($parts['scheme'] ?? '') !== 'https'
                    || ! in_array(strtolower($parts['host'] ?? ''), ['tesda.gov.ph', 'www.tesda.gov.ph'], true)
                    || ! (str_starts_with(strtolower($parts['path'] ?? ''), '/rwac')
                        || strtolower($parts['path'] ?? '') === '/about/tesda/31')
                    || isset($parts['user']) || isset($parts['pass'])) {
                    $fail('Use an official HTTPS tesda.gov.ph registry page reference.');
                }
            }],
            'registry_checked_on' => ['required', 'date_format:Y-m-d', 'before_or_equal:today'],
            'registry_result' => ['required', Rule::in(['match_found', 'no_match', 'unavailable', 'expired', 'needs_follow_up'])],
        ]);

        $compatible = [
            'registry_match' => ['match_found'],
            'unconfirmed' => ['no_match', 'unavailable'],
            'follow_up' => ['expired', 'needs_follow_up'],
        ];
        if (! in_array($validated['registry_result'], $compatible[$validated['status']], true)) {
            throw ValidationException::withMessages(['registry_result' => 'Choose a registry result consistent with the review outcome.']);
        }

        DB::transaction(function () use ($qualification, $request, $validated) {
            $reviewer = User::lockForUpdate()->find($request->user()->user_id);
            abort_unless($reviewer?->is_admin && $reviewer->hasVerifiedEmail(), 403);
            $item = TesdaQualification::whereKey($qualification->id)->lockForUpdate()->firstOrFail();
            abort_if((int) $item->repairerProfile->user_id === (int) $request->user()->user_id, 403);
            $allowed = match ($item->verification_status) {
                'pending' => ['registry_match', 'unconfirmed', 'follow_up'],
                'follow_up' => ['registry_match', 'unconfirmed'],
                default => [],
            };
            if (! in_array($validated['status'], $allowed, true) || $item->processing_status === 'processing') {
                throw ValidationException::withMessages(['status' => 'This qualification cannot move to that review outcome.']);
            }
            $reviewedAt = now();
            $item->update([
                'verification_status' => $validated['status'],
                'review_note' => $validated['note'],
                'reviewed_by' => $request->user()->user_id,
                'reviewed_at' => $reviewedAt,
                'registry_source' => $validated['registry_source'],
                'registry_reference' => $validated['registry_reference'],
                'registry_checked_on' => $validated['registry_checked_on'],
                'registry_result' => $validated['registry_result'],
            ]);
            DB::table('tesda_qualification_reviews')->insert([
                'tesda_qualification_id' => $item->id,
                'reviewer_id' => $request->user()->user_id,
                'outcome' => $validated['status'],
                'registry_source' => $validated['registry_source'],
                'registry_reference' => $validated['registry_reference'],
                'registry_checked_on' => $validated['registry_checked_on'],
                'registry_result' => $validated['registry_result'],
                'review_note' => $validated['note'],
                'reviewed_at' => $reviewedAt,
            ]);
        });

        return back()->with('message', 'SkillLink review outcome recorded.');
    }
}
