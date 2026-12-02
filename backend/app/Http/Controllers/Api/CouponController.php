<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Cart;
use App\Models\Coupon;
use App\Models\ProductVariant;
use App\Services\CouponRules;
use App\Services\FlashSalePricing;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class CouponController extends Controller
{
    public function __construct(private readonly CouponRules $couponRules) {}

    /**
     * Validate and calculate coupon discount for the current active cart.
     */
    public function applyCoupon(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'coupon_code' => ['required', 'string', 'max:50'],
        ]);

        $userId = $request->user()->id;
        $cart = Cart::where('user_id', $userId)
            ->where('status', 'active')
            ->with(['items.variant.inventory'])
            ->first();

        if (! $cart || $cart->items->isEmpty()) {
            return response()->json([
                'message' => 'Giỏ hàng đang trống.',
            ], 422);
        }

        $saleItems = app(FlashSalePricing::class)->activeItemsForVariants(
            $cart->items->pluck('variant_id')->map(static fn ($id): int => (int) $id)->all(), (int) $userId,
        );
        $subtotal = 0;
        foreach ($cart->items as $item) {
            $variant = $item->variant;
            if ($variant && $variant->is_active) {
                $saleItem = $saleItems->get($variant->id);
                $remainingSale = $saleItem ? app(FlashSalePricing::class)->remainingQuantity($saleItem, (int) $userId) : 0;
                $itemQty = (int) $item->quantity;
                $saleQty = min($itemQty, $remainingSale);
                $normalQty = $itemQty - $saleQty;

                $salePrice = $saleItem ? (float) $saleItem->sale_price : (float) $variant->price;
                $subtotal += ($saleQty * $salePrice) + ($normalQty * (float) $variant->price);
            }
        }

        if ($subtotal <= 0) {
            return response()->json([
                'message' => 'Giỏ hàng không có sản phẩm hợp lệ.',
            ], 422);
        }

        $code = strtoupper(trim($validated['coupon_code']));
        $coupon = Coupon::where('code', $code)->first();

        if (! $coupon) {
            return response()->json([
                'message' => 'Mã giảm giá không tồn tại.',
                'code' => 'COUPON_NOT_FOUND',
                'errors' => ['coupon_code' => ['COUPON_NOT_FOUND: Mã giảm giá không tồn tại.']],
            ], 422);
        }

        if (! $coupon->is_active) {
            return response()->json([
                'message' => 'Mã giảm giá hiện đang bị vô hiệu hóa.',
                'code' => 'COUPON_INACTIVE',
                'errors' => ['coupon_code' => ['COUPON_INACTIVE: Mã giảm giá hiện đang bị vô hiệu hóa.']],
            ], 422);
        }

        $now = now();
        if ($coupon->start_at && $now->lt($coupon->start_at)) {
            return response()->json([
                'message' => 'Mã giảm giá chưa đến thời gian áp dụng.',
                'code' => 'COUPON_NOT_STARTED',
                'errors' => ['coupon_code' => ['COUPON_NOT_STARTED: Mã giảm giá chưa đến thời gian áp dụng.']],
            ], 422);
        }

        if ($coupon->end_at && $now->gte($coupon->end_at)) {
            return response()->json([
                'message' => 'Mã giảm giá đã hết hạn sử dụng.',
                'code' => 'COUPON_EXPIRED',
                'errors' => ['coupon_code' => ['COUPON_EXPIRED: Mã giảm giá đã hết hạn sử dụng.']],
            ], 422);
        }

        if ($coupon->usage_limit !== null && (($coupon->used_count + $coupon->reserved_count) >= $coupon->usage_limit)) {
            return response()->json([
                'message' => 'Mã giảm giá đã hết lượt sử dụng.',
                'code' => 'COUPON_EXHAUSTED',
                'errors' => ['coupon_code' => ['COUPON_EXHAUSTED: Mã giảm giá đã hết lượt sử dụng.']],
            ], 422);
        }

        if ($this->couponRules->customerLimitReached($coupon, (int) $userId)) {
            return response()->json([
                'message' => 'Bạn đã sử dụng hết lượt áp dụng mã giảm giá này.',
                'code' => 'COUPON_USER_LIMIT',
                'errors' => ['coupon_code' => ['COUPON_USER_LIMIT: Bạn đã sử dụng hết lượt áp dụng mã giảm giá này.']],
            ], 422);
        }

        $hasFlashSaleItem = false;
        $eligibleSubtotal = $this->couponRules->eligibleSubtotal(
            $coupon,
            $cart->items,
            static fn ($item): int => (int) ($item->variant?->product_id ?? 0),
            function ($item) use ($saleItems, $userId, &$hasFlashSaleItem): float {
                $variant = $item->variant;
                if (! $variant || ! $variant->is_active) {
                    return 0.0;
                }

                $saleItem = $saleItems->get($variant->id);
                $remainingSale = $saleItem ? app(FlashSalePricing::class)->remainingQuantity($saleItem, (int) $userId) : 0;
                $itemQty = (int) $item->quantity;
                $saleQty = min($itemQty, $remainingSale);
                if ($saleQty > 0) {
                    $hasFlashSaleItem = true;
                }
                $normalQty = $itemQty - $saleQty;

                // Item 12 / D-04: Không cộng dồn mã giảm giá với sản phẩm đang hưởng Flash Sale; phần mua ở giá gốc vẫn được tính
                return (float) $variant->price * $normalQty;
            },
        );

        if ($eligibleSubtotal <= 0) {
            $reasonMsg = $hasFlashSaleItem
                ? 'Mã giảm giá không áp dụng đồng thời cho sản phẩm đang hưởng chương trình Flash Sale.'
                : 'Mã giảm giá không áp dụng cho sản phẩm trong giỏ hàng.';

            return response()->json([
                'message' => $reasonMsg,
                'code' => 'COUPON_NOT_APPLICABLE',
                'errors' => ['coupon_code' => ['COUPON_NOT_APPLICABLE: '.$reasonMsg]],
            ], 422);
        }

        if ($eligibleSubtotal < (float) $coupon->min_order_amount) {
            return response()->json([
                'message' => 'Giá trị đơn hàng chưa đạt mức tối thiểu '.number_format((float) $coupon->min_order_amount).' VND để áp dụng mã.',
                'code' => 'COUPON_MIN_ORDER_NOT_MET',
                'errors' => ['coupon_code' => ['COUPON_MIN_ORDER_NOT_MET: Giá trị đơn hàng chưa đạt mức tối thiểu '.number_format((float) $coupon->min_order_amount).' VND để áp dụng mã.']],
            ], 422);
        }

        $discountAmount = $this->couponRules->discountAmount($coupon, $eligibleSubtotal);

        // D-06, D-15: Làm tròn xuống (floor) đến số nguyên VND
        $finalTotal = max(0.0, floor($subtotal - $discountAmount));

        return response()->json([
            'status' => true,
            'message' => 'Áp dụng mã giảm giá thành công.',
            'data' => [
                'coupon_id' => $coupon->id,
                'coupon_code' => $coupon->code,
                'discount_type' => $coupon->discount_type,
                'discount_value' => (float) $coupon->discount_value,
                'subtotal' => $subtotal,
                'eligible_subtotal' => $eligibleSubtotal,
                'discount_amount' => $discountAmount,
                'final_total' => $finalTotal,
            ],
        ]);
    }

    public function buyNowQuote(Request $request): JsonResponse
    {
        $v = $request->validate(['variant_id' => ['required', 'integer'], 'quantity' => ['required', 'integer', 'min:1'], 'coupon_code' => ['nullable', 'string', 'max:50']]);
        $user = $request->user('sanctum') ?? $request->user();
        $userId = $user?->id;

        if (! empty($v['coupon_code']) && ! $userId) {
            return response()->json([
                'message' => 'Vui lòng đăng nhập để sử dụng mã giảm giá.',
                'code' => 'COUPON_AUTH_REQUIRED',
            ], 401);
        }

        $variant = ProductVariant::with(['product', 'inventory'])->findOrFail($v['variant_id']);
        if (! $variant->is_active || $variant->product?->status !== 'active' || $variant->available_quantity < $v['quantity']) {
            return response()->json(['message' => 'Sản phẩm không còn đủ tồn kho.'], 422);
        }
        $cart = $userId ? Cart::query()
            ->where('user_id', $userId)
            ->where('status', 'active')
            ->first() : null;
        $alreadyInCart = $cart
            ? $cart->items()->whereHas('variant', fn ($query) => $query->where('product_id', $variant->product_id))->sum('quantity')
            : 0;
        if ($alreadyInCart + (int) $v['quantity'] > 4) {
            return response()->json(['message' => 'Bạn chỉ có thể mua tối đa 4 chiếc cho mỗi sản phẩm trong một đơn hàng.'], 422);
        }
        $sale = app(FlashSalePricing::class)->activeItemsForVariants([$variant->id], (int) ($userId ?? 0))->get($variant->id);
        $onSale = $sale && app(FlashSalePricing::class)->remainingQuantity($sale, (int) ($userId ?? 0)) >= $v['quantity'];
        $price = (float) ($onSale ? $sale->sale_price : $variant->price);
        $subtotal = $price * $v['quantity'];
        $discount = 0;
        $code = null;
        if (! empty($v['coupon_code'])) {
            $coupon = Coupon::where('code', strtoupper(trim($v['coupon_code'])))->first();
            if (! $coupon || ! $coupon->is_active || ($coupon->start_at && now()->lt($coupon->start_at)) || ($coupon->end_at && now()->gt($coupon->end_at)) || ($coupon->usage_limit !== null && $coupon->used_count + $coupon->reserved_count >= $coupon->usage_limit) || $this->couponRules->customerLimitReached($coupon, (int) $userId)) {
                return response()->json(['message' => 'Voucher không còn khả dụng.'], 422);
            }
            if ($onSale) {
                return response()->json(['message' => 'Mã giảm giá không áp dụng đồng thời cho sản phẩm đang hưởng chương trình Flash Sale.'], 422);
            }
            $eligible = $this->couponRules->eligibleSubtotal($coupon, [$variant], fn ($x) => $x->product_id, fn ($x) => $subtotal);
            if ($eligible <= 0 || $eligible < (float) $coupon->min_order_amount) {
                return response()->json(['message' => 'Sản phẩm hoặc giá trị đơn chưa đủ điều kiện Voucher.'], 422);
            }
            $discount = $this->couponRules->discountAmount($coupon, $eligible);
            $code = $coupon->code;
        }

        return response()->json(['data' => ['items' => [['id' => $variant->id, 'variant' => $variant, 'quantity' => $v['quantity'], 'price' => $price]], 'subtotal' => $subtotal, 'discount' => $discount, 'total' => max(0.0, floor($subtotal - $discount)), 'couponCode' => $code]]);
    }
}
