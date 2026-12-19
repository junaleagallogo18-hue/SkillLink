<?php

namespace App\Services\Ranking;

/**
 * Concrete Strategy 1: Balanced Proximity & Slot Availability.
 *
 * Formula: 60 * max(0, 1 - distance / range) + (40 if requested slot is available).
 */
class BalancedRankingStrategy implements ProviderRankingStrategyInterface
{
    public function key(): string
    {
        return 'balanced';
    }

    public function label(): string
    {
        return 'Balanced (Proximity & Slot Availability)';
    }

    public function calculateScore(
        ?float $distanceKm,
        ?bool $available,
        ?float $averageRating,
        int $reviewCount,
        float $rangeKm
    ): float {
        $distancePoints = $distanceKm === null || $rangeKm <= 0
            ? 0
            : 60 * max(0, 1 - $distanceKm / $rangeKm);

        return round($distancePoints + ($available ? 40 : 0), 1);
    }

    public function compare(array $a, array $b): int
    {
        $left = $a['suggestion']['distance_km'];
        $right = $b['suggestion']['distance_km'];

        if (($left === null) !== ($right === null)) {
            return $left === null ? 1 : -1;
        }
        if ($left !== null && ($points = $b['suggestion']['score'] <=> $a['suggestion']['score'])) {
            return $points;
        }
        if ($left !== null && ($distance = $left <=> $right)) {
            return $distance;
        }
        if ($left === null && ($availability = $b['suggestion']['score'] <=> $a['suggestion']['score'])) {
            return $availability;
        }

        $name = strcasecmp($a['name'] ?? '', $b['name'] ?? '');

        return $name ?: ($a['repairer_profile']['id'] <=> $b['repairer_profile']['id']);
    }
}
