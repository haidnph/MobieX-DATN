<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('users', function (Blueprint $table): void {
            if (! Schema::hasColumn('users', 'lock_type')) {
                $table->string('lock_type', 20)->nullable()->after('locked_at');
            }
            if (! Schema::hasColumn('users', 'locked_until')) {
                $table->timestamp('locked_until')->nullable()->after('lock_type');
            }
            $table->index(['is_active', 'lock_type', 'locked_until'], 'idx_users_temp_lock_expiry');
        });

        Schema::table('user_lock_histories', function (Blueprint $table): void {
            if (! Schema::hasColumn('user_lock_histories', 'actor_type')) {
                $table->string('actor_type', 20)->default('admin')->after('actor_id');
            }
            if (! Schema::hasColumn('user_lock_histories', 'lock_type')) {
                $table->string('lock_type', 20)->nullable()->after('action');
            }
            if (! Schema::hasColumn('user_lock_histories', 'locked_until')) {
                $table->timestamp('locked_until')->nullable()->after('lock_type');
            }
        });
    }

    public function down(): void
    {
        Schema::table('user_lock_histories', function (Blueprint $table): void {
            $columns = array_values(array_filter(
                ['actor_type', 'lock_type', 'locked_until'],
                fn (string $col): bool => Schema::hasColumn('user_lock_histories', $col),
            ));
            if ($columns !== []) {
                $table->dropColumn($columns);
            }
        });

        Schema::table('users', function (Blueprint $table): void {
            $table->dropIndex('idx_users_temp_lock_expiry');
            $columns = array_values(array_filter(
                ['lock_type', 'locked_until'],
                fn (string $col): bool => Schema::hasColumn('users', $col),
            ));
            if ($columns !== []) {
                $table->dropColumn($columns);
            }
        });
    }
};
