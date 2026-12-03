<?php

namespace App\Models;

use Illuminate\Contracts\Auth\MustVerifyEmail;
use Illuminate\Database\Eloquent\Casts\Attribute;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Foundation\Auth\User as Authenticatable;
use Illuminate\Notifications\Notifiable;
use Illuminate\Support\Facades\Crypt;
use App\Notifications\VerifyEmail;
use Illuminate\Database\Eloquent\Relations\HasOne;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use App\Models\Location;

class User extends Authenticatable implements MustVerifyEmail
{
    use HasFactory, Notifiable;

    protected $primaryKey = 'user_id';

    protected $appends = ['is_repairer', 'id'];

    protected $fillable = [
        'name',
        'email',
        'password',
        'role', // 👈 ADDED: Necessary for OnboardingController to set 'repairer' vs 'customer'
        'gender',
        'location_id',
        'date_of_birth',
        'google_calendar_token',
        'google_refresh_token',
        'google_token_expires_in',
        'google_calendar_reconnect_required',
    ];

    protected $hidden = [
        'password',
        'remember_token',
        'google_subject',
        'google_calendar_token',
        'google_refresh_token',
        'google_token_expires_in',
        'google_calendar_reconnect_required',
    ];

    protected function casts(): array
    {
        return [
            'email_verified_at' => 'datetime',
            'password' => 'hashed',
            'is_admin' => 'boolean',
            'google_calendar_reconnect_required' => 'boolean',
        ];
    }

    protected function googleCalendarToken(): Attribute
    {
        return $this->googleToken();
    }

    protected function googleRefreshToken(): Attribute
    {
        return $this->googleToken();
    }

    public function hasGoogleCalendarConnection(): bool
    {
        return ! empty($this->attributes['google_refresh_token']);
    }

    public function googleCalendarStatus(): string
    {
        if ($this->google_calendar_reconnect_required) {
            return 'reconnect_required';
        }

        return $this->hasGoogleCalendarConnection() ? 'connected' : 'not_connected';
    }

    private function googleToken(): Attribute
    {
        $prefix = 'encrypted:';

        // Existing Calendar connections remain readable during rollout.
        return Attribute::make(
            get: fn (?string $value) => $value !== null && str_starts_with($value, $prefix)
                ? Crypt::decryptString(substr($value, strlen($prefix))) : $value,
            set: fn (?string $value) => $value === null ? null : $prefix.Crypt::encryptString($value),
        );
    }

    public function sendEmailVerificationNotification()
    {
        $this->notify(new VerifyEmail);
    }

    // --- RELATIONSHIPS ---

    public function location(): BelongsTo
    {
        return $this->belongsTo(Location::class);
    }

    public function repairerProfile(): HasOne
    {
        return $this->hasOne(RepairerProfile::class, 'user_id', 'user_id');
    }

    public function bookingsAsCustomer(): HasMany
    {
        return $this->hasMany(Booking::class, 'customer_id', 'user_id');
    }

    // --- ACCESSORS ---

    public function getIsRepairerAttribute(): bool
    {
        return $this->repairerProfile()->exists();
    }

    public function getIdAttribute()
    {
        return $this->user_id;
    }

    // --- ONBOARDING LOGIC ---

    public function profileIsComplete(): bool
    {
        // Added checks for name/DOB to be safe
        return !empty($this->name) &&
            !empty($this->gender) &&
            !empty($this->location_id) &&
            !empty($this->date_of_birth);
    }

    public function roleIsSelected(): bool
    {
        // This logic is fine for now; essentially if the profile is filled, we assume they picked a role.
        return $this->profileIsComplete();
    }

    public function repairerDetailsAreComplete(): bool
    {
        $profile = $this->repairerProfile;

        // 1. If not a repairer (no profile), they are "complete" as a customer.
        if (!$profile) {
            return true;
        }

        // 2. Check Business Name
        if (empty($profile->business_name)) {
            return false;
        }

        // 3. 🛑 FIX: Check SKILLS instead of 'focus_area'
        // We deleted focus_area, so we check if they have selected any skills.
        if ($profile->skills()->count() === 0) {
            return false;
        }

        return true;
    }

    public function hasCompletedMarketplaceOnboarding(): bool
    {
        return $this->profileIsComplete() && $this->repairerDetailsAreComplete();
    }
}
