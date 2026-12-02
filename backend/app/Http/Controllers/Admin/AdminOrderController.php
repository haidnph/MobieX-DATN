<?php

namespace App\Http\Controllers\Admin;

use App\Events\Orders\PaymentSucceeded;
use App\Http\Controllers\Controller;
use App\Models\Coupon;
use App\Models\CouponRedemption;
use App\Models\Inventory;
use App\Models\InventoryTransaction;
use App\Models\Order;
use App\Models\OrderAssignmentHistory;
use App\Models\OrderOperationAudit;
use App\Models\OrderRecipientHistory;
use App\Models\OrderStatusHistory;
use App\Models\Payment;
use App\Models\PaymentRefund;
use App\Models\PaymentStatusHistory;
use App\Models\User;
use App\Services\FlashSaleOrderService;
use App\Services\OrderMailService;
use App\Services\OrderOperations\OrderFilterQueryBuilder;
use App\Services\OrderOperations\OrderTransitionService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpKernel\Exception\HttpException;

class AdminOrderController extends Controller
{
    public function confirmRefund(Request $request, int|string $paymentId): JsonResponse
    {
        $validated = $request->validate([
            'refund_transaction_id' => ['required', 'string', 'max:100'],
            'refund_amount' => ['required', 'numeric', 'gt:0'],
            'refund_note' => ['required', 'string', 'min:5', 'max:1000'],
        ]);

        $orderId = Payment::query()->whereKey($paymentId)->value('order_id');
        if (! $orderId) {
            abort(404);
        }

        $payment = DB::transaction(function () use ($request, $paymentId, $validated, $orderId): Payment {
            $order = Order::query()->whereKey($orderId)->lockForUpdate()->firstOrFail();
            $payment = Payment::query()->whereKey($paymentId)->lockForUpdate()->firstOrFail();
            if ((int) $payment->order_id !== (int) $order->id) {
                abort(409, 'Payment order changed during refund reconciliation.');
            }

            if (round((float) $validated['refund_amount'], 2) !== round((float) $payment->amount, 2)) {
                throw ValidationException::withMessages([
                    'refund_amount' => 'Chỉ hỗ trợ đối soát hoàn toàn bộ số tiền giao dịch đã capture.',
                ]);
            }

            if ($payment->status === 'refunded') {
                if ($payment->refund_transaction_id === $validated['refund_transaction_id']) {
                    return $payment;
                }

                throw ValidationException::withMessages([
                    'refund_transaction_id' => 'Giao dịch này đã được đối soát hoàn tiền với mã khác.',
                ]);
            }

            if (PaymentRefund::query()->where('payment_id', $payment->id)
                ->whereIn('status', ['pending', 'processing', 'unknown'])->exists()) {
                throw ValidationException::withMessages([
                    'payment' => 'Giao dịch đang có yêu cầu hoàn qua cổng. Hãy truy vấn kết quả trước khi đối soát thủ công.',
                ]);
            }

            $isDuplicateCaptureAwaitingReconciliation = $payment->refund_required
                && $payment->gateway_succeeded_at !== null;
            $isNormalSettledPayment = $payment->status === 'success'
                && $order->payment_status === 'paid';

            if (! $isDuplicateCaptureAwaitingReconciliation && ! $isNormalSettledPayment) {
                throw ValidationException::withMessages([
                    'payment' => 'Chỉ giao dịch đã thu tiền hoặc capture trùng đang chờ đối soát mới được xác nhận hoàn tiền.',
                ]);
            }

            $duplicateReference = Payment::query()
                ->where('method', $payment->method)
                ->where('refund_transaction_id', $validated['refund_transaction_id'])
                ->whereKeyNot($payment->getKey())
                ->exists();

            if ($duplicateReference) {
                throw ValidationException::withMessages([
                    'refund_transaction_id' => 'Mã giao dịch hoàn tiền đã được ghi nhận cho một giao dịch khác.',
                ]);
            }

            $responseData = $payment->response_data ?? [];
            $responseData['refund_reconciliation'] = [
                'transaction_id' => $validated['refund_transaction_id'],
                'amount' => number_format((float) $validated['refund_amount'], 2, '.', ''),
                'note' => $validated['refund_note'],
                'confirmed_by' => $request->user()->id,
                'confirmed_at' => now()->toISOString(),
                'confirmation_type' => 'manual_after_external_refund',
            ];

            $payment->update([
                'status' => 'refunded',
                'refund_required' => false,
                'refunded_at' => now(),
                'refund_transaction_id' => $validated['refund_transaction_id'],
                'refund_note' => $validated['refund_note'],
                'refund_confirmed_by' => $request->user()->id,
                'response_data' => $responseData,
            ]);

            $hasOtherUnrefundedCapture = Payment::query()
                ->where('order_id', $order->id)
                ->whereKeyNot($payment->getKey())
                ->where(function ($query): void {
                    $query->where('status', 'success')
                        ->orWhere('refund_required', true);
                })
                ->exists();

            if (! $hasOtherUnrefundedCapture && $order->payment_status === 'paid') {
                $order->update(['payment_status' => 'refunded']);
                OrderStatusHistory::create([
                    'order_id' => $order->id,
                    'user_id' => $request->user()->id,
                    'from_status' => $order->status,
                    'status' => $order->status,
                    'note' => 'Payment refund reconciled: '.$validated['refund_note'],
                    'created_at' => now(),
                ]);
            }

            return $payment->fresh();
        });

        $payment->makeVisible([
            'idempotency_key',
            'response_data',
            'refund_required',
            'gateway_succeeded_at',
            'refund_note',
            'refund_confirmed_by',
        ]);

        return response()->json([
            'message' => 'Đã ghi nhận đối soát hoàn tiền. Trạng thái này chỉ được cập nhật sau khi hoàn tiền thật trên cổng thanh toán.',
            'data' => $payment,
        ]);
    }

