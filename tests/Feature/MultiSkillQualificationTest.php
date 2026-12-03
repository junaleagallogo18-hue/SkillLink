<?php

namespace Tests\Feature;

use App\Models\RepairerProfile;
use App\Models\Skill;
use App\Models\TesdaQualification;
use App\Models\User;
use App\Support\TesdaCertificatePrivacy;
use Database\Seeders\SkillsSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Inertia\Testing\AssertableInertia as Assert;
use Tests\TestCase;

class MultiSkillQualificationTest extends TestCase
{
    use RefreshDatabase;

    public function test_one_profile_can_skip_certificates_and_later_submit_independent_service_evidence(): void
    {
        $this->withoutMiddleware(\Illuminate\Routing\Middleware\ThrottleRequests::class);
        $this->seed(SkillsSeeder::class);
        Storage::fake('local');
        $provider = User::factory()->create();
        $customer = User::factory()->create();
        $admin = User::factory()->create();
        $admin->forceFill(['is_admin' => true])->save();
        $skills = Skill::whereIn('slug', ['driving', 'plumbing', 'carpentry', 'cleaning', 'cooking-food-preparation', 'computer-services'])->pluck('id');

        $this->actingAs($provider);
        $profileData = [
            'name' => 'Provider Example', 'gender' => 'Female', 'date_of_birth' => '1990-01-01',
            'location' => 'Local service pin', 'latitude' => 8.95, 'longitude' => 125.54,
            'is_repairer' => true, 'business_name' => 'One Business', 'skills' => $skills->all(), 'service_areas' => ['butuan-city'],
        ];
        $this->post('/onboarding/complete', $profileData)->assertRedirect(route('onboarding.availability'));
        $this->get('/onboarding/availability')->assertInertia(fn (Assert $page) => $page
            ->component('onboarding/ProviderSchedule')->where('step', 'availability')->has('schedule', 7));
        $this->get('/onboarding/calendar')->assertInertia(fn (Assert $page) => $page
            ->component('onboarding/ProviderSchedule')->where('step', 'calendar')->where('calendarStatus', 'not_connected'));
        $this->get('/onboarding/qualifications')->assertInertia(fn (Assert $page) => $page->component('onboarding/OnboardingQualifications'));
        $this->get('/app')->assertOk();
        $this->get('/provider/tesda-qualifications?setup=1')->assertInertia(fn (Assert $page) => $page->where('fromOnboarding', true));
        $profile = $provider->fresh()->repairerProfile;
        $customer->update(['gender' => 'Other', 'date_of_birth' => '1991-01-01', 'location_id' => $profile->location_id]);
        $this->assertCount(6, $profile->skills);
        $this->assertDatabaseCount('repairer_profiles', 1);
        $this->assertDatabaseCount('tesda_qualifications', 0);

        $current = now('Asia/Manila')->addYear()->toDateString();
        $expired = now('Asia/Manila')->subDay()->toDateString();
        $driving = $this->submit('Driving', 'NC', 'II', $current);
        $aquaculture = $this->submit('Aquaculture', 'NC', 'II', $current);
        $plumbing = $this->submit('Plumbing NC III', 'NC', 'III', $current);
        $carpentry = $this->submit('Carpentry', 'NC', 'II', $expired);
        $domestic = $this->submit('Domestic Work', 'NC', 'II', $current);
        $networks = $this->submit('Computer Systems Servicing', 'COC', 'Set-up Computer Networks', $current);
        $wrongUnit = $this->submit('Carpentry', 'COC', 'Set-up Computer Networks', $current);
        $this->get('/app')->assertOk();
        $this->post('/onboarding/complete', [...$profileData, 'is_repairer' => false]);
        $this->assertDatabaseCount('repairer_profiles', 1);
        $this->assertDatabaseCount('tesda_qualifications', 7);

        foreach ([
            [$driving, 'Driving', 'NC', 'II', $current], [$aquaculture, 'Aquaculture', 'NC', 'II', $current],
            [$carpentry, 'Carpentry', 'NC', 'II', $expired], [$domestic, 'Domestic Work', 'NC', 'II', $current],
            [$networks, 'Computer Systems Servicing', 'COC', 'Set up computer networks', $current],
            [$wrongUnit, 'Carpentry', 'COC', 'Set up computer networks', $current],
        ] as [$case, $title, $type, $scope, $date]) {
            $this->review($admin, $case, $title, $type, $scope, $date);
        }
        $this->assertSame('pending', $plumbing->fresh()->verification_status);
        $this->assertSame('registry_match', $aquaculture->fresh()->verification_status);
        $this->assertCount(1, $aquaculture->reviewHistory);
        $this->assertCount(1, $aquaculture->consents);

        $this->actingAs($customer);
        $this->browse('driving', 'reviewed')->assertJsonPath('providers.0.reviewed_qualifications', ['Driving NC II']);
        $this->browse('plumbing', 'pending')->assertJsonPath('providers.0.reviewed_qualifications', []);
        $this->browse('plumbing', 'reviewed')->assertJsonCount(0, 'providers');
        $this->browse('carpentry', 'none')->assertJsonPath('providers.0.qualification_status', 'none');
        $this->browse('cleaning', 'reviewed')->assertJsonPath('providers.0.reviewed_qualifications', ['Domestic Work NC II']);
        $this->browse('cooking-food-preparation', 'reviewed')->assertJsonPath('providers.0.reviewed_qualifications', ['Domestic Work NC II']);
        $this->browse('computer-services', 'reviewed')->assertJsonPath('providers.0.reviewed_qualifications.0', 'Computer Systems Servicing (COC) · Set up computer networks');
        $this->browse('driving', 'invalid')->assertUnprocessable();
        $score = $this->browse('plumbing', 'all')->json('providers.0.suggestion.score');

        $this->actingAs($provider)->get('/settings?section=provider-profile')->assertInertia(fn (Assert $page) => $page
            ->has('serviceQualifications', 6)->missing('providerProfile.tesdaQualifications')->etc());
        $this->post("/provider/tesda-qualifications/{$driving->id}/privacy", ['action' => 'withdrawn'])->assertRedirect();
        $this->actingAs($customer);
        $this->browse('driving', 'none')->assertJsonPath('providers.0.qualification_status', 'none');
        $this->browse('plumbing', 'all')->assertJsonPath('providers.0.suggestion.score', $score)
            ->assertDontSee('Aquaculture')->assertDontSee('secret-number')->assertDontSee('registry_reference');
        $this->review($admin, $plumbing, 'Plumbing', 'NC', 'III', $current);
        $this->actingAs($provider);
        $second = $this->submit('Plumbing', 'NC', 'II', $current);
        $this->review($admin, $second, 'Plumbing', 'NC', 'II', $current);
        $this->actingAs($customer)->browse('plumbing', 'reviewed')
            ->assertJsonPath('providers.0.reviewed_qualifications', ['Plumbing NC II', 'Plumbing NC III'])
            ->assertJsonPath('providers.0.suggestion.score', $score);
    }

