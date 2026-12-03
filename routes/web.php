<?php

use Illuminate\Support\Facades\Route;
use Illuminate\Support\Facades\Storage;
use Inertia\Inertia;
use App\Http\Controllers\Auth\AuthenticatedSessionController;
use App\Http\Controllers\Auth\RegisteredUserController;
use App\Http\Controllers\Auth\GoogleLoginController;
use App\Http\Controllers\RepairerController;
use App\Http\Controllers\LandingController;
use App\Models\User;
use Illuminate\Http\Request;
use Illuminate\Auth\Events\Verified;
use App\Http\Controllers\OnboardingController;
use App\Http\Middleware\EnsureOnboardingComplete;
use App\Http\Controllers\BookingController;
use App\Http\Controllers\BookingWorkflowController;
use App\Http\Controllers\ProviderGcashQrController;
use App\Http\Controllers\PaymentHistoryController;
use App\Http\Controllers\DashboardController;
use App\Http\Controllers\RepairerAvailabilityController;
use App\Http\Controllers\GoogleCalendarController;
use App\Http\Controllers\ChatController;
use App\Http\Controllers\TesdaQualificationController;
use App\Http\Controllers\AdminQualificationController;
use App\Http\Controllers\Api\GeminiController;
use App\Http\Controllers\AccountProfileController;
use App\Http\Controllers\NotificationController;
use App\Http\Controllers\ProviderSuggestionController;
use App\Models\Skill;

// -----------------------------------------------------------
// 1. PUBLIC FACING PAGES
// -----------------------------------------------------------

Route::get('/', [LandingController::class, 'index'])->name('home');

Route::get('/login', [GoogleLoginController::class, 'login'])->name('login');

Route::get('/signup', [LandingController::class, 'indexRegister'])->name('register');

// --- Auth Logic ---
Route::post('/register', [RegisteredUserController::class, 'store']);
Route::post('/login', [AuthenticatedSessionController::class, 'store']);
Route::post('/logout', [AuthenticatedSessionController::class, 'destroy'])->name('logout');

// --- Google OAuth ---
Route::get('/auth/google', [GoogleLoginController::class, 'redirectToGoogle'])->name('google.redirect');
Route::get('/auth/google/callback', [GoogleLoginController::class, 'handleGoogleCallback'])->name('google.callback');
Route::get('/admin/login', [GoogleLoginController::class, 'adminLogin'])->name('admin.login');
Route::post('/admin/login', [GoogleLoginController::class, 'redirectAdminToGoogle'])
  ->middleware('throttle:6,1,admin-login')->name('admin.login.start');

Route::get('/email/verify/{id}/{hash}', function (Request $request) {
  $user = User::findOrFail($request->route('id'));
  abort_unless(hash_equals(sha1($user->getEmailForVerification()), (string) $request->route('hash')), 403);

  if (! $user->hasVerifiedEmail() && $user->markEmailAsVerified()) {
    event(new Verified($user));
  }

  return $request->user()?->is($user)
    ? redirect()->intended(route('dashboard'))
    : redirect()->route('login')->with('message', 'Email verified. Sign in to continue.');
})->middleware(['signed', 'throttle:6,1'])->name('verification.verify');