    public function index(Request $request): JsonResponse
    {
        $query = Order::query()
            ->with([
                'user',
                'shipper',
                'items.variant.product',
                'statusHistories',
                'shippingMethod',
                'payments',
            ]);

        app(OrderFilterQueryBuilder::class)->apply($query, $request->query());

        // Whitelist sorting (TC-05.01 & D-21)
        $allowedSorts = ['id', 'created_at', 'total_amount', 'status', 'order_code', 'subtotal'];
        $sortParam = $request->query('sort');

        if ($sortParam !== null && $sortParam !== '') {
            if (! in_array($sortParam, $allowedSorts, true)) {
                return response()->json([
                    'message' => 'Trường sắp xếp không hợp lệ: '.$sortParam,
                    'errors' => ['sort' => ['Trường sắp xếp không hợp lệ. Các trường được hỗ trợ: '.implode(', ', $allowedSorts)]],
                ], 422);
            }
            $sort = $sortParam;
        } else {
            $sort = 'id';
        }

        $direction = strtolower((string) $request->query('order', $request->query('direction', 'desc')));
        $direction = in_array($direction, ['asc', 'desc'], true) ? $direction : 'desc';

        // Stable sort with tie-breaker id (D-21)
        if ($sort !== 'id') {
            $query->orderBy($sort, $direction)->orderBy('id', 'desc');
        } else {
            $query->orderBy('id', $direction);
        }

        $perPage = min(max((int) $request->query('per_page', 15), 1), 100);
        $orders = $query->paginate($perPage);

        return response()->json($orders);
    }

    public function show(Request $request, int|string $id): JsonResponse
    {
        $order = Order::with([
            'user',
            'shipper',
            'assignmentHistories.fromShipper',
            'assignmentHistories.toShipper',
            'assignmentHistories.assignedBy',
            'recipientHistories.updatedBy',
            'items.variant.product',
            'statusHistories.user',
            'shippingMethod',
            'payments',
            'payments.verifiedBy:id,name,email',
            'payments.statusHistories.actor:id,name',
            'payments.refunds',
            'payments.webhookEvents',
            'coupon',
            'emailLogs',
            'returnRequests.items.orderItem',
        ])->findOrFail($id);

        $order->payments->each(
            static fn (Payment $payment) => $payment->makeVisible([
                'idempotency_key',
                'response_data',
                'refund_required',
                'gateway_succeeded_at',
                'refund_note',
                'refund_confirmed_by',
                'verified_by_user_id',
                'verification_mode',
                'received_amount',
                'verification_note',
            ])
        );

        return response()->json([
            'data' => $order,
        ]);
    }

    public function updateStatus(Request $request, int|string $id): JsonResponse
    {
        $validated = $request->validate([
            'status' => ['required', 'string', Rule::in(['pending', 'confirmed', 'processing', 'shipping', 'received', 'delivered', 'cancelled'])],
            'note' => ['nullable', 'string', 'max:255'],
            'cancel_reason' => ['nullable', 'string', 'max:255'],
        ]);

        $newStatus = $validated['status'];
        $order = Order::with(['items.variant', 'coupon', 'payments'])->findOrFail($id);

        if ($newStatus === 'cancelled') {
            $reason = $validated['cancel_reason'] ?? $validated['note'] ?? 'Quản trị viên hủy đơn';

            return $this->executeOrderCancellation($order, $request->user()?->id, $reason);
        }

        $res = app(OrderTransitionService::class)->executeTransition(
            orderId: $order->id,
            targetStatus: $newStatus,
            actorId: $request->user()?->id,
            actorType: 'admin',
            note: $validated['note'] ?? "Cập nhật trạng thái sang {$newStatus}",
            context: ['audit_action' => "manual_status:{$newStatus}"],
        );

        if (! $res['ok']) {
            if ($res['code'] === 'INSUFFICIENT_INVENTORY_DISPATCH') {
                throw ValidationException::withMessages(['status' => [$res['message']]]);
            }

            return response()->json([
                'message' => $res['message'],
                'code' => $res['code'],
            ], $res['http_status']);
        }

        return response()->json([
            'message' => $res['message'],
            'data' => $res['order'],
        ]);
    }

    /**
     * ADM-ORD-CANCEL: Hủy đơn hàng bởi Admin (TC-05.04 & D-01, D-20).
     */
    public function cancel(Request $request, int|string $id): JsonResponse
    {
        $validated = $request->validate([
            'cancel_reason' => ['nullable', 'string', 'max:255'],
            'note' => ['nullable', 'string', 'max:255'],
        ]);

        $order = Order::with(['items.variant', 'coupon', 'payments'])->findOrFail($id);
        $reason = $validated['cancel_reason'] ?? $validated['note'] ?? 'Quản trị viên hủy đơn';

        return $this->executeOrderCancellation($order, $request->user()?->id, $reason);
    }

    /**
     * Core Cancellation Execution with Concurrency Safety (D-20 & TC-05.04, TC-05.05).
     */
    protected function executeOrderCancellation(Order $order, ?int $userId, string $reason): JsonResponse
    {
        $res = app(OrderTransitionService::class)->executeCancellation(
            orderId: $order->id,
            actorId: $userId,
            actorType: 'admin',
            reason: $reason,
            context: ['audit_action' => 'manual_cancel'],
        );

        if (! $res['ok']) {
            return response()->json([
                'message' => $res['message'],
                'code' => $res['code'],
            ], $res['http_status']);
        }

        return response()->json([
            'message' => $res['message'],
            'data' => $res['order'],
        ]);
    }

    /**
     * ADM-ORD-HISTORY: Lịch sử thay đổi trạng thái của đơn hàng (TC-05.08).
     */
    public function statusHistory(Request $request, int|string $id): JsonResponse
    {
        $order = Order::findOrFail($id);

        $histories = $order->statusHistories()
            ->with('user:id,name,email')
            ->oldest('id')
            ->get();

        return response()->json([
            'data' => $histories,
        ]);
    }

