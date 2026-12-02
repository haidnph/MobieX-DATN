<?php

namespace App\Services\OrderOperations;

use App\Models\CouponRedemption;
use App\Models\InventoryTransaction;
use App\Models\Order;
use App\Models\OrderAutomationExecution;
use App\Models\OrderAutomationRule;
use Illuminate\Database\QueryException;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Throwable;

class AutomationEngine
{
    protected static int $recursionDepth = 0;

    /** @var array<string, bool> */
    protected static array $inFlightKeys = [];

    public const MAX_RECURSION_DEPTH = 3;

    public const ALLOWED_TRIGGERS = [
        'OrderCreated',
        'PaymentSucceeded',
        'PaymentFailed',
        'OrderStatusChanged',
        'OrderCancelled',
        'OrderDeliveryConfirmed',
        'OrderPendingStale',
    ];

    public const ALLOWED_ACTIONS = [
        'transition_status',
        'flag_attention',
        'audit_cancellation_release',
    ];

    public function __construct(
        protected OrderTransitionService $transitionService,
    ) {
    }

    /**
     * Ensures baseline automation rules exist (preserving admin edits & active flags).
     */
    public function ensureDefaultRules(): void
    {
        $defaults = [
            [
                'code' => 'auto-confirm-paid-online',
                'name' => 'Tự động xác nhận đơn thanh toán online thành công',
                'description' => 'Khi hệ thống nhận xác nhận thanh toán online thành công (VNPay, MoMo, ZaloPay, VietQR) cho đơn đang chờ xác nhận, tự động chuyển sang Đã xác nhận.',
                'trigger_event' => 'PaymentSucceeded',
                'conditions' => [
                    'status' => 'pending',
                    'payment_status' => 'paid',
                    'payment_method_neq' => 'cod',
                ],
                'action_type' => 'transition_status',
                'action_config' => [
                    'target_status' => 'confirmed',
                    'note' => 'Tự động xác nhận sau khi thanh toán online thành công',
                ],
                'priority' => 10,
                'is_active' => true,
                'is_high_impact' => false,
                'require_confirmation' => false,
            ],
            [
                'code' => 'flag-stale-pending-orders',
                'name' => 'Cảnh báo đơn hàng chờ xử lý quá hạn',
                'description' => 'Tự động gắn cờ cần can thiệp cho các đơn hàng ở trạng thái Chờ xác nhận quá số giờ quy định để Super Admin ưu tiên xử lý.',
                'trigger_event' => 'OrderPendingStale',
                'conditions' => [
                    'status' => 'pending',
                    'stale_hours' => 2,
                    'attention_flag_empty' => true,
                ],
                'action_type' => 'flag_attention',
                'action_config' => [
                    'flag' => 'stale_pending',
                    'message' => 'Đơn hàng chờ xác nhận quá thời hạn kiểm soát',
                ],
                'priority' => 20,
                'is_active' => true,
                'is_high_impact' => false,
                'require_confirmation' => false,
            ],
            [
                'code' => 'audit-cancelled-reservation-release',
                'name' => 'Kiểm tra giải phóng tồn kho & voucher khi hủy đơn',
                'description' => 'Kiểm tra và ghi nhận đối soát giải phóng giữ chỗ tồn kho và coupon sau khi đơn hàng được hủy hợp lệ.',
                'trigger_event' => 'OrderCancelled',
                'conditions' => [
                    'status' => 'cancelled',
                ],
                'action_type' => 'audit_cancellation_release',
                'action_config' => [
                    'message' => 'Đối soát giải phóng giữ chỗ sau hủy đơn',
                ],
                'priority' => 30,
                'is_active' => true,
                'is_high_impact' => false,
                'require_confirmation' => false,
            ],
            [
                'code' => 'auto-complete-received-delivery',
                'name' => 'Hoàn tất đơn sau xác nhận đã nhận hàng',
                'description' => 'Chuyển đơn từ Đã nhận hàng (received) sang Hoàn thành (delivered) khi có xác nhận giao hàng hợp lệ. Không tự động kích hoạt với đơn mới Đang giao (shipping).',
                'trigger_event' => 'OrderDeliveryConfirmed',
                'conditions' => [
                    'status' => 'received',
                ],
                'action_type' => 'transition_status',
                'action_config' => [
                    'target_status' => 'delivered',
                    'note' => 'Tự động hoàn tất sau xác nhận đã nhận hàng',
                ],
                'priority' => 40,
                'is_active' => false,
                'is_high_impact' => true,
                'require_confirmation' => true,
            ],
        ];

        foreach ($defaults as $rule) {
            OrderAutomationRule::query()->firstOrCreate(
                ['code' => $rule['code']],
                $rule,
            );
        }
    }

