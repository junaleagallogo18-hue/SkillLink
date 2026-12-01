<?php

namespace App\Support;

use App\Models\RepairerProfile;

final class ProviderListing
{
    public const RELATIONS = ['user:user_id,name', 'skills', 'availabilities'];

    public static function from(RepairerProfile $profile): array
    {
        $displayName = $profile->business_name ?: $profile->user?->name;

        return [
            'user_id' => $profile->user_id,
            'name' => $displayName,
            'repairer_profile' => [
                'id' => $profile->id,
                'business_name' => $displayName ?: 'Service provider',
                'bio' => $profile->bio,
                'rating' => $profile->rating,
                'skills' => $profile->skills->map->only(['id', 'name', 'slug', 'service_group']),
                'availabilities' => $profile->availabilities->map->only(['day_of_week', 'start_time', 'end_time', 'is_active']),
                'service_areas' => $profile->service_areas ?? [],
            ],
        ];
    }
}
