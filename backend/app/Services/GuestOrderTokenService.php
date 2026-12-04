<?php

namespace App\Services;

use App\Models\Order;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class GuestOrderTokenService
{
    /**
     * Generate a stateless HMAC-SHA256 access token for a guest order (user_id === null).
     */
    public function generate(Order $order): string
    {
        if ($order->user_id !== null) {
            return '';
        }

        $timestamp = $order->created_at?->timestamp ?? 0;
        $payload = "guest_order:{$order->id}:{$order->order_code}:{$timestamp}";

        return hash_hmac('sha256', $payload, (string) config('app.key'));
    }

    /**
     * Verify a provided guest access token against a guest order.
     */
    public function verify(Order $order, ?string $token): bool
    {
        if ($order->user_id !== null || ! is_string($token) || $token === '') {
            return false;
        }

        $expected = $this->generate($order);

        return $expected !== '' && hash_equals($expected, trim($token));
    }

    /**
     * Extract a guest access token from request header, query, or body.
     */
    public function extractFromRequest(Request $request): ?string
    {
        $token = $request->header('X-Guest-Token')
            ?? $request->input('guest_token')
            ?? $request->query('guest_token');

        if (! is_string($token) || trim($token) === '') {
            return null;
        }

        return trim($token);
    }

    /**
     * Authorize either the authenticated order owner or a guest holding a valid guest token.
     * Returns null when authorized, or a 401/403 JsonResponse when unauthorized.
     */
    public function authorize(
        Request $request,
        Order $order,
        string $forbiddenMessage = 'Bạn không có quyền truy cập đơn hàng này.'
    ): ?JsonResponse {
        $user = $request->user('sanctum') ?? $request->user();
        $guestToken = $this->extractFromRequest($request);

        if ($order->user_id !== null) {
            if (! $user) {
                return response()->json(['message' => 'Unauthenticated.'], 401);
            }

            if ((int) $order->user_id !== (int) $user->id) {
                return response()->json(['message' => $forbiddenMessage], 403);
            }

            return null;
        }

        if ($guestToken === null) {
            if (! $user) {
                return response()->json(['message' => 'Unauthenticated.'], 401);
            }

            return response()->json(['message' => $forbiddenMessage], 403);
        }

        if (! $this->verify($order, $guestToken)) {
            return response()->json(['message' => $forbiddenMessage], 403);
        }

        return null;
    }
}
