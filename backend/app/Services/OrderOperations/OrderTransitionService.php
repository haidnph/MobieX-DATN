<?php

namespace App\Services\OrderOperations;

use App\Events\Orders\OrderCancelled;
use App\Events\Orders\OrderDeliveryConfirmed;
use App\Events\Orders\OrderStatusChanged;
use App\Models\Coupon;
use App\Models\CouponRedemption;
use App\Models\Inventory;
use App\Models\InventoryTransaction;
use App\Models\Order;
use App\Models\OrderAssignmentHistory;
use App\Models\OrderOperationAudit;
use App\Models\OrderStatusHistory;
use App\Models\Payment;
use App\Models\ReturnRequest;
use App\Models\User;
use App\Services\FlashSaleOrderService;
use Illuminate\Support\Facades\DB;
use Throwable;

class OrderTransitionService
{
    public const ALLOWED_TRANSITIONS = [
        'pending' => ['confirmed', 'cancelled'],
        'confirmed' => ['processing', 'cancelled'],
        'processing' => ['shipping', 'cancelled'],
        'shipping' => ['received', 'delivered'],
        'received' => ['delivered'],
        'delivered' => [],
        'cancelled' => [],
    ];

    /**
     * Non-mutating validation of a status transition against MOBIEX business rules.
     *
     * @return array{bucket: string, code: ?string, message: string, http_status: int}
     */
    public function validateTransition(Order $order, string $targetStatus, array $options = []): array
    {
        $currentStatus = $order->status;
        $expectedFrom = $options['expected_status'] ?? null;

        if ($expectedFrom !== null && $currentStatus !== $expectedFrom) {
            return [
                'bucket' => 'conflict',
                'code' => 'STATUS_CONFLICT',
                'message' => "Xung đột trạng thái: đơn đang ở {$currentStatus}, kỳ vọng {$expectedFrom}.",
                'http_status' => 409,
            ];
        }

        if ($targetStatus === 'cancelled') {
            if ($currentStatus === 'cancelled') {
                return [
                    'bucket' => 'already_processed',
                    'code' => 'ALREADY_CANCELLED',
                    'message' => 'Đơn hàng này đã được hủy trước đó.',
                    'http_status' => 409,
                ];
            }
            if ($currentStatus === 'delivered') {
                return [
                    'bucket' => 'ineligible',
                    'code' => 'CANNOT_CANCEL_DELIVERED',
                    'message' => 'Không thể hủy đơn hàng đã hoàn thành (D-01).',
                    'http_status' => 409,
                ];
            }
            if ($currentStatus === 'shipping') {
                return [
                    'bucket' => 'ineligible',
                    'code' => 'CANNOT_CANCEL_SHIPPING',
                    'message' => 'Không thể hủy đơn hàng khi đã xuất kho giao hàng (D-01).',
                    'http_status' => 409,
                ];
            }
            if (! in_array($currentStatus, ['pending', 'confirmed', 'processing'], true)) {
                return [
                    'bucket' => 'ineligible',
                    'code' => 'CANNOT_CANCEL_IN_CURRENT_STATUS',
                    'message' => "Không thể hủy đơn hàng từ trạng thái {$currentStatus} (D-01).",
                    'http_status' => 409,
                ];
            }

            return [
                'bucket' => 'eligible',
                'code' => null,
                'message' => 'Đủ điều kiện hủy đơn và hoàn giữ chỗ.',
                'http_status' => 200,
            ];
        }

        if (in_array($currentStatus, ['delivered', 'cancelled'], true)) {
            if ($currentStatus === $targetStatus) {
                return [
                    'bucket' => 'already_processed',
                    'code' => 'SAME_STATUS',
                    'message' => "Đơn hàng đã ở trạng thái {$currentStatus}.",
                    'http_status' => 409,
                ];
            }

            return [
                'bucket' => 'ineligible',
                'code' => 'TERMINAL_STATE',
                'message' => "Không thể chuyển trạng thái cho đơn hàng đã kết thúc ({$currentStatus}).",
                'http_status' => 409,
            ];
        }

        if ($currentStatus === $targetStatus) {
            return [
                'bucket' => 'already_processed',
                'code' => 'SAME_STATUS',
                'message' => "Đơn hàng hiện tại đã ở trạng thái {$currentStatus}.",
                'http_status' => 409,
            ];
        }

        $allowed = self::ALLOWED_TRANSITIONS[$currentStatus] ?? [];
        if (! in_array($targetStatus, $allowed, true)) {
            return [
                'bucket' => 'ineligible',
                'code' => 'INVALID_STATE_TRANSITION',
                'message' => "Không thể chuyển trạng thái từ {$currentStatus} sang {$targetStatus} (D-01).",
                'http_status' => 409,
            ];
        }

        if ($targetStatus === 'shipping' && empty($order->shipper_id)) {
            return [
                'bucket' => 'ineligible',
                'code' => 'SHIPPER_REQUIRED_FOR_SHIPPING',
                'message' => 'Chuyển SHIPPING bắt buộc đã gán shipper (D-01).',
                'http_status' => 409,
            ];
        }

        if (($options['actor_type'] ?? 'admin') === 'automation' && $targetStatus === 'delivered') {
            if (
                $currentStatus === 'shipping'
                && ($order->carrier_delivery_status !== 'carrier_delivered' || $order->carrier_delivered_at === null)
            ) {
                return [
                    'bucket' => 'ineligible',
                    'code' => 'MISSING_DELIVERY_PROOF',
                    'message' => 'Tự động hoàn tất chỉ áp dụng cho đơn đã được khách nhận hàng hoặc có xác nhận giao hàng từ ĐVVC.',
                    'http_status' => 409,
                ];
            }

            $hasOpenReturn = ReturnRequest::query()
                ->where('order_id', $order->id)
                ->whereIn('status', [
                    'pending',
                    'requested',
                    'needs_info',
                    'approved',
                    'shipping_back',
                    'returning',
                    'received',
                    'inspecting',
                    'refunding',
                ])
                ->exists();

            if ($hasOpenReturn) {
                return [
                    'bucket' => 'ineligible',
                    'code' => 'OPEN_RETURN_REQUEST',
                    'message' => 'Đơn hàng đang có yêu cầu hoàn/trả hàng mở, không thể tự động hoàn tất.',
                    'http_status' => 409,
                ];
            }
        }

        if ($order->payment_method !== 'cod' && $order->payment_status !== 'paid') {
            return [
                'bucket' => 'ineligible',
                'code' => 'PAYMENT_REQUIRED',
                'message' => 'Chỉ có thể xử lý giao hàng sau khi đơn thanh toán online được xác nhận đã thanh toán.',
                'http_status' => 422,
            ];
        }

        if ($targetStatus === 'shipping' && $order->relationLoaded('items')) {
            foreach ($order->items as $item) {
                $inventory = $item->variant?->inventory
                    ?? Inventory::query()->where('product_variant_id', $item->product_variant_id)->first();
                if (
                    ! $inventory
                    || (int) $inventory->on_hand_quantity < (int) $item->quantity
                    || (int) $inventory->reserved_quantity < (int) $item->quantity
                ) {
                    return [
                        'bucket' => 'ineligible',
                        'code' => 'INSUFFICIENT_INVENTORY_DISPATCH',
                        'message' => "Sản phẩm {$item->sku} không đủ tồn kho hoặc giữ chỗ để xuất kho.",
                        'http_status' => 422,
                    ];
                }
            }
        }

        return [
            'bucket' => 'eligible',
            'code' => null,
            'message' => "Sẵn sàng chuyển sang {$targetStatus}.",
            'http_status' => 200,
        ];
    }

