<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class TesdaQualificationConsent extends Model
{
    const UPDATED_AT = null;

    protected $fillable = ['action', 'notice_version', 'purposes', 'notice'];

    protected $casts = ['purposes' => 'array', 'notice' => 'array'];
}
