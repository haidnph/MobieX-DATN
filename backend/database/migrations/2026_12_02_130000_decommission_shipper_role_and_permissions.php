<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        $now = now();
        $shipperRoleId = DB::table('roles')->where('slug', 'shipper')->value('id');
        $shipperPermId = DB::table('permissions')->where('slug', 'shipper.orders')->value('id');

        if ($shipperRoleId) {
            $shipperUserIds = DB::table('role_user')
                ->where('role_id', $shipperRoleId)
                ->pluck('user_id')
                ->unique()
                ->values();

            foreach ($shipperUserIds as $userId) {
                $otherRolesCount = DB::table('role_user')
                    ->where('user_id', $userId)
                    ->where('role_id', '!=', $shipperRoleId)
                    ->count();

                // Deactivate legacy shipper-only accounts non-destructively so historical orders & assignment logs remain intact.
                if ($otherRolesCount === 0) {
                    DB::table('users')
                        ->where('id', $userId)
                        ->update([
                            'is_active' => false,
                            'lock_reason' => 'Vai trò Shipper đã ngừng hoạt động theo chuẩn phân quyền mới.',
                            'updated_at' => $now,
                        ]);

                    if (Schema::hasTable('personal_access_tokens')) {
                        DB::table('personal_access_tokens')
                            ->where('tokenable_id', $userId)
                            ->delete();
                    }
                }
            }

            DB::table('role_user')->where('role_id', $shipperRoleId)->delete();
            DB::table('permission_role')->where('role_id', $shipperRoleId)->delete();
            DB::table('roles')->where('id', $shipperRoleId)->delete();
        }

        if ($shipperPermId) {
            DB::table('permission_role')->where('permission_id', $shipperPermId)->delete();
            DB::table('permissions')->where('id', $shipperPermId)->delete();
        }
    }

    public function down(): void
    {
        // One-way security & RBAC standardization migration; historical user and order references remain intact.
    }
};
