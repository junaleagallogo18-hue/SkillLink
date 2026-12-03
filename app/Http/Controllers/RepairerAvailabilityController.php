<?php

namespace App\Http\Controllers;

use App\Services\WeeklyAvailability;
use Illuminate\Http\Request;

class RepairerAvailabilityController extends Controller
{
    public function edit()
    {
        abort_unless(auth()->user()->repairerProfile, 403);

        return redirect()->route('dashboard', ['tab' => 'schedule']);
    }

    public function update(Request $request, WeeklyAvailability $availability)
    {
        $profile = $request->user()->repairerProfile;
        abort_unless($profile, 403);

        $availability->save($request, $profile);

        return back()->with('success', 'Weekly availability saved.');
    }
}
