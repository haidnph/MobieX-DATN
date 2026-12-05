<?php

namespace App\Http\Controllers\Api;

use App\Events\Orders\OrderCancelled;
use App\Events\Orders\OrderCreated;
use App\Events\Orders\OrderDeliveryConfirmed;
use App\Http\Controllers\Controller;
use App\Models\Cart;
use App\Models\CartItem;
use App\Models\Coupon;
use App\Models\CouponRedemption;
use App\Models\FlashSaleItem;
use App\Models\Inventory;
use App\Models\InventoryTransaction;
use App\Models\Order;
use App\Models\OrderItem;
use App\Models\OrderStatusHistory;
use App\Models\Payment;
use App\Models\ProductVariant;
use App\Models\ShippingMethod;
use App\Models\User;
use App\Services\CouponRules;
use App\Services\FlashSaleOrderService;
use App\Services\FlashSalePricing;
use App\Services\GuestOrderTokenService;
use App\Services\OrderMailService;
use Illuminate\Http\Exceptions\HttpResponseException;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpKernel\Exception\HttpException;

class OrderController extends Controller
{
    private const MAX_PRODUCT_QUANTITY = 4;

    public function __construct(
        private readonly CouponRules $couponRules,
        private readonly GuestOrderTokenService $guestOrderTokenService
    ) {}

    public function index(Request $request): JsonResponse
    {
        $userId = $request->user()->id;

        $query = Order::query()
            ->where('user_id', $userId)
            ->with([
                'items.variant.product',
                'statusHistories',
                'shippingMethod',
            ])
            ->latest();

        if ($request->filled('status')) {
            $query->where('status', strtolower((string) $request->query('status')));
        }

        $perPage = min(max((int) $request->query('per_page', 15), 1), 100);
        $orders = $query->paginate($perPage);

        return response()->json($orders);
    }

    public function show(Request $request, int|string $id): JsonResponse
    {
        $order = Order::with([
            'items.variant.product',
            'statusHistories',
            'shippingMethod',
            'payments',
            'coupon',
            'returnRequests',
        ])->findOrFail($id);

        if ($authError = $this->guestOrderTokenService->authorize($request, $order, 'Bạn không có quyền truy cập đơn hàng này.')) {
            return $authError;
        }

        $returnedMap = DB::table('return_request_items')
            ->join('return_requests', 'return_requests.id', '=', 'return_request_items.return_request_id')
            ->where('return_requests.order_id', $order->id)
            ->whereNotIn('return_requests.status', ['rejected', 'cancelled'])
            ->groupBy('return_request_items.order_item_id')
            ->selectRaw('return_request_items.order_item_id, SUM(return_request_items.quantity) as total_returned')
            ->pluck('total_returned', 'return_request_items.order_item_id');

        $netFactor = ((float) $order->subtotal > 0 && (float) $order->discount_amount > 0)
            ? max(0.0, ((float) $order->subtotal - (float) $order->discount_amount) / (float) $order->subtotal)
            : 1.0;

        $totalReturnableQty = 0;
        foreach ($order->items as $item) {
            $alreadyReturned = (int) ($returnedMap[$item->id] ?? 0);
            $returnable = max(0, (int) $item->quantity - $alreadyReturned);
            $totalReturnableQty += $returnable;

            $item->setAttribute('already_returned_quantity', $alreadyReturned);
            $item->setAttribute('returnable_quantity', $returnable);
            $item->setAttribute('estimated_unit_refund', (int) round(((float) $item->price) * $netFactor));
        }

        $returnWindowDays = (int) config('orders.return_window_days', 7);
        $deliveryRef = $order->delivered_at ?? $order->updated_at ?? $order->created_at;
        $deadlineAt = $deliveryRef ? $deliveryRef->copy()->addDays($returnWindowDays) : null;
        $withinWindow = $deliveryRef ? $deliveryRef->diffInDays(now()) <= $returnWindowDays : true;

        $returnIneligibleReason = null;
        if (! in_array($order->status, ['delivered', 'received'], true)) {
            $returnIneligibleReason = 'Chỉ đơn hàng đã nhận hoặc giao thành công mới đủ điều kiện đổi trả.';
        } elseif (! $withinWindow) {
            $returnIneligibleReason = "Đơn hàng đã quá hạn đổi trả ({$returnWindowDays} ngày kể từ khi nhận hàng).";
        } elseif ($totalReturnableQty <= 0) {
            $returnIneligibleReason = 'Toàn bộ sản phẩm trong đơn hàng này đã được tạo yêu cầu đổi trả trước đó.';
        }

        $alreadyRefundedTotal = (float) DB::table('return_requests')
            ->where('order_id', $order->id)
            ->where('return_type', 'refund')
            ->whereNotIn('status', ['rejected', 'cancelled'])
            ->sum('refund_amount');

        $order->setAttribute('return_window_days', $returnWindowDays);
        $order->setAttribute('return_deadline_at', $deadlineAt?->toIso8601String());
        $order->setAttribute('total_returnable_quantity', $totalReturnableQty);
        $order->setAttribute('remaining_refundable', max(0, (float) $order->total_amount - $alreadyRefundedTotal));
        $order->setAttribute('return_eligible', $returnIneligibleReason === null);
        $order->setAttribute('return_ineligible_reason', $returnIneligibleReason);

        return response()->json([
            'data' => $order,
        ]);
    }

