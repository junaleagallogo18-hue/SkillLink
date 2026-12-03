<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('bookings', function (Blueprint $table) {
            $table->uuid('google_calendar_export_key')->nullable();
            $table->index(['repairer_profile_id', 'status', 'scheduled_at'], 'bookings_provider_reservation_index');
        });
        Schema::table('users', function (Blueprint $table) {
            $table->boolean('google_calendar_reconnect_required')->default(false);
        });
    }

    public function down(): void
    {
        Schema::table('bookings', function (Blueprint $table) {
            $table->dropIndex('bookings_provider_reservation_index');
            $table->dropColumn('google_calendar_export_key');
        });
        Schema::table('users', function (Blueprint $table) {
            $table->dropColumn('google_calendar_reconnect_required');
        });
    }
};