    /**
     * Resend order confirmation email manually by Admin.
     */
    public function resendConfirmationEmail(Request $request, int|string $id): JsonResponse
    {
        $order = Order::with(['items.variant.product', 'shippingMethod', 'payments', 'coupon', 'user'])
            ->findOrFail($id);

        $result = app(OrderMailService::class)->resendConfirmationEmail($order);
        $statusCode = $result['success'] ? 200 : 422;

        return response()->json([
            'status' => $result['success'],
            'message' => $result['message'],
            'data' => [
                'order_id' => $order->id,
                'order_code' => $order->order_code,
                'recipient' => $result['recipient'],
                'confirmation_email_status' => $order->fresh()->confirmation_email_status,
                'confirmation_email_sent_at' => $order->fresh()->confirmation_email_sent_at,
            ],
        ], $statusCode);
    }

    /**
     * Retrieve audit email logs for an order.
     */
    public function emailLogs(Request $request, int|string $id): JsonResponse
    {
        $order = Order::findOrFail($id);
        $logs = app(OrderMailService::class)->getEmailHistory($order);

        return response()->json([
            'status' => true,
            'data' => $logs,
        ]);
    }

    /**
     * Admin xác nhận đã nhận tiền chuyển khoản ngân hàng (VietQR / Chuyển khoản thủ công).
     */
    public function confirmBankTransfer(Request $request, int|string $id): JsonResponse
    {
        $validated = $request->validate([
            'transaction_no' => ['nullable', 'string', 'max:100'],
            'note' => ['nullable', 'string', 'max:500'],
            'received_amount' => ['nullable', 'numeric', 'min:0'],
            'confirm_amount_mismatch' => ['sometimes', 'boolean'],
        ]);

        $userId = $request->user()->id;
        $adminName = $request->user()->name;
        $transNo = trim((string) ($validated['transaction_no'] ?? '')) ?: 'VCB-ADM-'.now()->format('YmdHis');
        $rawNote = trim((string) ($validated['note'] ?? ''));

        $result = DB::transaction(function () use ($id, $userId, $adminName, $rawNote, $transNo, $validated, $request) {
            $order = Order::query()->whereKey($id)->lockForUpdate()->firstOrFail();
            $order->load('items');

            if ($order->payment_status === 'paid') {
                return ['order' => $order, 'already_paid' => true];
            }

            if ($order->payment_method !== 'bank_transfer') {
                throw ValidationException::withMessages([
                    'payment_method' => 'Đơn hàng không sử dụng phương thức chuyển khoản ngân hàng.',
                ]);
            }

            if (in_array($order->status, ['cancelled', 'delivered'], true)) {
                throw ValidationException::withMessages([
                    'status' => 'Không thể xác nhận thanh toán cho đơn hàng đã hủy hoặc đã kết thúc.',
                ]);
            }

            $expectedAmount = (float) $order->total_amount;
            $receivedAmount = array_key_exists('received_amount', $validated) && $validated['received_amount'] !== null
                ? (float) $validated['received_amount']
                : $expectedAmount;
            $difference = $receivedAmount - $expectedAmount;
            $hasMismatch = abs($difference) >= 1.0;

            if ($hasMismatch && ! $request->boolean('confirm_amount_mismatch')) {
                return [
                    'mismatch_blocked' => true,
                    'expected_amount' => $expectedAmount,
                    'received_amount' => $receivedAmount,
                    'difference' => $difference,
                ];
            }

            $duplicateRef = Payment::query()
                ->where('method', 'bank_transfer')
                ->where('status', 'success')
                ->where('gateway_transaction_id', $transNo)
                ->where('order_id', '!=', $order->id)
                ->exists();

            if ($duplicateRef) {
                throw ValidationException::withMessages([
                    'transaction_no' => "Mã giao dịch ngân hàng \"{$transNo}\" đã được gắn cho một đơn hàng khác.",
                ]);
            }

            $fromStatus = $order->status;
            $payment = Payment::query()
                ->where('order_id', $order->id)
                ->where('method', 'bank_transfer')
                ->lockForUpdate()
                ->first();

            if (! $payment) {
                $payment = Payment::create([
                    'order_id' => $order->id,
                    'method' => 'bank_transfer',
                    'transaction_code' => 'PAY-BANK-'.Str::upper(Str::random(14)),
                    'idempotency_key' => 'bank_order_'.$order->id.'_'.uniqid(),
                    'amount' => $order->total_amount,
                    'currency_code' => 'VND',
                    'status' => 'pending',
                ]);
            }

            $previousPaymentStatus = $payment->status;
            $mismatchNote = $hasMismatch
                ? sprintf(
                    'Chênh lệch thực nhận %s đ (kỳ vọng %s đ). ',
                    number_format($receivedAmount),
                    number_format($expectedAmount)
                )
                : '';
            $finalNote = trim($mismatchNote.($rawNote ?: "Quản trị viên {$adminName} đã kiểm tra sao kê và xác nhận thanh toán."));

            $responseData = is_array($payment->response_data) ? $payment->response_data : [];
            $responseData['manual_confirmation'] = [
                'verified_by_user_id' => $userId,
                'verified_by_name' => $adminName,
                'verified_at' => now()->toIso8601String(),
                'transaction_no' => $transNo,
                'received_amount' => $receivedAmount,
                'expected_amount' => $expectedAmount,
                'amount_mismatch' => $hasMismatch,
                'note' => $finalNote,
            ];

            $payment->update([
                'status' => 'success',
                'gateway_transaction_id' => $transNo,
                'paid_at' => now(),
                'verified_by_user_id' => $userId,
                'verification_mode' => 'manual_bank_transfer',
                'received_amount' => $receivedAmount,
                'verification_note' => $finalNote,
                'response_data' => $responseData,
            ]);

            PaymentStatusHistory::create([
                'payment_id' => $payment->id,
                'order_id' => $order->id,
                'user_id' => $userId,
                'from_status' => $previousPaymentStatus,
                'to_status' => 'success',
                'verification_mode' => 'manual_bank_transfer',
                'received_amount' => $receivedAmount,
                'gateway_transaction_id' => $transNo,
                'note' => $finalNote,
                'created_at' => now(),
            ]);

            $newStatus = $fromStatus === 'pending' ? 'confirmed' : $fromStatus;
            $order->update([
                'payment_status' => 'paid',
                'status' => $newStatus,
            ]);

            app(FlashSaleOrderService::class)->consumeOrderReservations($order);

            // Consume coupon
            if ($order->coupon_id) {
                $coupon = Coupon::whereKey($order->coupon_id)->lockForUpdate()->first();
                if ($coupon) {
                    $coupon->reserved_count = max(0, (int) $coupon->reserved_count - 1);
                    $coupon->used_count += 1;
                    $coupon->save();
                }
                CouponRedemption::where('order_id', $order->id)
                    ->where('status', 'reserved')
                    ->update(['status' => 'consumed']);
            }

            OrderStatusHistory::create([
                'order_id' => $order->id,
                'user_id' => $userId,
                'from_status' => $fromStatus,
                'status' => $newStatus,
                'note' => "Admin duyệt thanh toán chuyển khoản: {$finalNote} (Mã GD: {$transNo})",
                'created_at' => now(),
            ]);

            OrderOperationAudit::create([
                'order_id' => $order->id,
                'order_code' => $order->order_code,
                'actor_type' => 'admin',
                'actor_id' => $userId,
                'action' => 'confirm_bank_transfer',
                'from_status' => $fromStatus,
                'to_status' => $newStatus,
                'status' => 'success',
                'message' => $finalNote,
                'metadata' => [
                    'transaction_no' => $transNo,
                    'received_amount' => $receivedAmount,
                    'expected_amount' => $expectedAmount,
                    'amount_mismatch' => $hasMismatch,
                ],
                'created_at' => now(),
            ]);

            DB::afterCommit(function () use ($order, $payment) {
                event(new PaymentSucceeded($order->fresh(), $payment));
                try {
                    app(OrderMailService::class)->sendOrderConfirmation($order);
                } catch (\Throwable) {
                }
            });

            return [
                'order' => $order->fresh(['items', 'payments.verifiedBy:id,name,email', 'payments.statusHistories.actor:id,name']),
                'already_paid' => false,
                'amount_mismatch' => $hasMismatch,
            ];
        });

        if (! empty($result['mismatch_blocked'])) {
            return response()->json([
                'message' => 'Số tiền thực nhận ('.number_format((float) $result['received_amount']).' đ) không khớp với tổng tiền đơn hàng ('.number_format((float) $result['expected_amount']).' đ). Vui lòng kiểm tra lại hoặc xác nhận chênh lệch.',
                'code' => 'AMOUNT_MISMATCH',
                'expected_amount' => $result['expected_amount'],
                'received_amount' => $result['received_amount'],
                'difference' => $result['difference'],
                'errors' => [
                    'received_amount' => ['Số tiền thực nhận không khớp với số tiền đơn hàng.'],
                ],
            ], 422);
        }

        if ($result['already_paid']) {
            return response()->json([
                'message' => 'Đơn hàng này đã được xác nhận thanh toán trước đó, không thể xác nhận trùng lặp.',
                'code' => 'PAYMENT_ALREADY_CONFIRMED',
                'data' => $result['order'],
            ], 409);
        }

        $order = $result['order'];
        $order->load(['items.variant.product', 'statusHistories.user', 'payments.verifiedBy:id,name,email', 'payments.statusHistories.actor:id,name']);
        $order->payments->each(fn (Payment $p) => $p->makeVisible([
            'verified_by_user_id', 'verification_mode', 'received_amount', 'verification_note',
        ]));

        return response()->json([
            'message' => ! empty($result['amount_mismatch'])
                ? 'Đã xác nhận thanh toán chuyển khoản (có ghi nhận chênh lệch số tiền).'
                : 'Xác nhận thanh toán chuyển khoản ngân hàng thành công.',
            'amount_mismatch' => (bool) ($result['amount_mismatch'] ?? false),
            'data' => $order,
        ]);
    }

