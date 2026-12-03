<?php

namespace App\Services;

use Illuminate\Validation\ValidationException;

class PilotAreaResolver
{
    public const LATITUDE = ['required', 'numeric', 'between:-90,90'];

    public const LONGITUDE = ['required', 'numeric', 'between:-180,180'];

    private const BOUNDARY_TOLERANCE_DEGREES = 0.0005;

    private ?array $features = null;

    public function resolve(float $latitude, float $longitude, ?string $expected = null): string
    {
        $this->features ??= json_decode(file_get_contents(resource_path('geodata/pilot-boundaries.geojson')), true, flags: JSON_THROW_ON_ERROR)['features'];
        $matches = [];
        $nearBoundary = false;
        foreach ($this->features as $feature) {
            $geometry = $feature['geometry'];
            $polygons = $geometry['type'] === 'Polygon' ? [$geometry['coordinates']] : $geometry['coordinates'];
            foreach ($polygons as $rings) {
                $inside = false;
                foreach ($rings as $ring) {
                    [$insideRing, $nearRing] = $this->ring($ring, $longitude, $latitude);
                    $inside = $inside !== $insideRing;
                    $nearBoundary = $nearBoundary || $nearRing;
                }
                if ($inside) {
                    $matches[$feature['properties']['area']] = true;
                }
            }
        }

        if ($nearBoundary || count($matches) > 1) {
            throw ValidationException::withMessages(['service_area' => 'This pin is near an uncertain coverage boundary. Move it to the exact work location farther inside a pilot area.']);
        }
        $area = array_key_first($matches);
        if ($area === null) {
            throw ValidationException::withMessages(['service_area' => 'This pin is outside SkillLink’s pilot service areas. Choose a job location in Butuan City, Buenavista, or Cabadbaran City.']);
        }
        if ($expected !== null && $expected !== $area) {
            throw ValidationException::withMessages(['service_area' => 'The pin and service area do not match. Confirm the job location again.']);
        }

        return $area;
    }

    private function ring(array $ring, float $x, float $y): array
    {
        $inside = false;
        $near = false;
        $previous = $ring[array_key_last($ring)];
        foreach ($ring as [$x2, $y2]) {
            [$x1, $y1] = $previous;
            $previous = [$x2, $y2];
            if (($y1 > $y) !== ($y2 > $y) && $x < $x1 + ($x2 - $x1) * ($y - $y1) / ($y2 - $y1)) {
                $inside = ! $inside;
            }
            $dx = $x2 - $x1;
            $dy = $y2 - $y1;
            $lengthSquared = $dx * $dx + $dy * $dy;
            $position = $lengthSquared === 0.0 ? 0.0 : max(0, min(1, (($x - $x1) * $dx + ($y - $y1) * $dy) / $lengthSquared));
            $near = $near || hypot($x - ($x1 + $position * $dx), $y - ($y1 + $position * $dy)) <= self::BOUNDARY_TOLERANCE_DEGREES;
        }

        return [$inside, $near];
    }
}
