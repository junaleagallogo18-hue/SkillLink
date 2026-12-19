<?php

namespace App\Services\Ranking;

/**
 * Concrete Strategy 3: Nearest Distance First.
 *
 * Prioritizes shortest straight-line distance from the customer's job pin,
 * using slot availability and display name as tie-breakers.
 */
class NearestDistanceRankingStrategy implements ProviderRankingStrategyInterface
{
    public function key(): string
    {
        return 'nearest';
    }

    public function label(): string
    {
        return 'Nearest Distance First';
    }

    public function calculateScore(
        ?float $distanceKm,
        ?bool $available,
        ?float $averageRating,
        int $reviewCount,
        float $rangeKm
    ): float {
        if ($distanceKm === null || $rangeKm <= 0) {
            return 0.0;
        }

        return round(100 * max(0, 1 - $distanceKm / $rangeKm), 1);
    }

    public function compare(array $a, array $b): int
    {
        $distA = $a['suggestion']['distance_km'];
        $distB = $b['suggestion']['distance_km'];

        if (($distA === null) !== ($distB === null)) {
            return $distA === null ? 1 : -1;
        }
        if ($distA !== null && ($distDiff = $distA <=> $distB)) {
            return $distDiff;
        }

        $availA = $a['suggestion']['availability'] === 'available' ? 1 : 0;
        $availB = $b['suggestion']['availability'] === 'available' ? 1 : 0;
        if ($availDiff = $availB <=> $availA) {
            return $availDiff;
        }

        $name = strcasecmp($a['name'] ?? '', $b['name'] ?? '');

        return $name ?: ($a['repairer_profile']['id'] <=> $b['repairer_profile']['id']);
    }
}