    /**
     * Admin/ĐVVC ghi nhận kết quả giao hàng thực tế (bắt đầu thời gian chờ khách xác nhận trước khi tự hoàn tất).
     */
    public function confirmCarrierDelivery(Request $request, int|string $id): JsonResponse
    {
        $validated = $request->validate([
            'proof' => ['required', 'string', 'min:3', 'max:255'],
            'waiting_hours' => ['nullable', 'integer', 'min:1', 'max:336'],
            'note' => ['nullable', 'string', 'max:500'],
        ]);

        $waitingHours = (int) ($validated['waiting_hours'] ?? 72);
        $userId = (int) $request->user()->id;

        $order = DB::transaction(function () use ($id, $validated, $waitingHours, $userId): Order {
            $order = Order::query()->whereKey($id)->lockForUpdate()->firstOrFail();

            if ($order->status !== 'shipping') {
                throw ValidationException::withMessages([
                    'status' => 'Chỉ ghi nhận giao hàng thành công từ ĐVVC khi đơn hàng đang ở trạng thái Đang giao.',
                ]);
            }

            if ($order->carrier_delivered_at !== null && $order->carrier_delivery_status === 'carrier_delivered') {
                return $order->fresh(['items.variant.product', 'statusHistories.user']);
            }

            $now = now();
            $dueAt = $now->copy()->addHours($waitingHours);

            $order->update([
                'carrier_delivery_status' => 'carrier_delivered',
                'carrier_delivered_at' => $now,
                'carrier_delivery_proof' => trim($validated['proof']),
                'auto_complete_due_at' => $dueAt,
            ]);

            $note = trim((string) ($validated['note'] ?? ''));
            $fullNote = "ĐVVC/Admin ghi nhận giao thành công (Căn cứ: {$validated['proof']})."
                ." Hạn tự hoàn tất nếu khách không khiếu nại: {$dueAt->format('d/m/Y H:i')}."
                .($note !== '' ? " Ghi chú: {$note}" : '');

            OrderStatusHistory::create([
                'order_id' => $order->id,
                'user_id' => $userId,
                'from_status' => 'shipping',
                'status' => 'shipping',
                'note' => $fullNote,
                'created_at' => $now,
            ]);

            OrderOperationAudit::create([
                'order_id' => $order->id,
                'order_code' => $order->order_code,
                'actor_type' => 'admin',
                'actor_id' => $userId,
                'action' => 'confirm_carrier_delivery',
                'from_status' => 'shipping',
                'to_status' => 'shipping',
                'status' => 'success',
                'message' => $fullNote,
                'metadata' => [
                    'proof' => $validated['proof'],
                    'waiting_hours' => $waitingHours,
                    'auto_complete_due_at' => $dueAt->toIso8601String(),
                ],
                'created_at' => $now,
            ]);

            return $order->fresh(['items.variant.product', 'statusHistories.user']);
        });

        return response()->json([
            'message' => 'Đã ghi nhận kết quả giao hàng từ ĐVVC và đặt lịch chờ khách hàng xác nhận.',
            'data' => $order,
        ]);
    }

