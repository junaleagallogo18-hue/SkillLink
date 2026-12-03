<?php

namespace App\Services;

use App\Models\Booking;
use App\Models\User;
use Google\Client as GoogleClient;
use Google\Service\Calendar as GoogleCalendar;
use Google\Service\Calendar\Event;
use Google\Service\Exception as GoogleServiceException;
use GuzzleHttp\Client as HttpClient;
use GuzzleHttp\Exception\ClientException;
use Illuminate\Support\Facades\Log;

class GoogleCalendarSync
{
    public function __construct(private BookingSlot $slots) {}

    public function create(Booking $booking, User $provider, ?User $customer): ?string
    {
        if (! $provider->hasGoogleCalendarConnection() || ! $customer?->email) {
            return null;
        }

        try {
            $client = $this->client();
            try {
                $token = $client->fetchAccessTokenWithRefreshToken($provider->google_refresh_token);
            } catch (ClientException $exception) {
                // The SDK may throw for OAuth error responses before returning the OAuth payload.
                $response = $exception->getResponse();
                if ($response->getStatusCode() !== 400) {
                    throw $exception;
                }
                $token = json_decode((string) $response->getBody(), true);
            }
            if (empty($token['access_token']) || isset($token['error'])) {
                if (($token['error'] ?? null) === 'invalid_grant') {
                    $this->markReconnectRequired($provider);
                }
                Log::warning('Google Calendar token refresh failed', ['booking_id' => $booking->id]);
                return null;
            }
            $client->setAccessToken($token);

            $start = $booking->scheduled_at->timezone('Asia/Manila');
            $end = $this->slots->bookingEnd($booking)->timezone('Asia/Manila');
            $eventId = str_replace('-', '', $booking->google_calendar_export_key);
            $event = new Event([
                'id' => $eventId,
                'summary' => 'Repair Job: '.$booking->service_type,
                'location' => $booking->location_snapshot ?: 'Service address unavailable',
                'description' => "Customer: {$customer->name}\nProblem: {$booking->problem_description}",
                'start' => ['dateTime' => $start->format('Y-m-d\TH:i:s'), 'timeZone' => 'Asia/Manila'],
                'end' => ['dateTime' => $end->format('Y-m-d\TH:i:s'), 'timeZone' => 'Asia/Manila'],
                'attendees' => [['email' => $customer->email]],
                'reminders' => [
                    'useDefault' => false,
                    'overrides' => [
                        ['method' => 'email', 'minutes' => 1440],
                        ['method' => 'popup', 'minutes' => 30],
                    ],
                ],
            ]);

            $events = (new GoogleCalendar($client))->events;
            try {
                return $events->insert('primary', $event, ['sendUpdates' => 'all'])->id;
            } catch (GoogleServiceException $exception) {
                if ($exception->getCode() !== 409) {
                    throw $exception;
                }
                $existing = $events->get('primary', $eventId);

                return $existing->status === 'cancelled' ? null : $existing->id;
            }
        } catch (\Throwable $e) {
            if ($e instanceof GoogleServiceException && ($e->getCode() === 401
                || in_array('insufficientPermissions', array_column($e->getErrors() ?? [], 'reason'), true))) {
                $this->markReconnectRequired($provider);
            }
            // Google exceptions can contain response bodies or URLs. Never log their messages.
            Log::warning('Google Calendar sync failed', [
                'booking_id' => $booking->id,
                'exception' => $e::class,
            ]);
            return null;
        }
    }

    protected function client(): GoogleClient
    {
        $client = new GoogleClient();
        $client->setClientId(config('services.google.client_id'));
        $client->setClientSecret(config('services.google.client_secret'));
        $client->setHttpClient(new HttpClient(['timeout' => 10, 'connect_timeout' => 3]));

        return $client;
    }

    private function markReconnectRequired(User $provider): void
    {
        User::whereKey($provider->getKey())->where('google_refresh_token', $provider->getRawOriginal('google_refresh_token'))
            ->update(['google_calendar_reconnect_required' => true]);
        $provider->refresh();
    }
}