// -----------------------------------------------------------
// 2. AUTHENTICATED ROUTES
// -----------------------------------------------------------
Route::middleware(['auth'])->group(function () {
  Route::post('/admin/logout', [AuthenticatedSessionController::class, 'destroy'])->name('admin.logout');
  Route::post('/onboarding/cancel', [AuthenticatedSessionController::class, 'destroy'])->name('onboarding.cancel');

  Route::prefix('admin')->name('admin.')->middleware([\App\Http\Middleware\EnsureQualificationAdministrator::class, 'throttle:120,1,admin-workspace'])->group(function () {
    Route::get('/', [AdminQualificationController::class, 'overview'])->name('overview');
    Route::get('/reviews', [AdminQualificationController::class, 'history'])->name('history');
    Route::get('/review-history', fn (Request $request) => redirect()->route('admin.history', $request->only(['q', 'outcome', 'from', 'to', 'page'])))
      ->name('history.legacy');
    Route::get('/account', [AdminQualificationController::class, 'account'])->name('account');
    Route::post('/account/google', [GoogleLoginController::class, 'linkAdmin'])
      ->middleware('throttle:6,1,admin-google-link')->name('account.google');

    Route::prefix('qualifications')->name('qualifications.')->group(function () {
      Route::get('/', [AdminQualificationController::class, 'index'])->name('index');
      Route::get('/{qualification}/image', [AdminQualificationController::class, 'image'])->name('image');
      Route::post('/{qualification}/qr', [AdminQualificationController::class, 'validateQr'])->name('qr');
      Route::post('/{qualification}/review', [AdminQualificationController::class, 'review'])
        ->middleware('throttle:30,1,admin-review')->name('review');
    });
  });

  Route::post('/auth/google/link', [GoogleLoginController::class, 'link'])
    ->middleware(['verified', 'throttle:6,1'])->name('google.link');

  // --- Email Verification --- 
  Route::get('/email/verify', function () {
    return Inertia::render('Auth/VerifyEmail');
  })->name('verification.notice');

  // --- Google Calendar ---
  Route::get('/auth/calendar/connect', [GoogleCalendarController::class, 'connect'])->name('calendar.connect');
  Route::get('/auth/calendar/callback', [GoogleCalendarController::class, 'callback'])->name('calendar.callback');

  // -----------------------------------------------------------
  // 3. ONBOARDING (Scenario A: New User)
  // -----------------------------------------------------------
  // This uses your OnboardingController exactly as you wrote it.
  Route::prefix('onboarding')
    ->middleware(['verified', 'throttle:6,1'])
    ->group(function () {
      Route::get('/', [OnboardingController::class, 'showForm'])->name('onboarding.profile');
      Route::post('/complete', [OnboardingController::class, 'store'])->name('onboarding.complete.store');
    });
  Route::get('/onboarding/qualifications', [OnboardingController::class, 'qualifications'])
    ->middleware('verified')->name('onboarding.qualifications');
  Route::middleware('verified')->group(function () {
    Route::get('/onboarding/availability', [OnboardingController::class, 'availability'])->name('onboarding.availability');
    Route::put('/onboarding/availability', [OnboardingController::class, 'saveAvailability'])->name('onboarding.availability.save');
    Route::get('/onboarding/calendar', [OnboardingController::class, 'calendar'])->name('onboarding.calendar');
  });

  // -----------------------------------------------------------
  // 4. MAIN APP (Scenario B: Existing User)
  // -----------------------------------------------------------
  Route::middleware([EnsureOnboardingComplete::class])->group(function () {

    Route::post('/api/scan-problem', [GeminiController::class, 'scan'])->middleware('throttle:10,1');
    Route::post('/api/plan-project', [GeminiController::class, 'plan'])->middleware('throttle:10,1');

    // --- DASHBOARD ---
    Route::get('/app', [DashboardController::class, 'index'])->name('dashboard');
    Route::post('/provider-suggestions', [ProviderSuggestionController::class, 'index'])->middleware('throttle:60,1,discovery')->name('provider-suggestions.index');
    Route::post('/job-location/resolve', [\App\Http\Controllers\JobLocationController::class, 'resolve'])->middleware('throttle:30,1,job-location')->name('job-location.resolve');
    Route::post('/notifications/{notification}/open', [NotificationController::class, 'open'])->name('notifications.open');

    // --- BOOKINGS ---
    Route::post('/bookings', [BookingController::class, 'store'])->name('bookings.store');
    Route::post('/providers/{profile}/booking-slots', [BookingController::class, 'availableSlots'])->middleware('throttle:60,1,booking-slots')->name('bookings.slots');
    Route::post('/bookings/{id}/approve', [BookingController::class, 'approve'])->name('bookings.approve');
    Route::post('/bookings/{id}/sync-calendar', [BookingController::class, 'syncCalendarEvent'])->middleware('throttle:6,1')->name('bookings.sync-calendar');
    Route::post('/bookings/{id}/reject', [BookingController::class, 'reject'])->name('bookings.reject');
    Route::post('/bookings/{id}/complete', [BookingController::class, 'complete'])->name('bookings.complete');
    Route::get('/bookings/{id}', [BookingWorkflowController::class, 'show'])->name('bookings.show');
    Route::post('/bookings/{id}/accept-completion', [BookingWorkflowController::class, 'accept']);
    Route::post('/bookings/{id}/report-issue', [BookingWorkflowController::class, 'dispute']);
    Route::post('/bookings/{id}/payment-method', [BookingWorkflowController::class, 'choosePayment']);
    Route::post('/bookings/{id}/report-payment', [BookingWorkflowController::class, 'reportPayment']);
    Route::post('/bookings/{id}/confirm-payment', [BookingWorkflowController::class, 'confirmPayment']);
    Route::get('/bookings/{id}/gcash-qr', [BookingWorkflowController::class, 'qrImage']);

    // --- SETTINGS ---
    Route::get('/settings/payment-history', PaymentHistoryController::class)->name('payment-history');
    Route::get('/settings', function (Request $request, \App\Services\ServiceQualificationStatus $qualifications) {
      $profile = $request->user()->repairerProfile?->load(['location', 'skills']);
      $qrPath = $profile?->gcash_qr_path;
      return Inertia::render('Settings', [
        'hasGcashQr' => $qrPath && Storage::disk('local')->exists($qrPath),
        'hasGoogleLogin' => (bool) $request->user()->google_subject,
        'accountLocation' => $request->user()->location,
        'providerProfile' => $profile?->only(['id', 'business_name', 'bio', 'location', 'skills', 'service_areas']),
        'serviceQualifications' => $profile ? $qualifications->forRegisteredServices($profile) : [],
        'availableSkills' => Skill::catalog()->get(['id', 'name', 'slug', 'service_group', 'description', 'is_active'])
          ->concat($request->user()->repairerProfile?->skills ?? collect())
          ->unique('id')->values(),
      ]);
    })->name('settings');
    Route::put('/settings/profile', [AccountProfileController::class, 'updateClient']);
    Route::put('/settings/provider-profile', [AccountProfileController::class, 'updateProvider']);
    Route::post('/provider/gcash-qr', [ProviderGcashQrController::class, 'store']);
    Route::delete('/provider/gcash-qr', [ProviderGcashQrController::class, 'destroy']);
    Route::get('/provider/gcash-qr/image', [ProviderGcashQrController::class, 'image']);

    Route::prefix('provider/tesda-qualifications')->name('tesda.')->group(function () {
      Route::get('/', [TesdaQualificationController::class, 'index'])->name('index');
      Route::post('/', [TesdaQualificationController::class, 'store'])->middleware('throttle:10,1')->name('store');
      Route::get('/{qualification}/image', [TesdaQualificationController::class, 'image'])->name('image');
      Route::post('/{qualification}/submit', [TesdaQualificationController::class, 'submit'])->middleware('throttle:10,1')->name('submit');
      Route::post('/{qualification}/consent', [TesdaQualificationController::class, 'updateConsent'])->name('consent');
      Route::post('/{qualification}/privacy', [TesdaQualificationController::class, 'privacyAction'])->name('privacy');
      Route::delete('/{qualification}/image', [TesdaQualificationController::class, 'removeImage'])->name('image.remove');
      Route::post('/{qualification}/retry', [TesdaQualificationController::class, 'retry'])->middleware('throttle:10,1')->name('retry');
      Route::post('/{qualification}/clarification', [TesdaQualificationController::class, 'respond'])->middleware('throttle:10,1')->name('clarification');
      Route::delete('/{qualification}', [TesdaQualificationController::class, 'destroy'])->name('destroy');
    });

    // --- REPAIRER UPGRADE (For existing customers) ---
    // This is the "Become a Repairer" button for someone who is ALREADY a customer.
    // It uses RepairerController, NOT OnboardingController.
    Route::get('/become-repairer', [RepairerController::class, 'create'])->name('repairer.create');
    Route::post('/become-repairer', [RepairerController::class, 'store'])->name('repairer.store');

    // --- REPAIRER MANAGEMENT ---
    Route::get('/repairer/availability', [RepairerAvailabilityController::class, 'edit'])->name('availability.edit');
    Route::put('/repairer/availability', [RepairerAvailabilityController::class, 'update'])->name('availability.update');

    Route::get('/test-chat/{bookingId}', [ChatController::class, 'show'])->whereNumber('bookingId')->name('chat.test');

    // 2. The API Endpoints (Used by the form to send data)
    // Note: We define these in web.php so they share the user session automatically
    Route::post('/api/messages/{bookingId}', [ChatController::class, 'sendMessage'])->name('chat.send');
    Route::get('/api/messages/{bookingId}', [ChatController::class, 'fetchMessages'])->name('chat.fetch');
    Route::post('/api/bookings/{bookingId}/messages', [ChatController::class, 'sendMessage']);
    Route::get('/api/bookings/{bookingId}/messages', [ChatController::class, 'fetchMessages']);

    Route::post('/bookings/{id}/review', [BookingController::class, 'storeReview'])->name('bookings.review');
  });
});
