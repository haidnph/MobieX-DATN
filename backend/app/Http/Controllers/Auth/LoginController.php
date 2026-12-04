<?php

namespace App\Http\Controllers\Auth;

use App\Http\Controllers\Controller;
use App\Http\Requests\Auth\LoginRequest;
use App\Models\Role;
use App\Models\User;
use App\Services\UserLockService;
use App\Support\AuthRateLimitKey;
use App\Support\AuthTokenExpiration;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\RateLimiter;

class LoginController extends Controller
{
    private const MAX_FAILED_ATTEMPTS = 5;

    private const FAILED_ATTEMPTS_DECAY_SECONDS = 300;

    public function __invoke(
        LoginRequest $request
    ): JsonResponse {
        $credentials = $request->validated();

        $failedAttemptsKey = AuthRateLimitKey::forEmail(
            'auth:login:failed',
            $credentials['email']
        );

        // Enforce the failed-login limit per normalized email.
        if (RateLimiter::tooManyAttempts(
            $failedAttemptsKey,
            self::MAX_FAILED_ATTEMPTS
        )) {
            return response()->json([
                'message' => 'Too many login attempts. Please try again later.',
            ], 429)->header(
                'Retry-After',
                (string) RateLimiter::availableIn(
                    $failedAttemptsKey
                )
            );
        }

        $user = User::query()
            ->whereRaw('LOWER(email) = ?', [mb_strtolower($credentials['email'], 'UTF-8')])
            ->first();

        /*
         * If email doesn't exist or password is wrong, return 401 (prevents email enumeration, S-11).
         */
        if (
            ! $user
            || ! Hash::check(
                $credentials['password'],
                $user->password
            )
        ) {
            RateLimiter::hit(
                $failedAttemptsKey,
                self::FAILED_ATTEMPTS_DECAY_SECONDS
            );

            return response()->json([
                'message' => 'The provided credentials are incorrect.',
            ], 401);
        }

        $lockService = app(UserLockService::class);
        $lockService->autoUnlockIfExpired($user);

        // TC-06.01 Bước 3 & D-22: Tài khoản bị khóa đăng nhập bằng mật khẩu đúng trả về 403 ACCOUNT_LOCKED kèm lý do hiển thị cho người dùng; không cấp token.
        if (! $user->is_active) {
            return response()->json([
                'message' => $lockService->formatLockedMessage($user),
                'code' => 'ACCOUNT_LOCKED',
                'reason' => $user->lock_reason,
                'lock_type' => $user->lock_type,
                'locked_until' => $user->locked_until?->toISOString(),
            ], 403);
        }

        // Clear failed attempts after a successful login.
        // The independent IP-based limit from Commit A remains active.
        RateLimiter::clear($failedAttemptsKey);

        $issuedToken = $user->createToken(
            'auth-token',
            ['*'],
            AuthTokenExpiration::expiresAt()
        );

        $roles = $user->roles()
            ->orderBy('roles.slug')
            ->get(['roles.id', 'roles.name', 'roles.slug']);
        $permissions = $user->getAllPermissions();

        return response()->json([
            'message' => 'Login successful.',
            'data' => [
                'user' => [
                    'id' => $user->id,
                    'name' => $user->name,
                    'email' => $user->email,
                    'phone' => $user->phone,
                    'roles' => $roles
                        ->map(static fn (Role $role): array => [
                            'slug' => $role->slug,
                            'name' => $role->name,
                        ])
                        ->values()
                        ->all(),
                    'permissions' => $permissions
                        ->map(static fn ($permission): array => [
                            'slug' => $permission->slug,
                            'name' => $permission->name,
                        ])
                        ->values()
                        ->all(),
                ],
                'token' => $issuedToken->plainTextToken,
                'token_type' => 'Bearer',
                'expires_at' => $issuedToken
                    ->accessToken
                    ->expires_at
                    ?->toISOString(),
            ],
        ], 200);
    }
}