    /**
     * Dispatches matching active rules for a committed business event with loop & duplicate protection.
     */
    public function handleEvent(string $triggerEvent, Order $order, string $eventKey, array $extraContext = []): array
    {
        if (self::$recursionDepth >= self::MAX_RECURSION_DEPTH) {
            Log::warning('[AutomationEngine] Stopped due to max recursion depth.', [
                'trigger' => $triggerEvent,
                'order_id' => $order->id,
            ]);

            return [];
        }

        $this->ensureDefaultRules();

        $rules = OrderAutomationRule::query()
            ->where('trigger_event', $triggerEvent)
            ->where('is_active', true)
            ->orderBy('priority')
            ->orderBy('id')
            ->get();

        if ($rules->isEmpty()) {
            return [];
        }

        $results = [];
        self::$recursionDepth++;

        try {
            $freshOrder = Order::query()
                ->with(['items.variant.inventory', 'coupon', 'shipper'])
                ->find($order->id);

            if (! $freshOrder) {
                return [];
            }

            foreach ($rules as $rule) {
                $flightKey = "{$rule->id}:{$freshOrder->id}:{$triggerEvent}:{$eventKey}";
                if (isset(self::$inFlightKeys[$flightKey])) {
                    continue;
                }
                self::$inFlightKeys[$flightKey] = true;

                try {
                    $results[] = $this->executeRuleForOrder($rule, $freshOrder, $triggerEvent, $eventKey, $extraContext);
                    // Refresh order after a successful action so subsequent priority rules evaluate latest state
                    $freshOrder = Order::query()
                        ->with(['items.variant.inventory', 'coupon', 'shipper'])
                        ->find($freshOrder->id) ?? $freshOrder;
                } finally {
                    unset(self::$inFlightKeys[$flightKey]);
                }
            }
        } finally {
            self::$recursionDepth--;
        }

        return $results;
    }

