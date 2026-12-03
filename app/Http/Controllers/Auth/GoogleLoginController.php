<?php

namespace App\Http\Controllers\Auth;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Services\AdministratorAccess;
use Illuminate\Http\RedirectResponse;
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
    public function login(Request $request)
    {
        if ($user = $request->user()) {
            return $this->marketplaceHome($user);
        }

        return Inertia::render('Login')->toResponse($request)->header('Cache-Control', 'private, no-store');
    }

    public function adminLogin(Request $request)
    {
        if ($request->user()?->is_admin && $request->user()->hasVerifiedEmail()) {
            return redirect()->route('admin.overview');
        }

        return Inertia::render('Auth/AdminLogin', ['signedIn' => $request->user() !== null])
            ->toResponse($request)->header('Cache-Control', 'private, no-store');
    }

    public function redirectAdminToGoogle(Request $request)
    {
        if ($request->user()) {
            return redirect()->route('admin.login');
        }

        $intended = $request->session()->pull('url.intended');
        $parts = is_string($intended) && strlen($intended) <= 2048 ? parse_url($intended) : false;
        $path = $parts['path'] ?? '';
        $return = in_array($path, ['/admin', '/admin/qualifications', '/admin/reviews', '/admin/review-history', '/admin/account'], true)
            ? $path.(isset($parts['query']) ? '?'.$parts['query'] : '') : '/admin';
        $request->session()->put('google_oauth_intent', [
            'purpose' => 'admin', 'expires' => now()->addMinutes(5)->timestamp, 'return' => $return,
        ]);

        return Inertia::location(Socialite::driver('google')->with(['prompt' => 'select_account'])->redirect());
    }

    public function redirectToGoogle(Request $request)
    {
        if ($user = $request->user()) {
            return $this->marketplaceHome($user);
        }

        $request->session()->put('google_oauth_intent', 'login');
        return Socialite::driver('google')->with(['prompt' => 'select_account'])->redirect();
    }

    public function link(Request $request)
    {
        $request->session()->put('google_oauth_intent', 'link:'.$request->user()->getKey());
        return Inertia::location(Socialite::driver('google')->redirect());
    }

    public function linkAdmin(Request $request)
    {
        $request->session()->put('google_oauth_intent', 'admin-link:'.$request->user()->getKey());
        return Inertia::location(Socialite::driver('google')->redirect());
    }

    public function handleGoogleCallback(Request $request, AdministratorAccess $administratorAccess)
    {
        $signedInUser = $request->user();
        $intent = $request->session()->get('google_oauth_intent');
        $admin = is_array($intent) && ($intent['purpose'] ?? null) === 'admin';
        $adminLink = $signedInUser?->is_admin && $intent === 'admin-link:'.$signedInUser->getKey();
        $linking = $signedInUser?->hasVerifiedEmail()
            && ($adminLink || $intent === 'link:'.$signedInUser->getKey());
        $destination = $admin ? 'admin.login' : ($adminLink ? 'admin.account' : ($linking ? 'settings' : 'login'));
        $failure = fn (string $message) => redirect()->route($destination)->withErrors(['email' => $message]);

        // A repeated sign-in callback can arrive after the session has already been regenerated.
        if ($signedInUser && ! $linking) {
            return $request->session()->get('google_admin_session') && $signedInUser->is_admin && $signedInUser->hasVerifiedEmail()
                ? redirect()->route('admin.overview')
                : $this->marketplaceHome($signedInUser);
        }
        if (! $linking && ! $admin && $intent !== 'login') {
            return $failure('Start Google sign-in again.');
        }
        $state = $request->query('state');
        $pendingState = $request->session()->get('state');
        // Leave a newer attempt intact if a previous account's callback arrives late.
        if (! is_string($state) || ! is_string($pendingState) || $pendingState === '' || ! hash_equals($pendingState, $state)) {
            return $failure('Your Google sign-in could not be verified. Start again.');
        }
        $request->session()->forget('google_oauth_intent');
        if ($admin && ($intent['expires'] ?? 0) <= now()->timestamp) {
            $request->session()->forget('state');
            return $failure('Your administrator sign-in session expired. Start again.');
        }
        if ($request->query('error') === 'access_denied') {
            $request->session()->forget('state');
            return $failure('Google sign-in was cancelled.');
        }

        try {
            $googleUser = Socialite::driver('google')->user();
            $subject = $googleUser->getId();
            $email = Str::lower(trim((string) $googleUser->getEmail()));
            $verified = $googleUser->getRaw()['email_verified'] ?? false;

            if (! is_string($subject) || $subject === '' || strlen($subject) > 255
                || ! filter_var($email, FILTER_VALIDATE_EMAIL) || $verified !== true) {
                return $failure('Google did not provide a verified account email.');
            }

            if ($admin) {
                $reviewer = User::where('google_subject', $subject)->first()
                    ?? $administratorAccess->linkApprovedGoogleAccount($email, $subject);
                if (! $reviewer?->is_admin || ! $reviewer->hasVerifiedEmail()) {
                    return $failure('Administrator access is unavailable for this Google account. If you are a designated reviewer signing in for the first time, ask the operator to approve Google linking.');
                }
                Auth::login($reviewer);
                $request->session()->regenerate();
                $request->session()->put('google_admin_session', true);
                Inertia::clearHistory();
                return redirect($intent['return']);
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
                        || ($linking ? ! $account->is($request->user()) : (! $gmail || $account->is_admin))) {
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
                return redirect()->route($destination)->with('message', 'Google sign-in linked.');
            }

            Auth::login($user);
            $request->session()->regenerate();
            $request->session()->forget('google_admin_session');
            Inertia::clearHistory();
            return $this->marketplaceHome($user);
        } catch (InvalidStateException) {
            return $failure('Your Google sign-in could not be verified. Start again.');
        } catch (\Exception $exception) {
            Log::warning('Google sign-in failed.', ['exception_type' => $exception::class]);
            return $failure('Google sign-in is temporarily unavailable.');
        }
    }

    private function marketplaceHome(User $user): RedirectResponse
    {
        return redirect()->route($user->hasCompletedMarketplaceOnboarding() ? 'dashboard' : 'onboarding.profile');
    }
}
