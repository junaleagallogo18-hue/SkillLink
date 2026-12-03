<?php

return [
    'areas' => [
        'butuan-city' => 'Butuan City',
        'buenavista' => 'Buenavista, Agusan del Norte',
        'cabadbaran-city' => 'Cabadbaran City',
    ],
    // Straight-line distance at or above this range earns zero distance points.
    'distance_range_km' => 50,
    'reverse_geocoder' => env('JOB_REVERSE_GEOCODER_URL', 'https://nominatim.openstreetmap.org/reverse'),
];