    /**
     * Executes a single order status transition inside a row-locked transaction.
     *
     * @return array{ok: bool, bucket: string, code: ?string, message: string, http_status: int, order: ?Order, from_status: ?string, to_status: ?string, retryable: bool}
     */
    public function executeTransition(
        int $orderId,
        string $targetStatus,
        ?int $actorId = null,
        string $actorType = 'admin',
        ?string $note = null,
        array $context = []
    ): array {
        if ($targetStatus === 'cancelled') {
            return $this->executeCancellation(
                $orderId,
                $actorId,
                $actorType,
                $note ?: 'Quản trị viên hủy đơn',
                $context
            );
        }

        $effectiveNote = $note ?: "Cập nhật trạng thái sang {$targetStatus}";
        $expectedFrom = $context['expected_status'] ?? null;

        try {
            $result = DB::transaction(function () use ($orderId, $targetStatus, $actorId, $actorType, $effectiveNote, $expectedFrom, $context): array {
                $lockedOrder = Order::query()
                    ->whereKey($orderId)
                    ->lockForUpdate()
                    ->with(['items.variant', 'coupon', 'payments'])
                    ->first();

                if (! $lockedOrder) {
                    return [
                        'ok' => false,
                        'bucket' => 'not_found',
                        'code' => 'ORDER_NOT_FOUND',
                        'message' => "Không tìm thấy đơn hàng #{$orderId}.",
                        'http_status' => 404,
                        'order' => null,
                        'from_status' => null,
                        'to_status' => null,
                        'retryable' => false,
                    ];
                }

                $validation = $this->validateTransition($lockedOrder, $targetStatus, [
                    'expected_status' => $expectedFrom,
                    'actor_type' => $actorType,
                ]);

                if ($validation['bucket'] !== 'eligible') {
                    return [
                        'ok' => false,
                        'bucket' => $validation['bucket'],
                        'code' => $validation['code'],
                        'message' => $validation['message'],
                        'http_status' => $validation['http_status'],
                        'order' => $lockedOrder,
                        'from_status' => $lockedOrder->status,
                        'to_status' => null,
                        'retryable' => false,
                    ];
                }

                $fromStatus = $lockedOrder->status;
                $updateData = [
                    'status' => $targetStatus,
                    'attention_flag' => null,
                    'attention_flagged_at' => null,
                ];

                if ($targetStatus === 'shipping') {
                    $updateData['dispatched_at'] = $lockedOrder->dispatched_at ?? now();
                    foreach ($lockedOrder->items as $item) {
                        $inventory = Inventory::query()
                            ->where('product_variant_id', $item->product_variant_id)
                            ->lockForUpdate()
                            ->first();

                        if (
                            ! $inventory
                            || (int) $inventory->on_hand_quantity < (int) $item->quantity
                            || (int) $inventory->reserved_quantity < (int) $item->quantity
                        ) {
                            return [
                                'ok' => false,
                                'bucket' => 'ineligible',
                                'code' => 'INSUFFICIENT_INVENTORY_DISPATCH',
                                'message' => "Sản phẩm {$item->sku} không đủ tồn kho hoặc số lượng giữ chỗ để xuất kho.",
                                'http_status' => 422,
                                'order' => $lockedOrder,
                                'from_status' => $fromStatus,
                                'to_status' => null,
                                'retryable' => false,
                            ];
                        }

                        // Idempotency guard against double inventory dispatch
                        $dispatchKey = "order_{$lockedOrder->id}_var_{$item->product_variant_id}_dispatch";
                        if (! InventoryTransaction::where('idempotency_key', $dispatchKey)->exists()) {
                            $inventory->on_hand_quantity = (int) $inventory->on_hand_quantity - (int) $item->quantity;
                            $inventory->reserved_quantity = max(0, (int) $inventory->reserved_quantity - (int) $item->quantity);
                            $inventory->save();

                            InventoryTransaction::create([
                                'idempotency_key' => $dispatchKey,
                                'product_variant_id' => $item->product_variant_id,
                                'user_id' => $actorId,
                                'type' => 'dispatch',
                                'quantity_delta' => -((int) $item->quantity),
                                'reserved_delta' => -((int) $item->quantity),
                                'unit_cost' => $item->cost_price_snapshot ?? $item->variant?->cost_price,
                                'reference_type' => 'order',
                                'reference_id' => $lockedOrder->id,
                                'note' => 'Xuất kho vận chuyển cho đơn hàng '.$lockedOrder->order_code,
                                'created_at' => now(),
                            ]);
                        }
                    }
                } elseif ($targetStatus === 'delivered') {
                    $updateData['delivered_at'] = now();
                    if ($actorType === 'automation') {
                        $updateData['auto_completed_at'] = now();
                        $updateData['auto_complete_reason'] = $context['auto_complete_reason']
                            ?? ($fromStatus === 'received'
                                ? 'Khách đã xác nhận nhận hàng và hết thời gian chờ tự động hoàn tất.'
                                : 'ĐVVC đã xác nhận giao hàng và hết thời gian chờ không có khiếu nại/hoàn trả.');
                    }

                    if ($lockedOrder->payment_method === 'cod' && $lockedOrder->payment_status !== 'paid') {
                        $codPayment = Payment::firstOrCreate(
                            ['order_id' => $lockedOrder->id, 'method' => 'cod'],
                            [
                                'transaction_code' => 'PAY-COD-ORDER-'.$lockedOrder->id,
                                'idempotency_key' => 'cod_order_'.$lockedOrder->id,
                                'amount' => $lockedOrder->total_amount,
                                'currency_code' => $lockedOrder->currency_code,
                            ],
                        );
                        $codPayment->update([
                            'status' => 'success',
                            'paid_at' => now(),
                        ]);
                        $updateData['payment_status'] = 'paid';
                        app(FlashSaleOrderService::class)->consumeOrderReservations($lockedOrder);
                    }

                    if ($lockedOrder->coupon_id) {
                        $redemption = CouponRedemption::query()
                            ->where('order_id', $lockedOrder->id)
                            ->where('status', 'reserved')
                            ->lockForUpdate()
                            ->first();

                        if ($redemption) {
                            $redemption->update(['status' => 'consumed']);
                            $coupon = Coupon::query()->whereKey($lockedOrder->coupon_id)->lockForUpdate()->first();
                            if ($coupon) {
                                $coupon->reserved_count = max(0, (int) $coupon->reserved_count - 1);
                                $coupon->used_count += 1;
                                $coupon->save();
                            }
                        }
                    }
                }

                $lockedOrder->update($updateData);

                OrderStatusHistory::create([
                    'order_id' => $lockedOrder->id,
                    'user_id' => $actorId,
                    'from_status' => $fromStatus,
                    'status' => $targetStatus,
                    'note' => $effectiveNote,
                    'created_at' => now(),
                ]);

                $this->recordOperationAudit(
                    actorType: $actorType,
                    actorId: $actorId,
                    order: $lockedOrder,
                    action: $context['audit_action'] ?? "transition:{$targetStatus}",
                    fromStatus: $fromStatus,
                    toStatus: $targetStatus,
                    status: 'success',
                    reasonCode: null,
                    message: $effectiveNote,
                    batchId: $context['batch_id'] ?? null,
                    ruleId: $context['rule_id'] ?? null,
                );

                $freshOrder = $lockedOrder->fresh(['items.variant.product', 'statusHistories.user']);

                DB::afterCommit(function () use ($freshOrder, $fromStatus, $targetStatus, $actorType, $actorId): void {
                    event(new OrderStatusChanged(
                        order: $freshOrder,
                        fromStatus: $fromStatus,
                        toStatus: $targetStatus,
                        actorType: $actorType,
                        actorId: $actorId,
                    ));

                    if ($targetStatus === 'received') {
                        event(new OrderDeliveryConfirmed(
                            order: $freshOrder,
                            confirmedByType: $actorType,
                            actorId: $actorId,
                        ));
                    }
                });

                return [
                    'ok' => true,
                    'bucket' => 'eligible',
                    'code' => null,
                    'message' => 'Cập nhật trạng thái đơn hàng thành công.',
                    'http_status' => 200,
                    'order' => $freshOrder,
                    'from_status' => $fromStatus,
                    'to_status' => $targetStatus,
                    'retryable' => false,
                ];
            });

            return $result;
        } catch (Throwable $e) {
            $isTransient = $this->isTransientDatabaseException($e);

            return [
                'ok' => false,
                'bucket' => 'failed',
                'code' => $isTransient ? 'TRANSIENT_DB_ERROR' : 'EXECUTION_ERROR',
                'message' => $e->getMessage(),
                'http_status' => 500,
                'order' => null,
                'from_status' => null,
                'to_status' => null,
                'retryable' => $isTransient,
            ];
        }
    }

