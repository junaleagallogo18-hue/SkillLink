<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class TesdaQualification extends Model
{
    public const CONSENT_VERSION = 'gemini-screening-v1';
    public const SCREENING_RECOVERY_MINUTES = 2;
    public const SCREENING_STATUSES = ['uploaded', 'processing', 'screening_complete', 'needs_clarification', 'processing_failed'];
    public const REVIEW_STATUSES = ['pending', 'follow_up', 'registry_match', 'unconfirmed'];
    public const TRANSCRIBED_FIELDS = [
        'document_type', 'holder_name', 'certificate_number', 'qualification_title',
        'nc_level', 'issue_date', 'expiry_date', 'issuing_office',
    ];

    protected $fillable = ['repairer_profile_id', 'image_path', 'image_mime', 'processing_status', 'verification_status', 'extracted_details', 'issues', 'failure_reason', 'reviewed_by', 'reviewed_at', 'review_note', 'registry_source', 'registry_reference', 'registry_checked_on', 'registry_result'];

    protected $casts = ['extracted_details' => 'array', 'issues' => 'array', 'reviewed_at' => 'datetime'];

    protected $hidden = ['image_path', 'screening_attempt'];

    public function screeningIsActive(): bool
    {
        return $this->processing_status === 'processing'
            && $this->updated_at?->gt(now()->subMinutes(self::SCREENING_RECOVERY_MINUTES));
    }

    public function canRetryScreening(): bool
    {
        return ! $this->image_removed_at
            && in_array($this->processing_status, ['uploaded', 'processing_failed', 'processing'], true)
            && ! $this->screeningIsActive();
    }

    public function canRemoveImage(): bool
    {
        return ! $this->image_removed_at && ! $this->screeningIsActive()
            && in_array($this->verification_status, ['registry_match', 'unconfirmed'], true);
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
}
