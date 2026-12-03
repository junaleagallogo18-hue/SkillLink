<?php

namespace App\Http\Controllers;

use App\Models\RepairerProfile;
use App\Models\TesdaQualification;
use App\Support\TesdaCertificatePrivacy;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Validation\Rules\File;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;
use Inertia\Inertia;
use Throwable;

class TesdaQualificationController extends Controller
{
    private function profile(Request $request): RepairerProfile
    {
        return RepairerProfile::where('user_id', $request->user()->user_id)->firstOrFail();
    }

    private function owned(Request $request, TesdaQualification $qualification): TesdaQualification
    {
        return $this->profile($request)->tesdaQualifications()->whereDoesntHave('replacementFor')->findOrFail($qualification->id);
    }

    public function index(Request $request)
    {
        $profile = $this->profile($request);
        $selected = $request->validate(['qualification' => 'nullable|integer|min:1'])['qualification'] ?? null;
        if ($selected) {
            $profile->tesdaQualifications()->whereDoesntHave('replacementFor')->findOrFail($selected);
        }
        Inertia::encryptHistory();
        return Inertia::render('TesdaQualifications', [
            'privacyNotice' => TesdaCertificatePrivacy::notice(),
            'accountName' => $request->user()->name,
            'fromOnboarding' => $request->boolean('setup'),
            'selectedQualification' => $selected ? (int) $selected : null,
            'qualifications' => $profile->tesdaQualifications()->whereDoesntHave('replacementFor')
                ->with('latestConsent', 'clarificationResponse.replacement.latestConsent')->latest()->orderByDesc('id')->get()
                ->map(function (TesdaQualification $item) {
                    $document = $item->reviewDocument();

                    return $item->only([
                        'id', 'created_at', 'verification_status', 'reviewed_at', 'review_note', 'registry_result',
                        'registry_checked_on', 'image_removed_at', 'awaiting_provider_confirmation',
                    ]) + $document->only(['processing_status', 'issues', 'failure_reason']) + [
                        'extracted_details' => $this->transcribedFields($document),
                        'provider_confirmed_details' => $document->provider_confirmed_details,
                        'transcription_source' => $document->transcriptionSource(),
                        'provider_confirmed_at' => $document->provider_confirmed_at,
                        'screening_active' => $document->screeningIsActive(),
                        'can_confirm' => $item->awaiting_provider_confirmation && $item->hasConsent('qualification_review')
                            && ! $item->screeningIsActive() && ! $item->image_removed_at,
                        'can_delete' => $item->verification_status === 'pending' && ! $item->screeningIsActive(),
                        'can_remove_image' => $item->canRemoveImage(),
                        'consent_state' => $item->latestConsent?->action ?? 'legacy',
                        'needs_updated_consent' => $item->needsUpdatedConsent(),
                        'can_update_consent' => $item->needsUpdatedConsent() && ! $item->screeningIsActive(),
                        'can_respond' => $item->canRespond(),
                        'clarification_response' => $item->clarificationResponse?->only(['explanation', 'created_at']),
                        'replacement_id' => $item->clarificationResponse?->replacement_id,
                        'replacement_image_removed' => (bool) $item->clarificationResponse?->replacement?->image_removed_at,
                    ];
                }),
        ])->toResponse($request)->header('Cache-Control', 'private, no-store');
    }

    private function transcribedFields(TesdaQualification $document): ?array
    {
        return $document->extracted_details === null ? null : array_intersect_key(
            $document->extracted_details, array_flip(TesdaQualification::TRANSCRIBED_FIELDS),
        );
    }

    public function store(Request $request)
    {
        $profile = $this->profile($request);
        $details = $this->validateConfirmation($request);
        $ocr = $this->validateOcr($request);
        $qualification = $this->withStoredCertificate($request, $profile,
            fn ($path, $mime) => $this->createSubmission($profile, $path, $mime, $ocr, $details));

        return redirect()->route('tesda.index', ['qualification' => $qualification->id]
            + ($request->boolean('setup') ? ['setup' => 1] : []));
    }