    /**
     * Evaluates a rule's conditions against an Order using real DB fields.
     *
     * @return array{matched: bool, reasons: list<string>}
     */
    public function matchesConditions(Order $order, ?array $conditions): array
    {
        $conditions = $conditions ?? [];
        $reasons = [];

        if (! empty($conditions['status']) && $order->status !== $conditions['status']) {
            $reasons[] = "Trạng thái hiện tại ({$order->status}) != {$conditions['status']}";
        }
        if (! empty($conditions['statuses']) && is_array($conditions['statuses']) && ! in_array($order->status, $conditions['statuses'], true)) {
            $reasons[] = "Trạng thái {$order->status} không nằm trong danh sách cho phép";
        }
        if (! empty($conditions['payment_status']) && $order->payment_status !== $conditions['payment_status']) {
            $reasons[] = "Thanh toán ({$order->payment_status}) != {$conditions['payment_status']}";
        }
        if (! empty($conditions['payment_method']) && $order->payment_method !== $conditions['payment_method']) {
            $reasons[] = "Phương thức ({$order->payment_method}) != {$conditions['payment_method']}";
        }
        if (! empty($conditions['payment_method_neq']) && $order->payment_method === $conditions['payment_method_neq']) {
            $reasons[] = "Phương thức là {$order->payment_method} (bị loại trừ)";
        }
        if (isset($conditions['min_total']) && $conditions['min_total'] !== '' && (float) $order->total_amount < (float) $conditions['min_total']) {
            $reasons[] = 'Giá trị đơn nhỏ hơn ngưỡng tối thiểu';
        }
        if (isset($conditions['max_total']) && $conditions['max_total'] !== '' && (float) $order->total_amount > (float) $conditions['max_total']) {
            $reasons[] = 'Giá trị đơn vượt ngưỡng tối đa';
        }
        if (isset($conditions['shipper_assigned'])) {
            $hasShipper = ! empty($order->shipper_id);
            if ($hasShipper !== (bool) $conditions['shipper_assigned']) {
                $reasons[] = $hasShipper ? 'Đơn đã có shipper' : 'Đơn chưa có shipper';
            }
        }
        if (! empty($conditions['attention_flag_empty']) && ! empty($order->attention_flag)) {
            $reasons[] = "Đơn đã được gắn cờ ({$order->attention_flag})";
        }
        if (isset($conditions['stale_hours']) && is_numeric($conditions['stale_hours'])) {
            $hours = max(0, (float) $conditions['stale_hours']);
            $threshold = now()->subMinutes((int) round($hours * 60));
            if ($order->created_at && $order->created_at->gt($threshold)) {
                $reasons[] = "Đơn chưa quá {$hours} giờ";
            }
        }

        return [
            'matched' => empty($reasons),
            'reasons' => $reasons,
        ];
    }

    /**
     * Scans pending orders exceeding configured stale_hours for active OrderPendingStale rules.
     */
    public function scanStalePendingOrders(?int $actorId = null): array
    {
        $this->ensureDefaultRules();

        $rules = OrderAutomationRule::query()
            ->where('trigger_event', 'OrderPendingStale')
            ->where('is_active', true)
            ->orderBy('priority')
            ->get();

        $scanned = 0;
        $flagged = 0;
        $details = [];

        foreach ($rules as $rule) {
            $hours = max(0.05, (float) ($rule->conditions['stale_hours'] ?? 2));
            $cutoff = now()->subMinutes((int) round($hours * 60));

            $orders = Order::query()
                ->where('status', 'pending')
                ->whereNull('attention_flag')
                ->where('created_at', '<=', $cutoff)
                ->orderBy('id')
                ->limit(200)
                ->get();

            foreach ($orders as $order) {
                $scanned++;
                $res = $this->executeRuleForOrder(
                    rule: $rule,
                    order: $order,
                    triggerEvent: 'OrderPendingStale',
                    eventKey: "stale:{$order->id}:{$rule->id}",
                    extraContext: ['scanned_by' => $actorId],
                );
                if ($res['status'] === 'success') {
                    $flagged++;
                }
                $details[] = $res;
            }
        }

        return [
            'scanned' => $scanned,
            'flagged' => $flagged,
            'results' => $details,
        ];
    }

