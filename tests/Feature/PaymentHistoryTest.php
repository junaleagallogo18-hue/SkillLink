<?php

namespace Tests\Feature;

use App\Models\Booking;
use App\Models\Location;
use App\Models\RepairerProfile;
use App\Models\Skill;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Inertia\Testing\AssertableInertia as Assert;
use Tests\TestCase;

class PaymentHistoryTest extends TestCase
{
    use RefreshDatabase;

    private const HISTORY = '/settings/payment-history';

    private function account(string $name): User
    {
        $location = Location::create(['address' => 'Test address', 'latitude' => 8.95, 'longitude' => 125.54]);

        return User::factory()->create([
            'name' => $name,
            'gender' => 'Other',
            'date_of_birth' => '1992-01-01',
            'location_id' => $location->id,
        ]);
    }

    private function booking(User $client, RepairerProfile $profile, array $attributes = []): Booking
    {
        return Booking::create($attributes + [
            'customer_id' => $client->user_id,
            'repairer_profile_id' => $profile->id,
            'service_type' => 'Plumbing',
            'scheduled_at' => now()->subDay(),
            'status' => 'completed',
            'client_accepted_at' => now()->subHour(),
        ]);
    }

    private function profile(User $provider, string $business): RepairerProfile
    {
        $profile = $provider->repairerProfile()->create(['business_name' => $business]);
        $skill = Skill::firstOrCreate(['slug' => 'plumbing'], [
            'name' => 'Plumbing', 'service_group' => 'Home & Construction', 'is_active' => true,
        ]);
        $profile->skills()->attach($skill->id);

        return $profile;
    }

    public function test_existing_workflow_moves_each_participants_record_through_actual_statuses(): void
    {
        $client = $this->account('Test customer');
        $provider = $this->account('Test provider');
        $profile = $this->profile($provider, 'Test Plumbing Co.');
        $booking = $this->booking($client, $profile);
        $detail = "/bookings/{$booking->id}";

        $this->actingAs($client)->get(self::HISTORY)
            ->assertInertia(fn (Assert $page) => $page->component('PaymentHistory')->has('records.data', 0));
        $this->post("$detail/payment-method", ['payment_method' => 'cash'])->assertRedirect();
        $this->get(self::HISTORY.'?status=method_selected')->assertInertia(fn (Assert $page) => $page
            ->where('records.data.0.status', 'method_selected')->where('records.data.0.reported_at', null));

        $this->post("$detail/report-payment")->assertRedirect();
        $this->actingAs($provider)->get(self::HISTORY.'?mode=provider&status=pending_confirmation')
            ->assertInertia(fn (Assert $page) => $page->has('records.data', 1)
                ->where('summary', ['confirmed' => 0, 'pending_confirmation' => 1, 'method_selected' => 0])
                ->where('records.data.0.status', 'pending_confirmation')
                ->where('records.data.0.counterpart', $client->name)
                ->where('records.data.0.reported_at', $booking->fresh()->client_payment_reported_at->toIso8601String())
                ->where('records.data.0.confirmed_at', null));

        $this->post("$detail/confirm-payment")->assertRedirect();
        $this->get(self::HISTORY.'?mode=provider&status=pending_confirmation')
            ->assertInertia(fn (Assert $page) => $page->has('records.data', 0)
                ->where('summary', ['confirmed' => 1, 'pending_confirmation' => 0, 'method_selected' => 0]));
        $booking->refresh();
        $response = $this->actingAs($client)->get(self::HISTORY.'?status=confirmed');
        $response->assertInertia(fn (Assert $page) => $page->has('records.data', 1)
            ->where('records.data.0', [
                'booking_id' => $booking->id,
                'service' => 'Plumbing',
                'counterpart' => 'Test Plumbing Co.',
                'method' => 'cash',
                'status' => 'confirmed',
                'work_accepted_at' => $booking->client_accepted_at->toIso8601String(),
                'reported_at' => $booking->client_payment_reported_at->toIso8601String(),
                'confirmed_at' => $booking->provider_payment_confirmed_at->toIso8601String(),
            ]));
        $this->assertStringContainsString('no-store', $response->headers->get('Cache-Control'));
    }

    public function test_dual_role_and_unrelated_accounts_only_see_records_in_their_own_role(): void
    {
        $dualRole = $this->account('Dual role');
        $client = $this->account('Other customer');
        $provider = $this->account('Other provider');
        $outsider = $this->account('Outsider');
        $ownProfile = $this->profile($dualRole, 'Own profile');
        $otherProfile = $this->profile($provider, 'Other profile');

        $paid = ['payment_method' => 'gcash_qr', 'client_payment_reported_at' => now()];
        $outgoing = $this->booking($dualRole, $otherProfile, $paid);
        $incoming = $this->booking($client, $ownProfile, $paid);
        $unrelated = $this->booking($client, $otherProfile, $paid);

        $this->get(self::HISTORY)->assertRedirect('/login');
        $this->actingAs($outsider)->get(self::HISTORY)->assertInertia(fn (Assert $page) => $page->has('records.data', 0));
        $this->get(self::HISTORY.'?mode=provider')->assertForbidden();
        $this->get("/bookings/{$unrelated->id}?from=payment-history")->assertForbidden();

        $this->actingAs($dualRole)->get(self::HISTORY.'?mode=client&customer_id='.$client->user_id)
            ->assertInertia(fn (Assert $page) => $page->has('records.data', 1)
                ->where('records.data.0.booking_id', $outgoing->id)->where('records.data.0.method', 'gcash_qr'));
        $this->get(self::HISTORY.'?mode=provider&repairer_profile_id='.$otherProfile->id)
            ->assertInertia(fn (Assert $page) => $page->has('records.data', 1)
                ->where('summary.pending_confirmation', 1)
                ->where('records.data.0.booking_id', $incoming->id));
        $this->get("/bookings/{$unrelated->id}?from=payment-history")->assertForbidden();
        $this->get(self::HISTORY.'?mode=admin')->assertNotFound();
        $this->get(self::HISTORY.'?status=paid')->assertNotFound();
    }

    public function test_history_paginates_newest_records_and_keeps_role_and_filter(): void
    {
        $client = $this->account('Customer');
        $provider = $this->account('Provider');
        $profile = $this->profile($provider, 'Test provider');
        $first = $this->booking($client, $profile, ['payment_method' => 'cash', 'client_accepted_at' => now()->subDay()]);
        for ($i = 0; $i < 20; $i++) {
            $newest = $this->booking($client, $profile, ['payment_method' => 'cash']);
        }

        $url = self::HISTORY.'?mode=provider&status=method_selected';
        $this->actingAs($provider)->get($url)->assertInertia(fn (Assert $page) => $page
            ->has('records.data', 20)->where('records.data.0.booking_id', $newest->id)
            ->where('summary.method_selected', 21)
            ->where('records.next_page_url', url($url.'&page=2')));
        $this->get($url.'&page=2')->assertInertia(fn (Assert $page) => $page
            ->has('records.data', 1)->where('records.data.0.booking_id', $first->id));
    }
}