    private function validateOcr(Request $request): array
    {
        $text = ['nullable', 'string', 'max:255', 'not_regex:~https?://~i'];
        return array_filter($request->validate([
            'ocr_details' => ['sometimes', 'array:'.implode(',', array_diff(TesdaQualification::TRANSCRIBED_FIELDS, ['issuing_office']))],
            'ocr_details.document_type' => 'nullable|in:NC,COC',
            'ocr_details.nc_level' => 'nullable|in:I,II,III,IV,V',
            'ocr_details.issue_date' => 'nullable|date_format:Y-m-d',
            'ocr_details.expiry_date' => 'nullable|date_format:Y-m-d',
            ...array_fill_keys([
                'ocr_details.holder_name', 'ocr_details.qualification_title', 'ocr_details.coc_competency',
                'ocr_details.certificate_number',
            ], $text),
        ])['ocr_details'] ?? [], static fn ($value) => filled($value));
    }

    private function withStoredCertificate(Request $request, RepairerProfile $profile, callable $persist): mixed
    {
        [$path, $mime] = $this->storeImage($request, $profile);
        try {
            return DB::transaction(fn () => $persist($path, $mime));
        } catch (Throwable $error) {
            Storage::disk('local')->delete($path);
            throw $error;
        }
    }

    private function storeImage(Request $request, RepairerProfile $profile): array
    {
        $request->validate(['certificate' => ['required', File::types(['jpg', 'jpeg', 'png'])->max(5120)]]);
        $file = $request->file('certificate');
        $mime = $file->getMimeType();
        if (!in_array($mime, ['image/jpeg', 'image/png'], true)) {
            throw ValidationException::withMessages(['certificate' => 'Choose a JPEG or PNG image.']);
        }
        $path = $file->store('tesda-certificates/'.$profile->id, 'local');
        if (! $path) {
            throw ValidationException::withMessages(['certificate' => 'The certificate could not be stored. Please try again.']);
        }
        return [$path, $mime];
    }

    private function createSubmission(RepairerProfile $profile, string $path, string $mime, array $ocr, array $details): TesdaQualification
    {
        $item = $profile->tesdaQualifications()->make(['image_path' => $path, 'image_mime' => $mime]);
        $item->forceFill([
            'consented_at' => now(), 'consent_version' => TesdaCertificatePrivacy::VERSION,
            'processing_status' => $ocr ? 'screening_complete' : 'not_requested',
            'extracted_details' => $ocr ? $ocr + ['_source' => 'local_ocr'] : null,
            'awaiting_provider_confirmation' => false,
            'provider_confirmed_details' => $details,
            'provider_confirmed_at' => now(),
        ])->save();
        $this->recordConsent($item);

        return $item;
    }

    public function submit(Request $request, TesdaQualification $qualification)
    {
        $qualification = $this->owned($request, $qualification);
        $details = $this->validateConfirmation($request);
        DB::transaction(function () use ($qualification, $details) {
            $item = TesdaQualification::lockForUpdate()->findOrFail($qualification->id);
            $this->confirmDraft($item, $details);
        });

        return redirect()->route('tesda.index', ['qualification' => $qualification->id]);
    }

    private function validateConfirmation(Request $request): array
    {
        $text = 'nullable|string|max:255|not_regex:~https?://~i';
        $fields = implode(',', array_diff(TesdaQualification::TRANSCRIBED_FIELDS, ['issuing_office']));
        return $request->validate([
            'review_consent' => 'accepted',
            'notice_version' => ['required', Rule::in([TesdaCertificatePrivacy::VERSION])],
            'details_confirmed' => 'accepted',
            'details' => ['required', 'array:'.$fields],
            'details.document_type' => 'required|in:NC,COC,other,uncertain',
            'details.holder_name' => 'required|string|max:255|not_regex:~https?://~i',
            'details.qualification_title' => 'required|string|max:255|not_regex:~https?://~i',
            'details.nc_level' => 'exclude_unless:details.document_type,NC|required|in:I,II,III,IV,V',
            'details.coc_competency' => 'exclude_unless:details.document_type,COC|required|string|max:255|not_regex:~https?://~i',
            'details.certificate_number' => $text,
            'details.issue_date' => 'nullable|date_format:Y-m-d',
            'details.expiry_date' => 'nullable|date_format:Y-m-d',
        ])['details'];
    }

