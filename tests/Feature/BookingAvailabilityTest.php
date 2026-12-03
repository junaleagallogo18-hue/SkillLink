<?php

namespace Tests\Feature;

use App\Models\Booking;
use App\Models\Location;
use App\Models\RepairerProfile;
use App\Models\Skill;
use App\Models\User;
use Carbon\CarbonImmutable;
use Database\Seeders\SkillsSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class BookingAvailabilityTest extends TestCase
{
    use RefreshDatabase;

    private const DATE = '2026-12-09';

    private User $customer;
    private User $provider;
    private RepairerProfile $profile;

    protected function setUp(): void
    {
        parent::setUp();

        $this->travelTo(CarbonImmutable::parse('2026-12-08 16:10:00', 'UTC')->setTimezone('Asia/Manila'));
        $this->seed(SkillsSeeder::class);
        $location = Location::create(['address' => 'Synthetic pin', 'latitude' => 8.95, 'longitude' => 125.54]);
        $details = ['date_of_birth' => '1990-01-01', 'gender' => 'Other', 'location_id' => $location->id];
        $this->customer = User::factory()->create($details);
        $this->provider = User::factory()->create($details);
        $this->profile = RepairerProfile::create([
            'user_id' => $this->provider->getKey(), 'business_name' => 'Availability Fixture',
            'location_id' => $location->id, 'service_areas' => ['butuan-city'],
        ]);
        $this->profile->skills()->attach(Skill::whereIn('name', ['Plumbing', 'Carpentry'])->pluck('id'));
    }

    private function schedule(bool $enabled): array
    {
        return array_map(fn ($day) => [
            'day_of_week' => $day, 'start_time' => '09:30', 'end_time' => '13:30',
            'is_active' => $enabled && $day === 3,
        ], range(0, 6));
    }

    private function picker(array $overrides = [])
    {
        return $this->postJson(route('bookings.slots', ['profile' => $this->profile->id], false), [
            'date' => self::DATE, 'service_type' => 'Plumbing', 'service_area' => 'butuan-city',
            'job_latitude' => 8.95, 'job_longitude' => 125.54, ...$overrides,
        ]);
    }

    private function requestAt(string $start, string $service = 'Plumbing')
    {
        return $this->actingAs($this->customer)->post('/bookings', [
            'repairer_profile_id' => $this->profile->id,
            'service_type' => $service, 'scheduled_at' => self::DATE.' '.$start,
            'service_area' => 'butuan-city', 'job_address' => 'Synthetic pin',
            'job_latitude' => 8.95, 'job_longitude' => 125.54,
        ]);
    }

    public function test_optional_setup_validates_the_whole_week_and_allows_pausing_in_schedule(): void
    {
        $this->actingAs($this->provider)->get('/onboarding/calendar')->assertOk();
        $this->get('/app')->assertOk();
        $this->actingAs($this->customer);
        $this->picker()->assertOk()
            ->assertJsonPath('schedule_configured', false)->assertJsonPath('slots', []);
        $this->requestAt('09:30')->assertSessionHasErrors('scheduled_at');
        $this->put('/repairer/availability', ['schedule' => $this->schedule(true)])->assertForbidden();

        $this->actingAs($this->provider)->put('/onboarding/availability', ['schedule' => $this->schedule(false)])
            ->assertSessionHasErrors('schedule');
        $this->put('/onboarding/availability', ['schedule' => $this->schedule(true)])
            ->assertRedirect(route('onboarding.calendar'));
        $this->assertDatabaseCount('repairer_availabilities', 7);

        $invalid = $this->schedule(true);
        $invalid[0]['day_of_week'] = 1;
        $invalid[2]['start_time'] = '25:00';
        $this->put('/repairer/availability', ['schedule' => $invalid])
            ->assertSessionHasErrors(['schedule.0.day_of_week', 'schedule.2.start_time']);
        $invalid = $this->schedule(true);
        $invalid[3]['end_time'] = '09:00';
        $this->put('/repairer/availability', ['schedule' => $invalid])->assertSessionHasErrors('schedule.3.end_time');
        $this->assertDatabaseHas('repairer_availabilities', ['day_of_week' => 3, 'is_active' => true]);

        $this->requestAt('09:30')->assertSessionHasNoErrors();
        $booking = Booking::firstOrFail();
        $this->actingAs($this->provider);
        $this->put('/repairer/availability', ['schedule' => $this->schedule(false)])->assertRedirect();
        $this->post("/bookings/{$booking->id}/approve")->assertSessionHasErrors('scheduled_at');
        $this->assertSame('pending', $booking->fresh()->status);
        $this->get('/app')->assertOk();
        $this->actingAs($this->customer);
        $this->picker()->assertJsonPath('schedule_configured', false);
    }

    public function test_picker_discovery_and_request_use_manila_working_boundaries_and_one_hour_duration(): void
    {
        $this->actingAs($this->provider)->put('/repairer/availability', ['schedule' => $this->schedule(true)])->assertRedirect();
        $this->actingAs($this->customer);
        $this->picker()->assertOk()
            ->assertJsonPath('slots', ['09:30', '10:30', '11:30', '12:30'])->assertJsonPath('duration_minutes', 60);
        $this->picker(['preferred_time' => '09:45'])->assertJsonPath('slots.1', '09:45');
        $this->picker(['date' => '2026-12-08'])->assertJsonPath('slots', []);
        foreach (['09:29', '12:31'] as $time) {
            $this->requestAt($time)->assertSessionHasErrors('scheduled_at');
        }
        foreach (['12:30' => 'available', '12:31' => 'unavailable'] as $time => $status) {
            $query = ['latitude' => 8.95, 'longitude' => 125.54, 'category' => 'plumbing', 'area' => 'butuan-city', 'scheduled_at' => self::DATE.' '.$time];
            $this->postJson('/provider-suggestions', $query)->assertOk()
                ->assertJsonPath('providers.0.suggestion.availability', $status)
                ->assertJsonPath('providers.0.suggestion.schedule_configured', true);
        }
        $this->requestAt('12:30')->assertSessionHasNoErrors();
        $booking = Booking::firstOrFail();
        $this->assertSame(self::DATE.' 13:30:00', $booking->end_time->toDateTimeString());
        $this->assertSame('Asia/Manila', $booking->end_time->timezoneName);

        $this->profile->availabilities()->where('day_of_week', 3)
            ->update(['start_time' => '09:30:15', 'end_time' => '13:30:30']);
        $this->picker(['preferred_time' => '09:30'])
            ->assertJsonPath('slots', ['09:31', '10:31', '11:31']);
        $this->requestAt('09:30')->assertSessionHasErrors('scheduled_at');
    }

    public function test_approval_serializes_overlapping_services_and_legacy_active_bookings_keep_holding_time(): void
    {
        $this->actingAs($this->provider)->put('/repairer/availability', ['schedule' => $this->schedule(true)])->assertRedirect();
        $this->requestAt('09:30')->assertSessionHasNoErrors();
        $first = Booking::firstOrFail();
        $this->requestAt('10:00', 'Carpentry')->assertSessionHasNoErrors();
        $second = Booking::latest('id')->firstOrFail();
        $this->actingAs($this->provider)->post("/bookings/{$first->id}/approve")->assertSessionHasNoErrors();
        $this->post("/bookings/{$second->id}/approve")->assertSessionHasErrors('scheduled_at');
        $this->assertSame('pending', $second->fresh()->status);
        $this->assertDatabaseCount('conversations', 1);

        foreach (['in_progress', 'completion_requested', 'completion_disputed', 'completed'] as $active) {
            $first->update(['status' => $active, 'end_time' => null]);
            $this->actingAs($this->customer);
            $this->picker(['preferred_time' => '10:00'])
                ->assertJsonPath('slots', ['10:30', '11:30', '12:30']);
            $this->requestAt('10:00', 'Carpentry')->assertSessionHasErrors('scheduled_at');
        }

        $this->requestAt('10:30', 'Carpentry')->assertSessionHasNoErrors();
        $adjacent = Booking::latest('id')->firstOrFail();
        $this->actingAs($this->provider)->post("/bookings/{$adjacent->id}/approve")->assertSessionHasNoErrors();
        $this->assertSame('confirmed', $adjacent->fresh()->status);
    }
}
