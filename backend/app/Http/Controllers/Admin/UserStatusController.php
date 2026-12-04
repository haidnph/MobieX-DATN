<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Http\Requests\Admin\UpdateUserStatusRequest;
use App\Http\Resources\Admin\UserResource;
use App\Models\User;
use App\Services\UserLockService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;

class UserStatusController extends Controller
{
    public function __construct(
        private readonly UserLockService $userLockService
    ) {}

    /**
     * ADM-USER-LOCK: Khóa tài khoản (tạm thời hoặc vô thời hạn) và thu hồi phiên đăng nhập ngay lập tức.
     */
    public function lock(Request $request, User $user): JsonResponse
    {
        if (! $request->user()->canManageUserAccount($user)) {
            return response()->json([
                'message' => 'Chỉ Super-admin mới có quyền thao tác trên tài khoản Super-admin.',
            ], 403);
        }

        $currentUser = $request->user();

        if ($currentUser && (int) $currentUser->getKey() === (int) $user->getKey()) {
            return response()->json([
                'message' => 'Bạn không thể tự khóa tài khoản của chính mình.',
                'code' => 'CANNOT_LOCK_SELF',
            ], 422);
        }

        if ($user->is_active && $user->hasRole('super-admin')) {
            $activeSuperAdminCount = User::query()
                ->where('is_active', true)
                ->whereHas('roles', static function ($query): void {
                    $query->where('slug', 'super-admin');
                })
                ->count();

            if ($activeSuperAdminCount <= 1) {
                return response()->json([
                    'message' => 'Không thể khóa tài khoản quản trị cấp cao (Super-admin) cuối cùng đang hoạt động.',
                    'code' => 'LAST_SUPER_ADMIN',
                ], 422);
            }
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
                    'message' => 'Không thể khóa quản trị viên duy nhất đang hoạt động trong hệ thống.',
                    'code' => 'LAST_ADMIN',
                ], 422);
            }
        }

        $this->userLockService->autoUnlockIfExpired($user);

        if (! $user->is_active) {
            return response()->json([
                'message' => 'Tài khoản này đã bị khóa trước đó.',
                'code' => 'ALREADY_LOCKED',
            ], 409);
        }

        $validated = $request->validate([
            'lock_type' => ['nullable', 'in:temporary,permanent'],
            'locked_until' => ['required_if:lock_type,temporary', 'nullable', 'date', 'after:now'],
            'reason' => ['required_without:lock_reason', 'nullable', 'string', 'max:500'],
            'lock_reason' => ['required_without:reason', 'nullable', 'string', 'max:500'],
        ], [
            'lock_type.in' => 'Hình thức khóa phải là tạm thời (temporary) hoặc vô thời hạn (permanent).',
            'locked_until.required_if' => 'Vui lòng chọn thời điểm mở khóa khi khóa tạm thời.',
            'locked_until.date' => 'Thời điểm mở khóa không hợp lệ.',
            'locked_until.after' => 'Thời điểm mở khóa phải nằm ở tương lai.',
            'reason.required_without' => 'Vui lòng nhập lý do khóa tài khoản.',
            'lock_reason.required_without' => 'Vui lòng nhập lý do khóa tài khoản.',
        ]);

        $reason = trim((string) ($validated['reason'] ?? $validated['lock_reason'] ?? ''));
        if ($reason === '') {
            return response()->json([
                'message' => 'Vui lòng nhập lý do khóa tài khoản.',
                'errors' => ['reason' => ['Vui lòng nhập lý do khóa tài khoản.']],
            ], 422);
        }

        $lockType = (string) ($validated['lock_type'] ?? UserLockService::LOCK_TYPE_PERMANENT);
        $lockedUntil = ($lockType === UserLockService::LOCK_TYPE_TEMPORARY && ! empty($validated['locked_until']))
            ? Carbon::parse((string) $validated['locked_until'])
            : null;

        $result = $this->userLockService->lock($user, $currentUser, $reason, $lockType, $lockedUntil);

        if ($result['status'] === 'already_locked') {
            return response()->json([
                'message' => 'Tài khoản này đã bị khóa trước đó.',
                'code' => 'ALREADY_LOCKED',
            ], 409);
        }

        $lockedUser = $result['user']->fresh()->load('roles:id,name,slug');

        return response()->json([
            'message' => $lockType === UserLockService::LOCK_TYPE_TEMPORARY
                ? 'Khóa tài khoản tạm thời thành công.'
                : 'Khóa tài khoản vô thời hạn thành công.',
            'code' => 'USER_LOCKED',
            'data' => [
                'user' => UserResource::make($lockedUser)->resolve($request),
                'open_orders_count' => 0,
                'warning' => null,
            ],
        ]);
    }

    /**
     * ADM-USER-UNLOCK: Mở khóa tài khoản thủ công (không tự động đăng nhập lại).
     */
    public function unlock(Request $request, User $user): JsonResponse
    {
        if (! $request->user()->canManageUserAccount($user)) {
            return response()->json([
                'message' => 'Chỉ Super-admin mới có quyền thao tác trên tài khoản Super-admin.',
            ], 403);
        }

        $this->userLockService->autoUnlockIfExpired($user);

        if ($user->is_active) {
            return response()->json([
                'message' => 'Tài khoản này đang hoạt động bình thường.',
                'code' => 'ALREADY_ACTIVE',
            ], 409);
        }

        $validated = $request->validate([
            'reason' => ['nullable', 'string', 'max:500'],
        ]);

        $result = $this->userLockService->unlock(
            $user,
            $request->user(),
            $validated['reason'] ?? null,
            'admin',
        );

        if ($result['status'] === 'already_active') {
            return response()->json([
                'message' => 'Tài khoản này đang hoạt động bình thường.',
                'code' => 'ALREADY_ACTIVE',
            ], 409);
        }

        $unlockedUser = $result['user']->fresh()->load('roles:id,name,slug');

        return response()->json([
            'message' => 'Mở khóa tài khoản thành công.',
            'code' => 'USER_UNLOCKED',
            'data' => [
                'user' => UserResource::make($unlockedUser)->resolve($request),
            ],
        ]);
    }

    /**
     * ADM-USER-LOCK-HISTORY: Xem lịch sử khóa/mở khóa tài khoản.
     */
    public function lockHistory(Request $request, User $user): JsonResponse
    {
        $this->userLockService->autoUnlockIfExpired($user);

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

            if ($user->is_active && $user->hasRole('super-admin')) {
                $activeSuperAdminCount = User::query()
                    ->where('is_active', true)
                    ->whereHas('roles', static function ($query): void {
                        $query->where('slug', 'super-admin');
                    })
                    ->count();

                if ($activeSuperAdminCount <= 1) {
                    return response()->json([
                        'message' => 'Cannot deactivate the last active super-admin.',
                        'code' => 'LAST_SUPER_ADMIN',
                    ], 409);
                }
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

            $reason = trim((string) $request->input('reason', $request->input('lock_reason', 'Vô hiệu hóa tài khoản')));
            if ($reason === '') {
                $reason = 'Vô hiệu hóa tài khoản';
            }

            $this->userLockService->lock($user, $currentUser, $reason, UserLockService::LOCK_TYPE_PERMANENT);
        } else {
            $this->userLockService->unlock($user, $request->user(), 'Kích hoạt lại tài khoản', 'admin');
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
