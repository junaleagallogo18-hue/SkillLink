<?php

namespace Tests\Feature;

use App\Http\Middleware\EnsureOnboardingComplete;
use App\Models\Booking;
use App\Models\Location;
use App\Models\RepairerAvailability;
use App\Models\RepairerProfile;
use App\Models\Review;
use App\Models\Skill;
use App\Models\User;
use App\Services\ProviderRanking;
use App\Services\Ranking\BalancedRankingStrategy;
use App\Services\Ranking\NearestDistanceRankingStrategy;
use App\Services\Ranking\TopRatedRankingStrategy;
use Carbon\CarbonImmutable;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class ProviderRankingStrategyTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->withoutMiddleware(EnsureOnboardingComplete::class);
    }

    public function test_context_resolves_registered_ranking_strategies(): void
    {
        $ranking = app(ProviderRanking::class);

        $this->assertInstanceOf(BalancedRankingStrategy::class, $ranking->resolveStrategy());
        $this->assertInstanceOf(BalancedRankingStrategy::class, $ranking->resolveStrategy('balanced'));
        $this->assertInstanceOf(TopRatedRankingStrategy::class, $ranking->resolveStrategy('top_rated'));
        $this->assertInstanceOf(NearestDistanceRankingStrategy::class, $ranking->resolveStrategy('nearest'));
    }

    public function test_switching_strategy_changes_provider_ranking_order(): void
    {
        $client = User::factory()->create();
        $plumbing = Skill::create([
            'name' => 'Plumbing',
            'slug' => 'plumbing',
            'service_group' => 'Home & Construction',
            'is_active' => true,
        ]);

        // Provider A: Nearest (0.2 km), unavailable at requested time, no reviews
        $nearestUnavailable = $this->createProvider('Nearest Express Plumbing', $plumbing, [8.951, 125.541]);

        // Provider B: Medium distance (~3.5 km), available at requested time, 3.0 rating
        $balancedAvailable = $this->createProvider('Balanced Ready Plumbing', $plumbing, [8.975, 125.560]);

        // Provider C: Farther (~12 km), unavailable at requested time, 5.0 rating (2 reviews)
        $topRatedFar = $this->createProvider('Master Five-Star Plumbing', $plumbing, [9.045, 125.595]);

        $requestedAt = CarbonImmutable::now('Asia/Manila')->addDays(3)->setTime(10, 0);

        RepairerAvailability::create([
            'repairer_profile_id' => $balancedAvailable->id,
            'day_of_week' => $requestedAt->dayOfWeek,
            'start_time' => '08:00:00',
            'end_time' => '17:00:00',
            'is_active' => true,
        ]);

        $this->seedReview($client, $balancedAvailable, 3);
        $this->seedReview($client, $topRatedFar, 5);
        $this->seedReview(User::factory()->create(), $topRatedFar, 5);

        $baseQuery = [
            'category' => 'plumbing',
            'area' => 'butuan-city',
            'latitude' => 8.950,
            'longitude' => 125.540,
            'scheduled_at' => $requestedAt->format('Y-m-d H:i'),
        ];

        // 1. Balanced strategy (default): Balanced Ready wins due to +40 availability bonus + good proximity
        $balancedResponse = $this->actingAs($client)
            ->postJson('/provider-suggestions', [...$baseQuery, 'strategy' => 'balanced'])
            ->assertOk()
            ->assertJsonPath('strategy', 'balanced');

        $this->assertSame(
            $balancedAvailable->id,
            $balancedResponse->json('providers.0.repairer_profile.id')
        );

        // 2. Top Rated strategy: Master Five-Star wins due to 5.0 rating across 2 reviews
        $topRatedResponse = $this->actingAs($client)
            ->postJson('/provider-suggestions', [...$baseQuery, 'strategy' => 'top_rated'])
            ->assertOk()
            ->assertJsonPath('strategy', 'top_rated');

        $this->assertSame(
            $topRatedFar->id,
            $topRatedResponse->json('providers.0.repairer_profile.id')
        );

        // 3. Nearest Distance strategy: Nearest Express wins due to shortest distance
        $nearestResponse = $this->actingAs($client)
            ->postJson('/provider-suggestions', [...$baseQuery, 'strategy' => 'nearest'])
            ->assertOk()
            ->assertJsonPath('strategy', 'nearest');

        $this->assertSame(
            $nearestUnavailable->id,
            $nearestResponse->json('providers.0.repairer_profile.id')
        );

        // 4. Invalid strategy key is rejected cleanly by validation
        $this->actingAs($client)
            ->postJson('/provider-suggestions', [...$baseQuery, 'strategy' => 'unknown_strategy'])
            ->assertUnprocessable()
            ->assertJsonValidationErrors('strategy');
    }

    private function createProvider(string $name, Skill $skill, array $pin): RepairerProfile
    {
        $user = User::factory()->create(['name' => $name]);
        $location = Location::create([
            'address' => "{$name} location",
            'latitude' => $pin[0],
            'longitude' => $pin[1],
        ]);
        $profile = RepairerProfile::create([
            'user_id' => $user->user_id,
            'business_name' => $name,
            'location_id' => $location->id,
            'service_areas' => ['butuan-city'],
        ]);
        $profile->skills()->attach($skill->id);

        return $profile;
    }

    private function seedReview(User $reviewer, RepairerProfile $profile, int $rating): void
    {
        $booking = Booking::create([
            'customer_id' => $reviewer->user_id,
            'repairer_profile_id' => $profile->id,
            'service_type' => 'Plumbing',
            'scheduled_at' => now()->subDays(2),
            'status' => 'completed',
            'client_accepted_at' => now()->subDay(),
        ]);

        Review::create([
            'booking_id' => $booking->id,
            'customer_id' => $reviewer->user_id,
            'repairer_id' => $profile->user_id,
            'rating' => $rating,
            'comment' => 'Verified service review',
        ]);
    }
}
