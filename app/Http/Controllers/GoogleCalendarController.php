<?php

namespace App\Http\Controllers;

use Illuminate\Http\Request;
use Laravel\Socialite\Facades\Socialite;

class GoogleCalendarController extends Controller
{
    public function connect(Request $request)
    {
        $request->session()->put('google_oauth_intent', 'calendar:'.$request->user()->getKey());
        return Socialite::driver('google')
            ->scopes(['https://www.googleapis.com/auth/calendar.events'])
            ->with(['access_type' => 'offline', 'prompt' => 'consent'])
            ->redirectUrl(route('calendar.callback'))
            ->redirect();
    }

    public function callback(Request $request)
    {
        if ($request->session()->get('google_oauth_intent') !== 'calendar:'.$request->user()->getKey()) {
            return redirect()->route('dashboard')->with('error', 'Start Google Calendar connection again.');
        }

        try {
            $request->session()->forget('google_oauth_intent');
            $googleUser = Socialite::driver('google')
                ->redirectUrl(route('calendar.callback'))
                ->user();

            if (! $googleUser->token || ! $googleUser->refreshToken) {
                return redirect()->route('dashboard')
                    ->with('error', 'Google did not provide offline Calendar access. Please try connecting again.');
            }
            $request->user()->update([
                'google_calendar_token' => $googleUser->token,
                'google_refresh_token' => $googleUser->refreshToken,
            ]);

            return redirect()->route('dashboard')
                ->with('message', 'Google Calendar connected. Accepted bookings can be added from Booking Details.');
        } catch (\Throwable $e) {
            return redirect()->route('dashboard')
                ->with('error', 'Could not connect Google Calendar. Please try again.');
        }
    }
}
