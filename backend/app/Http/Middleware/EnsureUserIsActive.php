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
            // D-12: Thu hồi toàn bộ token và trả về 401 ngay lập tức
            $user->tokens()->delete();

            return response()->json([
                'message' => $user->lock_reason ? "Tài khoản của bạn đã bị khóa: {$user->lock_reason}" : 'Tài khoản của bạn đã bị khóa.',
                'code' => 'ACCOUNT_LOCKED',
                'reason' => $user->lock_reason,
            ], 401);
        }

        return $next($request);
    }
}
