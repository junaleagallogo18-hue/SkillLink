<?php

namespace App\Http\Controllers;

use App\Services\PilotAreaResolver;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Http;

class JobLocationController extends Controller
{
    public function resolve(Request $request, PilotAreaResolver $resolver): JsonResponse
    {
        $data = $request->validate([
            'latitude' => PilotAreaResolver::LATITUDE,
            'longitude' => PilotAreaResolver::LONGITUDE,
            'suggest_address' => ['sometimes', 'boolean'],
        ]);
        $area = $resolver->resolve((float) $data['latitude'], (float) $data['longitude']);
        $address = $request->boolean('suggest_address') ? $this->suggestAddress($data) : null;

        return response()->json([
            'area' => $area,
            'area_label' => config('pilot_areas.areas')[$area],
            'address' => $address,
        ])->header('Cache-Control', 'private, no-store');
    }

    private function suggestAddress(array $data): ?string
    {
        $latitude = round((float) $data['latitude'], 4);
        $longitude = round((float) $data['longitude'], 4);
        $key = 'skilllink:job-address:'.hash('sha256', "$latitude:$longitude");
        if (is_string($cached = Cache::get($key))) {
            return $cached;
        }
        if (! Cache::add('skilllink:job-address-lookup', true, 1)) {
            return null;
        }

        try {
            $response = Http::acceptJson()->connectTimeout(2)->timeout(4)
                ->withUserAgent('SkillLink ('.config('app.url').')')
                ->get(config('pilot_areas.reverse_geocoder'), [
                    'format' => 'jsonv2',
                    'zoom' => 16,
                    'lat' => $latitude,
                    'lon' => $longitude,
                ]);
            $address = $response->successful() ? $response->json('display_name') : null;

            if (is_string($address) && trim($address) !== '') {
                $address = mb_substr($address, 0, 255);
                Cache::put($key, $address, now()->addHours(24));

                return $address;
            }

            return null;
        } catch (\Illuminate\Http\Client\ConnectionException) {
            return null;
        }
    }
}