    /**
     * ADM-ORD-ASSIGN: Phân công hoặc đổi nhân viên vận chuyển (TC-03.05 & TC-03.06).
     */
    public function assignShipper(Request $request, int|string $id): JsonResponse
    {
        $order = Order::findOrFail($id);

        // TC-03.06 Step 3: Gán shipper cho đơn đã hủy hoặc đã hoàn tất -> 409
        if (in_array($order->status, ['cancelled', 'delivered'], true)) {
            return response()->json([
                'message' => 'Không thể phân công đơn hàng đã hủy hoặc đã hoàn tất giao hàng.',
                'code' => 'ORDER_STATUS_CONFLICT',
            ], 409);
        }

        $validated = $request->validate([
            'shipper_id' => ['required', 'integer'],
            'note' => ['nullable', 'string', 'max:255'],
        ], [
            'shipper_id.required' => 'Nhân viên giao hàng là bắt buộc.',
        ]);

        $targetUser = User::find($validated['shipper_id']);

        // TC-03.06 Step 1: SHP-OFF đã ngừng hoạt động -> 422
        if (! $targetUser || ! $targetUser->is_active) {
            throw ValidationException::withMessages([
                'shipper_id' => ['Nhân viên giao hàng không tồn tại hoặc đã ngừng hoạt động.'],
            ]);
        }

        // TC-03.06 Step 2: Gán U1 (không có vai trò shipper) hoặc ADM1 -> 422
        if (! $targetUser->hasRole('shipper') && ! $targetUser->hasPermission('shipper.orders')) {
            throw ValidationException::withMessages([
                'shipper_id' => ['Người dùng được chọn không có vai trò nhân viên giao hàng (shipper).'],
            ]);
        }

        DB::transaction(function () use ($order, $targetUser, $request, $validated) {
            $fromShipperId = $order->shipper_id;
            $order->shipper_id = $targetUser->id;
            $order->save();

            OrderAssignmentHistory::create([
                'order_id' => $order->id,
                'from_shipper_id' => $fromShipperId,
                'to_shipper_id' => $targetUser->id,
                'assigned_by' => $request->user()?->id,
                'note' => $validated['note'] ?? 'Phân công nhân viên giao hàng',
                'created_at' => now(),
            ]);
        });

        return response()->json([
            'message' => 'Phân công nhân viên giao hàng thành công.',
            'data' => $order->fresh([
                'shipper',
                'assignmentHistories.fromShipper',
                'assignmentHistories.toShipper',
                'assignmentHistories.assignedBy',
            ]),
        ]);
    }

    /**
     * ADM-ORD-HISTORY: Lịch sử phân công bất biến của đơn hàng (TC-03.05).
     */
    public function assignmentHistory(Request $request, int|string $id): JsonResponse
    {
        $order = Order::findOrFail($id);

        $histories = $order->assignmentHistories()
            ->with(['fromShipper', 'toShipper', 'assignedBy'])
            ->get();

        return response()->json([
            'data' => $histories,
        ]);
    }

    /**
     * ADM-ORD-RECIPIENT: Chỉnh sửa thông tin người nhận (TC-03.08).
     */
    public function updateRecipient(Request $request, int|string $id): JsonResponse
    {
        $order = Order::findOrFail($id);

        // TC-03.08: Chỉ cho phép sửa khi đơn ở PREPARING (pending, confirmed, processing).
        // Khi đơn ở SHIPPING, COMPLETED/DELIVERED, CANCELLED -> 409
        if (in_array($order->status, ['shipping', 'delivered', 'cancelled'], true)) {
            return response()->json([
                'message' => 'Không thể sửa thông tin người nhận khi đơn hàng đang giao, đã giao hoặc đã hủy.',
                'code' => 'RECIPIENT_UPDATE_FORBIDDEN_IN_STATUS',
            ], 409);
        }

        $validated = $request->validate([
            'name' => ['required', 'string', 'max:150', 'regex:/^[^\x00-\x08\x0B\x0C\x0E-\x1F]+$/u'],
            'phone' => ['required', 'string', 'regex:/^(?:0|\+84)(?:3|5|7|8|9)\d{8}$/'],
            'address' => ['sometimes', 'nullable', 'string', 'max:255', 'regex:/^[^\x00-\x08\x0B\x0C\x0E-\x1F]+$/u'],
        ], [
            'name.required' => 'Tên người nhận không được để trống.',
            'name.max' => 'Tên người nhận không được vượt quá 150 ký tự.',
            'name.regex' => 'Tên người nhận chứa ký tự điều khiển không hợp lệ.',
            'phone.required' => 'Số điện thoại người nhận không được để trống.',
            'phone.regex' => 'Số điện thoại người nhận không đúng định dạng Việt Nam.',
            'address.max' => 'Địa chỉ chi tiết không được vượt quá 255 ký tự.',
            'address.regex' => 'Địa chỉ chi tiết chứa ký tự điều khiển không hợp lệ.',
        ]);

        $normalizedPhone = preg_replace('/^\+84/', '0', trim($validated['phone']));

        DB::transaction(function () use ($order, $validated, $normalizedPhone, $request) {
            $oldName = $order->recipient_name ?: $order->shipping_name;
            $oldPhone = $order->recipient_phone ?: $order->shipping_phone;
            $oldAddress = $order->shipping_address_line;

            $newName = trim($validated['name']);
            $newPhone = $normalizedPhone;
            $newAddress = isset($validated['address']) ? trim($validated['address']) : $oldAddress;

            // Log audit history (TC-03.08)
            OrderRecipientHistory::create([
                'order_id' => $order->id,
                'updated_by' => $request->user()?->id,
                'old_name' => $oldName,
                'new_name' => $newName,
                'old_phone' => $oldPhone,
                'new_phone' => $newPhone,
                'old_address' => $oldAddress,
                'new_address' => $newAddress,
                'created_at' => now(),
            ]);

            $order->shipping_name = $newName;
            $order->recipient_name = $newName;
            $order->shipping_phone = $newPhone;
            $order->recipient_phone = $newPhone;
            if (isset($validated['address'])) {
                $order->shipping_address_line = $newAddress;
            }
            $order->save();
        });

        return response()->json([
            'message' => 'Cập nhật thông tin người nhận thành công.',
            'data' => $order->fresh(['recipientHistories.updatedBy', 'shipper']),
        ]);
    }

