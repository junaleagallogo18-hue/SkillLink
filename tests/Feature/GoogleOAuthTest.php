<?php

namespace Tests\Feature;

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

    public function test_verified_gmail_sign_in_links_the_existing_account_and_consumes_state(): void
    {
        $user = User::factory()->create(['email' => 'existing@gmail.com']);
        $this->google(['sub' => 'existing-subject', 'email' => 'existing@gmail.com', 'email_verified' => true]);
        $callback = $this->startGoogleFlow();

        $this->get($callback)->assertRedirect(route('dashboard'))->assertSessionMissing('state');
        $this->assertAuthenticatedAs($user);
        $this->assertSame('existing-subject', $user->fresh()->google_subject);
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
        $this->get($this->startGoogleFlow())->assertRedirect(route('dashboard'));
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

        $this->get($this->startGoogleFlow())->assertRedirect(route('dashboard'));
        $this->assertAuthenticatedAs(User::where('google_subject', 'new-subject')->firstOrFail());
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

    public function test_calendar_callback_cannot_consume_login_state_or_mix_credentials(): void
    {
        $user = User::factory()->create();
        $user->update(['google_calendar_token' => 'previous-access', 'google_refresh_token' => 'previous-refresh']);
        $this->actingAs($user);
        $this->google(['sub' => 'calendar-subject'], ['access_token' => 'different-access']);

        $this->get($this->startGoogleFlow(callback: '/auth/calendar/callback'))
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
