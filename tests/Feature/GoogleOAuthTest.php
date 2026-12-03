<?php

namespace Tests\Feature;

use App\Models\Location;
use App\Models\User;
use GuzzleHttp\Client;
use GuzzleHttp\Handler\MockHandler;
use GuzzleHttp\HandlerStack;
use GuzzleHttp\Middleware;
use GuzzleHttp\Psr7\Response;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\URL;
use Laravel\Socialite\Facades\Socialite;
use Laravel\Socialite\Two\GoogleProvider;
use Tests\TestCase;

class GoogleOAuthTest extends TestCase
{
    use RefreshDatabase;

    private array $requests = [];
    private Client $googleHttp;

    protected function setUp(): void
    {
        parent::setUp();

        Socialite::shouldReceive('driver')->with('google')->andReturnUsing(fn () =>
            (new GoogleProvider($this->app['request'], 'fixture-client', 'fixture-secret', route('google.callback')))
                ->setHttpClient($this->googleHttp)
        );
    }

    private function google(array $profile = [], array $tokens = []): void
    {
        $mock = new MockHandler($profile ? [
            new Response(200, [], json_encode($tokens + ['access_token' => 'fixture-access'])),
            new Response(200, [], json_encode($profile)),
        ] : []);
        $stack = HandlerStack::create($mock);
        $stack->push(Middleware::history($this->requests));

        $this->googleHttp = new Client(['handler' => $stack]);
    }

    private function startGoogleFlow(string $start = '/auth/google', string $callback = '/auth/google/callback', bool $post = false): string
    {
        $redirect = $post ? $this->post($start) : $this->get($start);
        $redirect->assertRedirect();
        parse_str(parse_url($redirect->headers->get('Location'), PHP_URL_QUERY), $query);
        $this->assertNotEmpty($query['state']);
        if (in_array($start, ['/auth/google', '/admin/login'], true)) {
            $this->assertSame('select_account', $query['prompt'] ?? null);
        }

        return $callback.'?'.http_build_query(['code' => 'fixture-code', 'state' => $query['state']]);
    }

    public function test_missing_or_mismatched_state_is_rejected_before_the_token_exchange(): void
    {
        $this->google();
        $this->get('/auth/google/callback?code=fixture-code')->assertRedirect(route('login'));
        $this->startGoogleFlow();
        $this->get('/auth/google/callback?code=fixture-code')->assertRedirect(route('login'))->assertSessionHasErrors('email');
        $this->startGoogleFlow();
        $this->get('/auth/google/callback?code=fixture-code&state=wrong')->assertRedirect(route('login'))->assertSessionHasErrors('email');

        $this->assertGuest();
        $this->assertSame([], $this->requests);
    }

    public function test_admin_google_sign_in_restores_allowed_direct_link_without_marketplace_onboarding(): void
    {
        $reviewer = User::factory()->create();
        $reviewer->forceFill(['google_subject' => 'reviewer-subject', 'is_admin' => true])->save();
        $this->assertFalse($reviewer->profileIsComplete());
        $this->google(['sub' => 'reviewer-subject', 'email' => 'reviewer@gmail.com', 'email_verified' => true]);
        $this->get('/admin/qualifications?review=pending')->assertRedirect('/admin/login');
        $callback = $this->startGoogleFlow('/admin/login', post: true);
        $this->get($callback)->assertRedirect('/admin/qualifications?review=pending')->assertSessionMissing('google_oauth_intent');
        $this->assertAuthenticatedAs($reviewer);
        $this->get($callback)->assertRedirect('/admin')->assertSessionHasNoErrors();
        $this->get('/login')->assertRedirect('/onboarding');
        $this->get('/auth/google')->assertRedirect('/onboarding');
        $this->get('/admin')->assertOk();
        $this->get('/admin/account')->assertOk();
        $this->get('/admin/reviews')->assertOk();
        $this->get('/admin/login')->assertRedirect('/admin');
        $this->get('/app')->assertRedirect('/onboarding');
        $this->post('/admin/logout')->assertRedirect('/admin/login');
        $this->get('/admin/account')->assertRedirect('/admin/login');
        $this->get($callback)->assertRedirect('/login');
        $this->assertGuest();
        $this->assertCount(2, $this->requests);
    }

