<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('banners', function (Blueprint $table) {
            if (! Schema::hasColumn('banners', 'target_type')) {
                $table->string('target_type', 30)->nullable()->default('url')->after('target_url');
            }
            if (! Schema::hasColumn('banners', 'target_id')) {
                $table->unsignedBigInteger('target_id')->nullable()->after('target_type');
            }
            if (! Schema::hasColumn('banners', 'impressions_count')) {
                $table->unsignedBigInteger('impressions_count')->default(0)->after('sort_order');
            }
            if (! Schema::hasColumn('banners', 'clicks_count')) {
                $table->unsignedBigInteger('clicks_count')->default(0)->after('impressions_count');
            }
        });
    }

    public function down(): void
    {
        Schema::table('banners', function (Blueprint $table) {
            foreach (['clicks_count', 'impressions_count', 'target_id', 'target_type'] as $col) {
                if (Schema::hasColumn('banners', $col)) {
                    $table->dropColumn($col);
                }
            }
        });
    }
};
