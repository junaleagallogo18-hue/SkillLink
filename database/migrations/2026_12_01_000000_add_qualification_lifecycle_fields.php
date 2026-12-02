<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration {
    public function up(): void
    {
        Schema::table('tesda_qualifications', function (Blueprint $table) {
            $table->timestamp('consented_at')->nullable();
            $table->string('consent_version', 40)->nullable();
            $table->uuid('screening_attempt')->nullable();
            $table->timestamp('image_removed_at')->nullable();
        });
    }

    public function down(): void
    {
        Schema::table('tesda_qualifications', fn (Blueprint $table) => $table->dropColumn([
            'consented_at', 'consent_version', 'screening_attempt', 'image_removed_at',
        ]));
    }
};