    public function test_admin_sign_in_rejects_new_or_nondesignated_accounts_without_creating_or_linking(): void
    {
        $customer = User::factory()->create(['email' => 'customer@gmail.com']);
        $this->google(['sub' => 'unknown-subject', 'email' => 'new@gmail.com', 'email_verified' => true]);
        $this->get($this->startGoogleFlow('/admin/login', post: true))
            ->assertRedirect('/admin/login')->assertSessionHasErrors('email');
        $this->assertGuest();
        $this->assertDatabaseCount('users', 1);
        $this->google(['sub' => 'customer-subject', 'email' => $customer->email, 'email_verified' => true]);
        $this->get($this->startGoogleFlow('/admin/login', post: true))
            ->assertRedirect('/admin/login')->assertSessionHasErrors('email');
        $this->assertGuest();
        $this->assertNull($customer->fresh()->google_subject);
        $this->actingAs($customer)->get('/admin')->assertForbidden();
        $this->get('/admin/login')->assertInertia(fn ($page) => $page->component('Auth/AdminLogin')->where('signedIn', true));
    }

    public function test_admin_sign_in_checks_state_expiration_and_rejects_non_workspace_return(): void
    {
        $this->google();
        $this->startGoogleFlow('/admin/login', post: true);
        $this->get('/auth/google/callback?code=fixture-code&state=wrong')->assertRedirect('/admin/login')->assertSessionHasErrors('email');
        $callback = $this->startGoogleFlow('/admin/login', post: true);
        $this->travel(6)->minutes();
        $this->get($callback)->assertRedirect('/admin/login')->assertSessionHasErrors('email');
        $this->assertSame([], $this->requests);
        $reviewer = User::factory()->create();
        $reviewer->forceFill(['google_subject' => 'safe-return', 'is_admin' => true])->save();
        $this->google(['sub' => 'safe-return', 'email' => 'reviewer@gmail.com', 'email_verified' => true]);
        $this->withSession(['url.intended' => 'https://example.test/outside']);
        $this->get($this->startGoogleFlow('/admin/login', post: true))->assertRedirect('/admin');
    }

    public function test_legacy_administrator_can_link_google_inside_admin_account(): void
    {
        $reviewer = User::factory()->create(['email' => 'legacy@gmail.com']);
        $reviewer->forceFill(['is_admin' => true])->save();
        $this->google(['sub' => 'legacy-subject', 'email' => $reviewer->email, 'email_verified' => true]);
        $this->get($this->startGoogleFlow())->assertSessionHasErrors('email');
        $this->assertNull($reviewer->fresh()->google_subject);
        $this->actingAs($reviewer);
        $this->google(['sub' => 'legacy-subject', 'email' => $reviewer->email, 'email_verified' => true]);
        $this->get($this->startGoogleFlow('/admin/account/google', post: true))->assertRedirect('/admin/account');
        $this->assertSame('legacy-subject', $reviewer->fresh()->google_subject);
    }

    public function test_operator_can_approve_one_time_google_link_for_an_existing_administrator(): void
    {
        $reviewer = User::factory()->create(['email' => 'reviewer@gmail.com']);
        $reviewer->forceFill(['is_admin' => true])->save();
        $this->post('/admin/login/password', ['email' => $reviewer->email, 'password' => 'password'])->assertNotFound();
        $this->assertGuest();
        $command = ['user_id' => $reviewer->user_id, '--operator' => 'Pilot operator',
            '--reason' => 'Approve initial Google link for existing reviewer'];
        $this->artisan('skilllink:approve-admin-google-link', $command)->assertExitCode(0);
        $this->assertDatabaseCount('admin_access_events', 0);
        $this->artisan('skilllink:approve-admin-google-link', $command + ['--apply' => true])->assertExitCode(0);
        $this->assertDatabaseHas('admin_access_events', ['user_id' => $reviewer->user_id, 'action' => 'link_allow']);

        foreach ([['wrong@gmail.com', true], [$reviewer->email, false]] as [$email, $verified]) {
            $this->google(['sub' => 'wrong-subject', 'email' => $email, 'email_verified' => $verified]);
            $this->get($this->startGoogleFlow('/admin/login', post: true))->assertRedirect('/admin/login');
            $this->assertGuest();
            $this->assertNull($reviewer->fresh()->google_subject);
        }

        $this->google(['sub' => 'approved-subject', 'email' => $reviewer->email, 'email_verified' => true]);
        $this->get($this->startGoogleFlow('/admin/login', post: true))->assertRedirect('/admin');
        $this->assertAuthenticatedAs($reviewer);
        $this->assertSame('approved-subject', $reviewer->fresh()->google_subject);
        $this->assertDatabaseHas('admin_access_events', ['user_id' => $reviewer->user_id, 'action' => 'link_google']);

        $this->post('/admin/logout');
        $this->google(['sub' => 'different-subject', 'email' => $reviewer->email, 'email_verified' => true]);
        $this->get($this->startGoogleFlow('/admin/login', post: true))->assertRedirect('/admin/login');
        $this->assertGuest();
        $this->assertSame('approved-subject', $reviewer->fresh()->google_subject);
        $this->assertDatabaseCount('admin_access_events', 2);
    }

