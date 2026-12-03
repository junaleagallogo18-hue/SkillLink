<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration {
    public function up(): void
    {
        Schema::create('tesda_clarification_responses', function (Blueprint $table) {
            $table->id();
            $table->foreignId('tesda_qualification_id')->unique()->constrained()->cascadeOnDelete();
            $table->foreignId('replacement_id')->nullable()->unique()->constrained('tesda_qualifications')->restrictOnDelete();
            $table->text('explanation');
            $table->timestamp('created_at');
        });

        Schema::table('user_notifications', function (Blueprint $table) {
            $table->unsignedBigInteger('booking_id')->nullable()->change();
            $table->foreignId('tesda_qualification_id')->nullable()->constrained()->cascadeOnDelete();
        });
    }

    public function down(): void
    {
        DB::table('user_notifications')->whereNotNull('tesda_qualification_id')->delete();
        Schema::table('user_notifications', function (Blueprint $table) {
            $table->dropConstrainedForeignId('tesda_qualification_id');
            $table->unsignedBigInteger('booking_id')->nullable(false)->change();
        });
        Schema::dropIfExists('tesda_clarification_responses');
    }
};
