<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Run the migrations.
     */
    public function up(): void
    {
        if (! Schema::hasColumn('product_variants', 'combination_hash')) {
            Schema::table('product_variants', function (Blueprint $table) {
                $table->string('combination_hash', 64)->nullable()->after('option_signature');
                $table->index(['product_id', 'combination_hash'], 'idx_product_variants_combination_hash');
            });
        }

        // Backfill combination_hash for existing records
        if (Schema::hasTable('product_variant_attribute_values')) {
            $variants = DB::table('product_variants')->get();
            foreach ($variants as $variant) {
                $valueIds = DB::table('product_variant_attribute_values')
                    ->where('product_variant_id', $variant->id)
                    ->pluck('attribute_value_id')
                    ->map(fn ($id) => (int) $id)
                    ->sort()
                    ->values()
                    ->all();

                if (! empty($valueIds)) {
                    $hash = hash('sha256', implode(',', $valueIds));
                    DB::table('product_variants')
                        ->where('id', $variant->id)
                        ->update(['combination_hash' => $hash]);
                }
            }
        }
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        if (Schema::hasColumn('product_variants', 'combination_hash')) {
            Schema::table('product_variants', function (Blueprint $table) {
                $table->dropIndex('idx_product_variants_combination_hash');
                $table->dropColumn('combination_hash');
            });
        }
    }
};