    /**
     * ADM-ORD-PRINT: Xem trước phiếu in đơn hàng (TC-03.08 & YC-04). Không thay đổi trạng thái.
     */
    public function printOrder(Request $request, int|string $id): JsonResponse|Response
    {
        $order = Order::with(['items.variant.product', 'shippingMethod', 'shipper', 'user'])
            ->findOrFail($id);

        $slip = $this->formatOrderSlip($order);

        if ($request->query('format') === 'html' || ($request->wantsJson() === false && $request->acceptsHtml())) {
            return response($this->renderHtmlBatchPrint([$slip]), 200, [
                'Content-Type' => 'text/html; charset=UTF-8',
            ]);
        }

        return response()->json([
            'data' => $slip,
        ]);
    }

    /**
     * ADM-ORD-PRINT: In hàng loạt phiếu đơn hàng (YC-04 & Decision D-08).
     */
    public function batchPrint(Request $request): JsonResponse|Response
    {
        // Accept order_ids from JSON, body, or query string
        $rawOrderIds = $request->input('order_ids', $request->query('order_ids'));

        if (is_string($rawOrderIds)) {
            $trimmed = trim($rawOrderIds);
            if ($trimmed === '' || $trimmed === '[]') {
                $rawOrderIds = [];
            } elseif (str_starts_with($trimmed, '[') && str_ends_with($trimmed, ']')) {
                $decoded = json_decode($trimmed, true);
                $rawOrderIds = is_array($decoded) ? $decoded : [];
            } else {
                $rawOrderIds = array_filter(array_map('trim', explode(',', $trimmed)), fn ($v) => $v !== '');
            }
        }

        if (! is_array($rawOrderIds) || empty($rawOrderIds)) {
            return response()->json([
                'message' => 'Vui lòng chọn ít nhất 1 đơn hàng để in.',
                'code' => 'EMPTY_ORDER_SELECTION',
                'errors' => ['order_ids' => ['Danh sách mã đơn hàng không được để trống.']],
            ], 422);
        }

        // Decision D-08 & TC-04.07: Max 50 orders per print batch
        if (count($rawOrderIds) > 50) {
            return response()->json([
                'message' => 'Số lượng đơn hàng vượt quá giới hạn tối đa 50 đơn mỗi lần in. Vui lòng chia thành nhiều đợt in.',
                'code' => 'TOO_MANY_ORDERS',
                'limit' => 50,
                'count' => count($rawOrderIds),
            ], 422);
        }

        // Validate each item is a valid positive numeric ID
        $cleanIds = [];
        foreach ($rawOrderIds as $val) {
            if (! is_numeric($val) || (int) $val <= 0) {
                return response()->json([
                    'message' => "Mã đơn hàng không hợp lệ: {$val}",
                    'code' => 'INVALID_ORDER_ID',
                    'errors' => ['order_ids' => ["Mã đơn hàng {$val} không hợp lệ."]],
                ], 422);
            }
            $cleanIds[] = (int) $val;
        }

        // TC-04.05: Deduplicate IDs
        $uniqueIds = array_values(array_unique($cleanIds));

        // Query orders without mutating anything (TC-04.08)
        $orders = Order::with(['items.variant.product', 'shippingMethod', 'shipper', 'user'])
            ->whereIn('id', $uniqueIds)
            ->get()
            ->keyBy('id');

        // TC-04.05: Verify all requested IDs exist
        $missingIds = array_values(array_diff($uniqueIds, $orders->keys()->toArray()));
        if (! empty($missingIds)) {
            return response()->json([
                'message' => 'Một số đơn hàng không tồn tại trên hệ thống: '.implode(', ', $missingIds),
                'code' => 'ORDER_NOT_FOUND',
                'missing_ids' => $missingIds,
                'errors' => ['order_ids' => ['Các đơn hàng sau không tồn tại: '.implode(', ', $missingIds)]],
            ], 422);
        }

        // Format slips preserving the order of requested IDs
        $slips = [];
        foreach ($uniqueIds as $orderId) {
            $slips[] = $this->formatOrderSlip($orders[$orderId]);
        }

        // HTML printable preview
        if ($request->query('format') === 'html' || ($request->wantsJson() === false && $request->acceptsHtml())) {
            return response($this->renderHtmlBatchPrint($slips), 200, [
                'Content-Type' => 'text/html; charset=UTF-8',
            ]);
        }

        return response()->json([
            'message' => 'Tải danh sách phiếu in thành công.',
            'count' => count($slips),
            'total_slips' => count($slips),
            'data' => $slips,
        ]);
    }

