<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (Schema::hasTable('orders') && ! Schema::hasColumn('orders', 'attention_flag')) {
            Schema::table('orders', function (Blueprint $table) {
                $table->string('attention_flag', 60)->nullable()->after('cancel_reason');
                $table->timestamp('attention_flagged_at')->nullable()->after('attention_flag');

                $table->index(['attention_flag', 'status'], 'idx_orders_attention_status');
                $table->index(['shipper_id', 'status'], 'idx_orders_shipper_status');
            });
        }

        if (! Schema::hasTable('order_bulk_batches')) {
            Schema::create('order_bulk_batches', function (Blueprint $table) {
                $table->id();
                $table->string('batch_code', 50)->unique('uq_order_bulk_batches_code');
                $table->string('idempotency_key', 120)->nullable();
                $table->foreignId('user_id')->nullable()->constrained('users')->nullOnDelete();
                $table->string('action', 40);
                $table->string('target_status', 40)->nullable();
                $table->enum('selection_mode', ['ids', 'filtered'])->default('ids');
                $table->json('filter_snapshot')->nullable();
                $table->json('parameters')->nullable();
                $table->enum('status', ['queued', 'processing', 'completed', 'partial_failed', 'failed'])->default('queued');
                $table->unsignedInteger('total_requested')->default(0);
                $table->unsignedInteger('eligible_count')->default(0);
                $table->unsignedInteger('processed_count')->default(0);
                $table->unsignedInteger('success_count')->default(0);
                $table->unsignedInteger('failed_count')->default(0);
                $table->unsignedInteger('skipped_count')->default(0);
                $table->unsignedInteger('duration_ms')->nullable();
                $table->timestamp('started_at')->nullable();
                $table->timestamp('finished_at')->nullable();
                $table->timestamps();

                $table->unique(['user_id', 'idempotency_key'], 'uq_bulk_batch_user_idempotency');
                $table->index(['status', 'created_at'], 'idx_bulk_batch_status_created');
                $table->index(['user_id', 'created_at'], 'idx_bulk_batch_user_created');
            });
        }

        if (! Schema::hasTable('order_bulk_batch_items')) {
            Schema::create('order_bulk_batch_items', function (Blueprint $table) {
                $table->id();
                $table->foreignId('batch_id')->constrained('order_bulk_batches')->cascadeOnDelete();
                $table->unsignedBigInteger('order_id')->nullable();
                $table->string('order_code', 50)->nullable();
                $table->enum('validation_bucket', ['eligible', 'ineligible', 'not_found', 'already_processed', 'conflict']);
                $table->enum('execution_status', ['pending', 'success', 'skipped', 'failed'])->default('pending');
                $table->string('from_status', 40)->nullable();
                $table->string('to_status', 40)->nullable();
                $table->string('reason_code', 80)->nullable();
                $table->string('message', 500)->nullable();
                $table->unsignedSmallInteger('attempts')->default(0);
                $table->boolean('retryable')->default(false);
                $table->timestamp('processed_at')->nullable();
                $table->timestamps();

                $table->unique(['batch_id', 'order_id'], 'uq_bulk_item_batch_order');
                $table->index(['batch_id', 'execution_status'], 'idx_bulk_item_batch_exec');
                $table->index('order_id', 'idx_bulk_item_order');
            });
        }

        if (! Schema::hasTable('order_automation_rules')) {
            Schema::create('order_automation_rules', function (Blueprint $table) {
                $table->id();
                $table->string('code', 80)->unique('uq_automation_rule_code');
                $table->string('name', 150);
                $table->text('description')->nullable();
                $table->string('trigger_event', 80);
                $table->json('conditions')->nullable();
                $table->string('action_type', 60);
                $table->json('action_config')->nullable();
                $table->unsignedInteger('priority')->default(100);
                $table->boolean('is_active')->default(false);
                $table->boolean('is_high_impact')->default(false);
                $table->boolean('require_confirmation')->default(false);
                $table->foreignId('created_by')->nullable()->constrained('users')->nullOnDelete();
                $table->foreignId('updated_by')->nullable()->constrained('users')->nullOnDelete();
                $table->timestamp('last_executed_at')->nullable();
                $table->unsignedInteger('execution_count')->default(0);
                $table->unsignedInteger('failure_count')->default(0);
                $table->timestamps();

                $table->index(['trigger_event', 'is_active', 'priority'], 'idx_automation_trigger_active');
            });
        }

        if (! Schema::hasTable('order_automation_executions')) {
            Schema::create('order_automation_executions', function (Blueprint $table) {
                $table->id();
                $table->foreignId('rule_id')->nullable()->constrained('order_automation_rules')->nullOnDelete();
                $table->foreignId('order_id')->nullable()->constrained('orders')->nullOnDelete();
                $table->string('order_code', 50)->nullable();
                $table->string('trigger_event', 80);
                $table->string('event_key', 160);
                $table->string('idempotency_key', 220)->nullable()->unique('uq_automation_exec_idempotency');
                $table->enum('execution_mode', ['auto', 'dry_run', 'manual_retry'])->default('auto');
                $table->enum('status', ['success', 'skipped', 'failed', 'dry_run']);
                $table->string('from_status', 40)->nullable();
                $table->string('to_status', 40)->nullable();
                $table->string('error_type', 40)->nullable();
                $table->string('message', 500)->nullable();
                $table->json('context_snapshot')->nullable();
                $table->unsignedInteger('duration_ms')->nullable();
                $table->foreignId('executed_by')->nullable()->constrained('users')->nullOnDelete();
                $table->timestamp('created_at')->useCurrent();

                $table->index(['rule_id', 'created_at'], 'idx_auto_exec_rule_created');
                $table->index(['order_id', 'created_at'], 'idx_auto_exec_order_created');
                $table->index(['status', 'created_at'], 'idx_auto_exec_status_created');
            });
        }

        if (! Schema::hasTable('order_operation_audits')) {
            Schema::create('order_operation_audits', function (Blueprint $table) {
                $table->id();
                $table->enum('actor_type', ['admin', 'automation', 'system']);
                $table->foreignId('actor_id')->nullable()->constrained('users')->nullOnDelete();
                $table->foreignId('order_id')->nullable()->constrained('orders')->nullOnDelete();
                $table->string('order_code', 50)->nullable();
                $table->foreignId('batch_id')->nullable()->constrained('order_bulk_batches')->nullOnDelete();
                $table->foreignId('rule_id')->nullable()->constrained('order_automation_rules')->nullOnDelete();
                $table->string('action', 60);
                $table->string('from_status', 40)->nullable();
                $table->string('to_status', 40)->nullable();
                $table->enum('status', ['success', 'skipped', 'failed']);
                $table->string('reason_code', 80)->nullable();
                $table->string('message', 500)->nullable();
                $table->json('metadata')->nullable();
                $table->timestamp('created_at')->useCurrent();

                $table->index(['order_id', 'created_at'], 'idx_op_audit_order_created');
                $table->index(['actor_type', 'created_at'], 'idx_op_audit_actor_created');
                $table->index(['batch_id', 'created_at'], 'idx_op_audit_batch_created');
            });
        }
    }

    public function down(): void
    {
        Schema::dropIfExists('order_operation_audits');
        Schema::dropIfExists('order_automation_executions');
        Schema::dropIfExists('order_automation_rules');
        Schema::dropIfExists('order_bulk_batch_items');
        Schema::dropIfExists('order_bulk_batches');

        if (Schema::hasTable('orders') && Schema::hasColumn('orders', 'attention_flag')) {
            Schema::table('orders', function (Blueprint $table) {
                $table->dropIndex('idx_orders_attention_status');
                $table->dropIndex('idx_orders_shipper_status');
                $table->dropColumn(['attention_flag', 'attention_flagged_at']);
            });
        }
    }
};
