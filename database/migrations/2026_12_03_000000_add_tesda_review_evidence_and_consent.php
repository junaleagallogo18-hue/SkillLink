<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration {
    public function up(): void
    {
        Schema::create('tesda_qualification_consents', function (Blueprint $table) {
            $table->id();
            $table->foreignId('tesda_qualification_id')->constrained()->cascadeOnDelete();
            $table->string('action', 20);
            $table->string('notice_version', 40);
            $table->json('purposes')->nullable();
            $table->json('notice')->nullable();
            $table->timestamp('created_at');
            $table->index(['tesda_qualification_id', 'id'], 'tesda_consent_latest');
        });
        Schema::table('tesda_qualification_reviews', function (Blueprint $table) {
            $table->string('registry_source', 32)->nullable()->change();
            $table->string('registry_reference', 500)->nullable()->change();
            $table->string('evidence_method', 20)->nullable();
            $table->json('qualification_evidence')->nullable();
        });
    }

    public function down(): void
    {
        // QR decisions have no legacy page reference, so keep those columns nullable on rollback.
        Schema::table('tesda_qualification_reviews', fn (Blueprint $table) => $table->dropColumn([
            'evidence_method', 'qualification_evidence',
        ]));
        Schema::dropIfExists('tesda_qualification_consents');
    }
};
