<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class EnsureUserIsActive
{
    public function handle(
        Request $request,
        Closure $next
    ): Response {
        $user = $request->user();

        if ($user === null) {
            return response()->json([
                'message' => 'Unauthenticated.',
            ], 401);
        }

        if (! $user->is_active) {
            // D-12: Thu hồi toàn bộ token và từ chối truy cập
            $user->tokens()->delete();

            return response()->json([
                'message' => 'This account is inactive.',
                'code' => 'ACCOUNT_LOCKED',
                'reason' => $user->lock_reason,
                'lock_type' => $user->lock_type,
                'locked_until' => $user->locked_until?->toISOString(),
            ], 403);
        }

        return $next($request);
    }
}
