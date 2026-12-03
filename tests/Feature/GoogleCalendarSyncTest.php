<?php

namespace Tests\Feature;

use App\Http\Middleware\EnsureOnboardingComplete;
use App\Models\Booking;
use App\Models\RepairerAvailability;
use App\Models\RepairerProfile;
use App\Models\User;
use App\Services\BookingSlot;
use App\Services\GoogleCalendarSync;
use Carbon\CarbonImmutable;
use Google\Client as GoogleClient;
use GuzzleHttp\Client as HttpClient;
use GuzzleHttp\Exception\ConnectException;
use GuzzleHttp\Handler\MockHandler;
use GuzzleHttp\HandlerStack;
use GuzzleHttp\Middleware;
use GuzzleHttp\Psr7\Request;
use GuzzleHttp\Psr7\Response;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class GoogleCalendarSyncTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->withoutMiddleware(EnsureOnboardingComplete::class);
    }

    private function booking(): array
    {
        $client = User::create(['name' => 'Client', 'email' => 'client@example.test', 'password' => 'password']);
        $provider = User::create(['name' => 'Provider', 'email' => 'provider@example.test', 'password' => 'password']);
        $other = User::create(['name' => 'Other', 'email' => 'other@example.test', 'password' => 'password']);
        $profile = RepairerProfile::create(['user_id' => $provider->user_id, 'business_name' => 'Example']);
        $start = CarbonImmutable::now('Asia/Manila')->addDays(3)->setTime(10, 0);
        RepairerAvailability::create([
            'repairer_profile_id' => $profile->id,
            'day_of_week' => $start->dayOfWeek,
            'start_time' => '09:00',
            'end_time' => '17:00',
            'is_active' => true,
        ]);
        $booking = Booking::create([
            'customer_id' => $client->user_id,
            'repairer_profile_id' => $profile->id,
            'service_type' => 'Plumbing',
            'scheduled_at' => $start,
            'status' => 'pending',
        ]);

        return [$booking, $provider, $client, $other];
    }

    public function test_acceptance_without_calendar_consent_keeps_booking_and_explains_missing_sync(): void
    {
        [$booking, $provider] = $this->booking();
        $this->mock(GoogleCalendarSync::class)->shouldNotReceive('create');

        $this->actingAs($provider)->post("/bookings/{$booking->id}/approve")
            ->assertRedirect()->assertSessionHas('error');
        $this->assertSame('confirmed', $booking->fresh()->status);
        $this->assertNull($booking->fresh()->google_event_id);
    }

    public function test_calendar_failure_does_not_undo_acceptance_and_can_be_retried_once(): void
    {
        [$booking, $provider, $client, $other] = $this->booking();
        $provider->update(['google_refresh_token' => 'test-refresh']);
        $calendar = $this->mock(GoogleCalendarSync::class);
        $calendar->shouldReceive('create')->once()->andReturn(null);

        $this->actingAs($provider)->post("/bookings/{$booking->id}/approve")
            ->assertRedirect()->assertSessionHas('error');
        $this->assertSame('confirmed', $booking->fresh()->status);
        $this->assertNull($booking->fresh()->google_event_id);

        $exportKey = $booking->fresh()->google_calendar_export_key;
        $this->assertTrue(\Illuminate\Support\Str::isUuid($exportKey));
        $this->assertArrayNotHasKey('google_calendar_export_key', $booking->fresh()->toArray());

        $this->actingAs($client)->post("/bookings/{$booking->id}/sync-calendar")->assertForbidden();
        $this->actingAs($other)->post("/bookings/{$booking->id}/sync-calendar")->assertForbidden();

        $calendar->shouldReceive('create')->once()->withArgs(
            fn (Booking $retry) => $retry->google_calendar_export_key === $exportKey
        )->andReturn('test-event-id');
        $this->actingAs($provider)->post("/bookings/{$booking->id}/sync-calendar")
            ->assertRedirect()->assertSessionHas('message');
        $this->assertSame('test-event-id', $booking->fresh()->google_event_id);
        $this->post("/bookings/{$booking->id}/sync-calendar")->assertRedirect();
        $this->assertSame('test-event-id', $booking->fresh()->google_event_id);
    }

    public function test_calendar_retry_rejects_pending_booking(): void
    {
        [$booking, $provider] = $this->booking();
        $this->actingAs($provider)->post("/bookings/{$booking->id}/sync-calendar")
            ->assertSessionHasErrors('message');
    }

    public function test_retry_recovers_an_insert_that_google_processed_before_the_connection_dropped(): void
    {
        [$booking, $provider] = $this->booking();
        $provider->update(['google_refresh_token' => 'fixture-refresh']);
        $booking->forceFill(['google_calendar_export_key' => 'bf108a6b-dc84-4065-91ab-7143f48e2596'])->save();
        $expectedId = 'bf108a6bdc84406591ab7143f48e2596';
        $token = $this->googleResponse(200, ['access_token' => 'fixture', 'token_type' => 'Bearer', 'expires_in' => 3600]);
        $history = [];
        $this->stubGoogle([
            $token,
            new ConnectException('Synthetic connection loss', new Request('POST', 'https://www.googleapis.com')),
            $token,
            $this->googleResponse(409, ['error' => ['code' => 409, 'message' => 'Duplicate ID']]),
            $this->googleResponse(200, ['id' => $expectedId, 'status' => 'confirmed']),
        ], $history);

        $this->actingAs($provider)->post("/bookings/{$booking->id}/approve")->assertSessionHas('error');
        $this->assertSame('confirmed', $booking->fresh()->status);
        $this->assertNull($booking->fresh()->google_event_id);
        $this->post("/bookings/{$booking->id}/sync-calendar")->assertSessionHas('message');
        $this->assertSame($expectedId, $booking->fresh()->google_event_id);
        $this->post("/bookings/{$booking->id}/sync-calendar")->assertSessionHas('message');
        $this->assertCount(5, $history);

        foreach ([1, 3] as $index) {
            $request = $history[$index]['request'];
            $payload = json_decode((string) $request->getBody(), true);
            $this->assertSame($expectedId, $payload['id']);
            $this->assertSame('sendUpdates=all', $request->getUri()->getQuery());
            $this->assertSame('client@example.test', $payload['attendees'][0]['email']);
            $this->assertSame('Asia/Manila', $payload['start']['timeZone']);
            $this->assertStringEndsWith('T11:00:00', $payload['end']['dateTime']);
        }
        $this->assertSame('GET', $history[4]['request']->getMethod());
        $this->assertStringEndsWith('/'.$expectedId, $history[4]['request']->getUri()->getPath());
    }

    public function test_revoked_google_consent_marks_connection_for_reconnect_without_losing_booking(): void
    {
        [$booking, $provider] = $this->booking();
        $provider->update(['google_refresh_token' => 'fixture-refresh']);
        $history = [];
        $this->stubGoogle([$this->googleResponse(400, ['error' => 'invalid_grant'])], $history);

        $this->actingAs($provider)->post("/bookings/{$booking->id}/approve")
            ->assertSessionHas('error', fn ($message) => str_contains($message, 'Reconnect Calendar'));
        $this->assertSame('reconnect_required', $provider->fresh()->googleCalendarStatus());
        $this->assertSame('confirmed', $booking->fresh()->status);
        $this->assertNull($booking->fresh()->google_event_id);
        $this->post("/bookings/{$booking->id}/sync-calendar")->assertSessionHas('error');
        $this->assertCount(1, $history);
    }

    private function googleResponse(int $status, array $payload): Response
    {
        return new Response($status, ['Content-Type' => 'application/json'], json_encode($payload, JSON_THROW_ON_ERROR));
    }

    private function stubGoogle(array $responses, array &$history): void
    {
        $handler = HandlerStack::create(new MockHandler($responses));
        $handler->push(Middleware::history($history));
        $client = new GoogleClient(['client_id' => 'fixture-id', 'client_secret' => 'fixture-secret']);
        $client->setHttpClient(new HttpClient(['handler' => $handler]));
        $this->instance(GoogleCalendarSync::class, new class(new BookingSlot, $client) extends GoogleCalendarSync {
            public function __construct(BookingSlot $slots, private GoogleClient $fixture)
            {
                parent::__construct($slots);
            }

            protected function client(): GoogleClient
            {
                return $this->fixture;
            }
        });
    }
}
