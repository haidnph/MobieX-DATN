<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (! Schema::hasTable('product_status_histories')) {
            Schema::create('product_status_histories', function (Blueprint $table) {
                $table->id();
                $table->foreignId('product_id')->constrained('products')->cascadeOnDelete();
                $table->foreignId('changed_by_user_id')->nullable()->constrained('users')->nullOnDelete();
                $table->string('from_status', 32)->nullable();
                $table->string('to_status', 32);
                $table->string('action', 50)->default('status_changed');
                $table->string('reason', 255)->nullable();
                $table->json('metadata')->nullable();
                $table->timestamps();

                $table->index(['product_id', 'created_at'], 'idx_product_status_hist_prod_time');
            });
        }
    }

    public function down(): void
    {
        Schema::dropIfExists('product_status_histories');
    }
};