    public function test_admin_google_link_approval_expires(): void
    {
        $reviewer = User::factory()->create(['email' => 'expired@gmail.com']);
        $reviewer->forceFill(['is_admin' => true])->save();
        $this->artisan('skilllink:approve-admin-google-link', [
            'user_id' => $reviewer->user_id, '--operator' => 'Pilot operator',
            '--reason' => 'Approve initial Google link for existing reviewer', '--apply' => true,
        ])->assertExitCode(0);
        $this->travel(15)->minutes();
        $this->google(['sub' => 'late-subject', 'email' => $reviewer->email, 'email_verified' => true]);
        $this->get($this->startGoogleFlow('/admin/login', post: true))->assertRedirect('/admin/login');
        $this->assertGuest();
        $this->assertNull($reviewer->fresh()->google_subject);
        $this->assertDatabaseCount('admin_access_events', 1);
    }

    public function test_verified_gmail_sign_in_links_the_existing_account_and_consumes_state(): void
    {
        $location = Location::create(['address' => 'Synthetic location', 'latitude' => 8.95, 'longitude' => 125.54]);
        $user = User::factory()->create([
            'email' => 'existing@gmail.com', 'location_id' => $location->id, 'date_of_birth' => '1990-01-01', 'gender' => 'Other',
        ]);
        $this->google(['sub' => 'existing-subject', 'email' => 'existing@gmail.com', 'email_verified' => true]);
        $callback = $this->startGoogleFlow();
        $guestSession = session()->getId();

        $this->get($callback)->assertRedirect(route('dashboard'))
            ->assertSessionMissing('state')->assertSessionMissing('google_oauth_intent');
        $this->assertAuthenticatedAs($user);
        $this->assertNotSame($guestSession, session()->getId());
        $this->assertSame('existing-subject', $user->fresh()->google_subject);
        $this->get($callback)->assertRedirect(route('dashboard'))->assertSessionHasNoErrors();
        $this->get('/login')->assertRedirect(route('dashboard'));
        $this->get('/auth/google')->assertRedirect(route('dashboard'))->assertSessionMissing('google_oauth_intent');
        $this->assertAuthenticatedAs($user);
        $this->post('/logout');
        $this->get($callback)->assertRedirect(route('login'));
        $this->assertGuest();
        $this->assertCount(2, $this->requests);
    }

    public function test_existing_subject_signs_in_even_if_google_returns_a_different_email(): void
    {
        $user = User::factory()->create(['email' => 'old@gmail.com']);
        $user->forceFill(['google_subject' => 'stable-subject'])->save();
        $this->google(['sub' => 'stable-subject', 'email' => 'changed@gmail.com', 'email_verified' => true]);
        $this->get($this->startGoogleFlow())->assertRedirect(route('onboarding.profile'));
        $this->assertAuthenticatedAs($user);
        $this->assertSame('old@gmail.com', $user->fresh()->email);
        $this->assertDatabaseCount('users', 1);
    }

    public function test_same_email_cannot_replace_an_existing_subject(): void
    {
        $user = User::factory()->create(['email' => 'bound@gmail.com']);
        $user->forceFill(['google_subject' => 'original-subject'])->save();
        $this->google(['sub' => 'different-subject', 'email' => $user->email, 'email_verified' => true]);

        $this->get($this->startGoogleFlow())->assertRedirect(route('login'))->assertSessionHasErrors('email');
        $this->assertGuest();
        $this->assertSame('original-subject', $user->fresh()->google_subject);
    }

