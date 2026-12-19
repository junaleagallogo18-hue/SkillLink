<?php

namespace App\Services\Ranking;

/**
 * Strategy interface for interchangeable service provider ranking algorithms.
 */
interface ProviderRankingStrategyInterface
{
    /**
     * Unique machine identifier used by API requests and UI controls.
     */
    public function key(): string;

    /**
     * Human-readable name describing the ranking behavior.
     */
    public function label(): string;

    /**
     * Compute a numeric ranking score (0-100) for a candidate provider.
     */
    public function calculateScore(
        ?float $distanceKm,
        ?bool $available,
        ?float $averageRating,
        int $reviewCount,
        float $rangeKm
    ): float;

    /**
     * Compare two mapped provider entries for sorting (returns -1, 0, or 1).
     */
    public function compare(array $a, array $b): int;
}
