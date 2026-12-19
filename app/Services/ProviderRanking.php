<?php

namespace App\Services;

use App\Models\RepairerProfile;
use App\Models\Skill;
use App\Services\Ranking\BalancedRankingStrategy;
use App\Services\Ranking\NearestDistanceRankingStrategy;
use App\Services\Ranking\ProviderRankingStrategyInterface;
use App\Services\Ranking\TopRatedRankingStrategy;
use App\Support\ProviderListing;
use Carbon\CarbonImmutable;
use Illuminate\Support\Collection;
use InvalidArgumentException;

/**
 * Strategy Context for ranking service providers during appointment discovery.
 *
 * Delegates score calculation and candidate ordering to an interchangeable
 * ProviderRankingStrategyInterface implementation (default: BalancedRankingStrategy).
 * Certificate data is deliberately excluded across all ranking strategies.
 */
class ProviderRanking
{
    public const DEFAULT_STRATEGY = 'balanced';

    /**
     * @var array<string, ProviderRankingStrategyInterface>
     */
    private array $strategies = [];

    public function __construct(
        private BookingSlot $slots,
        private ServiceQualificationStatus $qualifications,
        private WeeklyAvailability $availability
    ) {
        $this->registerStrategy(new BalancedRankingStrategy());
        $this->registerStrategy(new TopRatedRankingStrategy());
        $this->registerStrategy(new NearestDistanceRankingStrategy());
    }

    public function registerStrategy(ProviderRankingStrategyInterface $strategy): void
    {
        $this->strategies[$strategy->key()] = $strategy;
    }

    /**
     * @return list<string>
     */
    public static function strategyKeys(): array
    {
        return ['balanced', 'top_rated', 'nearest'];
    }

    public function resolveStrategy(?string $strategyKey = null): ProviderRankingStrategyInterface
    {
        $key = $strategyKey ?: self::DEFAULT_STRATEGY;

        if (! isset($this->strategies[$key])) {
            throw new InvalidArgumentException("Unsupported provider ranking strategy [{$key}].");
        }

        return $this->strategies[$key];
    }

    public function rank(
        Skill $category,
        string $area,
        ?float $jobLat,
        ?float $jobLng,
        ?CarbonImmutable $requestedAt,
        int $viewerId,
        ?string $strategyKey = null
    ): Collection {
        $strategy = $this->resolveStrategy($strategyKey);
        $range = (float) config('pilot_areas.distance_range_km', 50);

        return RepairerProfile::query()
            ->where('user_id', '!=', $viewerId)
            ->whereJsonContains('service_areas', $area)
            ->whereHas('skills', fn ($query) => $query->where('skills.id', $category->id))
            ->with([...ProviderListing::RELATIONS, 'location:id,latitude,longitude'])
            ->withCount('reviews')
            ->withAvg('reviews', 'rating')
            ->with(ServiceQualificationStatus::relations())
            ->get()
            ->map(function (RepairerProfile $profile) use ($category, $jobLat, $jobLng, $requestedAt, $range, $strategy) {
                $qualification = $this->qualifications->forProfile($profile)[$category->slug] ?? $this->qualifications->empty();
                $providerLat = $profile->location?->latitude;
                $providerLng = $profile->location?->longitude;
                $distance = $jobLat !== null && $jobLng !== null && $providerLat !== null && $providerLng !== null
                    ? GeoDistance::between($jobLat, $jobLng, (float) $providerLat, (float) $providerLng)
                    : null;
                $available = $requestedAt === null ? null : $this->slots->error($profile->id, $requestedAt) === null;
                $averageRating = $profile->reviews_avg_rating === null ? null : round((float) $profile->reviews_avg_rating, 1);
                $reviewCount = (int) $profile->reviews_count;
                $score = $strategy->calculateScore($distance, $available, $averageRating, $reviewCount, $range);

                return [
                    ...ProviderListing::from($profile),
                    'review_summary' => [
                        'count' => $reviewCount,
                        'average' => $averageRating,
                    ],
                    'qualification_status' => $qualification['status'],
                    'qualification_reviewed' => $qualification['status'] === 'reviewed',
                    'reviewed_qualifications' => $qualification['titles'],
                    'suggestion' => [
                        'service' => $category->name,
                        'distance_km' => $distance === null ? null : round($distance, 1),
                        'availability' => $available === null ? 'not_checked' : ($available ? 'available' : 'unavailable'),
                        'schedule_configured' => $this->availability->configured($profile),
                        'score' => $score,
                    ],
                ];
            })
            ->sort(fn (array $a, array $b) => $strategy->compare($a, $b))
            ->values();
    }
}
