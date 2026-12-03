<?php

namespace Tests\Feature;

use App\Http\Middleware\EnsureOnboardingComplete;
use App\Models\RepairerProfile;
use App\Models\TesdaQualification;
use App\Models\User;
use App\Support\TesdaCertificatePrivacy;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Storage;
use Inertia\Testing\AssertableInertia as Assert;
use Tests\TestCase;

class TesdaQualificationTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->withoutMiddleware(EnsureOnboardingComplete::class);
        $this->withoutMiddleware(\Illuminate\Routing\Middleware\ThrottleRequests::class);
        Storage::fake('local');
        config()->set('services.gemini.key', 'test-key');
    }

    private function provider(string $name = 'Alex Example'): User
    {
        $user = User::create(['name' => $name, 'email' => uniqid().'@example.test', 'password' => 'test-password']);
        RepairerProfile::create(['user_id' => $user->user_id, 'business_name' => 'Example Services']);
        return $user;
    }

    private function extraction(array $changes = []): array
    {
        return array_replace([
            'document_type' => 'NC', 'holder_name' => 'Alex Example', 'certificate_number' => 'ABC123',
            'qualification_title' => 'Plumbing NC II', 'nc_level' => 'II', 'issue_date' => '2024-01-01',
            'expiry_date' => null,
        ], $changes);
    }

    private function upload(array $ocr = [], array $details = []): void
    {
        $this->post('/provider/tesda-qualifications', [
            'certificate' => UploadedFile::fake()->image('sample.png'),
            'ocr_details' => $ocr,
        ] + $this->confirmation($details))->assertRedirect('/provider/tesda-qualifications?qualification='.TesdaQualification::latest('id')->value('id'));
    }

    private function confirmation(array $details = []): array
    {
        return [
            'review_consent' => true, 'details_confirmed' => true, 'notice_version' => TesdaCertificatePrivacy::VERSION,
            'details' => $details ?: $this->extraction(),
        ];
    }

    public function test_local_ocr_stays_pending_and_image_is_private(): void
    {
        $this->actingAs($this->provider());
        Http::fake();
        $this->upload($this->extraction());
        $record = TesdaQualification::firstOrFail();
        $this->assertSame('screening_complete', $record->processing_status, $record->failure_reason ?? 'none');
        $this->assertSame('pending', $record->verification_status);
        $this->assertFalse($record->awaiting_provider_confirmation);
        $this->assertNotNull($record->provider_confirmed_at);
        $this->assertCount(1, $record->consents);
        $this->assertNotNull($record->consented_at);
        $this->assertSame(TesdaCertificatePrivacy::VERSION, $record->consent_version);
        $this->assertSame(['qualification_review'], $record->latestConsent->purposes);
        $this->assertSame(TesdaCertificatePrivacy::notice(), $record->latestConsent->notice);
        Http::assertNothingSent();
        $this->assertSame('local_ocr', $record->transcriptionSource());
        $this->assertSame('ABC123', $record->extracted_details['certificate_number']);
        Storage::disk('local')->assertExists($record->image_path);
        $this->get("/provider/tesda-qualifications/{$record->id}/image")->assertOk()->assertHeader('Content-Type', 'image/png');
        $this->assertStringNotContainsString($record->image_path, $record->toJson());
    }

    public function test_provider_ownership_is_enforced_for_every_record_action(): void
    {
        $this->actingAs($this->provider());
        Http::fake();
        $this->upload($this->extraction());
        $record = TesdaQualification::firstOrFail();
        $other = $this->provider('Other Person');
        $this->actingAs($other);
        $this->get("/provider/tesda-qualifications/{$record->id}/image")->assertNotFound();
        $this->post("/provider/tesda-qualifications/{$record->id}/retry")->assertNotFound();
        $this->post("/provider/tesda-qualifications/{$record->id}/submit")->assertNotFound();
        $this->delete("/provider/tesda-qualifications/{$record->id}")->assertNotFound();
        $this->assertDatabaseHas('tesda_qualifications', ['id' => $record->id]);
    }

    public function test_upload_requires_provider_consent_and_real_image_within_limit(): void
    {
        $customer = User::create(['name' => 'Customer', 'email' => 'customer@example.test', 'password' => 'test-password']);
        $this->actingAs($customer)->get('/provider/tesda-qualifications')->assertNotFound();
        $this->actingAs($this->provider());
        $this->post('/provider/tesda-qualifications', ['certificate' => UploadedFile::fake()->image('sample.png')])->assertSessionHasErrors('review_consent');
        $consent = $this->confirmation();
        $this->post('/provider/tesda-qualifications', ['certificate' => UploadedFile::fake()->image('unconfirmed.png')]
            + array_diff_key($consent, ['details_confirmed' => true]))->assertSessionHasErrors('details_confirmed');
        $this->assertSame([], Storage::disk('local')->allFiles());
        $this->post('/provider/tesda-qualifications', ['certificate' => UploadedFile::fake()->create('not-image.jpg', 2, 'text/plain')] + $consent)->assertSessionHasErrors('certificate');
        $this->post('/provider/tesda-qualifications', ['certificate' => UploadedFile::fake()->image('sample.png')->size(5121)] + $consent)->assertSessionHasErrors('certificate');
        $this->assertDatabaseCount('tesda_qualifications', 0);
    }

    public function test_untrusted_ocr_payload_cannot_add_metadata_or_invalid_fields(): void
    {
        $this->actingAs($this->provider());
        $this->post('/provider/tesda-qualifications', [
            'certificate' => UploadedFile::fake()->image('sample.png'),
            'ocr_details' => ['_source' => 'gemini', 'issue_date' => 'yesterday', 'holder_name' => 'https://example.test/'],
        ] + $this->confirmation())->assertSessionHasErrors(['ocr_details', 'ocr_details.issue_date', 'ocr_details.holder_name']);
        $this->assertDatabaseCount('tesda_qualifications', 0);
    }

    public function test_manual_only_and_disabled_ai_work_without_external_requests(): void
    {
        $this->actingAs($this->provider());
        Http::fake();
        $this->upload();
        $item = TesdaQualification::firstOrFail();
        $this->assertSame('not_requested', $item->processing_status);
        $this->assertSame(['qualification_review'], $item->latestConsent->purposes);
        $this->upload();
        $this->assertSame('not_requested', TesdaQualification::latest('id')->firstOrFail()->processing_status);
        $path = "/provider/tesda-qualifications/{$item->id}";
        $this->post("$path/privacy", ['action' => 'withdrawn'])->assertRedirect();
        $this->post("$path/privacy", ['action' => 'withdrawn'])->assertRedirect();
        $this->assertSame('withdrawn', $item->fresh()->processing_status);
        $this->assertCount(2, $item->consents);
        $this->post("$path/retry")->assertGone();
        $this->post("$path/privacy", ['action' => 'deletion_requested'])->assertRedirect();
        $this->assertSame('deletion_requested', $item->fresh()->latestConsent->action);
        Http::assertNothingSent();
    }

    public function test_confirmed_details_keep_the_original_ocr_output_and_drafts_are_private(): void
    {
        $provider = $this->provider();
        $reviewer = User::factory()->create();
        $reviewer->forceFill(['is_admin' => true])->save();
        $this->actingAs($provider);
        $this->upload($this->extraction(['holder_name' => 'Misread Name', 'certificate_number' => 'A8C123']));
        $draft = TesdaQualification::firstOrFail();
        // A pre-existing draft remains private and can still be confirmed under the current notice.
        $draft->forceFill(['awaiting_provider_confirmation' => true, 'provider_confirmed_at' => null, 'provider_confirmed_details' => null])->save();
        $draft->latestConsent->update(['notice_version' => 'tesda-privacy-v3']);
        $path = "/provider/tesda-qualifications/{$draft->id}/submit";
        $adminPath = "/admin/qualifications/{$draft->id}";
        $this->actingAs($reviewer)->get('/admin/qualifications')->assertInertia(fn (Assert $page) => $page->has('qualifications.data', 0)->etc());
        $this->get("/admin/qualifications?qualification={$draft->id}")->assertNotFound();
        $this->get("$adminPath/image")->assertNotFound();
        $this->post("$adminPath/qr", ['destination' => 'https://t2mis.tesda.gov.ph/record'])->assertNotFound();
        $this->post("$adminPath/review")->assertNotFound();

        $details = ['document_type' => 'NC', 'holder_name' => 'Alex Legal Example', 'certificate_number' => 'ABC123',
            'qualification_title' => 'Plumbing', 'nc_level' => 'II', 'issue_date' => '2024-01-01'];
        $confirmed = ['details' => $details, 'review_consent' => true, 'details_confirmed' => true,
            'notice_version' => TesdaCertificatePrivacy::VERSION];
        $this->actingAs($provider)->post($path, array_diff_key($confirmed, ['details_confirmed' => true]))
            ->assertSessionHasErrors('details_confirmed');
        $this->post($path, array_replace($confirmed, ['review_consent' => false]))->assertSessionHasErrors('review_consent');
        $this->post($path, $confirmed)->assertSessionHasNoErrors()->assertRedirect("/provider/tesda-qualifications?qualification={$draft->id}");
        $draft->refresh();
        $this->assertFalse($draft->awaiting_provider_confirmation);
        $this->assertNotNull($draft->provider_confirmed_at);
        $this->assertSame('Misread Name', $draft->extracted_details['holder_name']);
        $this->assertSame('A8C123', $draft->extracted_details['certificate_number']);
        $this->assertEquals($details, $draft->provider_confirmed_details);
        $this->assertSame(['qualification_review'], $draft->latestConsent->purposes);
        $this->assertSame('pending', $draft->verification_status);
        $this->post($path, $confirmed)->assertConflict();
        $this->actingAs($reviewer)->get("/admin/qualifications?qualification={$draft->id}")->assertInertia(fn (Assert $page) => $page
            ->where('selected.provider_name', $provider->name)->where('selected.transcription_source', 'local_ocr')
            ->where('selected.extracted_details.holder_name', 'Misread Name')
            ->where('selected.provider_confirmed_details.holder_name', 'Alex Legal Example')->etc());
    }

    public function test_two_manual_certificates_are_confirmed_on_separate_records_without_ai(): void
    {
        $this->actingAs($this->provider());
        Http::fake();
        $details = ['document_type' => 'COC', 'holder_name' => 'Alex Example', 'qualification_title' => 'Computer Systems Servicing',
            'coc_competency' => 'Set up computer networks'];
        foreach (['TEST-ONE', 'TEST-TWO'] as $certificateNumber) {
            $this->upload([], $details + ['certificate_number' => $certificateNumber]);
            $item = TesdaQualification::latest('id')->firstOrFail();
            $this->assertNull($item->extracted_details);
            $this->assertSame($certificateNumber, $item->provider_confirmed_details['certificate_number']);
        }
        $this->assertDatabaseCount('tesda_qualifications', 2);
        Http::assertNothingSent();
    }

    public function test_legacy_retry_never_sends_an_image_and_pending_draft_can_be_deleted(): void
    {
        $this->actingAs($this->provider());
        Http::fake();
        $this->upload();
        $record = TesdaQualification::firstOrFail();
        $this->post("/provider/tesda-qualifications/{$record->id}/retry")->assertGone();
        $path = $record->image_path;
        $this->delete("/provider/tesda-qualifications/{$record->id}")->assertRedirect();
        Storage::disk('local')->assertMissing($path);
        $this->assertDatabaseCount('tesda_qualifications', 0);
        Http::assertNothingSent();
    }

    public function test_v2_review_consent_and_historical_gemini_output_are_preserved(): void
    {
        $provider = $this->provider();
        $this->actingAs($provider);
        $this->upload();
        $item = TesdaQualification::firstOrFail();
        $oldNotice = ['version' => 'tesda-privacy-v2', 'sections' => ['Optional Google Gemini' => 'Prior notice']];
        $consent = $item->consents()->create([
            'action' => 'accepted', 'notice_version' => 'tesda-privacy-v2',
            'purposes' => ['qualification_review', 'ai_transcription'], 'notice' => $oldNotice,
        ]);
        $item->forceFill([
            'processing_status' => 'screening_complete', 'extracted_details' => $this->extraction(),
            'awaiting_provider_confirmation' => false,
        ])->save();
        $this->get('/provider/tesda-qualifications')->assertInertia(fn (Assert $page) => $page
            ->where('qualifications.0.transcription_source', 'gemini')
            ->where('qualifications.0.needs_updated_consent', false)
            ->where('qualifications.0.extracted_details.certificate_number', 'ABC123')->etc());
        $this->assertSame($oldNotice, $consent->fresh()->notice);
        $this->assertSame(['qualification_review', 'ai_transcription'], $consent->fresh()->purposes);
    }
}