    private function confirmDraft(TesdaQualification $item, array $details): void
    {
        abort_unless($item->awaiting_provider_confirmation && $item->verification_status === 'pending'
            && $item->hasConsent('qualification_review') && ! $item->screeningIsActive()
            && ! $item->image_removed_at && Storage::disk('local')->exists($item->image_path), 409);
        $this->recordConsent($item);
        $item->forceFill([
            'awaiting_provider_confirmation' => false, 'provider_confirmed_details' => $details,
            'provider_confirmed_at' => now(),
        ])->save();
    }

    public function respond(Request $request, TesdaQualification $qualification)
    {
        $qualification = $this->owned($request, $qualification);
        $response = $request->validate([
            'explanation' => ['required', 'string', 'min:5', 'max:2000', 'not_regex:~https?://~i'],
            'draft_id' => 'nullable|integer|min:1|prohibits:certificate',
            'certificate' => 'nullable|file',
        ]);
        $draftId = $response['draft_id'] ?? null;
        $newImage = $request->hasFile('certificate');
        $details = ($draftId || $newImage) ? $this->validateConfirmation($request) : null;
        $ocr = $newImage ? $this->validateOcr($request) : [];
        $saveResponse = function (?string $path = null, ?string $mime = null) use ($qualification, $draftId, $details, $ocr, $response) {
            $item = TesdaQualification::lockForUpdate()->findOrFail($qualification->id);
            abort_unless($item->canRespond(), 409);
            $replacement = null;
            if ($draftId) {
                $replacement = $item->repairerProfile->tesdaQualifications()->whereDoesntHave('replacementFor')
                    ->lockForUpdate()->findOrFail($draftId);
                $this->confirmDraft($replacement, $details);
            } elseif ($path !== null) {
                $replacement = $this->createSubmission($item->repairerProfile, $path, $mime, $ocr, $details);
            }
            $item->clarificationResponse()->create(['explanation' => $response['explanation'], 'replacement_id' => $replacement?->id]);
        };
        if ($newImage) {
            abort_unless($qualification->canRespond(), 409);
            $this->withStoredCertificate($request, $qualification->repairerProfile, $saveResponse);
        } else {
            DB::transaction(fn () => $saveResponse());
        }

        return redirect()->route('tesda.index', ['qualification' => $qualification->id]);
    }

    public function updateConsent(Request $request, TesdaQualification $qualification)
    {
        $qualification = $this->owned($request, $qualification);
        $this->validateConsent($request);
        $item = DB::transaction(function () use ($qualification) {
            $item = TesdaQualification::lockForUpdate()->findOrFail($qualification->id);
            abort_if($item->image_removed_at || $item->consentWithdrawn() || $item->screeningIsActive()
                || $item->hasConsent('qualification_review'), 409);
            $this->recordConsent($item);
            return $item;
        });
        return redirect()->route('tesda.index', $request->boolean('focus_submission') ? ['qualification' => $item->id] : []);
    }