    public function test_google_cannot_claim_an_unverified_local_account(): void
    {
        $user = User::factory()->unverified()->create(['email' => 'pending@gmail.com']);
        $this->google(['sub' => 'incoming-subject', 'email' => $user->email, 'email_verified' => true]);

        $this->get($this->startGoogleFlow())->assertRedirect(route('login'))->assertSessionHasErrors('email');
        $this->assertGuest();
        $this->assertNull($user->fresh()->google_subject);
        $this->assertNull($user->fresh()->email_verified_at);
    }

    public function test_unverified_google_email_cannot_sign_in_or_create_an_account(): void
    {
        $this->google(['sub' => 'unverified-subject', 'email' => 'new@gmail.com', 'email_verified' => false]);

        $this->get($this->startGoogleFlow())->assertRedirect(route('login'))->assertSessionHasErrors('email');
        $this->assertGuest();
        $this->assertDatabaseCount('users', 0);
    }

    public function test_verified_google_managed_email_can_register(): void
    {
        $this->google(['sub' => 'new-subject', 'name' => 'New User', 'email' => 'new@gmail.com', 'email_verified' => true]);

        $this->get($this->startGoogleFlow())->assertRedirect(route('onboarding.profile'));
        $this->assertAuthenticatedAs(User::where('google_subject', 'new-subject')->firstOrFail());
        $this->get('/login')->assertRedirect(route('onboarding.profile'));
        $this->get('/app')->assertRedirect(route('onboarding.profile'));
    }

    public function test_other_email_domains_require_an_authenticated_link(): void
    {
        $user = User::factory()->create(['email' => 'existing@example.test']);
        $profile = ['sub' => 'external-subject', 'email' => $user->email, 'email_verified' => true];
        $this->google($profile);

        $this->get($this->startGoogleFlow())->assertRedirect(route('login'));
        $this->assertGuest();
        $this->assertNull($user->fresh()->google_subject);

        $this->actingAs($user);
        $this->google($profile);
        $this->get($this->startGoogleFlow('/auth/google/link', post: true))
            ->assertRedirect(route('settings'))->assertSessionHas('message', 'Google sign-in linked.');
        $this->assertSame('external-subject', $user->fresh()->google_subject);
    }

    public function test_stale_callback_after_logout_cannot_consume_the_new_accounts_sign_in(): void
    {
        $first = User::factory()->create(['email' => 'first@gmail.com']);
        $second = User::factory()->create(['email' => 'second@gmail.com']);
        $this->google(['sub' => 'first-subject', 'email' => $first->email, 'email_verified' => true]);
        $oldCallback = $this->startGoogleFlow();
        $this->get($oldCallback)->assertRedirect('/onboarding');
        $this->assertAuthenticatedAs($first);
        $firstSession = session()->getId();

        $this->post('/logout', [], ['X-Inertia' => 'true'])->assertConflict()
            ->assertHeader('X-Inertia-Location', route('home'))->assertSessionMissing('google_oauth_intent')
            ->assertSessionMissing('state')->assertSessionHas('inertia.clear_history', true);
        $this->assertGuest();
        $this->assertNotSame($firstSession, session()->getId());

        $this->google(['sub' => 'second-subject', 'email' => $second->email, 'email_verified' => true]);
        $callback = $this->startGoogleFlow();
        $pendingState = session('state');
        $this->get($oldCallback)->assertRedirect('/login')->assertSessionHas('state', $pendingState)
            ->assertSessionHas('google_oauth_intent', 'login');
        $this->assertGuest();
        $this->assertCount(2, $this->requests);
        $this->get($callback)->assertRedirect('/onboarding')->assertSessionMissing('state')
            ->assertSessionMissing('google_oauth_intent');
        $this->assertAuthenticatedAs($second);
        $this->get($oldCallback)->assertRedirect('/onboarding')->assertSessionHasNoErrors();
        $this->assertAuthenticatedAs($second);
        $this->assertCount(4, $this->requests);
    }

