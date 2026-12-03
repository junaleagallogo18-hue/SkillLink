<?php

namespace App\Models;

use App\Support\TesdaCertificatePrivacy;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\Relations\HasOne;

class TesdaQualification extends Model
{
    public const CONSENT_VERSION = 'gemini-screening-v1';
    public const SCREENING_RECOVERY_MINUTES = 2;
    public const SCREENING_STATUSES = ['not_requested', 'unavailable', 'withdrawn', 'uploaded', 'processing', 'screening_complete', 'needs_clarification', 'processing_failed'];
    public const REVIEW_STATUSES = ['pending', 'follow_up', 'registry_match', 'unconfirmed'];
    public const TRANSCRIBED_FIELDS = [
        'document_type', 'holder_name', 'certificate_number', 'qualification_title',
        'nc_level', 'issue_date', 'expiry_date', 'issuing_office', 'coc_competency',
    ];

    protected $fillable = ['repairer_profile_id', 'image_path', 'image_mime', 'processing_status', 'verification_status', 'extracted_details', 'issues', 'failure_reason', 'reviewed_by', 'reviewed_at', 'review_note', 'registry_source', 'registry_reference', 'registry_checked_on', 'registry_result'];

    protected $casts = [
        'extracted_details' => 'array', 'issues' => 'array', 'reviewed_at' => 'datetime',
        'awaiting_provider_confirmation' => 'boolean', 'provider_confirmed_details' => 'array',
        'provider_confirmed_at' => 'datetime',
    ];

    protected $hidden = ['image_path', 'screening_attempt'];

    public function screeningIsActive(): bool
    {
        return $this->processing_status === 'processing'
            && $this->updated_at?->gt(now()->subMinutes(self::SCREENING_RECOVERY_MINUTES));
    }

    public function transcriptionSource(): ?string
    {
        if (empty($this->extracted_details)) {
            return null;
        }

        return ($this->extracted_details['_source'] ?? null) === 'local_ocr' ? 'local_ocr' : 'gemini';
    }

    public function canRemoveImage(): bool
    {
        return ! $this->image_removed_at && ! $this->screeningIsActive()
            && in_array($this->verification_status, ['registry_match', 'unconfirmed'], true);
    }

    public function clarificationResponse(): HasOne
    {
        return $this->hasOne(TesdaClarificationResponse::class);
    }

    public function replacementFor(): HasOne
    {
        return $this->hasOne(TesdaClarificationResponse::class, 'replacement_id');
    }

    public function reviewDocument(): self
    {
        return $this->clarificationResponse?->replacement ?? $this;
    }

    public function canRespond(): bool
    {
        return $this->verification_status === 'follow_up' && ! $this->clarificationResponse
            && $this->hasConsent('qualification_review');
    }

    public function needsUpdatedConsent(): bool
    {
        return ! $this->image_removed_at && ! $this->consentWithdrawn() && ! $this->hasConsent('qualification_review');
    }

    public function latestReview(): HasOne
    {
        return $this->hasOne(TesdaQualificationReview::class)->latestOfMany();
    }

    public function repairerProfile(): BelongsTo
    {
        return $this->belongsTo(RepairerProfile::class);
    }

    public function reviewHistory(): HasMany
    {
        return $this->hasMany(TesdaQualificationReview::class)
            ->orderByDesc('reviewed_at')->orderByDesc('id');
    }

    public function consents(): HasMany
    {
        return $this->hasMany(TesdaQualificationConsent::class);
    }

    public function latestConsent(): HasOne
    {
        return $this->hasOne(TesdaQualificationConsent::class)->latestOfMany();
    }

    public function hasConsent(string $purpose): bool
    {
        return $this->latestConsent?->action === 'accepted'
            && in_array($this->latestConsent->notice_version, TesdaCertificatePrivacy::ACCEPTED_REVIEW_VERSIONS, true)
            && in_array($purpose, $this->latestConsent->purposes ?? [], true);
    }

    public function consentWithdrawn(): bool
    {
        return in_array($this->latestConsent?->action, ['withdrawn', 'deletion_requested'], true);
    }
}
