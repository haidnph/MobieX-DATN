<?php

namespace App\Services;

use App\Models\User;
use App\Models\UserLockHistory;
use Carbon\CarbonInterface;
use Illuminate\Support\Facades\DB;

class UserLockService
{
    public const LOCK_TYPE_TEMPORARY = 'temporary';

    public const LOCK_TYPE_PERMANENT = 'permanent';

    /**
     * Atomically lock a user account, revoke all active tokens, and record an audit entry.
     *
     * @return array{status: string, user: User}
     */
    public function lock(
        User $target,
        ?User $actor,
        string $reason,
        string $lockType = self::LOCK_TYPE_PERMANENT,
        ?CarbonInterface $lockedUntil = null
    ): array {
        return DB::transaction(function () use ($target, $actor, $reason, $lockType, $lockedUntil): array {
            /** @var User $lockedTarget */
            $lockedTarget = User::query()
                ->whereKey($target->getKey())
                ->lockForUpdate()
                ->firstOrFail();

            if (! $lockedTarget->is_active) {
                return ['status' => 'already_locked', 'user' => $lockedTarget];
            }

            $resolvedType = $lockType === self::LOCK_TYPE_TEMPORARY
                ? self::LOCK_TYPE_TEMPORARY
                : self::LOCK_TYPE_PERMANENT;
            $resolvedUntil = $resolvedType === self::LOCK_TYPE_TEMPORARY ? $lockedUntil : null;

            $lockedTarget->is_active = false;
            $lockedTarget->locked_at = now();
            $lockedTarget->lock_type = $resolvedType;
            $lockedTarget->locked_until = $resolvedUntil;
            $lockedTarget->lock_reason = $reason;
            $lockedTarget->locked_by_user_id = $actor?->getKey();
            $lockedTarget->save();

            // Revoke all Sanctum tokens across all devices immediately.
            $lockedTarget->tokens()->delete();

            UserLockHistory::create([
                'user_id' => $lockedTarget->getKey(),
                'actor_id' => $actor?->getKey(),
                'actor_type' => $actor ? 'admin' : 'system',
                'action' => 'lock',
                'lock_type' => $resolvedType,
                'locked_until' => $resolvedUntil,
                'reason' => $reason,
                'created_at' => now(),
            ]);

            return ['status' => 'locked', 'user' => $lockedTarget];
        });
    }

    /**
     * Atomically unlock a user account and record an audit entry.
     * Never restores previously revoked tokens.
     *
     * @return array{status: string, user: User}
     */
    public function unlock(
        User $target,
        ?User $actor,
        ?string $reason = null,
        string $actorType = 'admin'
    ): array {
        return DB::transaction(function () use ($target, $actor, $reason, $actorType): array {
            /** @var User $lockedTarget */
            $lockedTarget = User::query()
                ->whereKey($target->getKey())
                ->lockForUpdate()
                ->firstOrFail();

            if ($lockedTarget->is_active) {
                return ['status' => 'already_active', 'user' => $lockedTarget];
            }

            $previousLockType = $lockedTarget->lock_type ?? self::LOCK_TYPE_PERMANENT;
            $previousLockedUntil = $lockedTarget->locked_until;
            $resolvedReason = ($reason !== null && trim($reason) !== '')
                ? trim($reason)
                : ($actorType === 'system'
                    ? 'Hệ thống tự động mở khóa do hết thời hạn khóa tạm thời.'
                    : 'Mở khóa bởi quản trị viên');

            $lockedTarget->is_active = true;
            $lockedTarget->locked_at = null;
            $lockedTarget->lock_type = null;
            $lockedTarget->locked_until = null;
            $lockedTarget->lock_reason = null;
            $lockedTarget->locked_by_user_id = null;
            $lockedTarget->save();

            UserLockHistory::create([
                'user_id' => $lockedTarget->getKey(),
                'actor_id' => $actorType === 'system' ? null : $actor?->getKey(),
                'actor_type' => $actorType,
                'action' => 'unlock',
                'lock_type' => $previousLockType,
                'locked_until' => $previousLockedUntil,
                'reason' => $resolvedReason,
                'created_at' => now(),
            ]);

            return ['status' => 'unlocked', 'user' => $lockedTarget];
        });
    }

    /**
     * Automatically unlock a user if their temporary lock has expired.
     * Permanent locks are never auto-unlocked.
     */
    public function autoUnlockIfExpired(User $user): bool
    {
        if (
            $user->is_active
            || $user->lock_type !== self::LOCK_TYPE_TEMPORARY
            || $user->locked_until === null
            || $user->locked_until->isFuture()
        ) {
            return false;
        }

        $unlocked = DB::transaction(function () use ($user): bool {
            /** @var User|null $lockedUser */
            $lockedUser = User::query()
                ->whereKey($user->getKey())
                ->lockForUpdate()
                ->first();

            if (
                ! $lockedUser
                || $lockedUser->is_active
                || $lockedUser->lock_type !== self::LOCK_TYPE_TEMPORARY
                || $lockedUser->locked_until === null
                || $lockedUser->locked_until->isFuture()
            ) {
                return false;
            }

            $previousLockedUntil = $lockedUser->locked_until;

            $lockedUser->is_active = true;
            $lockedUser->locked_at = null;
            $lockedUser->lock_type = null;
            $lockedUser->locked_until = null;
            $lockedUser->lock_reason = null;
            $lockedUser->locked_by_user_id = null;
            $lockedUser->save();

            UserLockHistory::create([
                'user_id' => $lockedUser->getKey(),
                'actor_id' => null,
                'actor_type' => 'system',
                'action' => 'unlock',
                'lock_type' => self::LOCK_TYPE_TEMPORARY,
                'locked_until' => $previousLockedUntil,
                'reason' => 'Hệ thống tự động mở khóa do hết thời hạn khóa tạm thời.',
                'created_at' => now(),
            ]);

            return true;
        });

        if ($unlocked) {
            $user->refresh();
        }

        return $unlocked;
    }

    /**
     * Batch-unlock all users whose temporary lock has expired.
     */
    public function unlockExpiredUsers(): int
    {
        $expiredIds = User::query()
            ->where('is_active', false)
            ->where('lock_type', self::LOCK_TYPE_TEMPORARY)
            ->whereNotNull('locked_until')
            ->where('locked_until', '<=', now())
            ->pluck('id');

        $count = 0;
        foreach ($expiredIds as $id) {
            $user = User::query()->find($id);
            if ($user && $this->autoUnlockIfExpired($user)) {
                $count++;
            }
        }

        return $count;
    }

    /**
     * Build the standardized Vietnamese locked-account message for login & API responses.
     */
    public function formatLockedMessage(User $user): string
    {
        $base = 'Tài khoản của bạn hiện đã bị khóa. Vui lòng liên hệ bộ phận hỗ trợ để biết thêm thông tin.';

        $parts = [];
        if (! empty($user->lock_reason)) {
            $parts[] = 'Lý do: '.$user->lock_reason;
        }
        if ($user->lock_type === self::LOCK_TYPE_TEMPORARY && $user->locked_until !== null) {
            $formattedUntil = $user->locked_until->copy()->setTimezone('Asia/Ho_Chi_Minh')->format('d/m/Y H:i');
            $parts[] = "Thời điểm dự kiến mở khóa: {$formattedUntil}";
        }

        return $parts === [] ? $base : $base.' ('.implode(' · ', $parts).')';
    }
}
