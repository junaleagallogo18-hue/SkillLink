<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration {
    public function up(): void
    {
        Schema::create('admin_access_events', function (Blueprint $table) {
            $table->id();
            $table->string('action', 12);
            $table->foreignId('user_id')->constrained('users', 'user_id')->restrictOnDelete();
            $table->foreignId('replacement_user_id')->nullable()->constrained('users', 'user_id')->restrictOnDelete();
            $table->string('operator', 120);
            $table->text('reason');
            $table->timestamp('created_at');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('admin_access_events');
    }
};