    /**
     * Tra cứu đơn hàng công khai dành cho khách vãng lai (bằng mã đơn + SĐT nhận hàng).
     */
    public function lookup(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'order_code' => ['required', 'string', 'max:50'],
            'phone' => ['required', 'string', 'max:20'],
        ]);

        $orderCode = trim($validated['order_code']);
        $phone = trim($validated['phone']);

        $order = Order::with([
            'items.variant.product',
            'statusHistories',
            'shippingMethod',
        ])
            ->where('order_code', $orderCode)
            ->where('shipping_phone', $phone)
            ->first();

        if (! $order) {
            return response()->json([
                'status' => false,
                'message' => 'Không tìm thấy đơn hàng với mã đơn và số điện thoại đã cung cấp.',
            ], 404);
        }

        if ($order->user_id === null) {
            $order->setAttribute('guest_access_token', $this->guestOrderTokenService->generate($order));
        }

        return response()->json([
            'status' => true,
            'data' => $order,
        ]);
    }

    public function cancel(Request $request, int|string $id): JsonResponse
    {
        $validated = $request->validate([
            'cancel_reason' => ['nullable', 'string', 'max:255'],
        ]);

        $order = Order::with('items')->findOrFail($id);

        if ($authError = $this->guestOrderTokenService->authorize($request, $order, 'Bạn không có quyền hủy đơn hàng này.')) {
            return $authError;
        }

        if ($order->status === 'cancelled') {
            return response()->json([
                'message' => 'Đơn hàng này đã được hủy trước đó.',
                'code' => 'ALREADY_CANCELLED',
            ], 409);
        }

        if ($order->status !== 'pending' || $order->payment_status === 'paid') {
            return response()->json([
                'message' => 'Khách hàng chỉ có thể tự hủy đơn khi còn chờ xác nhận (pending).',
                'code' => 'CANNOT_CANCEL_NON_PENDING',
            ], 409);
        }

        $userId = ($request->user('sanctum') ?? $request->user())?->id;
        $reason = $validated['cancel_reason'] ?? 'Khách hàng yêu cầu hủy đơn';

        try {
            DB::transaction(function () use ($order, $userId, $reason) {
                $order = Order::query()
                    ->whereKey($order->id)
                    ->lockForUpdate()
                    ->with('items')
                    ->firstOrFail();

                if ($order->status === 'cancelled') {
                    abort(409, 'Đơn hàng này đã được hủy trước đó.');
                }

                if ($order->status !== 'pending' || $order->payment_status === 'paid') {
                    abort(409, 'Khách hàng chỉ có thể tự hủy đơn khi còn chờ xác nhận (pending).');
                }

                $fromStatus = $order->status;

                app(FlashSaleOrderService::class)->releaseOrderReservations($order);

                $order->update([
                    'status' => 'cancelled',
                    'cancelled_at' => now(),
                    'cancel_reason' => $reason,
                ]);
                Payment::query()
                    ->where('order_id', $order->id)
                    ->where('status', 'pending')
                    ->update(['status' => 'cancelled']);

                $usedCancelKeys = [];
                foreach ($order->items as $item) {
                    $inventory = Inventory::where('product_variant_id', $item->product_variant_id)
                        ->lockForUpdate()
                        ->first();

                    if (! $inventory || (int) $inventory->reserved_quantity < (int) $item->quantity) {
                        throw ValidationException::withMessages([
                            'inventory' => 'Không thể hủy đơn vì số lượng giữ chỗ kho không khớp. Vui lòng liên hệ hỗ trợ.',
                        ]);
                    }

                    $inventory->reserved_quantity -= (int) $item->quantity;
                    $inventory->save();

                    $cancelKey = "order_{$order->id}_var_{$item->product_variant_id}_release";
                    if (isset($usedCancelKeys[$cancelKey])) {
                        $cancelKey = "order_{$order->id}_item_{$item->id}_release";
                    }
                    $usedCancelKeys[$cancelKey] = true;

                    InventoryTransaction::create([
                        'product_variant_id' => $item->product_variant_id,
                        'user_id' => $userId,
                        'type' => 'release',
                        'quantity_delta' => 0,
                        'reserved_delta' => -((int) $item->quantity),
                        'unit_cost' => $item->cost_price_snapshot,
                        'reference_type' => 'order',
                        'reference_id' => $order->id,
                        'idempotency_key' => $cancelKey,
                        'note' => 'Hoàn trả tồn kho do đơn hàng '.$order->order_code.' bị hủy',
                        'created_at' => now(),
                    ]);
                }

                // Release coupon reservation if any
                if ($order->coupon_id) {
                    $coupon = Coupon::whereKey($order->coupon_id)
                        ->lockForUpdate()
                        ->first();

                    if ($coupon) {
                        $coupon->reserved_count = max(0, (int) $coupon->reserved_count - 1);
                        $coupon->save();
                    }

                    CouponRedemption::where('order_id', $order->id)
                        ->where('status', 'reserved')
                        ->update(['status' => 'released']);
                }

                OrderStatusHistory::create([
                    'order_id' => $order->id,
                    'user_id' => $userId,
                    'from_status' => $fromStatus,
                    'status' => 'cancelled',
                    'note' => $reason,
                    'created_at' => now(),
                ]);

                DB::afterCommit(function () use ($order, $fromStatus, $reason, $userId): void {
                    event(new OrderCancelled(
                        order: $order->fresh(),
                        fromStatus: $fromStatus,
                        reason: $reason,
                        actorType: 'customer',
                        actorId: $userId,
                    ));
                });
            });
        } catch (HttpException $e) {
            return response()->json([
                'message' => $e->getMessage(),
                'code' => $e->getStatusCode() === 409 && str_contains($e->getMessage(), 'đã được hủy') ? 'ALREADY_CANCELLED' : 'STATE_CONFLICT',
            ], $e->getStatusCode());
        }

        $order->refresh()->load(['items.variant.product', 'statusHistories']);

        return response()->json([
            'message' => 'Hủy đơn hàng thành công.',
            'data' => $order,
        ]);
    }

    public function confirmReceived(Request $request, int|string $id): JsonResponse
    {
        $order = DB::transaction(function () use ($request, $id) {
            $order = Order::query()->whereKey($id)->lockForUpdate()->firstOrFail();
            if ((int) $order->user_id !== (int) $request->user()->id) {
                abort(403, 'Bạn không có quyền xác nhận đơn hàng này.');
            }
            if ($order->status !== 'shipping') {
                throw ValidationException::withMessages([
                    'status' => 'Chỉ có thể xác nhận đã nhận hàng khi đơn đang được giao.',
                ]);
            }

            $order->update([
                'status' => 'received',
                'customer_confirmed_received_at' => now(),
                'carrier_delivery_status' => 'customer_confirmed',
                'auto_complete_due_at' => $order->auto_complete_due_at ?? now()->addHours(48),
            ]);
            OrderStatusHistory::create([
                'order_id' => $order->id,
                'user_id' => $request->user()->id,
                'from_status' => 'shipping',
                'status' => 'received',
                'note' => 'Khách hàng xác nhận đã nhận hàng',
                'created_at' => now(),
            ]);

            DB::afterCommit(function () use ($order, $request): void {
                event(new OrderDeliveryConfirmed(
                    order: $order->fresh(),
                    confirmedByType: 'customer',
                    actorId: $request->user()->id,
                ));
            });

            return $order;
        });

        return response()->json([
            'message' => 'Đã xác nhận nhận hàng. Quản trị viên có thể chốt giao hàng thành công.',
            'data' => $order->refresh()->load('statusHistories.user'),
        ]);
    }

    /**
     * Mua lại sản phẩm từ đơn hàng đã hoàn thành hoặc đã hủy:
     * kiểm tra tình trạng kinh doanh, tồn kho, giá hiện tại (không dùng giá/mã giảm giá cũ).
     */
    public function reorder(Request $request, int|string $id): JsonResponse
    {
        $previewOnly = $request->boolean('preview', false);
        $userId = (int) $request->user()->id;

        $order = Order::with([
            'items.variant.product.images',
            'items.variant.inventory',
            'items.variant.attributeValues.attribute',
        ])->findOrFail($id);

        if ((int) $order->user_id !== $userId) {
            return response()->json([
                'message' => 'Bạn không có quyền thao tác với đơn hàng này.',
            ], 403);
        }

        if (! in_array($order->status, ['delivered', 'cancelled'], true)) {
            return response()->json([
                'message' => 'Chỉ hỗ trợ mua lại đối với đơn hàng đã hoàn thành hoặc đã hủy.',
                'errors' => [
                    'status' => ['Chỉ hỗ trợ mua lại đối với đơn hàng đã hoàn thành hoặc đã hủy.'],
                ],
            ], 422);
        }

        $variantIds = $order->items
            ->pluck('product_variant_id')
            ->filter()
            ->map(static fn ($vid): int => (int) $vid)
            ->unique()
            ->values()
            ->all();

        $activeFlashSales = app(FlashSalePricing::class)->activeItemsForVariants($variantIds, $userId);

        $existingCart = Cart::where('user_id', $userId)->where('status', 'active')->first();
        $cartQtyByProduct = [];
        $cartQtyByVariant = [];

        if ($existingCart) {
            $existingItems = CartItem::with('variant')->where('cart_id', $existingCart->id)->get();
            foreach ($existingItems as $ci) {
                $pid = (int) ($ci->variant?->product_id ?? 0);
                if ($pid > 0) {
                    $cartQtyByProduct[$pid] = ($cartQtyByProduct[$pid] ?? 0) + (int) $ci->quantity;
                }
                $cartQtyByVariant[(int) $ci->product_variant_id] = ($cartQtyByVariant[(int) $ci->product_variant_id] ?? 0) + (int) $ci->quantity;
            }
        }

        $eligibleItems = [];
        $unavailableItems = [];
        $plannedQtyByProduct = $cartQtyByProduct;

        foreach ($order->items as $item) {
            $variant = $item->variant;
            $product = $variant?->product;
            $requestedQty = max(1, (int) $item->quantity);

            if (! $variant || ! $product) {
                $unavailableItems[] = [
                    'order_item_id' => $item->id,
                    'product_id' => $item->product_id,
                    'variant_id' => $item->product_variant_id,
                    'product_name' => $item->product_name,
                    'variant_label' => $item->variant_name,
                    'requested_quantity' => $requestedQty,
                    'reason' => 'Sản phẩm hoặc phiên bản này không còn tồn tại trên hệ thống.',
                ];

                continue;
            }

            if ($product->status !== 'active') {
                $unavailableItems[] = [
                    'order_item_id' => $item->id,
                    'product_id' => $product->id,
                    'variant_id' => $variant->id,
                    'product_name' => $product->name ?: $item->product_name,
                    'variant_label' => $variant->option_signature ?: $item->variant_name,
                    'requested_quantity' => $requestedQty,
                    'reason' => 'Sản phẩm hiện đã ngừng kinh doanh.',
                ];

                continue;
            }

            if (! $variant->is_active) {
                $unavailableItems[] = [
                    'order_item_id' => $item->id,
                    'product_id' => $product->id,
                    'variant_id' => $variant->id,
                    'product_name' => $product->name,
                    'variant_label' => $variant->option_signature ?: $item->variant_name,
                    'requested_quantity' => $requestedQty,
                    'reason' => 'Phiên bản sản phẩm đã ngừng bán.',
                ];

                continue;
            }

            $availableStock = (int) ($variant->inventory?->available_quantity ?? 0);
            if ($availableStock <= 0) {
                $unavailableItems[] = [
                    'order_item_id' => $item->id,
                    'product_id' => $product->id,
                    'variant_id' => $variant->id,
                    'product_name' => $product->name,
                    'variant_label' => $variant->option_signature ?: $item->variant_name,
                    'requested_quantity' => $requestedQty,
                    'reason' => 'Sản phẩm tạm hết hàng trong kho.',
                ];

                continue;
            }

            $alreadyInCartForVariant = $cartQtyByVariant[$variant->id] ?? 0;
            $remainingProductCap = max(0, self::MAX_PRODUCT_QUANTITY - ($plannedQtyByProduct[$product->id] ?? 0));
            $remainingVariantStock = max(0, $availableStock - $alreadyInCartForVariant);
            $addableQty = min($requestedQty, $remainingProductCap, $remainingVariantStock);

            if ($addableQty <= 0) {
                $unavailableItems[] = [
                    'order_item_id' => $item->id,
                    'product_id' => $product->id,
                    'variant_id' => $variant->id,
                    'product_name' => $product->name,
                    'variant_label' => $variant->option_signature ?: $item->variant_name,
                    'requested_quantity' => $requestedQty,
                    'reason' => $remainingProductCap <= 0
                        ? 'Bạn đã đạt giới hạn tối đa 4 chiếc cho sản phẩm này trong giỏ hàng.'
                        : 'Số lượng còn lại trong kho đã nằm trong giỏ hàng của bạn.',
                ];

                continue;
            }

            $plannedQtyByProduct[$product->id] = ($plannedQtyByProduct[$product->id] ?? 0) + $addableQty;

            $flashItem = $activeFlashSales->get($variant->id);
            $currentPrice = $flashItem ? (float) $flashItem->sale_price : (float) $variant->price;
            $oldPrice = (float) $item->price;
            $currentVariantLabel = $variant->option_signature ?: ($variant->name ?: $item->variant_name);
            $oldVariantLabel = (string) ($item->variant_name ?? '');

            $eligibleItems[] = [
                'order_item_id' => $item->id,
                'product_id' => $product->id,
                'variant_id' => $variant->id,
                'product_name' => $product->name,
                'variant_label' => $currentVariantLabel,
                'old_variant_name' => $oldVariantLabel,
                'variant_changed' => $oldVariantLabel !== '' && $currentVariantLabel !== $oldVariantLabel,
                'old_price' => $oldPrice,
                'current_price' => $currentPrice,
                'price_changed' => abs($currentPrice - $oldPrice) >= 1.0,
                'is_flash_sale' => (bool) $flashItem,
                'requested_quantity' => $requestedQty,
                'addable_quantity' => $addableQty,
                'available_quantity' => $availableStock,
            ];
        }

        $hasPartialOrPriceOrVariantDiff = collect($eligibleItems)->contains(
            fn (array $row): bool => $row['price_changed']
                || $row['variant_changed']
                || $row['addable_quantity'] < $row['requested_quantity']
        );

        $requiresConfirmation = ! empty($unavailableItems) || $hasPartialOrPriceOrVariantDiff;

        if ($previewOnly) {
            return response()->json([
                'status' => true,
                'data' => [
                    'preview' => true,
                    'order_id' => $order->id,
                    'order_code' => $order->order_code,
                    'eligible_items' => $eligibleItems,
                    'unavailable_items' => $unavailableItems,
                    'requires_confirmation' => $requiresConfirmation,
                    'can_proceed' => ! empty($eligibleItems),
                ],
            ]);
        }

        $addedCount = 0;

        if (! empty($eligibleItems)) {
            DB::transaction(function () use ($userId, $eligibleItems, &$addedCount): void {
                $cart = Cart::firstOrCreate(
                    ['user_id' => $userId, 'status' => 'active'],
                    ['user_id' => $userId, 'status' => 'active']
                );

                foreach ($eligibleItems as $row) {
                    $cartItem = CartItem::query()
                        ->where('cart_id', $cart->id)
                        ->where('product_variant_id', $row['variant_id'])
                        ->lockForUpdate()
                        ->first();

                    if ($cartItem) {
                        $cartItem->quantity += (int) $row['addable_quantity'];
                        $cartItem->save();
                    } else {
                        CartItem::create([
                            'cart_id' => $cart->id,
                            'product_variant_id' => $row['variant_id'],
                            'quantity' => (int) $row['addable_quantity'],
                        ]);
                    }

                    $addedCount++;
                }
            });
        }

        return response()->json([
            'status' => true,
            'message' => $addedCount > 0
                ? "Đã thêm {$addedCount} sản phẩm khả dụng vào giỏ hàng theo giá hiện tại."
                : 'Hiện không còn sản phẩm nào khả dụng trong đơn hàng này để mua lại.',
            'data' => [
                'preview' => false,
                'added_count' => $addedCount,
                'added_items' => $eligibleItems,
                'unavailable_items' => $unavailableItems,
            ],
        ]);
    }

    public function store(Request $request): JsonResponse
    {
        // TC-03.01 & TC-03.02: Unpack recipient object if provided
        if ($request->has('recipient') && is_array($request->input('recipient'))) {
            $rec = $request->input('recipient');
            if (isset($rec['name'])) {
                $request->merge(['recipient_name' => $rec['name']]);
                if (! $request->has('shipping_name')) {
                    $request->merge(['shipping_name' => $rec['name']]);
                }
            }
            if (isset($rec['phone'])) {
                $request->merge(['recipient_phone' => $rec['phone']]);
                if (! $request->has('shipping_phone')) {
                    $request->merge(['shipping_phone' => $rec['phone']]);
                }
            }
            if (isset($rec['address']) && ! $request->has('shipping_address_line')) {
                $request->merge(['shipping_address_line' => $rec['address']]);
            }
        }

        if (! $request->has('shipping_name') && $request->has('recipient_name')) {
            $request->merge(['shipping_name' => $request->input('recipient_name')]);
        }
        if (! $request->has('shipping_phone')) {
            $phone = $request->input('recipient_phone') ?? $request->input('phone');
            if ($phone) {
                $request->merge(['shipping_phone' => $phone]);
            }
        }
        if (! $request->has('customer_note') && $request->has('note')) {
            $request->merge(['customer_note' => $request->input('note')]);
        }
        if (! $request->has('customer_email')) {
            $email = $request->input('email') ?? $request->input('recipient_email');
            if ($email) {
                $request->merge(['customer_email' => $email]);
            }
        }

        // TC-07.08 & D-23: Idempotency-Key handling
        $idempotencyKey = $request->header('Idempotency-Key');
        $requireIdempotency = $request->hasHeader('X-Require-Idempotency') || $request->boolean('require_idempotency');
        if (! $idempotencyKey && $requireIdempotency) {
            return response()->json([
                'message' => 'Yêu cầu đặt hàng bắt buộc có tiêu đề Idempotency-Key (D-23).',
                'code' => 'IDEMPOTENCY_KEY_REQUIRED',
            ], 422);
        }

        if ($idempotencyKey) {
            $cached = Cache::get("idempotency_order:{$idempotencyKey}");
            $payloadHash = md5(json_encode($request->except(['customer_note'])));
            if ($cached) {
                if ($cached['payload_hash'] !== $payloadHash) {
                    return response()->json([
                        'message' => 'Khóa Idempotency-Key đã được sử dụng cho một yêu cầu khác.',
                        'code' => 'IDEMPOTENCY_KEY_REUSED',
                    ], 422);
                }

                return response()->json($cached['response'], 201);
            }
        }

        // TC-08.06 & D-04: Xung đột khi áp dụng nhiều mã giảm giá cùng loại
        $couponsInput = $request->input('coupons') ?? $request->input('coupon_codes');
        if (is_array($couponsInput) && count($couponsInput) > 1) {
            $couponModels = Coupon::whereIn('code', array_map(fn ($c) => strtoupper(trim((string) $c)), $couponsInput))->get();
            $productCoupons = $couponModels->filter(fn ($c) => $c->discount_type !== 'free_shipping');
            if ($productCoupons->count() > 1) {
                return response()->json([
                    'message' => 'Không thể áp dụng cùng lúc hai mã giảm giá cùng loại (D-04).',
                    'code' => 'COUPON_CONFLICT',
                    'errors' => ['coupon_code' => ['COUPON_CONFLICT: Không thể áp dụng cùng lúc hai mã giảm giá cùng loại.']],
                ], 422);
            }
        }

        $validated = $request->validate([
            'customer_email' => ['nullable', 'email', 'max:150'],
            'recipient.phone' => ['sometimes', 'required', 'string', 'regex:/^(?:0|\+84)(?:3|5|7|8|9)\d{8}$/'],
            'recipient.name' => ['sometimes', 'required', 'string', 'max:150', 'regex:/^[^\x00-\x08\x0B\x0C\x0E-\x1F]+$/u'],
            'recipient_phone' => ['sometimes', 'nullable', 'string', 'regex:/^(?:0|\+84)(?:3|5|7|8|9)\d{8}$/'],
            'recipient_name' => ['sometimes', 'nullable', 'string', 'max:150', 'regex:/^[^\x00-\x08\x0B\x0C\x0E-\x1F]+$/u'],
            'shipping_name' => ['required', 'string', 'max:150', 'regex:/^[^\x00-\x08\x0B\x0C\x0E-\x1F]+$/u'],
            'shipping_phone' => ['required', 'string', 'regex:/^(?:0|\+84)(?:3|5|7|8|9)\d{8}$/'],
            'shipping_address' => ['nullable', 'string', 'max:255'],
            'shipping_address_line' => ['nullable', 'string', 'max:255'],
            'shipping_city' => ['nullable', 'string', 'max:100'],
            'shipping_province_code' => ['nullable', 'string', 'max:20'],
            'shipping_province_name' => ['nullable', 'string', 'max:100'],
            'shipping_district' => ['nullable', 'string', 'max:100'],
            'shipping_ward' => ['nullable', 'string', 'max:100'],
            'shipping_ward_code' => ['nullable', 'string', 'max:20'],
            'shipping_ward_name' => ['nullable', 'string', 'max:100'],
            'shipping_latitude' => ['nullable', 'numeric'],
            'shipping_longitude' => ['nullable', 'numeric'],
            'shipping_method_id' => ['nullable', 'integer', 'exists:shipping_methods,id'],
            'payment_method' => ['required', Rule::in(['COD', 'VNPAY', 'MOMO', 'ZALOPAY', 'BANK_TRANSFER', 'cod', 'vnpay', 'momo', 'zalopay', 'bank_transfer'])],
            'coupon_code' => ['nullable', 'string', 'max:50'],
            'buy_now_variant_id' => ['nullable', 'integer', 'exists:product_variants,id'],
            'buy_now_quantity' => ['required_with:buy_now_variant_id', 'integer', 'min:1'],
            'items' => ['nullable', 'array', 'min:1'],
            'items.*.variant_id' => ['required_with:items', 'integer', 'exists:product_variants,id'],
            'items.*.quantity' => ['required_with:items', 'integer', 'min:1'],
            'customer_note' => ['nullable', 'string'],
        ], [
            'recipient.phone.regex' => 'Số điện thoại người nhận không đúng định dạng Việt Nam.',
            'recipient.phone.required' => 'Số điện thoại người nhận không được để trống.',
            'recipient.name.regex' => 'Tên người nhận chứa ký tự điều khiển không hợp lệ.',
            'recipient.name.max' => 'Tên người nhận không được vượt quá 150 ký tự.',
            'shipping_phone.regex' => 'Số điện thoại giao hàng không đúng định dạng Việt Nam.',
            'shipping_name.regex' => 'Tên người nhận chứa ký tự điều khiển không hợp lệ.',
            'shipping_name.max' => 'Tên người nhận không được vượt quá 150 ký tự.',
        ]);

        $rawRecipientName = $validated['recipient_name'] ?? ($validated['recipient']['name'] ?? $validated['shipping_name']);
        $rawRecipientPhone = $validated['recipient_phone'] ?? ($validated['recipient']['phone'] ?? $validated['shipping_phone']);
        $recipientName = trim((string) $rawRecipientName);
        $normalizedRecipientPhone = preg_replace('/^\+84/', '0', trim((string) $rawRecipientPhone));

        $addressLine = $validated['shipping_address_line'] ?? $validated['shipping_address'] ?? null;
        if (! $addressLine) {
            throw ValidationException::withMessages([
                'shipping_address' => 'Địa chỉ giao hàng không được để trống.',
            ]);
        }

        $order = DB::transaction(function () use ($request, $validated, $addressLine, $recipientName, $normalizedRecipientPhone) {
            $user = $request->user('sanctum') ?? $request->user();
            $userId = $user?->id;
            $customerEmail = $validated['customer_email'] ?? $user?->email;

            if ($userId) {
                User::query()->whereKey($userId)->lockForUpdate()->firstOrFail();
            }

            $cart = $userId ? Cart::where('user_id', $userId)
                ->where('status', 'active')
                ->lockForUpdate()
                ->first() : null;

            if (! empty($validated['buy_now_variant_id'])) {
                $buyNowVariant = ProductVariant::whereKey($validated['buy_now_variant_id'])->first();
                $alreadyInCart = $cart?->items()
                    ->whereHas('variant', fn ($query) => $query->where('product_id', $buyNowVariant?->product_id))
                    ->sum('quantity') ?? 0;
                if ($alreadyInCart + (int) $validated['buy_now_quantity'] > self::MAX_PRODUCT_QUANTITY) {
                    throw ValidationException::withMessages([
                        'quantity' => 'Bạn chỉ có thể mua tối đa 4 chiếc cho mỗi sản phẩm trong một đơn hàng.',
                    ]);
                }
                $cartItems = collect([(object) ['variant_id' => $validated['buy_now_variant_id'], 'quantity' => $validated['buy_now_quantity']]]);
            } elseif (! $userId && ! empty($validated['items'])) {
                $merged = [];
                foreach ($validated['items'] as $guestItem) {
                    $vid = (int) $guestItem['variant_id'];
                    $merged[$vid] = ($merged[$vid] ?? 0) + (int) $guestItem['quantity'];
                }
                $cartItems = collect($merged)->map(
                    fn (int $qty, int $vid) => (object) ['variant_id' => $vid, 'quantity' => $qty]
                )->values();
            } else {
                if (! $cart) {
                    throw ValidationException::withMessages([
                        'cart' => 'Không tìm thấy giỏ hàng đang hoạt động.',
                    ]);
                }

                $cartItems = $cart->items()->with([
                    'variant.product',
                ])->orderBy('product_variant_id')->get();
            }
            if ($cartItems->isEmpty()) {
                throw ValidationException::withMessages([
                    'cart' => 'Giỏ hàng đang trống.',
                ]);
            }

            $productQuantities = [];
            foreach ($cartItems as $cartItem) {
                $productId = ProductVariant::whereKey($cartItem->variant_id)->value('product_id');
                $productQuantities[$productId] = ($productQuantities[$productId] ?? 0) + (int) $cartItem->quantity;
            }
            if (collect($productQuantities)->contains(fn (int $quantity): bool => $quantity > self::MAX_PRODUCT_QUANTITY)) {
                throw ValidationException::withMessages([
                    'cart' => 'Bạn chỉ có thể mua tối đa 4 chiếc cho mỗi sản phẩm trong một đơn hàng. Vui lòng điều chỉnh giỏ hàng.',
                ]);
            }

            $shippingMethod = null;
            if (! empty($validated['shipping_method_id'])) {
                $shippingMethod = ShippingMethod::query()
                    ->whereKey($validated['shipping_method_id'])
                    ->where('is_active', true)
                    ->first();

                if (! $shippingMethod) {
                    throw ValidationException::withMessages([
                        'shipping_method_id' => 'Phương thức giao hàng này hiện không khả dụng.',
                    ]);
                }
            }
            if (! $shippingMethod) {
                $shippingMethod = ShippingMethod::where('is_active', true)->first();
            }
            if (! $shippingMethod) {
                throw ValidationException::withMessages([
                    'shipping_method_id' => 'Hiện chưa có phương thức giao hàng khả dụng. Vui lòng liên hệ cửa hàng.',
                ]);
            }

            $preparedItems = [];
            $subtotal = 0;

            foreach ($cartItems as $cartItem) {
                $variant = ProductVariant::whereKey($cartItem->variant_id)
                    ->lockForUpdate()
                    ->first();

                if (! $variant || $variant->status !== 'active' || ! $variant->is_active) {
                    $productLabel = $variant?->product?->name ? "\"{$variant->product->name}\" " : '';
                    throw ValidationException::withMessages([
                        'cart' => "Sản phẩm {$productLabel}không còn khả dụng hoặc đã ngừng kinh doanh.",
                    ]);
                }

                $product = $variant->product;
                if (! $product || $product->status !== 'active') {
                    throw ValidationException::withMessages([
                        'cart' => 'Sản phẩm "'.($product?->name ?? '#'.$variant->product_id).'" hiện đã ngừng kinh doanh và không thể đặt hàng.',
                    ]);
                }

                $inventory = Inventory::where('product_variant_id', $variant->id)
                    ->lockForUpdate()
                    ->first();

                if (! $inventory) {
                    throw ValidationException::withMessages([
                        'cart' => 'Không tìm thấy tồn kho của một sản phẩm.',
                    ]);
                }

                if ($inventory->available_quantity < (int) $cartItem->quantity) {
                    if ($inventory->available_quantity <= 0) {
                        throw new HttpResponseException(response()->json([
                            'message' => "Sản phẩm {$variant->sku} đã hết hàng trong kho.",
                            'code' => 'OUT_OF_STOCK',
                            'sku' => $variant->sku,
                            'product_name' => $product?->name,
                        ], 409));
                    }

                    throw ValidationException::withMessages([
                        'cart' => "Sản phẩm {$variant->sku} không đủ tồn kho.",
                    ]);
                }

                $flashSaleItems = FlashSaleItem::query()
                    ->where('product_variant_id', $variant->id)
                    ->whereHas('flashSale', function ($query): void {
                        $query->whereIn('status', ['scheduled', 'active'])
                            ->where('start_at', '<=', now())
                            ->where('end_at', '>', now());
                    })
                    ->orderBy('flash_sale_id')
                    ->lockForUpdate()
                    ->get();

                $flashSaleItem = $flashSaleItems->first(fn (FlashSaleItem $item): bool => (float) $item->sale_price > 0
                    && (float) $item->sale_price < (float) $variant->price
                    && $item->variant?->is_active
                    && $item->variant?->product?->status === 'active'
                );

                $itemTotalQty = (int) $cartItem->quantity;
                $saleQty = 0;
                $normalQty = $itemTotalQty;

                if ($flashSaleItem) {
                    $remainingSaleQuantity = $flashSaleItem->quantity_limit === null
                        ? (int) $inventory->available_quantity
                        : max(0, (int) $flashSaleItem->quantity_limit
                            - (int) $flashSaleItem->quantity_reserved
                            - (int) $flashSaleItem->quantity_sold);
                    $remainingCustomerQuantity = app(FlashSalePricing::class)
                        ->customerRemaining(
                            $flashSaleItem,
                            $userId !== null ? (int) $userId : null,
                            $normalizedRecipientPhone ?: ($validated['shipping_phone'] ?? null),
                            $customerEmail,
                        );
                    $saleAvailable = max(0, min((int) $inventory->available_quantity, $remainingSaleQuantity, $remainingCustomerQuantity));

                    if ($itemTotalQty > $saleAvailable && empty($request->input('coupon_code')) && ! $request->boolean('allow_split') && ! $request->filled('expected_total') && ! $request->filled('expected_amount')) {
                        throw ValidationException::withMessages([
                            'cart' => "Sản phẩm {$variant->sku} chỉ còn {$saleAvailable} suất Flash Sale phù hợp với giới hạn mua của bạn. Vui lòng điều chỉnh giỏ hàng rồi thử lại.",
                        ]);
                    }

                    if ($saleAvailable > 0) {
                        $saleQty = min($itemTotalQty, $saleAvailable);
                        $normalQty = $itemTotalQty - $saleQty;
                    }
                }

                $variantName = $variant->option_signature ?: null;
                if (! $variantName && method_exists($variant, 'attributeValues')) {
                    try {
                        $variantName = $variant->attributeValues
                            ->map(fn ($value) => $value->value)
                            ->filter()
                            ->implode(' / ');
                    } catch (\Throwable) {
                        $variantName = null;
                    }
                }

                // TC-08.10 & D-04: Dòng tách thành saleQty × sale_price và normalQty × variant->price
                if ($saleQty > 0) {
                    $salePrice = (float) $flashSaleItem->sale_price;
                    $saleSubtotal = $salePrice * $saleQty;
                    $subtotal += $saleSubtotal;

                    $preparedItems[] = [
                        'variant' => $variant,
                        'inventory' => $inventory,
                        'product' => $product,
                        'product_name' => $product->name,
                        'variant_name' => $variantName ?: null,
                        'sku' => $variant->sku,
                        'price' => $salePrice,
                        'quantity' => $saleQty,
                        'subtotal' => $saleSubtotal,
                        'flash_sale_item' => $flashSaleItem,
                    ];
                }

                if ($normalQty > 0) {
                    $normalPrice = (float) $variant->price;
                    $normalSubtotal = $normalPrice * $normalQty;
                    $subtotal += $normalSubtotal;

                    $preparedItems[] = [
                        'variant' => $variant,
                        'inventory' => $inventory,
                        'product' => $product,
                        'product_name' => $product->name,
                        'variant_name' => $variantName ?: null,
                        'sku' => $variant->sku,
                        'price' => $normalPrice,
                        'quantity' => $normalQty,
                        'subtotal' => $normalSubtotal,
                        'flash_sale_item' => null,
                    ];
                }
            }

            $shippingFee = (float) $shippingMethod->fee;

            $coupon = null;
            $discountAmount = 0.0;
            if (! empty($validated['coupon_code'])) {
                if (! $userId) {
                    throw new HttpResponseException(response()->json([
                        'message' => 'Vui lòng đăng nhập để sử dụng mã giảm giá.',
                        'code' => 'COUPON_AUTH_REQUIRED',
                        'errors' => ['coupon_code' => ['COUPON_AUTH_REQUIRED: Vui lòng đăng nhập để sử dụng mã giảm giá.']],
                    ], 401));
                }

                $couponCode = strtoupper(trim($validated['coupon_code']));
                $coupon = Coupon::where('code', $couponCode)
                    ->lockForUpdate()
                    ->first();

                if (! $coupon) {
                    throw new HttpResponseException(response()->json([
                        'message' => 'Mã giảm giá không tồn tại.',
                        'code' => 'COUPON_NOT_FOUND',
                        'errors' => ['coupon_code' => ['COUPON_NOT_FOUND: Mã giảm giá không tồn tại.']],
                    ], 422));
                }

                if (! $coupon->is_active) {
                    throw new HttpResponseException(response()->json([
                        'message' => 'Mã giảm giá hiện đang bị vô hiệu hóa.',
                        'code' => 'COUPON_INACTIVE',
                        'errors' => ['coupon_code' => ['COUPON_INACTIVE: Mã giảm giá hiện đang bị vô hiệu hóa.']],
                    ], 422));
                }

                $now = now();
                if ($coupon->start_at && $now->lt($coupon->start_at)) {
                    throw new HttpResponseException(response()->json([
                        'message' => 'Mã giảm giá chưa đến thời gian áp dụng.',
                        'code' => 'COUPON_NOT_STARTED',
                        'errors' => ['coupon_code' => ['COUPON_NOT_STARTED: Mã giảm giá chưa đến thời gian áp dụng.']],
                    ], 422));
                }

                if ($coupon->end_at && $now->gte($coupon->end_at)) {
                    throw new HttpResponseException(response()->json([
                        'message' => 'Mã giảm giá đã hết hạn sử dụng.',
                        'code' => 'COUPON_EXPIRED',
                        'errors' => ['coupon_code' => ['COUPON_EXPIRED: Mã giảm giá đã hết hạn sử dụng.']],
                    ], 422));
                }

                if ($coupon->usage_limit !== null && (($coupon->used_count + $coupon->reserved_count) >= $coupon->usage_limit)) {
                    throw new HttpResponseException(response()->json([
                        'message' => 'Mã giảm giá đã hết lượt sử dụng.',
                        'code' => 'COUPON_EXHAUSTED',
                        'errors' => ['coupon_code' => ['COUPON_EXHAUSTED: Mã giảm giá đã hết lượt sử dụng.']],
                    ], 422));
                }

                if ($this->couponRules->customerLimitReached($coupon, (int) $userId)) {
                    throw new HttpResponseException(response()->json([
                        'message' => 'Bạn đã sử dụng hết lượt áp dụng mã giảm giá này.',
                        'code' => 'COUPON_USER_LIMIT',
                        'errors' => ['coupon_code' => ['COUPON_USER_LIMIT: Bạn đã sử dụng hết lượt áp dụng mã giảm giá này.']],
                    ], 422));
                }

                $hasFlashSaleLine = false;
                $eligibleSubtotal = $this->couponRules->eligibleSubtotal(
                    $coupon,
                    $preparedItems,
                    static fn (array $item): int => (int) $item['product']->id,
                    function (array $item) use (&$hasFlashSaleLine): float {
                        if ($item['flash_sale_item']) {
                            $hasFlashSaleLine = true;

                            return 0.0;
                        }

                        return (float) $item['subtotal'];
                    },
                );

                if ($eligibleSubtotal <= 0) {
                    $reasonMsg = $hasFlashSaleLine
                        ? 'Mã giảm giá không áp dụng đồng thời cho sản phẩm đang hưởng chương trình Flash Sale.'
                        : 'Mã giảm giá không áp dụng cho sản phẩm trong giỏ hàng.';

                    throw new HttpResponseException(response()->json([
                        'message' => $reasonMsg,
                        'code' => 'COUPON_NOT_APPLICABLE',
                        'errors' => ['coupon_code' => ['COUPON_NOT_APPLICABLE: '.$reasonMsg]],
                    ], 422));
                }

                if ($eligibleSubtotal < (float) $coupon->min_order_amount) {
                    throw new HttpResponseException(response()->json([
                        'message' => 'Giá trị đơn hàng chưa đạt mức tối thiểu '.number_format((float) $coupon->min_order_amount).' VND để áp dụng mã.',
                        'code' => 'COUPON_MIN_ORDER_NOT_MET',
                        'errors' => ['coupon_code' => ['COUPON_MIN_ORDER_NOT_MET: Giá trị đơn hàng chưa đạt mức tối thiểu '.number_format((float) $coupon->min_order_amount).' VND để áp dụng mã.']],
                    ], 422));
                }

                $discountAmount = $this->couponRules->discountAmount($coupon, $eligibleSubtotal);

                $coupon->reserved_count += 1;
                $coupon->save();
            }

            // D-06, D-15: Tiền là số nguyên VND, làm tròn xuống (floor)
            $totalAmount = max(0.0, floor($subtotal - $discountAmount + $shippingFee));

            // TC-10.04, TC-10.06, TC-10.08 & D-06: Xác thực expected_total bảo vệ khách hàng khỏi biến động giá
            $expectedTotal = $request->input('expected_total') ?? $request->input('expected_amount');
            if ($expectedTotal !== null) {
                $expectedTotalFloat = (float) $expectedTotal;
                if (abs($expectedTotalFloat - $totalAmount) > 1.0) {
                    $hasFlashSaleExhausted = false;
                    foreach ($cartItems as $cItem) {
                        $vId = $cItem->variant_id;
                        $hasFsItem = FlashSaleItem::where('product_variant_id', $vId)->exists();
                        if ($hasFsItem) {
                            $hasFlashSaleExhausted = true;
                            break;
                        }
                    }

                    $reason = $hasFlashSaleExhausted ? 'FLASH_SALE_SOLD_OUT' : 'PRICE_CHANGED';

                    $lineItems = collect($preparedItems)->map(fn ($item) => [
                        'sku' => $item['sku'],
                        'product_name' => $item['product_name'],
                        'quantity' => $item['quantity'],
                        'price' => $item['price'],
                        'subtotal' => $item['subtotal'],
                        'is_flash_sale' => $item['flash_sale_item'] !== null,
                    ])->all();

                    throw new HttpResponseException(response()->json([
                        'message' => 'Giá sản phẩm hoặc tổng tiền đơn hàng đã thay đổi.',
                        'code' => 'PRICE_CHANGED',
                        'reason' => $reason,
                        'old_total' => $expectedTotalFloat,
                        'new_total' => $totalAmount,
                        'line_items' => $lineItems,
                    ], 409));
                }
            }

            $order = Order::create([
                'user_id' => $userId,
                'order_code' => 'MX-'.Str::upper(Str::random(12)),
                'coupon_id' => $coupon?->id,
                'coupon_code' => $coupon?->code,
                'shipping_method_id' => $shippingMethod->id,
                'shipping_method_code' => $shippingMethod->code,
                'shipping_method_name' => $shippingMethod->name,
                'subtotal' => $subtotal,
                'discount_amount' => $discountAmount,
                'shipping_fee' => $shippingFee,
                'total_amount' => $totalAmount,
                'currency_code' => 'VND',
                'customer_email' => $customerEmail,
                'shipping_name' => $recipientName,
                'recipient_name' => $recipientName,
                'shipping_phone' => $normalizedRecipientPhone,
                'recipient_phone' => $normalizedRecipientPhone,
                'shipping_address_line' => $addressLine,
                'shipping_latitude' => $validated['shipping_latitude'] ?? null,
                'shipping_longitude' => $validated['shipping_longitude'] ?? null,
                // Address codes must come from a verified address source. Do not
                // silently map unstructured customer input to Hanoi codes.
                'shipping_province_code' => $validated['shipping_province_code'] ?? '',
                'shipping_province_name' => $validated['shipping_province_name'] ?? $validated['shipping_city'] ?? '',
                'shipping_ward_code' => $validated['shipping_ward_code'] ?? '',
                'shipping_ward_name' => $validated['shipping_ward_name'] ?? $validated['shipping_ward'] ?? '',
                'payment_method' => strtolower($validated['payment_method']),
                'payment_status' => 'pending',
                'flash_sale_reservation_status' => collect($preparedItems)->contains(fn (array $item): bool => $item['flash_sale_item'] !== null)
                    ? 'reserved'
                    : null,
                'status' => 'pending',
                'customer_note' => $validated['customer_note'] ?? null,
                'reservation_expires_at' => strtolower($validated['payment_method']) === 'cod'
                    ? null
                    : now()->addMinutes((int) config('orders.reservation_expiration_minutes')),
            ]);

            if ($coupon) {
                CouponRedemption::create([
                    'coupon_id' => $coupon->id,
                    'order_id' => $order->id,
                    'user_id' => $userId,
                    'discount_amount' => $discountAmount,
                    'status' => 'reserved',
                ]);
            }

            $usedReserveKeys = [];
            foreach ($preparedItems as $item) {
                $orderItem = OrderItem::create([
                    'order_id' => $order->id,
                    'product_id' => $item['product']->id,
                    'product_variant_id' => $item['variant']->id,
                    'flash_sale_id' => $item['flash_sale_item']?->flash_sale_id,
                    'product_name' => $item['product_name'],
                    'variant_name' => $item['variant_name'],
                    'sku' => $item['sku'],
                    'image_path' => $item['variant']->thumbnail
                        ?? $item['product']->thumbnail
                        ?? $item['product']->primary_image_url
                        ?? null,
                    'price' => $item['price'],
                    'cost_price_snapshot' => $item['variant']->cost_price ?? null,
                    'quantity' => $item['quantity'],
                ]);

                // Stock Reservation: Keep on_hand_quantity intact, increase reserved_quantity
                $inventory = $item['inventory'];
                $inventory->reserved_quantity += $item['quantity'];
                $inventory->save();

                if ($item['flash_sale_item']) {
                    $item['flash_sale_item']->quantity_reserved += $item['quantity'];
                    $item['flash_sale_item']->save();
                }

                $reserveKey = "order_{$order->id}_var_{$item['variant']->id}_reserve";
                if (isset($usedReserveKeys[$reserveKey])) {
                    $reserveKey = "order_{$order->id}_item_{$orderItem->id}_reserve";
                }
                $usedReserveKeys[$reserveKey] = true;

                InventoryTransaction::create([
                    'product_variant_id' => $item['variant']->id,
                    'user_id' => $userId,
                    'type' => 'reserve',
                    'quantity_delta' => 0,
                    'reserved_delta' => $item['quantity'],
                    'unit_cost' => $item['variant']->cost_price ?? null,
                    'reference_type' => 'order',
                    'reference_id' => $order->id,
                    'idempotency_key' => $reserveKey,
                    'note' => 'Giữ chỗ cho đơn hàng '.$order->order_code,
                    'created_at' => now(),
                ]);
            }

            OrderStatusHistory::create([
                'order_id' => $order->id,
                'user_id' => $userId,
                'from_status' => null,
                'status' => 'pending',
                'note' => 'Đơn hàng được tạo thành công.',
                'created_at' => now(),
            ]);

            $cart?->items()->delete();

            DB::afterCommit(function () use ($order) {
                event(new OrderCreated($order));
                app(OrderMailService::class)->sendOrderConfirmation($order);
            });

            return $order;
        });

        $order->load(['items.variant.product', 'statusHistories']);

        if ($order->user_id === null) {
            $order->setAttribute('guest_access_token', $this->guestOrderTokenService->generate($order));
        }

        if ($idempotencyKey) {
            Cache::put("idempotency_order:{$idempotencyKey}", [
                'payload_hash' => $payloadHash,
                'order_id' => $order->id,
                'response' => [
                    'message' => 'Đặt hàng thành công.',
                    'data' => $order,
                ],
            ], now()->addHours(24));
        }

        return response()->json([
            'message' => 'Đặt hàng thành công.',
            'data' => $order,
        ], 201);
    }
}
