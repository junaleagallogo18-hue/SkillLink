<?php

namespace App\Http\Controllers;

use App\Models\Skill;
use App\Services\BookingSlot;
use App\Services\ProviderRanking;
use App\Services\PilotAreaResolver;
use App\Services\ServiceQualificationStatus;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

class ProviderSuggestionController extends Controller
{
    public function index(Request $request, ProviderRanking $ranking, BookingSlot $slots, PilotAreaResolver $resolver): JsonResponse
    {
        $data = $request->validate([
            'category' => ['required', 'string', Rule::exists('skills', 'slug')->where('is_active', true)],
            'area' => ['nullable', Rule::in(array_keys(config('pilot_areas.areas')))],
            'latitude' => PilotAreaResolver::LATITUDE,
            'longitude' => PilotAreaResolver::LONGITUDE,
            'scheduled_at' => ['nullable', 'date_format:Y-m-d H:i'],
            'qualification' => ['nullable', Rule::in(['all', ...ServiceQualificationStatus::STATUSES])],
            'strategy' => ['nullable', Rule::in(ProviderRanking::strategyKeys())],
        ]);
        $requestedAt = isset($data['scheduled_at']) ? $slots->fromInput($data['scheduled_at']) : null;
        if ($requestedAt?->isPast()) {
            throw ValidationException::withMessages(['scheduled_at' => 'Choose a future date and time.']);
        }
        $category = Skill::catalog()->where('slug', $data['category'])->firstOrFail();
        $area = $resolver->resolve((float) $data['latitude'], (float) $data['longitude'], $data['area'] ?? null);
        $strategy = $data['strategy'] ?? ProviderRanking::DEFAULT_STRATEGY;

        $providers = $ranking->rank(
            $category, $area, (float) $data['latitude'], (float) $data['longitude'], $requestedAt, $request->user()->user_id, $strategy
        );
        $qualification = $data['qualification'] ?? 'all';

        return response()->json([
            'providers' => $qualification === 'all' ? $providers : $providers->where('qualification_status', $qualification)->values(),
            'distance_range_km' => config('pilot_areas.distance_range_km'),
            'strategy' => $strategy,
        ])->header('Cache-Control', 'private, no-store');
    }
}
