<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Run the migrations.
     * TC-08.10: Cho phép một đơn hàng chứa nhiều dòng order_items cho cùng một biến thể
     * (khi một phần số lượng được mua với giá Flash Sale, phần còn lại với giá thường).
     */
    public function up(): void
    {
        Schema::table('order_items', function (Blueprint $table) {
            $table->dropUnique('uq_order_items_order_variant');
            $table->index(['order_id', 'product_variant_id'], 'idx_order_items_order_variant');
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::table('order_items', function (Blueprint $table) {
            $table->dropIndex('idx_order_items_order_variant');
            $table->unique(['order_id', 'product_variant_id'], 'uq_order_items_order_variant');
        });
    }
};
