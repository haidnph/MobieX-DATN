<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Http\Requests\Admin\UpdateUserStatusRequest;
use App\Http\Resources\Admin\UserResource;
use App\Models\Order;
use App\Models\User;
use App\Models\UserLockHistory;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class UserStatusController extends Controller
{
    /**
     * ADM-USER-LOCK: Khóa tài khoản và thu hồi phiên đăng nhập ngay lập tức (D-12, D-17, D-22).
     */
    public function lock(Request $request, User $user): JsonResponse
    {
        if (! $request->user()->canManageUserAccount($user)) {
            return response()->json([
                'message' => 'Chỉ Super-admin mới có quyền thao tác trên tài khoản Super-admin.',
            ], 403);
        }

        $currentUser = $request->user();

        // D-17: Không tự khóa mình (422 CANNOT_LOCK_SELF)
        if ($currentUser && (int) $currentUser->getKey() === (int) $user->getKey()) {
            return response()->json([
                'message' => 'Bạn không thể tự khóa tài khoản của chính mình.',
                'code' => 'CANNOT_LOCK_SELF',
            ], 422);
        }

        // D-17: Không khóa Admin cuối cùng (422 LAST_ADMIN)
        if ($user->is_active && ($user->hasRole('admin') || $user->hasRole('super-admin'))) {
            $activeAdminCount = User::query()
                ->where('is_active', true)
                ->whereHas('roles', static function ($query): void {
                    $query->whereIn('slug', ['admin', 'super-admin']);
                })
                ->count();

            if ($activeAdminCount <= 1) {
                return response()->json([
                    'message' => 'Không thể khóa quản trị viên duy nhất đang hoạt động trong hệ thống.',
                    'code' => 'LAST_ADMIN',
                ], 422);
            }
        }

        // TC-06.07: Khóa tài khoản đã khóa trả về 409 ALREADY_LOCKED
        if (! $user->is_active) {
            return response()->json([
                'message' => 'Tài khoản này đã bị khóa trước đó.',
                'code' => 'ALREADY_LOCKED',
            ], 409);
        }

        $validated = $request->validate([
            'reason' => ['nullable', 'string', 'max:500'],
            'lock_reason' => ['nullable', 'string', 'max:500'],
        ]);
        $reason = $validated['reason'] ?? $validated['lock_reason'] ?? 'Khóa bởi quản trị viên';

        // D-17 & TC-06.08: Được khóa shipper đang có đơn mở; đơn giữ trạng thái và giao diện cảnh báo số đơn mở
        $openOrdersCount = 0;
        if ($user->hasRole('shipper')) {
            $openOrdersCount = Order::query()
                ->where('shipper_id', $user->id)
                ->whereIn('status', ['confirmed', 'processing', 'shipping'])
                ->count();
        }

        DB::transaction(function () use ($user, $currentUser, $reason) {
            $user->is_active = false;
            $user->locked_at = now();
            $user->lock_reason = $reason;
            $user->locked_by_user_id = $currentUser->id;
            $user->save();

            // D-12: Khóa thu hồi toàn bộ access token và phiên ở Backend trên mọi thiết bị
            $user->tokens()->delete();

            // TC-06.07: Ghi nhật ký thao tác khóa
            UserLockHistory::create([
                'user_id' => $user->id,
                'actor_id' => $currentUser->id,
                'action' => 'lock',
                'reason' => $reason,
                'created_at' => now(),
            ]);
        });

        $user->refresh()->load('roles:id,name,slug');

        return response()->json([
            'message' => 'Khóa tài khoản thành công.',
            'code' => 'USER_LOCKED',
            'data' => [
                'user' => UserResource::make($user)->resolve($request),
                'open_orders_count' => $openOrdersCount,
                'warning' => $openOrdersCount > 0 ? "Tài khoản shipper này đang có {$openOrdersCount} đơn hàng chưa giao xong." : null,
            ],
        ]);
    }

    /**
     * ADM-USER-UNLOCK: Mở khóa tài khoản (D-12, D-17, TC-06.06).
     */
    public function unlock(Request $request, User $user): JsonResponse
    {
        if (! $request->user()->canManageUserAccount($user)) {
            return response()->json([
                'message' => 'Chỉ Super-admin mới có quyền thao tác trên tài khoản Super-admin.',
            ], 403);
        }

        // TC-06.07: Mở khóa tài khoản đang hoạt động trả về 409 ALREADY_ACTIVE
        if ($user->is_active) {
            return response()->json([
                'message' => 'Tài khoản này đang hoạt động bình thường.',
                'code' => 'ALREADY_ACTIVE',
            ], 409);
        }

        $currentUser = $request->user();
        $validated = $request->validate([
            'reason' => ['nullable', 'string', 'max:500'],
        ]);
        $reason = $validated['reason'] ?? 'Mở khóa bởi quản trị viên';

        DB::transaction(function () use ($user, $currentUser, $reason) {
            $user->is_active = true;
            $user->locked_at = null;
            $user->lock_reason = null;
            $user->locked_by_user_id = null;
            $user->save();

            // TC-06.06: Mở khóa KHÔNG khôi phục phiên cũ. Token cũ vẫn vô hiệu vĩnh viễn.

            // Ghi nhật ký thao tác mở khóa
            UserLockHistory::create([
                'user_id' => $user->id,
                'actor_id' => $currentUser?->id,
                'action' => 'unlock',
                'reason' => $reason,
                'created_at' => now(),
            ]);
        });

        $user->refresh()->load('roles:id,name,slug');

        return response()->json([
            'message' => 'Mở khóa tài khoản thành công.',
            'code' => 'USER_UNLOCKED',
            'data' => [
                'user' => UserResource::make($user)->resolve($request),
            ],
        ]);
    }

    /**
     * ADM-USER-LOCK-HISTORY: Xem lịch sử khóa/mở khóa tài khoản (TC-06.07).
     */
    public function lockHistory(Request $request, User $user): JsonResponse
    {
        $histories = $user->lockHistories()
            ->with('actor:id,name,email')
            ->latest('id')
            ->get();

        return response()->json([
            'data' => $histories,
        ]);
    }

    /**
     * Update the active status of the specified user (Backward compatible endpoint).
     */
    public function update(UpdateUserStatusRequest $request, User $user): JsonResponse
    {
        if (! $request->user()->canManageUserAccount($user)) {
            return response()->json([
                'message' => 'Only a super-admin may modify a super-admin account.',
            ], 403);
        }

        $newStatus = $request->boolean('is_active');

        if (! $newStatus) {
            $currentUser = $request->user();

            if ($currentUser && (int) $currentUser->getKey() === (int) $user->getKey()) {
                return response()->json([
                    'message' => 'You cannot deactivate your own account.',
                    'code' => 'CANNOT_LOCK_SELF',
                ], 409);
            }

            if ($user->is_active && ($user->hasRole('admin') || $user->hasRole('super-admin'))) {
                $activeAdminCount = User::query()
                    ->where('is_active', true)
                    ->whereHas('roles', static function ($query): void {
                        $query->whereIn('slug', ['admin', 'super-admin']);
                    })
                    ->count();

                if ($activeAdminCount <= 1) {
                    return response()->json([
                        'message' => 'Cannot deactivate the last active administrator.',
                        'code' => 'LAST_ADMIN',
                    ], 409);
                }
            }

            $reason = $request->input('reason', $request->input('lock_reason', 'Vô hiệu hóa tài khoản'));

            DB::transaction(function () use ($user, $currentUser, $reason) {
                $user->is_active = false;
                $user->locked_at = now();
                $user->lock_reason = $reason;
                $user->locked_by_user_id = $currentUser?->id;
                $user->save();

                // D-12: Revoke tokens
                $user->tokens()->delete();

                UserLockHistory::create([
                    'user_id' => $user->id,
                    'actor_id' => $currentUser?->id,
                    'action' => 'lock',
                    'reason' => $reason,
                    'created_at' => now(),
                ]);
            });
        } else {
            DB::transaction(function () use ($user, $request) {
                $user->is_active = true;
                $user->locked_at = null;
                $user->lock_reason = null;
                $user->locked_by_user_id = null;
                $user->save();

                UserLockHistory::create([
                    'user_id' => $user->id,
                    'actor_id' => $request->user()?->id,
                    'action' => 'unlock',
                    'reason' => 'Kích hoạt lại tài khoản',
                    'created_at' => now(),
                ]);
            });
        }

        $user->refresh()->load('roles:id,name,slug');

        return response()->json([
            'message' => 'User status updated successfully.',
            'data' => [
                'user' => UserResource::make($user)->resolve($request),
            ],
        ]);
    }
}
