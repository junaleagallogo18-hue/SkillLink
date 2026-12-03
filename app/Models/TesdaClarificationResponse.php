<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class TesdaClarificationResponse extends Model
{
    const UPDATED_AT = null;

    protected $fillable = ['explanation', 'replacement_id'];

    public function replacement(): BelongsTo
    {
        return $this->belongsTo(TesdaQualification::class, 'replacement_id');
    }
}