    /**
     * Item 7: Scheduled delivery lifecycle handler:
     * 1) Sends pre-completion warning notice before auto-completion (never without prior notice).
     * 2) Auto-completes overdue confirmed/carrier-delivered orders ONLY when no return/dispute exists.
     * Never auto-completes plain `shipping` orders without carrier_delivered_at proof.
     */
    public function runScheduledDeliveryLifecycle(?int $actorId = null): array
    {
        $activeReturnStatuses = [
            'pending',
            'requested',
            'needs_info',
            'approved',
            'shipping_back',
            'returning',
            'received',
            'inspecting',
            'refunding',
        ];
        $notified = 0;
        $autoCompleted = 0;
        $skippedDisputed = 0;

        // Step A: Pre-completion notification (24h prior to auto_complete_due_at or once due)
        $noticeCandidates = Order::query()
            ->whereIn('status', ['shipping', 'received'])
            ->whereNull('auto_completed_at')
            ->whereNull('auto_complete_notified_at')
            ->whereNotNull('auto_complete_due_at')
            ->where('auto_complete_due_at', '<=', now()->addHours(24))
            ->where(function ($q): void {
                $q->where('status', 'received')
                    ->orWhere(function ($sq): void {
                        $sq->where('status', 'shipping')
                            ->where('carrier_delivery_status', 'carrier_delivered')
                            ->whereNotNull('carrier_delivered_at');
                    });
            })
            ->orderBy('id')
            ->limit(100)
            ->get();

        foreach ($noticeCandidates as $candidate) {
            $hasOpenDispute = $candidate->returnRequests()
                ->whereIn('status', $activeReturnStatuses)
                ->exists();

            if ($hasOpenDispute) {
                $skippedDisputed++;

                continue;
            }

            $marked = DB::transaction(function () use ($candidate, $actorId): bool {
                $locked = Order::query()->whereKey($candidate->id)->lockForUpdate()->first();
                if (! $locked || $locked->auto_complete_notified_at !== null || $locked->auto_completed_at !== null) {
                    return false;
                }

                $dueLabel = $locked->auto_complete_due_at?->format('d/m/Y H:i') ?? 'sắp tới';
                $msg = "Nhắc nhở tự động hoàn tất: Đơn hàng sẽ được hệ thống hoàn tất vào {$dueLabel} nếu không phát sinh yêu cầu trả hàng hoặc khiếu nại.";

                $locked->update(['auto_complete_notified_at' => now()]);

                \App\Models\OrderStatusHistory::create([
                    'order_id' => $locked->id,
                    'user_id' => $actorId,
                    'from_status' => $locked->status,
                    'status' => $locked->status,
                    'note' => $msg,
                    'created_at' => now(),
                ]);

                $this->transitionService->recordOperationAudit(
                    actorType: 'automation',
                    actorId: $actorId,
                    order: $locked,
                    action: 'auto_complete_pre_notice',
                    fromStatus: $locked->status,
                    toStatus: $locked->status,
                    status: 'success',
                    reasonCode: null,
                    message: $msg,
                );

                return true;
            });

            if ($marked) {
                $notified++;
            }
        }

        // Step B: Auto-complete orders strictly past due AFTER pre-notice and WITHOUT open returns
        $dueCandidates = Order::query()
            ->whereIn('status', ['shipping', 'received'])
            ->whereNull('auto_completed_at')
            ->whereNotNull('auto_complete_notified_at')
            ->whereNotNull('auto_complete_due_at')
            ->where('auto_complete_due_at', '<=', now())
            ->where(function ($q): void {
                $q->where('status', 'received')
                    ->orWhere(function ($sq): void {
                        $sq->where('status', 'shipping')
                            ->where('carrier_delivery_status', 'carrier_delivered')
                            ->whereNotNull('carrier_delivered_at');
                    });
            })
            ->orderBy('id')
            ->limit(100)
            ->get();

        foreach ($dueCandidates as $dueOrder) {
            $hasOpenDispute = $dueOrder->returnRequests()
                ->whereIn('status', $activeReturnStatuses)
                ->exists();

            if ($hasOpenDispute) {
                $skippedDisputed++;

                continue;
            }

            $reason = $dueOrder->status === 'received'
                ? 'Tự động hoàn tất sau khi hết thời gian chờ đối soát kể từ lúc khách xác nhận nhận hàng.'
                : 'Tự động hoàn tất sau khi hết thời gian chờ khách xác nhận kể từ ngày ĐVVC giao thành công (Căn cứ: '
                    .($dueOrder->carrier_delivery_proof ?: 'Đã giao từ ĐVVC').').';

            $res = $this->transitionService->executeTransition(
                orderId: $dueOrder->id,
                targetStatus: 'delivered',
                actorId: $actorId,
                actorType: 'automation',
                note: $reason,
                context: [
                    'audit_action' => 'scheduled_auto_complete',
                    'auto_complete_reason' => $reason,
                ],
            );

            if (! empty($res['ok'])) {
                Order::whereKey($dueOrder->id)->update([
                    'auto_completed_at' => now(),
                    'auto_complete_reason' => \Illuminate\Support\Str::limit($reason, 250, ''),
                ]);
                $autoCompleted++;
            }
        }

        return [
            'notified' => $notified,
            'auto_completed' => $autoCompleted,
            'skipped_disputed' => $skippedDisputed,
        ];
    }

