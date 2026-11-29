<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Run the migrations.
     */
    public function up(): void
    {
        if (! Schema::hasColumn('user_addresses', 'latitude')) {
            Schema::table('user_addresses', function (Blueprint $table) {
                $table->decimal('latitude', 10, 7)->nullable()->after('address_line');
                $table->decimal('longitude', 10, 7)->nullable()->after('latitude');
            });
        }

        if (Schema::hasTable('orders') && ! Schema::hasColumn('orders', 'shipping_latitude')) {
            Schema::table('orders', function (Blueprint $table) {
                $table->decimal('shipping_latitude', 10, 7)->nullable()->after('shipping_address_line');
                $table->decimal('shipping_longitude', 10, 7)->nullable()->after('shipping_latitude');
            });
        }
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        if (Schema::hasColumn('user_addresses', 'latitude')) {
            Schema::table('user_addresses', function (Blueprint $table) {
                $table->dropColumn(['latitude', 'longitude']);
            });
        }

        if (Schema::hasTable('orders') && Schema::hasColumn('orders', 'shipping_latitude')) {
            Schema::table('orders', function (Blueprint $table) {
                $table->dropColumn(['shipping_latitude', 'shipping_longitude']);
            });
        }
    }
};