    /**
     * Executes an atomic order cancellation releasing reserved inventory, flash sale & coupon reservations once.
     *
     * @return array{ok: bool, bucket: string, code: ?string, message: string, http_status: int, order: ?Order, from_status: ?string, to_status: ?string, retryable: bool}
     */
    public function executeCancellation(
        int $orderId,
        ?int $actorId = null,
        string $actorType = 'admin',
        string $reason = 'Quản trị viên hủy đơn',
        array $context = []
    ): array {
        $expectedFrom = $context['expected_status'] ?? null;

        try {
            return DB::transaction(function () use ($orderId, $actorId, $actorType, $reason, $expectedFrom, $context): array {
                $lockedOrder = Order::query()
                    ->whereKey($orderId)
                    ->lockForUpdate()
                    ->with(['items.variant', 'coupon', 'payments'])
                    ->first();

                if (! $lockedOrder) {
                    return [
                        'ok' => false,
                        'bucket' => 'not_found',
                        'code' => 'ORDER_NOT_FOUND',
                        'message' => "Không tìm thấy đơn hàng #{$orderId}.",
                        'http_status' => 404,
                        'order' => null,
                        'from_status' => null,
                        'to_status' => null,
                        'retryable' => false,
                    ];
                }

                $validation = $this->validateTransition($lockedOrder, 'cancelled', [
                    'expected_status' => $expectedFrom,
                ]);
                if ($validation['bucket'] !== 'eligible') {
                    return [
                        'ok' => false,
                        'bucket' => $validation['bucket'],
                        'code' => $validation['code'],
                        'message' => $validation['message'],
                        'http_status' => $validation['http_status'],
                        'order' => $lockedOrder,
                        'from_status' => $lockedOrder->status,
                        'to_status' => null,
                        'retryable' => false,
                    ];
                }

                $fromStatus = $lockedOrder->status;

                // Release inventory reservation idempotently (checks both admin/user/expired release keys)
                foreach ($lockedOrder->items as $item) {
                    $alreadyReleased = InventoryTransaction::query()
                        ->where('reference_type', 'order')
                        ->where('reference_id', $lockedOrder->id)
                        ->where('product_variant_id', $item->product_variant_id)
                        ->where('type', 'release')
                        ->exists();

                    if ($alreadyReleased) {
                        continue;
                    }

                    $inventory = Inventory::query()
                        ->where('product_variant_id', $item->product_variant_id)
                        ->lockForUpdate()
                        ->first();

                    if ($inventory && (int) $inventory->reserved_quantity >= (int) $item->quantity) {
                        $inventory->reserved_quantity = max(0, (int) $inventory->reserved_quantity - (int) $item->quantity);
                        $inventory->save();

                        InventoryTransaction::firstOrCreate(
                            ['idempotency_key' => "order_{$lockedOrder->id}_var_{$item->product_variant_id}_release_admin"],
                            [
                                'product_variant_id' => $item->product_variant_id,
                                'user_id' => $actorId,
                                'type' => 'release',
                                'quantity_delta' => 0,
                                'reserved_delta' => -((int) $item->quantity),
                                'unit_cost' => $item->cost_price_snapshot ?? $item->variant?->cost_price,
                                'reference_type' => 'order',
                                'reference_id' => $lockedOrder->id,
                                'note' => 'Hoàn trả tồn kho do đơn hàng '.$lockedOrder->order_code.' bị hủy',
                                'created_at' => now(),
                            ]
                        );
                    }
                }

                app(FlashSaleOrderService::class)->releaseOrderReservations($lockedOrder);

                if ($lockedOrder->coupon_id) {
                    $coupon = Coupon::query()->whereKey($lockedOrder->coupon_id)->lockForUpdate()->first();
                    if ($coupon) {
                        $coupon->reserved_count = max(0, (int) $coupon->reserved_count - 1);
                        if ($coupon->used_count > 0 && CouponRedemption::where('order_id', $lockedOrder->id)->where('status', 'consumed')->exists()) {
                            $coupon->used_count = max(0, $coupon->used_count - 1);
                        }
                        $coupon->save();
                    }

                    CouponRedemption::query()
                        ->where('order_id', $lockedOrder->id)
                        ->whereIn('status', ['reserved', 'consumed'])
                        ->update(['status' => 'released']);
                }

                if ($lockedOrder->payment_status === 'paid') {
                    $lockedOrder->payment_status = 'refunded';

                    $payments = Payment::query()->where('order_id', $lockedOrder->id)->where('status', 'success')->get();
                    foreach ($payments as $payment) {
                        $payment->update([
                            'status' => 'refunded',
                            'refund_required' => false,
                            'refunded_at' => now(),
                            'refund_note' => 'Hoàn tiền tự động khi hủy đơn hàng '.$lockedOrder->order_code,
                            'refund_transaction_id' => 'REF-'.$lockedOrder->order_code.'-'.time(),
                        ]);
                    }
                } else {
                    Payment::query()
                        ->where('order_id', $lockedOrder->id)
                        ->where('status', 'pending')
                        ->update(['status' => 'cancelled']);
                }

                $lockedOrder->status = 'cancelled';
                $lockedOrder->cancelled_at = now();
                $lockedOrder->cancel_reason = $reason;
                $lockedOrder->attention_flag = null;
                $lockedOrder->attention_flagged_at = null;
                $lockedOrder->save();

                OrderStatusHistory::create([
                    'order_id' => $lockedOrder->id,
                    'user_id' => $actorId,
                    'from_status' => $fromStatus,
                    'status' => 'cancelled',
                    'note' => $reason,
                    'created_at' => now(),
                ]);

                $this->recordOperationAudit(
                    actorType: $actorType,
                    actorId: $actorId,
                    order: $lockedOrder,
                    action: $context['audit_action'] ?? 'cancel',
                    fromStatus: $fromStatus,
                    toStatus: 'cancelled',
                    status: 'success',
                    reasonCode: null,
                    message: $reason,
                    batchId: $context['batch_id'] ?? null,
                    ruleId: $context['rule_id'] ?? null,
                );

                $freshOrder = $lockedOrder->fresh(['items.variant.product', 'statusHistories.user', 'payments']);

                DB::afterCommit(function () use ($freshOrder, $fromStatus, $reason, $actorType, $actorId): void {
                    event(new OrderCancelled(
                        order: $freshOrder,
                        fromStatus: $fromStatus,
                        reason: $reason,
                        actorType: $actorType,
                        actorId: $actorId,
                    ));
                });

                return [
                    'ok' => true,
                    'bucket' => 'eligible',
                    'code' => null,
                    'message' => 'Hủy đơn hàng thành công.',
                    'http_status' => 200,
                    'order' => $freshOrder,
                    'from_status' => $fromStatus,
                    'to_status' => 'cancelled',
                    'retryable' => false,
                ];
            });
        } catch (Throwable $e) {
            $isTransient = $this->isTransientDatabaseException($e);

            return [
                'ok' => false,
                'bucket' => 'failed',
                'code' => $isTransient ? 'TRANSIENT_DB_ERROR' : 'EXECUTION_ERROR',
                'message' => $e->getMessage(),
                'http_status' => 500,
                'order' => null,
                'from_status' => null,
                'to_status' => null,
                'retryable' => $isTransient,
            ];
        }
    }