    /**
     * Runs a non-mutating Dry Run evaluation against recent orders.
     */
    public function dryRunRule(OrderAutomationRule $rule, int $limit = 25, ?int $actorId = null): array
    {
        $orders = Order::query()
            ->with(['items.variant.inventory'])
            ->latest('id')
            ->limit(min(max($limit, 1), 100))
            ->get();

        $matchedOrders = [];
        $skippedOrders = [];

        foreach ($orders as $order) {
            $cond = $this->matchesConditions($order, $rule->conditions);
            if (! $cond['matched']) {
                $skippedOrders[] = [
                    'order_id' => $order->id,
                    'order_code' => $order->order_code,
                    'status' => $order->status,
                    'reason' => implode('; ', $cond['reasons']),
                ];
                continue;
            }

            $actionCheck = $this->validateRuleActionEligibility($rule, $order);
            if (! $actionCheck['eligible']) {
                $skippedOrders[] = [
                    'order_id' => $order->id,
                    'order_code' => $order->order_code,
                    'status' => $order->status,
                    'reason' => $actionCheck['message'],
                ];
                continue;
            }

            $matchedOrders[] = [
                'order_id' => $order->id,
                'order_code' => $order->order_code,
                'current_status' => $order->status,
                'planned_action' => $actionCheck['planned_action'],
            ];
        }

        OrderAutomationExecution::create([
            'rule_id' => $rule->id,
            'order_id' => null,
            'order_code' => null,
            'trigger_event' => $rule->trigger_event,
            'event_key' => 'dry_run:'.now()->format('YmdHis'),
            'idempotency_key' => null,
            'execution_mode' => 'dry_run',
            'status' => 'dry_run',
            'from_status' => null,
            'to_status' => null,
            'error_type' => null,
            'message' => 'Dry run khớp '.count($matchedOrders).' / '.$orders->count().' đơn gần nhất.',
            'context_snapshot' => [
                'sample_size' => $orders->count(),
                'matched_count' => count($matchedOrders),
            ],
            'duration_ms' => 1,
            'executed_by' => $actorId,
            'created_at' => now(),
        ]);

        return [
            'rule_id' => $rule->id,
            'rule_name' => $rule->name,
            'sample_size' => $orders->count(),
            'matched_count' => count($matchedOrders),
            'skipped_count' => count($skippedOrders),
            'matched_orders' => $matchedOrders,
            'skipped_orders' => array_slice($skippedOrders, 0, 20),
        ];
    }

