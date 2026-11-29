<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // 1. Thêm các cột khóa tài khoản vào bảng users
        Schema::table('users', function (Blueprint $table) {
            if (! Schema::hasColumn('users', 'locked_at')) {
                $table->timestamp('locked_at')->nullable()->after('is_active');
            }
            if (! Schema::hasColumn('users', 'lock_reason')) {
                $table->string('lock_reason', 500)->nullable()->after('locked_at');
            }
            if (! Schema::hasColumn('users', 'locked_by_user_id')) {
                $table->foreignId('locked_by_user_id')->nullable()->after('lock_reason')->constrained('users')->nullOnDelete();
            }
        });

        // 2. Tạo bảng nhật ký khóa / mở khóa tài khoản (TC-06.07)
        if (! Schema::hasTable('user_lock_histories')) {
            Schema::create('user_lock_histories', function (Blueprint $table) {
                $table->id();
                $table->foreignId('user_id')->constrained('users')->cascadeOnDelete();
                $table->foreignId('actor_id')->nullable()->constrained('users')->nullOnDelete();
                $table->string('action', 20); // 'lock', 'unlock'
                $table->string('reason', 500)->nullable();
                $table->timestamp('created_at')->nullable();

                $table->index(['user_id', 'created_at'], 'idx_user_lock_histories_user_created');
            });
        }
    }

    public function down(): void
    {
        Schema::dropIfExists('user_lock_histories');

        Schema::table('users', function (Blueprint $table) {
            $columns = [];
            if (Schema::hasColumn('users', 'locked_by_user_id')) {
                $columns[] = 'locked_by_user_id';
            }
            if (Schema::hasColumn('users', 'lock_reason')) {
                $columns[] = 'lock_reason';
            }
            if (Schema::hasColumn('users', 'locked_at')) {
                $columns[] = 'locked_at';
            }
            if (! empty($columns)) {
                $table->dropColumn($columns);
            }
        });
    }
};
