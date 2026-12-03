<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class UserNotification extends Model
{
    protected $fillable = ['user_id', 'booking_id', 'message_id', 'tesda_qualification_id', 'type', 'event_key', 'read_at'];

    protected $casts = ['read_at' => 'datetime'];

    public function booking()
    {
        return $this->belongsTo(Booking::class);
    }

    public function qualification()
    {
        return $this->belongsTo(TesdaQualification::class, 'tesda_qualification_id');
    }
}
