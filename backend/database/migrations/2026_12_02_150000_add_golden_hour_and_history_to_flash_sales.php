<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('flash_sales', function (Blueprint $table) {
            if (! Schema::hasColumn('flash_sales', 'campaign_type')) {
                $table->string('campaign_type', 30)->default('flash_sale')->after('slug');
            }
            if (! Schema::hasColumn('flash_sales', 'golden_hour_slot')) {
                $table->string('golden_hour_slot', 40)->nullable()->after('campaign_type');
            }
        });

        if (! Schema::hasTable('flash_sale_histories')) {
            Schema::create('flash_sale_histories', function (Blueprint $table) {
                $table->id();
                $table->foreignId('flash_sale_id')->constrained('flash_sales')->cascadeOnDelete();
                $table->foreignId('actor_id')->nullable()->constrained('users')->nullOnDelete();
                $table->string('action', 40);
                $table->string('summary', 500)->nullable();
                $table->json('changes')->nullable();
                $table->timestamp('created_at')->useCurrent();

                $table->index(['flash_sale_id', 'created_at'], 'idx_fs_histories_sale_created');
            });
        }
    }

    public function down(): void
    {
        Schema::dropIfExists('flash_sale_histories');
        Schema::table('flash_sales', function (Blueprint $table) {
            if (Schema::hasColumn('flash_sales', 'golden_hour_slot')) {
                $table->dropColumn('golden_hour_slot');
            }
            if (Schema::hasColumn('flash_sales', 'campaign_type')) {
                $table->dropColumn('campaign_type');
            }
        });
    }
};
