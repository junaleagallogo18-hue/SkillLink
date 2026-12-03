<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration {
    public function up(): void
    {
        Schema::table('tesda_qualifications', function (Blueprint $table) {
            // Historic cases already entered the review queue.
            $table->boolean('awaiting_provider_confirmation')->default(false);
            $table->json('provider_confirmed_details')->nullable();
            $table->timestamp('provider_confirmed_at')->nullable();
        });
    }

    public function down(): void
    {
        Schema::table('tesda_qualifications', function (Blueprint $table) {
            $table->dropColumn(['awaiting_provider_confirmation', 'provider_confirmed_details', 'provider_confirmed_at']);
        });
    }
};
