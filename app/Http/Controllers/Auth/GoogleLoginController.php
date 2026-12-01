<?php

namespace App\Http\Controllers\Auth;

use App\Http\Controllers\Controller;
use App\Models\User;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Str;
use Laravel\Socialite\Facades\Socialite;
use Illuminate\Support\Facades\Log;
use Laravel\Socialite\Two\InvalidStateException;
use Inertia\Inertia;

class GoogleLoginController extends Controller
{
    public function redirectToGoogle(Request $request)
    {
        $request->session()->put('google_oauth_intent', 'login');
        return Socialite::driver('google')->redirect();
    }

    public function link(Request $request)
    {
        $request->session()->put('google_oauth_intent', 'link:'.$request->user()->getKey());
        return Inertia::location(Socialite::driver('google')->redirect());
    }

    public function handleGoogleCallback(Request $request)
    {
        $intent = $request->session()->get('google_oauth_intent');
        $linking = $request->user()?->hasVerifiedEmail()
            && $intent === 'link:'.$request->user()->getKey();
        $destination = $linking ? 'settings' : 'login';
        $failure = fn (string $message) => redirect()->route($destination)->withErrors(['email' => $message]);

        if (! $linking && ($intent !== 'login' || $request->user())) {
            return $failure('Start Google sign-in again.');
        }

        try {
            $request->session()->forget('google_oauth_intent');
            $googleUser = Socialite::driver('google')->user();
            $subject = $googleUser->getId();
            $email = Str::lower(trim((string) $googleUser->getEmail()));
            $verified = $googleUser->getRaw()['email_verified'] ?? false;

            if (! is_string($subject) || $subject === '' || strlen($subject) > 255
                || ! filter_var($email, FILTER_VALIDATE_EMAIL) || $verified !== true) {
                return $failure('Google did not provide a verified account email.');
            }

            $gmail = str_ends_with($email, '@gmail.com');
            $hostedDomain = $googleUser->getRaw()['hd'] ?? null;
            $googleHostsEmail = $gmail || (is_string($hostedDomain) && $hostedDomain !== '');

            $user = DB::transaction(function () use ($request, $linking, $subject, $email, $gmail, $googleHostsEmail, $googleUser) {
                $linked = User::where('google_subject', $subject)->lockForUpdate()->first();
                if ($linked) {
                    return $linked->hasVerifiedEmail() && (! $linking || $linked->is($request->user())) ? $linked : null;
                }

                $account = User::where('email', $email)->lockForUpdate()->first();
                if ($account) {
                    // Workspace addresses can be reassigned. Require an authenticated link for those accounts.
                    if ($account->google_subject || ! $account->hasVerifiedEmail()
                        || ($linking ? ! $account->is($request->user()) : ! $gmail)) {
                        return null;
                    }
                } elseif ($linking || ! $googleHostsEmail) {
                    return null;
                } else {
                    $account = new User([
                        'name' => $googleUser->getName() ?: $email,
                        'email' => $email,
                        'password' => Hash::make(Str::random(32)),
                    ]);
                    $account->email_verified_at = now();
                }

                $account->google_subject = $subject;
                $account->save();
                return $account;
            }, 3);

            if (! $user) {
                return $failure($linking
                    ? 'Choose a verified Google account with the same email that is available to link.'
                    : 'Google sign-in could not be linked. Use your existing sign-in method and link Google in Settings.');
            }
            if ($linking) {
                return redirect()->route('settings')->with('message', 'Google sign-in linked.');
            }

            Auth::login($user);
            $request->session()->regenerate();
            return redirect()->route('dashboard');
        } catch (InvalidStateException) {
            return $failure('Your Google sign-in session expired. Start again.');
        } catch (\Exception $exception) {
            Log::warning('Google sign-in failed.', ['exception_type' => $exception::class]);
            return $failure('Google sign-in is temporarily unavailable.');
        }
    }
}
