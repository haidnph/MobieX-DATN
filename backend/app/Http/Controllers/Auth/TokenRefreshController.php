<?php

namespace App\Http\Controllers\Auth;

use App\Http\Controllers\Controller;
use App\Support\AuthTokenExpiration;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class TokenRefreshController extends Controller
{
    /**
     * Refresh access token for active users.
     * Revoked / locked users receive 401 / 403 (TC-06.03 & TC-06.09).
     */
    public function __invoke(Request $request): JsonResponse
    {
        $user = $request->user();

        if (! $user) {
            return response()->json([
                'message' => 'Unauthenticated.',
            ], 401);
        }

        if (! $user->is_active) {
            $user->tokens()->delete();

            return response()->json([
                'message' => $user->lock_reason ? "Tài khoản của bạn đã bị khóa: {$user->lock_reason}" : 'Tài khoản của bạn đã bị khóa.',
                'code' => 'ACCOUNT_LOCKED',
                'reason' => $user->lock_reason,
            ], 403);
        }

        // Revoke current token
        $request->user()->currentAccessToken()?->delete();

        // Issue fresh token
        $issuedToken = $user->createToken(
            'auth-token',
            ['*'],
            AuthTokenExpiration::expiresAt()
        );

        return response()->json([
            'message' => 'Token refreshed successfully.',
            'data' => [
                'token' => $issuedToken->plainTextToken,
                'expires_at' => $issuedToken->accessToken->expires_at?->toISOString(),
            ],
        ]);
    }
}
