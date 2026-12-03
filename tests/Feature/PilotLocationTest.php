<?php

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Http;
use Tests\TestCase;

class PilotLocationTest extends TestCase
{
    use RefreshDatabase;

    public function test_pilot_location_is_resolved_from_the_pin_and_boundary_pins_are_rejected(): void
    {
        $this->actingAs(User::factory()->create([
            'gender' => 'Other', 'date_of_birth' => '1990-01-01',
            'location_id' => \App\Models\Location::create(['address' => 'Fixture'])->id,
        ]));

        foreach ([
            'butuan-city' => [8.95, 125.54],
            'buenavista' => [8.9767, 125.4089],
            'cabadbaran-city' => [9.12, 125.57],
        ] as $area => [$latitude, $longitude]) {
            $this->postJson('/job-location/resolve', compact('latitude', 'longitude'))
                ->assertOk()->assertJsonPath('area', $area)->assertJsonPath('address', null)
                ->assertHeader('Cache-Control', 'no-store, private');
        }

        $this->postJson('/job-location/resolve', ['latitude' => 9.2, 'longitude' => 125.62])
            ->assertUnprocessable()->assertJsonValidationErrors('service_area')
            ->assertSee('outside', false);
        $this->postJson('/job-location/resolve', ['latitude' => 125.54, 'longitude' => 8.95])
            ->assertUnprocessable()->assertJsonValidationErrors('latitude');
        $this->postJson('/job-location/resolve', [])
            ->assertUnprocessable()->assertJsonValidationErrors(['latitude', 'longitude']);

        $dataset = json_decode(file_get_contents(resource_path('geodata/pilot-boundaries.geojson')), true);
        $geometry = $dataset['features'][0]['geometry'];
        [$longitude, $latitude] = $geometry['type'] === 'Polygon'
            ? $geometry['coordinates'][0][0]
            : $geometry['coordinates'][0][0][0];
        $this->postJson('/job-location/resolve', compact('latitude', 'longitude'))
            ->assertUnprocessable()->assertJsonValidationErrors('service_area')
            ->assertSee('coverage boundary', false);
    }

    public function test_address_is_opt_in_and_geocoder_failure_keeps_the_resolved_area(): void
    {
        $this->actingAs(User::factory()->create([
            'gender' => 'Other', 'date_of_birth' => '1990-01-01',
            'location_id' => \App\Models\Location::create(['address' => 'Fixture'])->id,
        ]));
        Http::fake(['nominatim.openstreetmap.org/*' => Http::response([], 503)]);
        $pin = ['latitude' => 8.95, 'longitude' => 125.54];
        $this->postJson('/job-location/resolve', $pin)->assertOk();
        Http::assertNothingSent();

        $this->postJson('/job-location/resolve', [...$pin, 'suggest_address' => true])
            ->assertOk()->assertJsonPath('area', 'butuan-city')->assertJsonPath('address', null);
        Http::assertSentCount(1);
    }
}