    public function test_cancelling_onboarding_signs_out_and_preserves_the_account_for_google_sign_in(): void
    {
        $profile = ['sub' => 'unfinished-subject', 'email' => 'unfinished@gmail.com', 'email_verified' => true];
        $this->google($profile);
        $this->get($this->startGoogleFlow())->assertRedirect('/onboarding');
        $unfinished = User::where('google_subject', 'unfinished-subject')->sole();
        $this->assertAuthenticatedAs($unfinished);
        $this->assertFalse($unfinished->hasCompletedMarketplaceOnboarding());
        $oldSession = session()->getId();
        $oldToken = session()->token();

        $this->post('/onboarding/cancel', [], ['X-Inertia' => 'true'])->assertConflict()
            ->assertHeader('X-Inertia-Location', route('login'))->assertSessionHas('inertia.clear_history', true);
        $this->assertGuest();
        $this->assertNotSame($oldSession, session()->getId());
        $this->assertNotSame($oldToken, session()->token());
        $this->get('/onboarding')->assertRedirect('/login');
        $this->get('/login')->assertOk();

        $location = Location::create(['address' => 'Synthetic location', 'latitude' => 8.95, 'longitude' => 125.54]);
        $other = User::factory()->create([
            'email' => 'other@gmail.com', 'date_of_birth' => '1990-01-01', 'gender' => 'Other', 'location_id' => $location->id,
        ]);
        $this->google(['sub' => 'other-subject', 'email' => $other->email, 'email_verified' => true]);
        $this->get($this->startGoogleFlow())->assertRedirect('/app');
        $this->assertAuthenticatedAs($other);
        $this->post('/logout')->assertRedirect('/');

        $this->google($profile);
        $this->get($this->startGoogleFlow())->assertRedirect('/onboarding');
        $this->assertAuthenticatedAs($unfinished);
        $this->assertDatabaseCount('users', 2);
        $this->assertFalse($unfinished->fresh()->hasCompletedMarketplaceOnboarding());
    }

    public function test_calendar_callback_cannot_consume_login_state_or_mix_credentials(): void
    {
        $user = User::factory()->create();
        $user->update(['google_calendar_token' => 'previous-access', 'google_refresh_token' => 'previous-refresh']);
        $this->google(['sub' => 'calendar-subject'], ['access_token' => 'different-access']);
        $callback = $this->startGoogleFlow(callback: '/auth/calendar/callback');
        $this->actingAs($user);

        $this->get($callback)
            ->assertRedirect(route('dashboard'))->assertSessionHas('error');
        $this->assertSame([], $this->requests);

        $this->get($this->startGoogleFlow('/auth/calendar/connect', '/auth/calendar/callback'))
            ->assertRedirect(route('dashboard'))->assertSessionHas('error');
        $this->assertSame('previous-access', $user->fresh()->google_calendar_token);
        $this->assertSame('previous-refresh', $user->fresh()->google_refresh_token);
    }

    public function test_calendar_connect_encrypts_new_tokens_and_reads_legacy_credentials(): void
    {
        $user = User::factory()->create();
        DB::table('users')->where('user_id', $user->getKey())->update(['google_refresh_token' => 'legacy-refresh']);
        $this->assertSame('legacy-refresh', $user->fresh()->google_refresh_token);
        $this->actingAs($user);
        $this->google(['sub' => 'calendar-subject'], ['refresh_token' => 'fixture-refresh']);

        $this->get($this->startGoogleFlow('/auth/calendar/connect', '/auth/calendar/callback'))
            ->assertRedirect(route('dashboard'))->assertSessionHas('message');
        $user->refresh();
        $this->assertSame('fixture-access', $user->google_calendar_token);
        $this->assertSame('fixture-refresh', $user->google_refresh_token);
        $this->assertNotSame('fixture-access', $user->getRawOriginal('google_calendar_token'));
        $this->assertNotSame('fixture-refresh', $user->getRawOriginal('google_refresh_token'));
        $this->assertArrayNotHasKey('google_calendar_token', $user->toArray());
        $this->assertArrayNotHasKey('google_refresh_token', $user->toArray());
    }

    public function test_signed_email_verification_does_not_sign_in_the_verified_account(): void
    {
        $active = User::factory()->create();
        $pending = User::factory()->unverified()->create();
        $url = URL::temporarySignedRoute('verification.verify', now()->addMinutes(10), [
            'id' => $pending->getKey(), 'hash' => sha1($pending->email),
        ]);

        $this->actingAs($active)->get($url)->assertRedirect(route('login'));
        $this->assertAuthenticatedAs($active);
        $this->assertTrue($pending->fresh()->hasVerifiedEmail());
        $this->post('/logout');
        $this->get($url)->assertRedirect(route('login'));
        $this->assertGuest();
    }
}