    /**
     * Format a single order print slip structure (TC-04.04, TC-04.05, TC-04.08).
     */
    protected function formatOrderSlip(Order $order): array
    {
        $isCancelled = $order->status === 'cancelled';

        $buyer = $order->buyer;
        $recipient = $order->recipient;

        return [
            'order_id' => $order->id,
            'order_code' => $order->order_code ?: '#'.$order->id,
            'buyer' => [
                'name' => $buyer['name'] ?? $order->user?->name ?? 'Khách vãng lai',
                'phone' => $buyer['phone'] ?? $order->user?->phone ?? '—',
                'email' => $buyer['email'] ?? $order->user?->email ?? $order->customer_email ?? '—',
                'is_registered' => ! empty($order->user_id),
            ],
            'recipient' => [
                'name' => $recipient['name'] ?? $order->shipping_name,
                'phone' => $recipient['phone'] ?? $order->shipping_phone,
                'address' => $recipient['address'] ?? implode(', ', array_filter([
                    $order->shipping_address_line,
                    $order->shipping_ward_name,
                    $order->shipping_province_name,
                ])),
                'latitude' => $order->shipping_latitude,
                'longitude' => $order->shipping_longitude,
            ],
            'shipper' => $order->shipper ? [
                'id' => $order->shipper->id,
                'name' => $order->shipper->name,
                'phone' => $order->shipper->phone,
            ] : null,
            'status' => $order->status,
            'is_cancelled' => $isCancelled,
            'cancel_label' => $isCancelled ? 'ĐÃ HỦY' : null,
            'payment_method' => strtoupper($order->payment_method ?? 'COD'),
            'payment_status' => $order->payment_status,
            'customer_note' => $order->customer_note ?: $order->note,
            'created_at' => $order->created_at?->toIso8601String() ?: (string) $order->created_at,
            'items' => $order->items->map(function ($item) {
                return [
                    'item_id' => $item->id,
                    'product_name' => $item->product_name_snapshot ?: $item->product_name ?: $item->variant?->product?->name ?: 'Sản phẩm',
                    'variant_name' => $item->variant_name_snapshot ?: $item->variant_name ?: 'Tiêu chuẩn',
                    'sku' => $item->sku_snapshot ?: $item->variant?->sku ?: '—',
                    'quantity' => (int) $item->quantity,
                    'price' => (float) $item->price,
                    'total' => (float) ($item->line_total ?: ($item->price * $item->quantity)),
                ];
            })->values()->all(),
            'subtotal' => (float) ($order->subtotal ?? $order->subtotal_amount ?? 0),
            'shipping_fee' => (float) ($order->shipping_fee ?? 0),
            'discount_amount' => (float) ($order->discount_amount ?? 0),
            'total_amount' => (float) ($order->total_amount ?? $order->total ?? 0),
        ];
    }