    private function browse(string $service, string $filter)
    {
        $response = $this->postJson('/provider-suggestions', [
            'category' => $service, 'area' => 'butuan-city', 'qualification' => $filter,
            'latitude' => 8.95, 'longitude' => 125.54,
        ]);

        return $filter === 'invalid' ? $response : $response->assertOk();
    }

    private function submit(string $title, string $type, string $scope, string $expiry): TesdaQualification
    {
        $this->post('/provider/tesda-qualifications?setup=1', [
            'certificate' => UploadedFile::fake()->image('synthetic.png'),
            'notice_version' => TesdaCertificatePrivacy::VERSION, 'review_consent' => true, 'details_confirmed' => true,
            'details' => [
                'qualification_title' => $title, 'holder_name' => 'Provider Example', 'document_type' => $type,
                ($type === 'NC' ? 'nc_level' : 'coc_competency') => $scope,
                'expiry_date' => $expiry, 'certificate_number' => 'secret-number',
            ],
        ])->assertRedirect()->assertSessionHasNoErrors();

        return TesdaQualification::latest('id')->firstOrFail();
    }

    private function review(User $admin, TesdaQualification $case, string $title, string $type, string $scope, string $expiry): void
    {
        $path = "/admin/qualifications/{$case->id}";
        $proof = $this->actingAs($admin)->postJson("$path/qr", [
            'destination' => 'https://t2mis.tesda.gov.ph/Learner/Profile?id=synthetic',
            'source' => 'record_link', 'document_id' => $case->id,
        ])->assertOk()->assertJsonPath('status', 'detected')->json('proof');
        $this->post("$path/review", [
            'status' => 'registry_match', 'evidence_method' => 'record_link', 'qr_proof' => $proof,
            'document_id' => $case->id, 'registry_result' => 'match_found',
            'credential_title' => $title, 'credential_type' => $type, 'credential_scope' => $scope,
            'assessment' => 'competent', 'validity' => 'current', 'holder_and_issuance_confirmed' => true,
            'valid_until' => $expiry,
        ])->assertRedirect()->assertSessionHasNoErrors();
    }
}
