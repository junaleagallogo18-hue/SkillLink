import React from 'react';

export function ProviderRankingStrategyFilter({ value = 'balanced', onChange }) {
    if (!onChange) return null;

    return (
        <label className="grid min-w-0 gap-1 text-sm font-semibold">
            Ranking strategy
            <select
                value={value}
                onChange={event => onChange(event.target.value)}
                className="min-w-0 rounded-lg border border-[#D0D9E5] bg-white px-3 py-2.5 text-[#172335]"
            >
                <option value="balanced">Balanced (Proximity &amp; Availability)</option>
                <option value="top_rated">Top Rated First</option>
                <option value="nearest">Nearest Distance First</option>
            </select>
        </label>
    );
}