    protected function executeRuleForOrder(
        OrderAutomationRule $rule,
        Order $order,
        string $triggerEvent,
        string $eventKey,
        array $extraContext = []
    ): array {
        $startedAt = microtime(true);
        $idempotencyKey = "rule:{$rule->id}|order:{$order->id}|event:{$eventKey}";

        // Fast duplicate guard before doing work
        if (OrderAutomationExecution::query()->where('idempotency_key', $idempotencyKey)->exists()) {
            return [
                'rule_id' => $rule->id,
                'order_id' => $order->id,
                'status' => 'skipped',
                'reason' => 'DUPLICATE_EVENT_SKIPPED',
            ];
        }

        $cond = $this->matchesConditions($order, $rule->conditions);
        if (! $cond['matched']) {
            return [
                'rule_id' => $rule->id,
                'order_id' => $order->id,
                'status' => 'skipped',
                'reason' => implode('; ', $cond['reasons']),
            ];
        }

        $fromStatus = $order->status;
        $toStatus = $fromStatus;
        $status = 'success';
        $errorType = null;
        $message = '';

        try {
            if ($rule->action_type === 'transition_status') {
                $targetStatus = strtolower((string) ($rule->action_config['target_status'] ?? ''));

                // Safety guardrail: never auto-complete directly from shipping!
                if ($targetStatus === 'delivered' && $order->status === 'shipping') {
                    return $this->persistExecutionRecord(
                        $rule,
                        $order,
                        $triggerEvent,
                        $eventKey,
                        null, // Do not lock out future received event
                        'skipped',
                        $fromStatus,
                        null,
                        'business_rule',
                        'Từ chối tự động hoàn tất trực tiếp từ trạng thái Đang giao.',
                        $startedAt,
                        $extraContext,
                    );
                }

                $res = $this->transitionService->executeTransition(
                    orderId: $order->id,
                    targetStatus: $targetStatus,
                    actorId: null,
                    actorType: 'automation',
                    note: $rule->action_config['note'] ?? "Automation: {$rule->name}",
                    context: [
                        'rule_id' => $rule->id,
                        'audit_action' => "automation:{$rule->code}",
                    ],
                );

                if ($res['ok']) {
                    $toStatus = $res['to_status'];
                    $message = $res['message'];
                } else {
                    $status = $res['bucket'] === 'failed' ? 'failed' : 'skipped';
                    $errorType = $res['bucket'] === 'conflict' ? 'concurrency' : ($res['bucket'] === 'failed' ? 'database' : 'business_rule');
                    $message = $res['message'];
                    $toStatus = null;
                }
            } elseif ($rule->action_type === 'flag_attention') {
                $flag = (string) ($rule->action_config['flag'] ?? 'stale_pending');
                $msg = (string) ($rule->action_config['message'] ?? 'Đơn hàng cần Admin kiểm tra');

                DB::transaction(function () use ($order, $flag, $rule, $msg): void {
                    $locked = Order::query()->whereKey($order->id)->lockForUpdate()->first();
                    if (! $locked || $locked->status !== 'pending' || $locked->attention_flag) {
                        return;
                    }
                    $locked->update([
                        'attention_flag' => $flag,
                        'attention_flagged_at' => now(),
                    ]);
                    $this->transitionService->recordOperationAudit(
                        actorType: 'automation',
                        actorId: null,
                        order: $locked,
                        action: "flag:{$flag}",
                        fromStatus: $locked->status,
                        toStatus: $locked->status,
                        status: 'success',
                        reasonCode: null,
                        message: $msg,
                        ruleId: $rule->id,
                    );
                });

                $message = $msg;
            } elseif ($rule->action_type === 'audit_cancellation_release') {
                $releaseCount = InventoryTransaction::query()
                    ->where('reference_type', 'order')
                    ->where('reference_id', $order->id)
                    ->where('type', 'release')
                    ->count();
                $leakedCoupons = CouponRedemption::query()
                    ->where('order_id', $order->id)
                    ->whereIn('status', ['reserved', 'consumed'])
                    ->count();

                if ($leakedCoupons > 0) {
                    $status = 'failed';
                    $errorType = 'business_rule';
                    $message = "Phát hiện {$leakedCoupons} coupon redemption chưa được giải phóng sau khi hủy đơn.";
                } else {
                    $message = "Đối soát giải phóng giữ chỗ hoàn tất ({$releaseCount} giao dịch hoàn kho).";
                }

                $this->transitionService->recordOperationAudit(
                    actorType: 'automation',
                    actorId: null,
                    order: $order,
                    action: 'audit_cancellation_release',
                    fromStatus: $fromStatus,
                    toStatus: $fromStatus,
                    status: $status,
                    reasonCode: $errorType,
                    message: $message,
                    ruleId: $rule->id,
                );
            } else {
                $status = 'failed';
                $errorType = 'validation';
                $message = "Hành động tự động không được hỗ trợ: {$rule->action_type}";
            }
        } catch (Throwable $e) {
            $status = 'failed';
            $errorType = 'system';
            $message = $e->getMessage();
            $toStatus = null;
        }

        return $this->persistExecutionRecord(
            $rule,
            $order,
            $triggerEvent,
            $eventKey,
            $idempotencyKey,
            $status,
            $fromStatus,
            $toStatus,
            $errorType,
            $message,
            $startedAt,
            $extraContext,
        );
    }

