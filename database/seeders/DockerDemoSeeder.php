<?php

namespace Database\Seeders;

use App\Models\Booking;
use App\Models\Location;
use App\Models\RepairerAvailability;
use App\Models\RepairerProfile;
use App\Models\Review;
use App\Models\Skill;
use App\Models\User;
use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\Hash;

class DockerDemoSeeder extends Seeder
{
    public function run(): void
    {
        $this->call([
            SkillsSeeder::class,
        ]);

        $plumbing = Skill::where('slug', 'plumbing')->first();
        $electrical = Skill::where('slug', 'electrical')->first();
        if (! $plumbing) {
            return;
        }

        // 1. Primary Demo Customer Account (Butuan City Centro)
        $clientLocation = Location::firstOrCreate(
            ['address' => 'J.C. Aquino Avenue, Butuan City'],
            ['latitude' => 8.9515, 'longitude' => 125.5430]
        );

        $client = User::updateOrCreate(
            ['email' => 'client@skilllink.test'],
            [
                'name' => 'Juan Dela Cruz',
                'password' => Hash::make('password'),
                'gender' => 'Male',
                'date_of_birth' => '2002-04-15',
                'location_id' => $clientLocation->id,
            ]
        );
        if (! $client->email_verified_at) {
            $client->forceFill(['email_verified_at' => now()])->save();
        }

        $secondReviewer = User::updateOrCreate(
            ['email' => 'reviewer@skilllink.test'],
            [
                'name' => 'Maria Santos',
                'password' => Hash::make('password'),
                'gender' => 'Female',
                'date_of_birth' => '2001-09-20',
                'location_id' => $clientLocation->id,
            ]
        );
        if (! $secondReviewer->email_verified_at) {
            $secondReviewer->forceFill(['email_verified_at' => now()])->save();
        }

        // 2. Provider A: Nearest to Centro (~0.1 km), limited schedule (wins Nearest Distance Strategy)
        $nearestProfile = $this->upsertProvider(
            email: 'nearest@skilllink.test',
            personName: 'Ramon Navarro',
            businessName: 'Agusan QuickFix Plumbing',
            bio: 'Closest emergency pipe & leak specialist near Butuan City Centro.',
            address: 'Montilla Boulevard, Butuan City',
            lat: 8.9520,
            lng: 125.5435,
            skills: array_filter([$plumbing, $electrical]),
            days: [0], // Sunday early-morning only -> unavailable on weekday daytime checks
            startTime: '06:00:00',
            endTime: '07:00:00'
        );
        $this->ensureReview($client, $nearestProfile, 4, 'Quick arrival near downtown.');

        // 3. Provider B: Moderate distance (~3.5 km), full daily schedule (wins Balanced Strategy)
        $balancedProfile = $this->upsertProvider(
            email: 'provider@skilllink.test',
            personName: 'Carlo Mendoza',
            businessName: 'Butuan ReadyFlow Services',
            bio: 'Full-time residential plumbing and fixture installation across Butuan City.',
            address: 'Ampayon Highway, Butuan City',
            lat: 8.9555,
            lng: 125.5750,
            skills: array_filter([$plumbing, $electrical]),
            days: [0, 1, 2, 3, 4, 5, 6], // Open every day 07:00 - 20:00
            startTime: '07:00:00',
            endTime: '20:00:00'
        );
        $this->ensureReview($client, $balancedProfile, 4, 'On-time appointment and clean work.');

        // 4. Provider C: Farther (~7.4 km), 5.0-star average across 2 reviews (wins Top Rated Strategy)
        $topRatedProfile = $this->upsertProvider(
            email: 'toprated@skilllink.test',
            personName: 'Elena Villanueva',
            businessName: 'Caraga Master Plumbers',
            bio: 'Top-rated master plumbing and water-line specialist serving Caraga homes.',
            address: 'Baan KM 3, Butuan City',
            lat: 8.9480,
            lng: 125.6100,
            skills: array_filter([$plumbing, $electrical]),
            days: [0, 1, 2, 3, 4, 5, 6],
            startTime: '13:00:00',
            endTime: '17:00:00'
        );
        $this->ensureReview($client, $topRatedProfile, 5, 'Outstanding master craftsmanship!');
        $this->ensureReview($secondReviewer, $topRatedProfile, 5, 'Best rated plumbing team in Butuan.');
    }

    /**
     * @param  list<Skill>  $skills
     * @param  list<int>  $days
     */
    private function upsertProvider(
        string $email,
        string $personName,
        string $businessName,
        string $bio,
        string $address,
        float $lat,
        float $lng,
        array $skills,
        array $days,
        string $startTime,
        string $endTime
    ): RepairerProfile {
        $location = Location::firstOrCreate(
            ['address' => $address],
            ['latitude' => $lat, 'longitude' => $lng]
        );

        $user = User::updateOrCreate(
            ['email' => $email],
            [
                'name' => $personName,
                'password' => Hash::make('password'),
                'gender' => 'Male',
                'date_of_birth' => '1995-06-10',
                'location_id' => $location->id,
            ]
        );
        if (! $user->email_verified_at) {
            $user->forceFill(['email_verified_at' => now()])->save();
        }

        $profile = RepairerProfile::updateOrCreate(
            ['user_id' => $user->user_id],
            [
                'location_id' => $location->id,
                'business_name' => $businessName,
                'bio' => $bio,
                'service_areas' => ['butuan-city'],
            ]
        );

        $profile->skills()->sync(array_map(fn (Skill $skill) => $skill->id, $skills));

        $profile->availabilities()->delete();
        foreach ($days as $day) {
            RepairerAvailability::create([
                'repairer_profile_id' => $profile->id,
                'day_of_week' => $day,
                'start_time' => $startTime,
                'end_time' => $endTime,
                'is_active' => true,
            ]);
        }

        return $profile;
    }

    private function ensureReview(User $reviewer, RepairerProfile $profile, int $rating, string $comment): void
    {
        $existing = Review::where('customer_id', $reviewer->user_id)
            ->where('repairer_id', $profile->user_id)
            ->first();

        if ($existing) {
            return;
        }

        $booking = Booking::create([
            'customer_id' => $reviewer->user_id,
            'repairer_profile_id' => $profile->id,
            'service_type' => 'Plumbing',
            'scheduled_at' => now()->subDays(5),
            'end_time' => now()->subDays(5)->addHours(2),
            'status' => 'completed',
            'client_accepted_at' => now()->subDays(4),
            'service_area' => 'butuan-city',
            'location_snapshot' => 'J.C. Aquino Avenue, Butuan City',
            'job_latitude' => 8.9515,
            'job_longitude' => 125.5430,
        ]);

        Review::create([
            'booking_id' => $booking->id,
            'customer_id' => $reviewer->user_id,
            'repairer_id' => $profile->user_id,
            'rating' => $rating,
            'comment' => $comment,
        ]);
    }
}
