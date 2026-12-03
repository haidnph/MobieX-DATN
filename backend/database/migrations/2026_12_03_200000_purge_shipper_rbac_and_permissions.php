<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (! Schema::hasTable('roles') || ! Schema::hasTable('permissions')) {
            return;
        }

        // 1. Deactivate orphan accounts that only ever belonged to the removed shipper role,
        //    preserving their user rows so historical orders.shipper_id foreign keys remain intact.
        $shipperRoleIds = DB::table('roles')->where('slug', 'shipper')->pluck('id')->all();

        if (! empty($shipperRoleIds) && Schema::hasTable('role_user')) {
            $shipperUserIds = DB::table('role_user')
                ->whereIn('role_id', $shipperRoleIds)
                ->pluck('user_id')
                ->unique()
                ->all();

            foreach ($shipperUserIds as $userId) {
                $otherRoleCount = DB::table('role_user')
                    ->where('user_id', $userId)
                    ->whereNotIn('role_id', $shipperRoleIds)
                    ->count();

                if ($otherRoleCount === 0 && Schema::hasTable('users')) {
                    DB::table('users')
                        ->where('id', $userId)
                        ->update([
                            'is_active' => false,
                            'lock_reason' => 'Vai trò Shipper đã bị loại bỏ khỏi hệ thống (giữ bản ghi lịch sử).',
                            'locked_at' => now(),
                            'updated_at' => now(),
                        ]);
                }
            }

            DB::table('role_user')->whereIn('role_id', $shipperRoleIds)->delete();
        }

        // 2. Purge shipper role and all shipper-specific permissions
        if (! empty($shipperRoleIds) && Schema::hasTable('permission_role')) {
            DB::table('permission_role')->whereIn('role_id', $shipperRoleIds)->delete();
        }
        DB::table('roles')->where('slug', 'shipper')->delete();

        $shipperPermIds = DB::table('permissions')
            ->where('slug', 'like', 'shipper.%')
            ->orWhere('slug', 'orders.assign-shipper')
            ->pluck('id')
            ->all();

        if (! empty($shipperPermIds)) {
            if (Schema::hasTable('permission_role')) {
                DB::table('permission_role')->whereIn('permission_id', $shipperPermIds)->delete();
            }
            DB::table('permissions')->whereIn('id', $shipperPermIds)->delete();
        }
    }

    public function down(): void
    {
        // Shipper removal is irreversible by design; historical columns/records remain untouched.
    }
};