    public function privacyAction(Request $request, TesdaQualification $qualification)
    {
        $qualification = $this->owned($request, $qualification);
        $action = $request->validate(['action' => ['required', Rule::in(['withdrawn', 'deletion_requested'])]])['action'];
        DB::transaction(function () use ($qualification, $action) {
            $item = TesdaQualification::lockForUpdate()->findOrFail($qualification->id);
            if (in_array($item->latestConsent?->action, [$action, 'deletion_requested'], true)) {
                return;
            }
            $item->consents()->create(['action' => $action, 'notice_version' => TesdaCertificatePrivacy::VERSION]);
            $item->forceFill([
                'processing_status' => 'withdrawn', 'screening_attempt' => null, 'failure_reason' => null,
            ])->save();
            if ($replacementId = $item->clarificationResponse?->replacement_id) {
                $replacement = TesdaQualification::lockForUpdate()->findOrFail($replacementId);
                $replacement->consents()->create(['action' => $action, 'notice_version' => TesdaCertificatePrivacy::VERSION]);
                $replacement->forceFill([
                    'processing_status' => 'withdrawn', 'screening_attempt' => null, 'failure_reason' => null,
                ])->save();
            }
        });

        return redirect()->route('tesda.index');
    }

    private function validateConsent(Request $request): void
    {
        $request->validate([
            'review_consent' => 'accepted',
            'notice_version' => ['required', Rule::in([TesdaCertificatePrivacy::VERSION])],
        ]);
    }

    private function recordConsent(TesdaQualification $item): void
    {
        $item->consents()->create([
            'action' => 'accepted', 'notice_version' => TesdaCertificatePrivacy::VERSION,
            'purposes' => ['qualification_review'],
            'notice' => TesdaCertificatePrivacy::notice(),
        ]);
    }

    public function image(Request $request, TesdaQualification $qualification)
    {
        $qualification = $this->owned($request, $qualification);
        if ($request->boolean('replacement')) {
            $qualification = $qualification->clarificationResponse?->replacement;
            abort_unless($qualification, 404);
        }
        abort_unless(! $qualification->image_removed_at && Storage::disk('local')->exists($qualification->image_path), 404);
        return Storage::disk('local')->response($qualification->image_path, null, [
            'Content-Type' => $qualification->image_mime,
            'Cache-Control' => 'private, no-store',
            'X-Content-Type-Options' => 'nosniff',
            'Content-Security-Policy' => "default-src 'none'",
        ]);
    }

    public function retry(Request $request, TesdaQualification $qualification)
    {
        $this->owned($request, $qualification);
        abort(410, 'Certificate scans now run locally when selecting an image.');
    }

    public function destroy(Request $request, TesdaQualification $qualification)
    {
        $qualification = $this->owned($request, $qualification);
        DB::transaction(function () use ($qualification) {
            $item = TesdaQualification::lockForUpdate()->findOrFail($qualification->id);
            abort_if($item->screeningIsActive() || $item->verification_status !== 'pending', 409);
            $this->deletePrivateImage($item);
            $item->delete();
        });
        return redirect()->route('tesda.index');
    }

    public function removeImage(Request $request, TesdaQualification $qualification)
    {
        $qualification = $this->owned($request, $qualification);
        DB::transaction(function () use ($qualification, $request) {
            $item = TesdaQualification::lockForUpdate()->findOrFail($qualification->id);
            if ($request->boolean('replacement')) {
                abort_unless(in_array($item->verification_status, ['registry_match', 'unconfirmed'], true), 409);
                $replacementId = $item->clarificationResponse?->replacement_id;
                abort_unless($replacementId, 404);
                $item = TesdaQualification::lockForUpdate()->findOrFail($replacementId);
            }
            if ($item->image_removed_at) {
                return;
            }
            abort_unless($request->boolean('replacement') ? ! $item->screeningIsActive() : $item->canRemoveImage(), 409);
            $this->deletePrivateImage($item);
            $item->forceFill(['image_removed_at' => now(), 'screening_attempt' => null])->save();
        });
        return redirect()->route('tesda.index');
    }

    private function deletePrivateImage(TesdaQualification $item): void
    {
        $disk = Storage::disk('local');
        if ($disk->exists($item->image_path) && ! $disk->delete($item->image_path)) {
            throw ValidationException::withMessages(['qualification' => 'The image could not be removed. Please try again.']);
        }
    }
}
