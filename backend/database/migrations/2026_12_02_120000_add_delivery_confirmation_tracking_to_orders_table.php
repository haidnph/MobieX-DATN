<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (Schema::hasTable('orders')) {
            Schema::table('orders', function (Blueprint $table) {
                if (! Schema::hasColumn('orders', 'dispatched_at')) {
                    $table->timestamp('dispatched_at')->nullable()->after('attention_flagged_at');
                }
                if (! Schema::hasColumn('orders', 'carrier_delivery_status')) {
                    $table->string('carrier_delivery_status', 40)->nullable()->after('dispatched_at');
                }
                if (! Schema::hasColumn('orders', 'carrier_delivered_at')) {
                    $table->timestamp('carrier_delivered_at')->nullable()->after('carrier_delivery_status');
                }
                if (! Schema::hasColumn('orders', 'carrier_delivery_proof')) {
                    $table->string('carrier_delivery_proof', 255)->nullable()->after('carrier_delivered_at');
                }
                if (! Schema::hasColumn('orders', 'customer_confirmed_received_at')) {
                    $table->timestamp('customer_confirmed_received_at')->nullable()->after('carrier_delivery_proof');
                }
                if (! Schema::hasColumn('orders', 'auto_complete_due_at')) {
                    $table->timestamp('auto_complete_due_at')->nullable()->after('customer_confirmed_received_at');
                }
                if (! Schema::hasColumn('orders', 'auto_complete_notified_at')) {
                    $table->timestamp('auto_complete_notified_at')->nullable()->after('auto_complete_due_at');
                }
                if (! Schema::hasColumn('orders', 'auto_completed_at')) {
                    $table->timestamp('auto_completed_at')->nullable()->after('auto_complete_notified_at');
                }
                if (! Schema::hasColumn('orders', 'auto_complete_reason')) {
                    $table->string('auto_complete_reason', 255)->nullable()->after('auto_completed_at');
                }

                $table->index(['status', 'auto_complete_due_at', 'auto_completed_at'], 'idx_orders_auto_complete_due');
            });
        }
    }

    public function down(): void
    {
        if (Schema::hasTable('orders')) {
            Schema::table('orders', function (Blueprint $table) {
                $table->dropIndex('idx_orders_auto_complete_due');
                foreach ([
                    'dispatched_at',
                    'carrier_delivery_status',
                    'carrier_delivered_at',
                    'carrier_delivery_proof',
                    'customer_confirmed_received_at',
                    'auto_complete_due_at',
                    'auto_complete_notified_at',
                    'auto_completed_at',
                    'auto_complete_reason',
                ] as $col) {
                    if (Schema::hasColumn('orders', $col)) {
                        $table->dropColumn($col);
                    }
                }
            });
        }
    }
};
