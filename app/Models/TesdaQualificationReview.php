<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class TesdaQualificationReview extends Model
{
    public $timestamps = false;

    // History is written only by the authorized review transaction, not mass assignment.
    protected $guarded = ['*'];

    protected $casts = ['reviewed_at' => 'datetime', 'qualification_evidence' => 'array'];

    public function qualification(): BelongsTo
    {
        return $this->belongsTo(TesdaQualification::class, 'tesda_qualification_id');
    }

    public function reviewer(): BelongsTo
    {
        return $this->belongsTo(User::class, 'reviewer_id', 'user_id');
    }
}
