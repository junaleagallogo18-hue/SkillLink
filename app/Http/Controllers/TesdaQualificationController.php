<?php

namespace App\Http\Controllers;

use App\Models\RepairerProfile;
use App\Models\TesdaQualification;
use App\Services\TesdaCertificateScreening;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Validation\Rules\File;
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
        return $this->profile($request)->tesdaQualifications()->findOrFail($qualification->id);
    }

    public function index(Request $request)
    {
        $profile = $this->profile($request);
        Inertia::encryptHistory();
        return Inertia::render('TesdaQualifications', [
            'qualifications' => $profile->tesdaQualifications()->latest()->orderByDesc('id')->get()
                ->map(fn (TesdaQualification $item) => $item->only([
                    'id', 'created_at', 'processing_status', 'verification_status',
                    'issues', 'failure_reason', 'reviewed_at', 'review_note', 'registry_result',
                    'registry_checked_on', 'image_removed_at',
                ]) + [
                    'extracted_details' => $item->extracted_details === null ? null : array_intersect_key(
                        $item->extracted_details, array_flip(TesdaQualification::TRANSCRIBED_FIELDS),
                    ),
                    'can_retry' => $item->canRetryScreening(),
                    'can_delete' => $item->verification_status === 'pending' && ! $item->screeningIsActive(),
                    'can_remove_image' => $item->canRemoveImage(),
                ]),
        ])->toResponse($request)->header('Cache-Control', 'private, no-store');
    }

    public function store(Request $request, TesdaCertificateScreening $screening)
    {
        $profile = $this->profile($request);
        $request->validate(['certificate' => ['required', File::types(['jpg', 'jpeg', 'png'])->max(5120)], 'consent' => 'accepted']);
        $file = $request->file('certificate');
        $mime = $file->getMimeType();
        if (!in_array($mime, ['image/jpeg', 'image/png'], true)) {
            return back()->withErrors(['certificate' => 'Choose a JPEG or PNG image.']);
        }
        $path = $file->store('tesda-certificates/'.$profile->id, 'local');
        if (! $path) {
            return back()->withErrors(['certificate' => 'The certificate could not be stored. Please try again.']);
        }
        try {
            $qualification = $profile->tesdaQualifications()->make(['image_path' => $path, 'image_mime' => $mime]);
            $qualification->forceFill([
                'consented_at' => now(),
                'consent_version' => TesdaQualification::CONSENT_VERSION,
            ])->save();
        } catch (Throwable $error) {
            Storage::disk('local')->delete($path);
            throw $error;
        }
        $screening->screen($qualification);
        return redirect()->route('tesda.index');
    }

    public function image(Request $request, TesdaQualification $qualification)
    {
        $qualification = $this->owned($request, $qualification);
        abort_unless(! $qualification->image_removed_at && Storage::disk('local')->exists($qualification->image_path), 404);
        return Storage::disk('local')->response($qualification->image_path, null, [
            'Content-Type' => $qualification->image_mime,
            'Cache-Control' => 'private, no-store',
            'X-Content-Type-Options' => 'nosniff',
            'Content-Security-Policy' => "default-src 'none'",
        ]);
    }

    public function retry(Request $request, TesdaQualification $qualification, TesdaCertificateScreening $screening)
    {
        $qualification = $this->owned($request, $qualification);
        abort_unless($qualification->canRetryScreening(), 409);
        $screening->screen($qualification);
        return redirect()->route('tesda.index');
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
        DB::transaction(function () use ($qualification) {
            $item = TesdaQualification::lockForUpdate()->findOrFail($qualification->id);
            if ($item->image_removed_at) {
                return;
            }
            abort_unless($item->canRemoveImage(), 409);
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
