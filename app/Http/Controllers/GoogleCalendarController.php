<?php

namespace App\Http\Controllers;

use Illuminate\Http\Request;
use Laravel\Socialite\Facades\Socialite;

class GoogleCalendarController extends Controller
{
    public function connect(Request $request)
    {
        $setup = $request->boolean('setup');
        abort_if($setup && (! $request->user()->repairerProfile || ! $request->user()->hasCompletedMarketplaceOnboarding()), 404);
        $request->session()->put('google_oauth_intent', 'calendar:'.$request->user()->getKey());
        $request->session()->put('google_calendar_setup', $setup);
        return Socialite::driver('google')
            ->scopes(['https://www.googleapis.com/auth/calendar.events'])
            ->with(['access_type' => 'offline', 'prompt' => 'consent select_account'])
            ->redirectUrl(route('calendar.callback'))
            ->redirect();
    }

    public function callback(Request $request)
    {
        if ($request->session()->get('google_oauth_intent') !== 'calendar:'.$request->user()->getKey()) {
            return redirect()->route('dashboard')->with('error', 'Start Google Calendar connection again.');
        }

        $setup = $request->session()->pull('google_calendar_setup', false);
        $failure = $setup ? 'onboarding.calendar' : 'dashboard';
        $dashboardParams = ! $setup && $request->user()->repairerProfile ? ['tab' => 'schedule'] : [];
        $request->session()->forget('google_oauth_intent');

        try {
            $googleUser = Socialite::driver('google')
                ->redirectUrl(route('calendar.callback'))
                ->user();

            if (! $googleUser->token || ! $googleUser->refreshToken) {
                return redirect()->route($failure, $dashboardParams)
                    ->with('error', 'Google did not provide offline Calendar access. Please try connecting again.');
            }
            $request->user()->update([
                'google_calendar_token' => $googleUser->token,
                'google_refresh_token' => $googleUser->refreshToken,
                'google_calendar_reconnect_required' => false,
            ]);

            return redirect()->route($setup ? 'onboarding.qualifications' : 'dashboard', $dashboardParams)
                ->with('message', 'Google Calendar connected. Accepted bookings can be added from Booking Details.');
        } catch (\Throwable $e) {
            return redirect()->route($failure, $dashboardParams)
                ->with('error', 'Could not connect Google Calendar. Please try again.');
        }
    }
}
