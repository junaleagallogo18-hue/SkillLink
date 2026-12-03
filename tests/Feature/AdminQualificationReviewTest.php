<?php

namespace Tests\Feature;

use App\Http\Middleware\EnsureOnboardingComplete;
use App\Models\RepairerProfile;
use App\Models\TesdaQualification;
use App\Models\TesdaQualificationReview;
use App\Models\User;
use App\Models\UserNotification;
use App\Support\TesdaCertificatePrivacy;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Facades\DB;
use Illuminate\Database\QueryException;
use Inertia\Testing\AssertableInertia as Assert;
use Tests\TestCase;

class AdminQualificationReviewTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->withoutMiddleware(EnsureOnboardingComplete::class);
        $this->withoutMiddleware(\Illuminate\Routing\Middleware\ThrottleRequests::class);
        Storage::fake('local');
    }

    private function submission(string $processing = 'screening_complete'): array
    {
        $provider = User::create(['name' => 'Provider', 'email' => 'provider@example.test', 'password' => 'password']);
        $other = User::create(['name' => 'Other', 'email' => 'other@example.test', 'password' => 'password']);
        $admin = User::create(['name' => 'Admin', 'email' => 'admin@example.test', 'password' => 'password']);
        $admin->forceFill(['is_admin' => true, 'email_verified_at' => now()])->save();
        $profile = RepairerProfile::create(['user_id' => $provider->user_id, 'business_name' => 'Example']);
        Storage::disk('local')->put('tesda-certificates/test.png', 'private-test-image');
        $qualification = TesdaQualification::create([
            'repairer_profile_id' => $profile->id,
            'image_path' => 'tesda-certificates/test.png',
            'image_mime' => 'image/png',
            'processing_status' => $processing,
            'verification_status' => 'pending',
            'extracted_details' => ['qualification_title' => 'Test title'],
        ]);

        return [$qualification, $provider, $other, $admin];
    }

    private function evidence(string $status, string $result, array $changes = []): array
    {
        return array_replace([
            'status' => $status,
            'note' => 'Manually checked the official registry page.',
            'registry_source' => '2017_onward',
            'registry_reference' => 'https://www.tesda.gov.ph/About/TESDA/31',
            'registry_checked_on' => now('Asia/Manila')->toDateString(),
            'registry_result' => $result,
            'credential_title' => 'Plumbing', 'credential_type' => 'NC', 'credential_scope' => 'II',
            'assessment' => 'competent', 'validity' => 'current', 'holder_and_issuance_confirmed' => true,
        ], $changes);
    }

    public function test_only_admin_can_list_view_private_image_and_record_review(): void
    {
        [$item, $provider, $other, $admin] = $this->submission();
        $path = "/admin/qualifications/{$item->id}";
        $this->get('/admin/qualifications')->assertRedirect('/admin/login');
        $this->actingAs($provider)->get('/admin/qualifications')->assertForbidden();
        $this->get("{$path}/image")->assertForbidden();
        $this->post("{$path}/review", $this->evidence('registry_match', 'match_found'))->assertForbidden();
        $this->actingAs($other)->get('/admin/qualifications')->assertForbidden();

        $this->actingAs($admin)->get('/admin/qualifications')->assertOk()->assertDontSee('tesda-certificates/test.png');
        Storage::disk('local')->assertExists($item->image_path);
        $image = $this->get("{$path}/image")->assertOk()->assertHeader('Content-Type', 'image/png');
        $this->assertStringContainsString('no-store', $image->headers->get('Cache-Control'));
        $this->post("{$path}/review", $this->evidence('registry_match', 'match_found', ['note' => 'Matched manually in registry.']))->assertRedirect();
        $this->assertDatabaseHas('tesda_qualifications', [
            'id' => $item->id, 'verification_status' => 'registry_match', 'reviewed_by' => $admin->user_id,
        ]);
        $this->assertNotNull($item->fresh()->reviewed_at);
        $this->assertSame('match_found', $item->fresh()->registry_result);
        $this->assertSame('2017_onward', $item->fresh()->registry_source);
        $this->assertSame('https://www.tesda.gov.ph/About/TESDA/31', $item->fresh()->registry_reference);
        $this->assertDatabaseHas('tesda_qualification_reviews', [
            'tesda_qualification_id' => $item->id, 'reviewer_id' => $admin->user_id,
            'outcome' => 'registry_match', 'registry_source' => '2017_onward',
            'registry_result' => 'match_found', 'review_note' => 'Matched manually in registry.',
        ]);
        $this->assertSame(1, TesdaQualificationReview::where('tesda_qualification_id', $item->id)->count());
        $this->actingAs($provider)->get('/provider/tesda-qualifications')->assertOk()->assertSee('Matched manually in registry.');
        $this->get('/provider/tesda-qualifications')->assertInertia(fn (Assert $page) => $page
            ->component('TesdaQualifications')->where('qualifications.0.registry_result', 'match_found')
            ->where('qualifications.0.registry_checked_on', now('Asia/Manila')->toDateString())
            ->missing('qualifications.0.registry_reference')->missing('qualifications.0.registry_source')
            ->missing('qualifications.0.reviewed_by')->missing('qualifications.0.image_path')->etc());
        $this->delete("/provider/tesda-qualifications/{$item->id}")->assertStatus(409);
        Storage::disk('local')->assertExists($item->image_path);
    }

    public function test_review_transitions_and_notes_are_validated(): void
    {
        [$item, , , $admin] = $this->submission();
        $url = "/admin/qualifications/{$item->id}/review";
        $this->actingAs($admin)->post($url, $this->evidence('officially_verified', 'match_found'))->assertSessionHasErrors('status');
        $this->post($url, $this->evidence('registry_match', 'match_found', ['note' => 'x']))->assertSessionHasErrors('note');
        $this->post($url, $this->evidence('registry_match', 'no_match'))->assertSessionHasErrors('registry_result');
        $this->post($url, $this->evidence('registry_match', 'match_found', ['registry_result' => null]))->assertSessionHasErrors('registry_result');
        $this->post($url, $this->evidence('registry_match', 'match_found', ['registry_reference' => 'https://example.com/registry']))->assertSessionHasErrors('registry_reference');
        $this->post($url, $this->evidence('registry_match', 'match_found', ['registry_reference' => 'https://www.tesda.gov.ph/']))->assertSessionHasErrors('registry_reference');
        $this->post($url, $this->evidence('registry_match', 'match_found', ['registry_checked_on' => now('Asia/Manila')->addDay()->toDateString()]))->assertSessionHasErrors('registry_checked_on');
        $this->post($url, $this->evidence('follow_up', 'expired', ['note' => 'Expiry needs follow-up.']))->assertRedirect();
        $this->assertSame('follow_up', $item->fresh()->verification_status);
        $this->post($url, $this->evidence('follow_up', 'expired', ['note' => 'Repeat follow-up.']))->assertSessionHasErrors('status');
        $this->post($url, $this->evidence('unconfirmed', 'no_match', ['note' => 'No match could be confirmed.']))->assertRedirect();
        $this->post($url, $this->evidence('registry_match', 'match_found', ['note' => 'Late match']))->assertSessionHasErrors('status');
        $this->assertSame('unconfirmed', $item->fresh()->verification_status);
        $history = TesdaQualificationReview::where('tesda_qualification_id', $item->id)->orderBy('id')->get();
        $this->assertCount(2, $history);
        $this->assertSame('follow_up', $history[0]->outcome);
        $this->assertSame('expired', $history[0]->registry_result);
        $this->assertSame('Expiry needs follow-up.', $history[0]->review_note);
        $this->assertSame('unconfirmed', $history[1]->outcome);
        $this->assertSame('No match could be confirmed.', $history[1]->review_note);
        $this->actingAs($admin)->get('/admin/qualifications')->assertInertia(fn (Assert $page) => $page
            ->component('AdminQualifications')->has('selected.review_history', 2)
            ->where('selected.review_history.0.outcome', 'unconfirmed')
            ->where('selected.review_history.1.outcome', 'follow_up')->etc());
        $this->actingAs($item->repairerProfile->user)->get('/provider/tesda-qualifications')
            ->assertDontSee('Expiry needs follow-up.')
            ->assertSee('No match could be confirmed.');
    }

    public function test_qr_evidence_requires_consent_and_is_bound_to_one_certificate(): void
    {
        [$first, $provider, $other, $admin] = $this->submission();
        $second = $provider->repairerProfile->tesdaQualifications()->create([
            'image_path' => $first->image_path, 'image_mime' => 'image/png', 'processing_status' => 'not_requested',
        ]);
        $destination = 'https://t2mis.tesda.gov.ph/Learner/Profile?id=synthetic-test-only';
        $scan = fn ($item) => "/admin/qualifications/{$item->id}/qr";
        $review = fn ($item) => "/admin/qualifications/{$item->id}/review";
        $this->actingAs($admin)->postJson($scan($first), compact('destination'))->assertForbidden();
        $this->assertDatabaseCount('tesda_qualification_consents', 0);
        $this->actingAs($provider);
        foreach ([$first, $second] as $item) {
            $this->post("/provider/tesda-qualifications/{$item->id}/consent", [
                'review_consent' => true, 'ai_consent' => false, 'notice_version' => TesdaCertificatePrivacy::VERSION,
            ])->assertRedirect('/provider/tesda-qualifications');
        }
        $this->actingAs($other)->postJson($scan($first), compact('destination'))->assertForbidden();
        $this->actingAs($admin);
        foreach ([
            'http://t2mis.tesda.gov.ph/Learner/Profile', 'https://t2mis.tesda.gov.ph.example.test/Learner',
            'https://t2mis.tesda.gov.ph/Learner?redirect=https%3A%2F%2Fexample.test',
            'https://t2mis.tesda.gov.ph@example.test/Learner', 'https://t2mis.tesda.gov.ph:444/Learner',
        ] as $unsupported) {
            $this->postJson($scan($first), ['destination' => $unsupported])->assertExactJson(['status' => 'unsupported']);
        }
        $response = $this->postJson($scan($first), compact('destination'))->assertOk()
            ->assertJsonPath('destination', $destination)->assertJsonPath('status', 'detected');
        $this->assertStringContainsString('no-store', $response->headers->get('Cache-Control'));
        $firstEvidence = $this->evidence('registry_match', 'match_found', [
            'evidence_method' => 'certificate_qr', 'qr_proof' => $response->json('proof'),
            'registry_reference' => null, 'registry_source' => null, 'note' => null,
            'credential_title' => 'Driving', 'holder_and_issuance_confirmed' => false,
        ]);
        $this->post($review($first), $firstEvidence)->assertSessionHasErrors('holder_and_issuance_confirmed');
        $firstEvidence['holder_and_issuance_confirmed'] = true;
        $this->post($review($second), $firstEvidence)->assertSessionHasErrors('qr_proof');
        $this->assertSame('pending', $first->fresh()->verification_status);
        $this->post($review($first), $firstEvidence)->assertSessionHasNoErrors();
        $this->assertSame('pending', $second->fresh()->verification_status);

        $firstEvidence['qr_proof'] = $this->postJson($scan($second), compact('destination'))->assertOk()->json('proof');
        $this->post($review($second), array_replace($firstEvidence, [
            'credential_type' => 'COC', 'credential_scope' => 'Service brake system', 'validity' => 'renewal_confirmed',
        ]))->assertSessionHasNoErrors();
        $evidence = $second->reviewHistory()->firstOrFail();
        $this->assertSame('COC', $evidence->qualification_evidence['credential_type']);
        $this->assertSame('t2mis.tesda.gov.ph', $evidence->qualification_evidence['source_host']);
        $this->assertNull($evidence->registry_reference);
        $this->actingAs($provider)->get('/provider/tesda-qualifications')->assertDontSee('synthetic-test-only');
        $this->post("/provider/tesda-qualifications/{$second->id}/privacy", ['action' => 'deletion_requested'])->assertRedirect();
        $this->actingAs($admin)->postJson($scan($second), compact('destination'))->assertForbidden();
        $this->get("/admin/qualifications/{$second->id}/image")->assertNotFound();
        $this->get('/admin/qualifications?privacy=deletion_requested')
            ->assertInertia(fn (Assert $page) => $page->has('qualifications.data', 1)
                ->where('qualifications.data.0.id', $second->id)->where('selected.consent_withdrawn', true)->etc());
        $this->get('/admin/reviews')->assertDontSee('synthetic-test-only');
        $this->assertSame('registry_match', $second->fresh()->verification_status);
    }

    public function test_failed_history_insert_rolls_back_current_review_fields(): void
    {
        [$item, , , $admin] = $this->submission();
        DB::statement("CREATE TRIGGER reject_review_history BEFORE INSERT ON tesda_qualification_reviews BEGIN SELECT RAISE(ABORT, 'test history failure'); END");
        $this->withoutExceptionHandling();
        try {
            $this->actingAs($admin)->post("/admin/qualifications/{$item->id}/review", $this->evidence('registry_match', 'match_found'));
            $this->fail('A failed history insert must fail the review transaction.');
        } catch (QueryException) {
            $this->assertSame('pending', $item->fresh()->verification_status);
            $this->assertNull($item->fresh()->reviewed_at);
            $this->assertNull($item->fresh()->registry_result);
            $this->assertDatabaseCount('tesda_qualification_reviews', 0);
        }
    }

    public function test_replacement_requires_consent_and_uses_the_original_case_for_reviews_and_notifications(): void
    {
        [$item, $provider, $other, $admin] = $this->submission();
        $providerPath = "/provider/tesda-qualifications/{$item->id}";
        $adminPath = "/admin/qualifications/{$item->id}";
        $consent = ['review_consent' => true, 'ai_consent' => false, 'notice_version' => TesdaCertificatePrivacy::VERSION];
        $destination = 'https://t2mis.tesda.gov.ph/Learner/Profile?id=synthetic-replacement';
        $this->actingAs($provider)->post("$providerPath/consent", $consent)->assertRedirect();
        $this->actingAs($admin)->post("$adminPath/review", $this->evidence('follow_up', 'needs_follow_up'))->assertSessionHasNoErrors();
        $beforeReplacement = $this->postJson("$adminPath/qr", compact('destination'))->assertOk()->json('proof');
        $notice = UserNotification::sole();
        $this->assertSame('qualification_follow_up', $notice->type);
        $this->assertNull($notice->booking_id);
        $this->actingAs($other)->post("/notifications/{$notice->id}/open")->assertForbidden();
        $this->post("$providerPath/clarification", ['explanation' => 'Another account cannot respond.'])->assertNotFound();
        $selected = "/provider/tesda-qualifications?qualification={$item->id}";
        $this->actingAs($provider)->post("/notifications/{$notice->id}/open")->assertRedirect($selected);
        $this->assertNotNull($notice->fresh()->read_at);

        $this->postJson("$providerPath/clarification", [
            'explanation' => 'The replacement shows the holder more clearly.',
            'certificate' => UploadedFile::fake()->image('replacement.png'),
        ])->assertUnprocessable()->assertJsonValidationErrors(['review_consent', 'details_confirmed']);
        $this->assertDatabaseCount('tesda_qualifications', 1);
        $this->post("$providerPath/clarification", [
            'explanation' => 'The replacement shows the holder more clearly.',
            'certificate' => UploadedFile::fake()->image('replacement.png'),
            'ocr_details' => ['document_type' => 'NC', 'holder_name' => 'Provlder', 'qualification_title' => 'Plumbing', 'nc_level' => 'II'],
            'details_confirmed' => true,
            'details' => ['document_type' => 'NC', 'holder_name' => 'Provider', 'qualification_title' => 'Plumbing', 'nc_level' => 'II'],
        ] + $consent)->assertRedirect($selected);
        $replacement = $item->fresh()->reviewDocument();
        $this->assertNotSame($item->id, $replacement->id);
        $this->assertSame('Provlder', $replacement->extracted_details['holder_name']);
        $this->assertSame('Provider', $replacement->provider_confirmed_details['holder_name']);
        $this->assertSame(['qualification_review'], $replacement->latestConsent->purposes);
        $this->assertSame('follow_up', $item->fresh()->verification_status);
        $this->post("$providerPath/clarification", ['explanation' => 'Repeated response'])->assertConflict();
        $this->get($selected)->assertInertia(fn (Assert $page) => $page->has('qualifications', 1)
            ->where('selectedQualification', $item->id)->where('qualifications.0.replacement_id', $replacement->id)->etc());

        $this->actingAs($admin)->get("$adminPath/image")->assertOk();
        $this->get("$adminPath/image?original=1")->assertOk();
        $values = $this->evidence('registry_match', 'match_found', [
            'document_id' => $replacement->id, 'evidence_method' => 'certificate_qr',
            'qr_proof' => $beforeReplacement, 'registry_source' => null, 'registry_reference' => null,
        ]);
        $this->post("$adminPath/review", $values)->assertSessionHasErrors('qr_proof');
        $values['qr_proof'] = $this->postJson("$adminPath/qr", compact('destination'))->assertOk()->json('proof');
        $this->post("$adminPath/review", $values)->assertSessionHasNoErrors();
        $this->assertSame($replacement->id, $item->reviewHistory()->firstOrFail()->qualification_evidence['document_id']);
        $this->assertSame(['qualification_follow_up', 'qualification_registry_match'], UserNotification::orderBy('id')->pluck('type')->all());
        $this->assertSame(2, $item->reviewHistory()->count());
        $this->actingAs($provider)->post("$providerPath/privacy", ['action' => 'withdrawn'])->assertRedirect();
        $this->assertTrue($replacement->fresh()->consentWithdrawn());
        $this->actingAs($admin)->get("$adminPath/image")->assertNotFound();
    }

    public function test_text_only_clarification_keeps_the_original_document(): void
    {
        [$item, $provider, , $admin] = $this->submission();
        $path = "/provider/tesda-qualifications/{$item->id}";
        $this->actingAs($admin)->post("/admin/qualifications/{$item->id}/review", $this->evidence('follow_up', 'needs_follow_up'));
        $this->actingAs($provider)->post("$path/clarification", ['explanation' => 'Follow-up detail.'])->assertConflict();
        $this->post("$path/consent", ['review_consent' => true, 'notice_version' => TesdaCertificatePrivacy::VERSION])->assertRedirect();
        $this->post("$path/clarification", ['explanation' => 'Follow-up detail.', 'certificate' => null])->assertRedirect();
        $this->assertSame($item->id, $item->fresh()->reviewDocument()->id);
        $this->assertDatabaseCount('tesda_qualifications', 1);
        $this->actingAs($admin)->post("/admin/qualifications/{$item->id}/review", $this->evidence('unconfirmed', 'no_match'))
            ->assertSessionHasNoErrors();
        $this->assertDatabaseHas('user_notifications', ['tesda_qualification_id' => $item->id, 'type' => 'qualification_unconfirmed']);
    }

    public function test_phone_scan_link_is_bound_to_the_submission_and_still_requires_human_comparison(): void
    {
        [$item, $provider, , $admin] = $this->submission();
        $this->actingAs($provider)->post("/provider/tesda-qualifications/{$item->id}/consent", [
            'review_consent' => true, 'notice_version' => TesdaCertificatePrivacy::VERSION,
        ])->assertRedirect();
        $item->forceFill(['provider_confirmed_at' => now()])->save();
        $path = "/admin/qualifications/{$item->id}";
        $this->actingAs($admin)->post("$path/review", $this->evidence('registry_match', 'match_found'))
            ->assertSessionHasErrors('evidence_method');
        $this->postJson("$path/qr", ['source' => 'record_link', 'destination' => 'https://www.tesda.gov.ph/About/TESDA/31'])
            ->assertOk()->assertJsonPath('status', 'unsupported');
        $destination = 'https://t2mis.tesda.gov.ph/Learner/Profile?id=private-fixture';
        $proof = $this->postJson("$path/qr", ['source' => 'record_link', 'destination' => $destination])
            ->assertOk()->assertJsonPath('source', 'record_link')->json('proof');
        $evidence = $this->evidence('registry_match', 'match_found', [
            'evidence_method' => 'record_link', 'qr_proof' => $proof, 'registry_source' => null, 'registry_reference' => null, 'note' => null,
        ]);
        $this->post("$path/review", array_replace($evidence, ['evidence_method' => 'certificate_qr']))->assertSessionHasErrors('qr_proof');
        $this->post("$path/review", array_replace($evidence, ['holder_and_issuance_confirmed' => false]))
            ->assertSessionHasErrors('holder_and_issuance_confirmed');
        $this->assertSame('pending', $item->fresh()->verification_status);
        $this->post("$path/review", $evidence)->assertRedirect()->assertSessionHasNoErrors();
        $review = $item->reviewHistory()->sole();
        $this->assertSame('record_link', $review->evidence_method);
        $this->assertNull($review->registry_reference);
        $this->assertSame('t2mis.tesda.gov.ph', $review->qualification_evidence['source_host']);
        $this->assertStringNotContainsString('private-fixture', $review->toJson());
    }

    public function test_history_has_no_public_write_routes_and_reviewed_qualification_cannot_be_deleted(): void
    {
        [$item, $provider, $other, $admin] = $this->submission();
        $this->actingAs($admin)->post("/admin/qualifications/{$item->id}/review", $this->evidence('registry_match', 'match_found'))->assertRedirect();
        $historyId = TesdaQualificationReview::firstOrFail()->id;
        foreach ([$provider, $other, $admin] as $user) {
            $this->actingAs($user)->post("/admin/qualifications/{$item->id}/history", [])->assertNotFound();
            $this->put("/admin/qualifications/{$item->id}/history/{$historyId}", [])->assertNotFound();
            $this->delete("/admin/qualifications/{$item->id}/history/{$historyId}")->assertNotFound();
        }
        $this->actingAs($provider)->delete("/provider/tesda-qualifications/{$item->id}")->assertStatus(409);
        $this->assertDatabaseCount('tesda_qualification_reviews', 1);
    }

    public function test_retired_certificate_retry_cannot_reset_manual_review(): void
    {
        [$item, $provider, , $admin] = $this->submission('processing_failed');
        $this->actingAs($admin)->post("/admin/qualifications/{$item->id}/review", $this->evidence('follow_up', 'needs_follow_up', ['note' => 'Image requires follow-up.']))->assertRedirect();
        $item->consents()->create([
            'action' => 'accepted', 'notice_version' => TesdaCertificatePrivacy::VERSION,
            'purposes' => ['qualification_review', 'ai_transcription'], 'notice' => TesdaCertificatePrivacy::notice(),
        ]);
        Http::fake();
        $this->actingAs($provider)->post("/provider/tesda-qualifications/{$item->id}/retry")->assertGone();
        Http::assertNothingSent();
        $this->assertSame('follow_up', $item->fresh()->verification_status);
    }

    public function test_processing_submission_cannot_be_reviewed(): void
    {
        [$item, , , $admin] = $this->submission('processing');
        $this->actingAs($admin)->post("/admin/qualifications/{$item->id}/review", $this->evidence('registry_match', 'match_found', ['note' => 'Matched manually.']))->assertSessionHasErrors('status');
        $this->assertSame('pending', $item->fresh()->verification_status);
    }

    public function test_admin_queue_paginates_all_submissions_and_rejects_non_admin_pages(): void
    {
        [$first, $provider, , $admin] = $this->submission();
        $profile = $first->repairerProfile;
        for ($index = 0; $index < 45; $index++) {
            $profile->tesdaQualifications()->create([
                'image_path' => 'tesda-certificates/test.png', 'image_mime' => 'image/png',
                'processing_status' => 'screening_complete',
            ]);
        }

        $this->actingAs($provider)->get('/admin/qualifications?page=2')->assertForbidden();
        $this->actingAs($admin)->get('/admin/qualifications')->assertInertia(fn (Assert $page) => $page
            ->component('AdminQualifications')->has('qualifications.data', 20)
            ->where('qualifications.total', 46)->where('qualifications.current_page', 1)
            ->where('qualifications.data.0.id', 46)->etc());
        $this->get('/admin/qualifications?page=3')->assertInertia(fn (Assert $page) => $page
            ->component('AdminQualifications')->has('qualifications.data', 6)
            ->where('qualifications.total', 46)->where('qualifications.current_page', 3)
            ->where('qualifications.data.0.id', 6)->where('qualifications.data.5.id', 1)->etc());
    }

    public function test_workspace_is_private_and_reviewers_cannot_decide_their_own_case(): void
    {
        [$item, $provider, $other, $admin] = $this->submission('needs_clarification');
        foreach (['/admin', '/admin/reviews', '/admin/account'] as $path) {
            $this->actingAs($other)->get($path)->assertForbidden();
            $response = $this->actingAs($admin)->get($path)->assertOk();
            $this->assertStringContainsString('no-store', $response->headers->get('Cache-Control'));
        }
        $this->get('/admin')->assertInertia(fn (Assert $page) => $page
            ->where('view', 'overview')->where('counts.total', 1)
            ->where('counts.pending', 1)->where('counts.clarification', 1)
            ->has('recent', 1)->etc());
        $provider->forceFill(['is_admin' => true, 'email_verified_at' => now()])->save();
        $this->actingAs($provider)->get('/admin/qualifications?qualification='.$item->id)
            ->assertInertia(fn (Assert $page) => $page->where('selected.own_submission', true)->etc());
        $this->post("/admin/qualifications/{$item->id}/review", $this->evidence('registry_match', 'match_found'))->assertForbidden();
        $this->postJson("/admin/qualifications/{$item->id}/qr", ['destination' => 'https://t2mis.tesda.gov.ph/Learner/Profile'])->assertForbidden();
        $this->assertDatabaseCount('tesda_qualification_reviews', 0);
        $provider->forceFill(['email_verified_at' => null])->save();
        $this->get('/admin')->assertForbidden();
    }

    public function test_workspace_filters_and_preserves_history_after_owner_removes_private_image(): void
    {
        [$item, $provider, $other, $admin] = $this->submission();
        $certificate = "/provider/tesda-qualifications/{$item->id}/image";
        $this->actingAs($provider)->delete($certificate)->assertStatus(409);
        $this->actingAs($admin)->get('/admin/qualifications?q=Test+title&review=pending')
            ->assertInertia(fn (Assert $page) => $page->has('qualifications.data', 1)
                ->where('selected.id', $item->id)->missing('qualifications.data.0.extracted_details')->etc());
        $this->get('/admin/qualifications?q=Provider&screening=processing_failed')
            ->assertInertia(fn (Assert $page) => $page->has('qualifications.data', 0)->etc());
        $this->post("/admin/qualifications/{$item->id}/review", $this->evidence('registry_match', 'match_found'))
            ->assertRedirect()->assertSessionHasNoErrors();
        $this->actingAs($other)->delete($certificate)->assertNotFound();
        $this->actingAs($provider)->delete($certificate)->assertRedirect();
        $this->delete($certificate)->assertRedirect();
        $this->get($certificate)->assertNotFound();
        Storage::disk('local')->assertMissing($item->image_path);
        $this->assertNotNull($item->fresh()->image_removed_at);
        $this->assertDatabaseCount('tesda_qualification_reviews', 1);
        $this->actingAs($admin)->get("/admin/qualifications/{$item->id}/image")->assertNotFound();
        $this->get('/admin/review-history?q=Provider&outcome=registry_match')
            ->assertRedirect('/admin/reviews?q=Provider&outcome=registry_match');
        $this->get('/admin/reviews?q=Provider&outcome=registry_match')
            ->assertInertia(fn (Assert $page) => $page->has('reviews.data', 1)
                ->where('reviews.data.0.qualification.id', $item->id)->where('reviews.data.0.reviewer_name', 'Admin')->etc());
    }
}