    /**
     * Validates and assigns a shipper to an order with row lock & immutable audit trail.
     *
     * @return array{ok: bool, bucket: string, code: ?string, message: string, http_status: int, order: ?Order, retryable: bool}
     */
    public function executeShipperAssignment(
        int $orderId,
        User $shipper,
        ?int $actorId = null,
        string $actorType = 'admin',
        string $note = 'Phân công nhân viên giao hàng',
        array $context = []
    ): array {
        if (! $shipper->is_active || (! $shipper->hasRole('shipper') && ! $shipper->hasPermission('shipper.orders'))) {
            return [
                'ok' => false,
                'bucket' => 'ineligible',
                'code' => 'INVALID_SHIPPER',
                'message' => 'Nhân viên giao hàng không hợp lệ hoặc đã ngừng hoạt động.',
                'http_status' => 422,
                'order' => null,
                'retryable' => false,
            ];
        }

        try {
            return DB::transaction(function () use ($orderId, $shipper, $actorId, $actorType, $note, $context): array {
                $lockedOrder = Order::query()->whereKey($orderId)->lockForUpdate()->first();
                if (! $lockedOrder) {
                    return [
                        'ok' => false,
                        'bucket' => 'not_found',
                        'code' => 'ORDER_NOT_FOUND',
                        'message' => "Không tìm thấy đơn hàng #{$orderId}.",
                        'http_status' => 404,
                        'order' => null,
                        'retryable' => false,
                    ];
                }

                if (in_array($lockedOrder->status, ['cancelled', 'delivered'], true)) {
                    return [
                        'ok' => false,
                        'bucket' => 'ineligible',
                        'code' => 'ORDER_STATUS_CONFLICT',
                        'message' => 'Không thể phân công đơn hàng đã hủy hoặc đã hoàn tất giao hàng.',
                        'http_status' => 409,
                        'order' => $lockedOrder,
                        'retryable' => false,
                    ];
                }

                if ((int) $lockedOrder->shipper_id === (int) $shipper->id) {
                    return [
                        'ok' => false,
                        'bucket' => 'already_processed',
                        'code' => 'SHIPPER_ALREADY_ASSIGNED',
                        'message' => "Đơn hàng đã được phân công cho {$shipper->name}.",
                        'http_status' => 200,
                        'order' => $lockedOrder,
                        'retryable' => false,
                    ];
                }

                $fromShipperId = $lockedOrder->shipper_id;
                $lockedOrder->shipper_id = $shipper->id;
                $lockedOrder->save();

                OrderAssignmentHistory::create([
                    'order_id' => $lockedOrder->id,
                    'from_shipper_id' => $fromShipperId,
                    'to_shipper_id' => $shipper->id,
                    'assigned_by' => $actorId,
                    'note' => $note,
                    'created_at' => now(),
                ]);

                $this->recordOperationAudit(
                    actorType: $actorType,
                    actorId: $actorId,
                    order: $lockedOrder,
                    action: $context['audit_action'] ?? 'assign_shipper',
                    fromStatus: $lockedOrder->status,
                    toStatus: $lockedOrder->status,
                    status: 'success',
                    reasonCode: null,
                    message: "{$note} -> {$shipper->name}",
                    batchId: $context['batch_id'] ?? null,
                    ruleId: $context['rule_id'] ?? null,
                    metadata: ['shipper_id' => $shipper->id, 'from_shipper_id' => $fromShipperId],
                );

                return [
                    'ok' => true,
                    'bucket' => 'eligible',
                    'code' => null,
                    'message' => 'Phân công nhân viên giao hàng thành công.',
                    'http_status' => 200,
                    'order' => $lockedOrder->fresh(['shipper']),
                    'retryable' => false,
                ];
            });
        } catch (Throwable $e) {
            $isTransient = $this->isTransientDatabaseException($e);

            return [
                'ok' => false,
                'bucket' => 'failed',
                'code' => $isTransient ? 'TRANSIENT_DB_ERROR' : 'EXECUTION_ERROR',
                'message' => $e->getMessage(),
                'http_status' => 500,
                'order' => null,
                'retryable' => $isTransient,
            ];
        }
    }

    public function recordOperationAudit(
        string $actorType,
        ?int $actorId,
        ?Order $order,
        string $action,
        ?string $fromStatus,
        ?string $toStatus,
        string $status,
        ?string $reasonCode = null,
        ?string $message = null,
        ?int $batchId = null,
        ?int $ruleId = null,
        ?array $metadata = null
    ): void {
        OrderOperationAudit::create([
            'actor_type' => $actorType,
            'actor_id' => $actorId,
            'order_id' => $order?->id,
            'order_code' => $order?->order_code,
            'batch_id' => $batchId,
            'rule_id' => $ruleId,
            'action' => $action,
            'from_status' => $fromStatus,
            'to_status' => $toStatus,
            'status' => $status,
            'reason_code' => $reasonCode,
            'message' => $message ? mb_substr($message, 0, 500) : null,
            'metadata' => $metadata,
            'created_at' => now(),
        ]);
    }

    protected function isTransientDatabaseException(Throwable $e): bool
    {
        $msg = strtolower($e->getMessage());

        return str_contains($msg, 'deadlock')
            || str_contains($msg, 'lock wait timeout')
            || str_contains($msg, 'database is locked')
            || str_contains($msg, 'try restarting transaction');
    }
}
