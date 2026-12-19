<?php

namespace App\Services\Ranking;

/**
 * Concrete Strategy 2: Top Rated Providers First.
 *
 * Prioritizes verified customer review averages and review count, with
 * slot availability and geographic proximity as secondary tie-breakers.
 */
class TopRatedRankingStrategy implements ProviderRankingStrategyInterface
{
    public function key(): string
    {
        return 'top_rated';
    }

    public function label(): string
    {
        return 'Top Rated First';
    }

    public function calculateScore(
        ?float $distanceKm,
        ?bool $available,
        ?float $averageRating,
        int $reviewCount,
        float $rangeKm
    ): float {
        $ratingPoints = $averageRating === null ? 0 : ($averageRating / 5.0) * 70;
        $volumePoints = min(15, $reviewCount * 3);
        $availabilityPoints = $available ? 15 : 0;

        return round($ratingPoints + $volumePoints + $availabilityPoints, 1);
    }

    public function compare(array $a, array $b): int
    {
        $ratingA = $a['review_summary']['average'];
        $ratingB = $b['review_summary']['average'];

        if (($ratingA === null) !== ($ratingB === null)) {
            return $ratingA === null ? 1 : -1;
        }
        if ($ratingA !== null && ($ratingDiff = $ratingB <=> $ratingA)) {
            return $ratingDiff;
        }
        if ($countDiff = ($b['review_summary']['count'] ?? 0) <=> ($a['review_summary']['count'] ?? 0)) {
            return $countDiff;
        }
        if ($scoreDiff = $b['suggestion']['score'] <=> $a['suggestion']['score']) {
            return $scoreDiff;
        }

        $distA = $a['suggestion']['distance_km'];
        $distB = $b['suggestion']['distance_km'];
        if (($distA === null) !== ($distB === null)) {
            return $distA === null ? 1 : -1;
        }
        if ($distA !== null && ($distDiff = $distA <=> $distB)) {
            return $distDiff;
        }

        $name = strcasecmp($a['name'] ?? '', $b['name'] ?? '');

        return $name ?: ($a['repairer_profile']['id'] <=> $b['repairer_profile']['id']);
    }
}
