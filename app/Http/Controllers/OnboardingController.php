<?php

namespace App\Http\Controllers;

use App\Models\User;
use App\Models\RepairerProfile;
use App\Models\Location;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;
use Inertia\Inertia;
use Inertia\Response;
use App\Models\Skill;
use App\Services\WeeklyAvailability;

class OnboardingController extends Controller
{
    /**
     * Renders the Onboarding form and passes the necessary data.
     */
    public function showForm(): Response
    {
        // 1. FETCH SKILLS: Get the list of skills from the database
        $skills = Skill::catalog()->get(['id', 'name', 'slug', 'service_group', 'description']);

        return Inertia::render('onboarding/OnboardingProfile', [
            'auth' => [
                'user' => Auth::user(),
            ],
            // 2. PASS SKILLS: Send the skills list to the component
            'availableSkills' => $skills,
        ]);
    }

    public function qualifications(Request $request): Response
    {
        abort_unless($request->user()->repairerProfile && $request->user()->hasCompletedMarketplaceOnboarding(), 404);

        return Inertia::render('onboarding/OnboardingQualifications');
    }

    public function availability(Request $request, WeeklyAvailability $availability): Response
    {
        $profile = $this->setupProfile($request);

        return Inertia::render('onboarding/ProviderSchedule', [
            'step' => 'availability',
            'schedule' => $availability->schedule($profile),
        ]);
    }

    public function saveAvailability(Request $request, WeeklyAvailability $availability)
    {
        $availability->save($request, $this->setupProfile($request), requireWorkingDay: true);

        return redirect()->route('onboarding.calendar')->with('message', 'Weekly availability saved.');
    }

    public function calendar(Request $request): Response
    {
        $this->setupProfile($request);

        return Inertia::render('onboarding/ProviderSchedule', [
            'step' => 'calendar',
            'calendarStatus' => $request->user()->googleCalendarStatus(),
        ]);
    }

    private function setupProfile(Request $request): RepairerProfile
    {
        $profile = $request->user()->repairerProfile;
        abort_unless($profile && $request->user()->hasCompletedMarketplaceOnboarding(), 404);

        return $profile;
    }

    /**
     * Handles the submission of the Onboarding form.
     */
    public function store(Request $request)
    {
        // 1. BASIC VALIDATION
        $rules = [
            'name' => 'required|string|max:255',
            'date_of_birth' => 'required|date|before:today',
            'gender' => 'required|string|in:Male,Female,Other',
            'location' => 'required|string|max:255',
            'latitude' => 'nullable|numeric|between:-90,90',
            'longitude' => 'nullable|numeric|between:-180,180',
            'is_repairer' => 'boolean',
        ];

        // 2. REPAIRER VALIDATION (Skills instead of Focus Area)
        if ($request->boolean('is_repairer')) {
            $rules['business_name'] = 'required|string|max:255';
            $rules['bio'] = 'nullable|string|max:500';
            $rules['skills'] = 'required|array|min:1';
            $rules['skills.*'] = ['distinct', Rule::exists('skills', 'id')->where('is_active', true)];
            $rules['service_areas'] = 'required|array|min:1';
            $rules['service_areas.*'] = ['distinct', Rule::in(array_keys(config('pilot_areas.areas')))];
        }

        $validated = $request->validate($rules);

        DB::transaction(function () use ($request, $validated) {
            /** @var \App\Models\User $user */
            $user = User::lockForUpdate()->findOrFail($request->user()->user_id);
            // A repeat onboarding request must preserve the saved business and its review history.
            if ($user->hasCompletedMarketplaceOnboarding()) {
                return;
            }

            // 3. CREATE LOCATION
            $location = Location::create([
                'address'   => $validated['location'],
                'latitude'  => $request->latitude,
                'longitude' => $request->longitude,
            ]);

            // 4. UPDATE USER
            $user->update([
                'name' => $validated['name'],
                'date_of_birth' => $validated['date_of_birth'],
                'gender' => $validated['gender'],
                'location_id' => $location->id,
            ]);

            // 5. HANDLE REPAIRER PROFILE
            if ($request->boolean('is_repairer')) {
                // Update or create the profile
                $profile = RepairerProfile::updateOrCreate(
                    ['user_id' => $user->user_id],
                    [
                        'location_id'   => $location->id,
                        'business_name' => $validated['business_name'],
                        'bio'           => $validated['bio'] ?? 'New Repairer',
                        'service_areas' => $validated['service_areas'],
                        'rating'        => 0,
                        'clients_helped' => 0,

                    ]
                );

                // 6. SAVE SKILLS (The crucial step)
                $profile->skills()->sync($validated['skills']);
            }
        });

        Auth::user()->refresh();

        return Inertia::location(route($request->boolean('is_repairer') && Auth::user()->repairerProfile
            ? 'onboarding.availability' : 'dashboard'));
    }
}
