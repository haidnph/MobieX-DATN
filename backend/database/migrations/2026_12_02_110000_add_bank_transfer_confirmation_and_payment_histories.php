<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (Schema::hasTable('payments')) {
            Schema::table('payments', function (Blueprint $table) {
                if (! Schema::hasColumn('payments', 'verified_by_user_id')) {
                    $table->foreignId('verified_by_user_id')->nullable()->after('gateway_transaction_id')->constrained('users')->nullOnDelete();
                }
                if (! Schema::hasColumn('payments', 'verification_mode')) {
                    $table->string('verification_mode', 40)->nullable()->after('verified_by_user_id');
                }
                if (! Schema::hasColumn('payments', 'received_amount')) {
                    $table->decimal('received_amount', 14, 2)->nullable()->after('amount');
                }
                if (! Schema::hasColumn('payments', 'verification_note')) {
                    $table->text('verification_note')->nullable()->after('verification_mode');
                }
            });
        }

        if (! Schema::hasTable('payment_status_histories')) {
            Schema::create('payment_status_histories', function (Blueprint $table) {
                $table->id();
                $table->foreignId('payment_id')->constrained('payments')->cascadeOnDelete();
                $table->foreignId('order_id')->constrained('orders')->cascadeOnDelete();
                $table->foreignId('user_id')->nullable()->constrained('users')->nullOnDelete();
                $table->string('from_status', 40)->nullable();
                $table->string('to_status', 40);
                $table->string('verification_mode', 40)->nullable();
                $table->decimal('received_amount', 14, 2)->nullable();
                $table->string('gateway_transaction_id', 100)->nullable();
                $table->text('note')->nullable();
                $table->timestamp('created_at')->nullable();

                $table->index(['order_id', 'created_at'], 'idx_payment_status_hist_order');
                $table->index(['payment_id', 'created_at'], 'idx_payment_status_hist_payment');
            });
        }
    }

    public function down(): void
    {
        Schema::dropIfExists('payment_status_histories');

        if (Schema::hasTable('payments')) {
            Schema::table('payments', function (Blueprint $table) {
                foreach (['verified_by_user_id', 'verification_mode', 'received_amount', 'verification_note'] as $col) {
                    if (Schema::hasColumn('payments', $col)) {
                        if ($col === 'verified_by_user_id') {
                            $table->dropConstrainedForeignId('verified_by_user_id');
                        } else {
                            $table->dropColumn($col);
                        }
                    }
                }
            });
        }
    }
};
