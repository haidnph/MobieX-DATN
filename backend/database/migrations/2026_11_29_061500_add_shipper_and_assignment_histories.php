<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // 1. Thêm cột shipper_id, recipient_name, recipient_phone vào bảng orders
        Schema::table('orders', function (Blueprint $table) {
            if (! Schema::hasColumn('orders', 'shipper_id')) {
                $table->foreignId('shipper_id')->nullable()->after('user_id')->constrained('users')->nullOnDelete();
                $table->index('shipper_id', 'idx_orders_shipper_id');
            }
            if (! Schema::hasColumn('orders', 'recipient_name')) {
                $table->string('recipient_name', 150)->nullable()->after('shipping_name');
            }
            if (! Schema::hasColumn('orders', 'recipient_phone')) {
                $table->string('recipient_phone', 20)->nullable()->after('shipping_phone');
            }
        });

        // 2. Bảng lịch sử phân công shipper (bất biến)
        if (! Schema::hasTable('order_assignment_histories')) {
            Schema::create('order_assignment_histories', function (Blueprint $table) {
                $table->id();
                $table->foreignId('order_id')->constrained('orders')->cascadeOnDelete();
                $table->foreignId('from_shipper_id')->nullable()->constrained('users')->nullOnDelete();
                $table->foreignId('to_shipper_id')->nullable()->constrained('users')->nullOnDelete();
                $table->foreignId('assigned_by')->nullable()->constrained('users')->nullOnDelete();
                $table->string('note', 255)->nullable();
                $table->timestamp('created_at')->nullable();

                $table->index(['order_id', 'created_at'], 'idx_order_assignment_order_created');
                $table->index('to_shipper_id', 'idx_order_assignment_to_shipper');
            });
        }

        // 3. Bảng lịch sử chỉnh sửa thông tin người nhận (audit log)
        if (! Schema::hasTable('order_recipient_histories')) {
            Schema::create('order_recipient_histories', function (Blueprint $table) {
                $table->id();
                $table->foreignId('order_id')->constrained('orders')->cascadeOnDelete();
                $table->foreignId('updated_by')->nullable()->constrained('users')->nullOnDelete();
                $table->string('old_name', 150)->nullable();
                $table->string('new_name', 150)->nullable();
                $table->string('old_phone', 20)->nullable();
                $table->string('new_phone', 20)->nullable();
                $table->string('old_address', 255)->nullable();
                $table->string('new_address', 255)->nullable();
                $table->timestamp('created_at')->nullable();

                $table->index(['order_id', 'created_at'], 'idx_order_recipient_order_created');
            });
        }
    }

    public function down(): void
    {
        Schema::dropIfExists('order_recipient_histories');
        Schema::dropIfExists('order_assignment_histories');

        Schema::table('orders', function (Blueprint $table) {
            if (Schema::hasColumn('orders', 'shipper_id')) {
                $table->dropForeign(['shipper_id']);
                $table->dropColumn('shipper_id');
            }
            if (Schema::hasColumn('orders', 'recipient_name')) {
                $table->dropColumn('recipient_name');
            }
            if (Schema::hasColumn('orders', 'recipient_phone')) {
                $table->dropColumn('recipient_phone');
            }
        });
    }
};