    protected function persistExecutionRecord(
        OrderAutomationRule $rule,
        Order $order,
        string $triggerEvent,
        string $eventKey,
        ?string $idempotencyKey,
        string $status,
        ?string $fromStatus,
        ?string $toStatus,
        ?string $errorType,
        string $message,
        float $startedAt,
        array $extraContext = []
    ): array {
        $durationMs = max(1, (int) round((microtime(true) - $startedAt) * 1000));
        // Sanitize context snapshot: never store sensitive payment secrets
        $safeContext = array_intersect_key($extraContext, array_flip(['scanned_by', 'trigger_source', 'payment_method']));

        try {
            OrderAutomationExecution::create([
                'rule_id' => $rule->id,
                'order_id' => $order->id,
                'order_code' => $order->order_code,
                'trigger_event' => $triggerEvent,
                'event_key' => mb_substr($eventKey, 0, 160),
                'idempotency_key' => $idempotencyKey ? mb_substr($idempotencyKey, 0, 220) : null,
                'execution_mode' => 'auto',
                'status' => $status,
                'from_status' => $fromStatus,
                'to_status' => $toStatus,
                'error_type' => $errorType,
                'message' => mb_substr($message, 0, 500),
                'context_snapshot' => ! empty($safeContext) ? $safeContext : null,
                'duration_ms' => $durationMs,
                'executed_by' => null,
                'created_at' => now(),
            ]);
        } catch (QueryException $e) {
            return [
                'rule_id' => $rule->id,
                'order_id' => $order->id,
                'status' => 'skipped',
                'reason' => 'DUPLICATE_EVENT_SKIPPED',
            ];
        }

        $rule->increment('execution_count');
        if ($status === 'failed') {
            $rule->increment('failure_count');
        }
        $rule->update(['last_executed_at' => now()]);

        return [
            'rule_id' => $rule->id,
            'order_id' => $order->id,
            'status' => $status,
            'from_status' => $fromStatus,
            'to_status' => $toStatus,
            'message' => $message,
        ];
    }

    protected function validateRuleActionEligibility(OrderAutomationRule $rule, Order $order): array
    {
        if ($rule->action_type === 'transition_status') {
            $target = strtolower((string) ($rule->action_config['target_status'] ?? ''));
            if ($target === 'delivered' && $order->status === 'shipping') {
                return ['eligible' => false, 'message' => 'Không được tự động hoàn tất trực tiếp từ Đang giao.'];
            }
            $check = $this->transitionService->validateTransition($order, $target);

            return [
                'eligible' => $check['bucket'] === 'eligible',
                'message' => $check['message'],
                'planned_action' => "Chuyển {$order->status} → {$target}",
            ];
        }

        if ($rule->action_type === 'flag_attention') {
            return [
                'eligible' => $order->status === 'pending' && empty($order->attention_flag),
                'message' => 'Chỉ gắn cờ cho đơn đang chờ và chưa có cờ.',
                'planned_action' => 'Gắn cờ cảnh báo cần can thiệp',
            ];
        }

        return [
            'eligible' => true,
            'message' => 'Sẵn sàng đối soát.',
            'planned_action' => 'Đối soát giải phóng giữ chỗ',
        ];
    }
}