    /**
     * Render secure, XSS-escaped HTML print document for batch printing (TC-04.04).
     */
    protected function renderHtmlBatchPrint(array $slips): string
    {
        $e = fn ($str) => htmlspecialchars((string) $str, ENT_QUOTES, 'UTF-8');
        $formatCurrency = fn ($num) => number_format((float) $num, 0, ',', '.').' đ';

        $slipsHtml = '';
        foreach ($slips as $slip) {
            $cancelledBadge = $slip['is_cancelled']
                ? '<div class="cancelled-banner">ĐÃ HỦY</div>'
                : '';

            $itemsRows = '';
            foreach ($slip['items'] as $item) {
                $itemsRows .= sprintf(
                    '<tr>
                        <td><strong>%s</strong><div class="variant">%s (SKU: %s)</div></td>
                        <td class="text-center">%d</td>
                        <td class="text-right">%s</td>
                        <td class="text-right">%s</td>
                    </tr>',
                    $e($item['product_name']),
                    $e($item['variant_name']),
                    $e($item['sku']),
                    $item['quantity'],
                    $formatCurrency($item['price']),
                    $formatCurrency($item['total'])
                );
            }

            $shipperText = $slip['shipper']
                ? sprintf('%s (%s)', $e($slip['shipper']['name']), $e($slip['shipper']['phone'] ?? '—'))
                : 'Chưa phân công';

            $slipsHtml .= sprintf(
                '<div class="order-slip page-break %s">
                    %s
                    <div class="slip-header">
                        <div>
                            <h2 class="brand-title">MOBIEX STORE</h2>
                            <p class="brand-sub">Hệ thống phân phối điện thoại & thiết bị công nghệ chính hãng</p>
                        </div>
                        <div class="slip-meta text-right">
                            <div class="order-code">Mã đơn: %s</div>
                            <div class="order-date">Ngày tạo: %s</div>
                        </div>
                    </div>

                    <div class="slip-parties">
                        <div class="party-box">
                            <h4>NGƯỜI ĐẶT HÀNG</h4>
                            <p><strong>%s</strong> (%s)</p>
                            <p>SĐT: %s</p>
                            <p>Email: %s</p>
                        </div>
                        <div class="party-box">
                            <h4>NGƯỜI NHẬN HÀNG</h4>
                            <p><strong>%s</strong></p>
                            <p>SĐT: %s</p>
                            <p>Địa chỉ: %s</p>
                        </div>
                    </div>

                    <div class="delivery-info">
                        <span><strong>Shipper:</strong> %s</span>
                        <span><strong>Thanh toán:</strong> %s (%s)</span>
                    </div>

                    <table class="items-table">
                        <thead>
                            <tr>
                                <th>Sản phẩm</th>
                                <th class="text-center" style="width: 70px;">SL</th>
                                <th class="text-right" style="width: 120px;">Đơn giá</th>
                                <th class="text-right" style="width: 130px;">Thành tiền</th>
                            </tr>
                        </thead>
                        <tbody>
                            %s
                        </tbody>
                    </table>

                    <div class="slip-summary">
                        <div class="notes">
                            %s
                        </div>
                        <div class="totals-table">
                            <div class="total-row"><span>Tạm tính:</span> <span>%s</span></div>
                            <div class="total-row"><span>Phí vận chuyển:</span> <span>%s</span></div>
                            <div class="total-row"><span>Giảm giá:</span> <span>-%s</span></div>
                            <div class="total-row grand-total"><span>TỔNG CỘNG:</span> <span>%s</span></div>
                        </div>
                    </div>

                    <div class="slip-signatures">
                        <div>
                            <p>Người nhận hàng</p>
                            <span>(Ký và ghi rõ họ tên)</span>
                        </div>
                        <div>
                            <p>Nhân viên giao hàng</p>
                            <span>(Ký và xác nhận đã giao)</span>
                        </div>
                    </div>
                </div>',
                $slip['is_cancelled'] ? 'is-cancelled' : '',
                $cancelledBadge,
                $e($slip['order_code']),
                $e($slip['created_at']),
                $e($slip['buyer']['name']),
                $slip['buyer']['is_registered'] ? 'Tài khoản' : 'Khách lẻ',
                $e($slip['buyer']['phone']),
                $e($slip['buyer']['email']),
                $e($slip['recipient']['name']),
                $e($slip['recipient']['phone']),
                $e($slip['recipient']['address']),
                $shipperText,
                $e($slip['payment_method']),
                $e($slip['payment_status']),
                $itemsRows,
                $slip['customer_note'] ? '<strong>Ghi chú:</strong> '.$e($slip['customer_note']) : '',
                $formatCurrency($slip['subtotal']),
                $formatCurrency($slip['shipping_fee']),
                $formatCurrency($slip['discount_amount']),
                $formatCurrency($slip['total_amount'])
            );
        }

        return sprintf(
            '<!DOCTYPE html>
            <html lang="vi">
            <head>
                <meta charset="UTF-8">
                <title>In danh sách phiếu đơn hàng - MobieX</title>
                <style>
                    * { box-sizing: border-box; }
                    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif; margin: 0; padding: 20px; color: #111; background: #f9f9f9; }
                    .order-slip { position: relative; max-width: 800px; margin: 0 auto 30px auto; background: #fff; padding: 30px; border-radius: 8px; border: 1px solid #ddd; box-shadow: 0 2px 6px rgba(0,0,0,0.06); }
                    .slip-header { display: flex; justify-content: space-between; border-bottom: 2px solid #2563eb; padding-bottom: 12px; margin-bottom: 20px; }
                    .brand-title { margin: 0; font-size: 22px; color: #1e3a8a; font-weight: 800; letter-spacing: 0.5px; }
                    .brand-sub { margin: 4px 0 0; font-size: 11px; color: #666; }
                    .order-code { font-family: monospace; font-size: 18px; font-weight: bold; color: #1e3a8a; }
                    .order-date { font-size: 12px; color: #666; margin-top: 4px; }
                    .slip-parties { display: grid; grid-template-columns: 1fr 1fr; gap: 20px; margin-bottom: 16px; background: #f8fafc; padding: 14px; border-radius: 6px; }
                    .party-box h4 { margin: 0 0 6px 0; font-size: 11px; color: #64748b; letter-spacing: 0.5px; }
                    .party-box p { margin: 3px 0; font-size: 13px; line-height: 1.4; }
                    .delivery-info { display: flex; justify-content: space-between; font-size: 12px; padding: 8px 12px; background: #e2e8f0; border-radius: 4px; margin-bottom: 16px; }
                    .items-table { width: 100%%; border-collapse: collapse; margin-bottom: 16px; }
                    .items-table th, .items-table td { padding: 10px; border-bottom: 1px solid #e2e8f0; font-size: 13px; }
                    .items-table th { background: #f1f5f9; text-align: left; font-size: 11px; text-transform: uppercase; color: #475569; }
                    .text-center { text-align: center; }
                    .text-right { text-align: right; }
                    .variant { font-size: 11px; color: #64748b; margin-top: 2px; }
                    .slip-summary { display: flex; justify-content: space-between; gap: 20px; margin-top: 10px; padding-top: 10px; }
                    .notes { font-size: 12px; color: #475569; flex: 1; font-style: italic; }
                    .totals-table { width: 260px; font-size: 13px; }
                    .total-row { display: flex; justify-content: space-between; padding: 4px 0; }
                    .grand-total { border-top: 2px solid #111; font-weight: 800; font-size: 16px; color: #1e3a8a; padding-top: 8px; margin-top: 4px; }
                    .slip-signatures { display: flex; justify-content: space-around; margin-top: 40px; text-align: center; font-size: 12px; font-weight: bold; }
                    .slip-signatures span { font-size: 10px; font-weight: normal; color: #64748b; display: block; margin-top: 4px; }
                    .cancelled-banner { position: absolute; top: 20px; right: 20px; border: 3px solid #dc2626; color: #dc2626; font-size: 26px; font-weight: 900; padding: 6px 18px; transform: rotate(-8deg); letter-spacing: 2px; border-radius: 6px; background: rgba(254, 226, 226, 0.8); }
                    @media print {
                        body { background: #fff; padding: 0; }
                        .order-slip { box-shadow: none; border: 1px solid #ccc; margin: 0; padding: 20px; }
                        .page-break { page-break-after: always; break-after: page; }
                        .no-print { display: none; }
                    }
                </style>
            </head>
            <body>
                <div class="no-print" style="max-width: 800px; margin: 0 auto 15px auto; display: flex; justify-content: space-between; align-items: center;">
                    <div><strong>Tổng số: %d phiếu đơn hàng</strong></div>
                    <button onclick="window.print()" style="padding: 8px 20px; background: #2563eb; color: #fff; border: none; border-radius: 6px; cursor: pointer; font-weight: bold;">
                        In tất cả phiếu
                    </button>
                </div>
                %s
            </body>
            </html>',
            count($slips),
            $slipsHtml
        );
    }
}
