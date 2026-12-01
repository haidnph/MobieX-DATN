<?php

namespace App\Services\OrderOperations;

use App\Jobs\ProcessBulkOrderChunkJob;
use App\Models\Order;
use App\Models\OrderBulkBatch;
use App\Models\OrderBulkBatchItem;
use App\Models\User;
use Illuminate\Database\QueryException;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpFoundation\StreamedResponse;

class BulkOrderEngine
{
    public const SYNC_THRESHOLD = 25;

    public const CHUNK_SIZE = 20;

    public const MAX_SELECTION_LIMIT = 5000;

    public function __construct(
        protected OrderFilterQueryBuilder $filterBuilder,
        protected OrderTransitionService $transitionService,
    ) {
    }

    /**
     * Resolves target status string for status-changing bulk actions.
     */
    public function resolveTargetStatus(string $action, array $parameters = []): ?string
    {
        return match ($action) {
            'confirm' => 'confirmed',
            'prepare' => 'processing',
            'cancel' => 'cancelled',
            'update_status' => isset($parameters['target_status']) ? strtolower((string) $parameters['target_status']) : null,
            default => null,
        };
    }

    /**
     * Read-only pre-processing & validation preview without mutating any records.
     */
    public function preview(array $payload, User $actor): array
    {
        $action = (string) $payload['action'];
        $parameters = is_array($payload['parameters'] ?? null) ? $payload['parameters'] : [];
        $selectionMode = ($payload['selection_mode'] ?? 'ids') === 'filtered' ? 'filtered' : 'ids';
        $filters = is_array($payload['filters'] ?? null) ? $payload['filters'] : [];
        $expectedStatuses = is_array($payload['expected_statuses'] ?? null) ? $payload['expected_statuses'] : [];

        $targetOrderIds = $this->resolveTargetOrderIds($selectionMode, $payload['order_ids'] ?? [], $filters);
        $this->assertActionParametersValid($action, $parameters);

        $ordersById = Order::query()
            ->with(['items.variant.inventory', 'shipper'])
            ->whereIn('id', $targetOrderIds)
            ->get()
            ->keyBy('id');

        $shipperUser = $action === 'assign_shipper'
            ? User::query()->find((int) ($parameters['shipper_id'] ?? 0))
            : null;

        $targetStatus = $this->resolveTargetStatus($action, $parameters);
        $counts = [
            'total_requested' => count($targetOrderIds),
            'eligible' => 0,
            'ineligible' => 0,
            'not_found' => 0,
            'already_processed' => 0,
            'conflict' => 0,
        ];

        $items = [];
        foreach ($targetOrderIds as $orderId) {
            /** @var Order|null $order */
            $order = $ordersById->get($orderId);
            if (! $order) {
                $counts['not_found']++;
                $items[] = [
                    'order_id' => $orderId,
                    'order_code' => null,
                    'current_status' => null,
                    'bucket' => 'not_found',
                    'reason_code' => 'ORDER_NOT_FOUND',
                    'message' => "Không tìm thấy đơn hàng #{$orderId}.",
                ];
                continue;
            }

            $validation = $this->validateOrderForAction(
                order: $order,
                action: $action,
                targetStatus: $targetStatus,
                shipperUser: $shipperUser,
                expectedStatus: $expectedStatuses[(string) $orderId] ?? $expectedStatuses[$orderId] ?? null,
            );

            $bucket = $validation['bucket'];
            $counts[$bucket] = ($counts[$bucket] ?? 0) + 1;

            $items[] = [
                'order_id' => $order->id,
                'order_code' => $order->order_code,
                'current_status' => $order->status,
                'payment_method' => $order->payment_method,
                'payment_status' => $order->payment_status,
                'bucket' => $bucket,
                'reason_code' => $validation['code'],
                'message' => $validation['message'],
            ];
        }

        return [
            'action' => $action,
            'target_status' => $targetStatus,
            'action_label' => $this->describeAction($action, $targetStatus, $shipperUser),
            'selection_mode' => $selectionMode,
            'summary' => $counts,
            'items' => $items,
        ];
    }

    /**
     * Executes a bulk operation with idempotency, pre-validation, chunking, and per-order fault isolation.
     *
     * @return array{batch: OrderBulkBatch, idempotent_replay: bool}
     */
    public function execute(array $payload, User $actor): array
    {
        $action = (string) $payload['action'];
        $parameters = is_array($payload['parameters'] ?? null) ? $payload['parameters'] : [];
        $selectionMode = ($payload['selection_mode'] ?? 'ids') === 'filtered' ? 'filtered' : 'ids';
        $filters = is_array($payload['filters'] ?? null) ? $payload['filters'] : [];
        $expectedStatuses = is_array($payload['expected_statuses'] ?? null) ? $payload['expected_statuses'] : [];
        $idempotencyKey = isset($payload['idempotency_key']) && trim((string) $payload['idempotency_key']) !== ''
            ? trim((string) $payload['idempotency_key'])
            : null;

        if ($idempotencyKey !== null) {
            $existing = OrderBulkBatch::query()
                ->with('items')
                ->where('user_id', $actor->id)
                ->where('idempotency_key', $idempotencyKey)
                ->first();

            if ($existing) {
                return ['batch' => $existing, 'idempotent_replay' => true];
            }
        }

        $preview = $this->preview($payload, $actor);
        if ($preview['summary']['total_requested'] === 0) {
            throw ValidationException::withMessages([
                'order_ids' => ['Không có đơn hàng nào khớp với lựa chọn hoặc bộ lọc hiện tại.'],
            ]);
        }

        // Persist batch & pre-validated item rows atomically
        $startedAt = microtime(true);
        try {
            $batch = DB::transaction(function () use (
                $actor,
                $action,
                $preview,
                $selectionMode,
                $filters,
                $parameters,
                $idempotencyKey,
                $expectedStatuses,
            ): OrderBulkBatch {
                $batch = OrderBulkBatch::create([
                    'batch_code' => 'BLK-'.now()->format('YmdHis').'-'.Str::upper(Str::random(6)),
                    'idempotency_key' => $idempotencyKey,
                    'user_id' => $actor->id,
                    'action' => $action,
                    'target_status' => $preview['target_status'],
                    'selection_mode' => $selectionMode,
                    'filter_snapshot' => $selectionMode === 'filtered' ? $filters : null,
                    'parameters' => array_merge($parameters, [
                        'expected_statuses' => $expectedStatuses,
                    ]),
                    'status' => 'processing',
                    'total_requested' => $preview['summary']['total_requested'],
                    'eligible_count' => $preview['summary']['eligible'],
                    'processed_count' => 0,
                    'success_count' => 0,
                    'failed_count' => 0,
                    'skipped_count' => 0,
                    'started_at' => now(),
                ]);

                $now = now();
                $itemRows = [];
                $preSkipped = 0;

                foreach ($preview['items'] as $item) {
                    $isEligible = $item['bucket'] === 'eligible';
                    if (! $isEligible) {
                        $preSkipped++;
                    }
                    $itemRows[] = [
                        'batch_id' => $batch->id,
                        'order_id' => $item['bucket'] === 'not_found' ? null : $item['order_id'],
                        'order_code' => $item['order_code'] ?: ($item['bucket'] === 'not_found' ? '#'.$item['order_id'] : null),
                        'validation_bucket' => $item['bucket'],
                        'execution_status' => $isEligible ? 'pending' : 'skipped',
                        'from_status' => $item['current_status'],
                        'to_status' => null,
                        'reason_code' => $item['reason_code'],
                        'message' => mb_substr((string) $item['message'], 0, 500),
                        'attempts' => 0,
                        'retryable' => false,
                        'processed_at' => $isEligible ? null : $now,
                        'created_at' => $now,
                        'updated_at' => $now,
                    ];
                }

                foreach (array_chunk($itemRows, 250) as $chunk) {
                    OrderBulkBatchItem::insert($chunk);
                }

                if ($preSkipped > 0) {
                    $batch->update([
                        'processed_count' => $preSkipped,
                        'skipped_count' => $preSkipped,
                    ]);
                }

                return $batch;
            });
        } catch (QueryException $e) {
            // Concurrent duplicate click hit unique(user_id, idempotency_key)
            if ($idempotencyKey !== null) {
                $existing = OrderBulkBatch::query()
                    ->with('items')
                    ->where('user_id', $actor->id)
                    ->where('idempotency_key', $idempotencyKey)
                    ->first();
                if ($existing) {
                    return ['batch' => $existing, 'idempotent_replay' => true];
                }
            }
            throw $e;
        }

        $eligibleItemIds = OrderBulkBatchItem::query()
            ->where('batch_id', $batch->id)
            ->where('execution_status', 'pending')
            ->orderBy('id')
            ->pluck('id')
            ->map(fn ($id) => (int) $id)
            ->all();

        if (empty($eligibleItemIds)) {
            $batch->update([
                'status' => 'completed',
                'duration_ms' => (int) round((microtime(true) - $startedAt) * 1000),
                'finished_at' => now(),
            ]);

            return ['batch' => $batch->fresh('items'), 'idempotent_replay' => false];
        }

        $shouldRunAsync = (bool) ($payload['async'] ?? false) || count($eligibleItemIds) > self::SYNC_THRESHOLD;

        if ($shouldRunAsync) {
            $batch->update(['status' => 'queued']);
            foreach (array_chunk($eligibleItemIds, self::CHUNK_SIZE) as $chunkIds) {
                ProcessBulkOrderChunkJob::dispatch($batch->id, $chunkIds);
            }
        } else {
            foreach (array_chunk($eligibleItemIds, 10) as $chunkIds) {
                $this->processBatchItemChunk($batch->id, $chunkIds);
            }
        }

        return [
            'batch' => $batch->fresh('items'),
            'idempotent_replay' => false,
        ];
    }

    /**
     * Processes a bounded chunk of batch items with per-item transaction isolation & idempotency.
     */
    public function processBatchItemChunk(int $batchId, array $itemIds): void
    {
        $batch = OrderBulkBatch::query()->find($batchId);
        if (! $batch) {
            return;
        }

        if ($batch->status === 'queued') {
            $batch->update([
                'status' => 'processing',
                'started_at' => $batch->started_at ?? now(),
            ]);
        }

        $params = is_array($batch->parameters) ? $batch->parameters : [];
        $expectedStatuses = is_array($params['expected_statuses'] ?? null) ? $params['expected_statuses'] : [];
        $shipperUser = $batch->action === 'assign_shipper'
            ? User::query()->find((int) ($params['shipper_id'] ?? 0))
            : null;
        $note = trim((string) ($params['note'] ?? $params['cancel_reason'] ?? '')) ?: null;

        foreach ($itemIds as $itemId) {
            $item = OrderBulkBatchItem::query()->where('batch_id', $batchId)->find($itemId);
            if (! $item || $item->execution_status !== 'pending' || ! $item->order_id) {
                continue;
            }

            $expectedFrom = $expectedStatuses[(string) $item->order_id]
                ?? $expectedStatuses[$item->order_id]
                ?? $item->from_status;

            $outcome = $this->executeSingleBatchItem(
                batch: $batch,
                item: $item,
                shipperUser: $shipperUser,
                note: $note,
                expectedFrom: $expectedFrom,
            );

            $item->update([
                'execution_status' => $outcome['execution_status'],
                'from_status' => $outcome['from_status'] ?? $item->from_status,
                'to_status' => $outcome['to_status'],
                'reason_code' => $outcome['reason_code'],
                'message' => mb_substr((string) $outcome['message'], 0, 500),
                'attempts' => $item->attempts + 1,
                'retryable' => $outcome['retryable'],
                'processed_at' => now(),
            ]);
        }

        $this->refreshBatchSummary($batch->id);
    }

    /**
     * Retries only failed, retryable items inside a batch (up to 3 total attempts).
     */
    public function retryFailedItems(int $batchId, User $actor): OrderBulkBatch
    {
        $batch = OrderBulkBatch::query()->findOrFail($batchId);

        $retryableIds = OrderBulkBatchItem::query()
            ->where('batch_id', $batch->id)
            ->where('execution_status', 'failed')
            ->where('retryable', true)
            ->where('attempts', '<', 3)
            ->pluck('id')
            ->map(fn ($id) => (int) $id)
            ->all();

        if (empty($retryableIds)) {
            throw ValidationException::withMessages([
                'batch' => ['Không có đơn hàng lỗi tạm thời nào đủ điều kiện thử lại.'],
            ]);
        }

        OrderBulkBatchItem::query()
            ->whereIn('id', $retryableIds)
            ->update(['execution_status' => 'pending', 'processed_at' => null]);

        $batch->update(['status' => 'processing', 'finished_at' => null]);

        foreach (array_chunk($retryableIds, 10) as $chunkIds) {
            $this->processBatchItemChunk($batch->id, $chunkIds);
        }

        return $batch->fresh('items');
    }

    /**
     * Streams UTF-8 CSV export directly from DB chunking without loading all orders into memory.
     */
    public function exportCsv(array $payload, User $actor): StreamedResponse
    {
        $selectionMode = ($payload['selection_mode'] ?? 'ids') === 'filtered' ? 'filtered' : 'ids';
        $filters = is_array($payload['filters'] ?? null) ? $payload['filters'] : [];
        $orderIds = $payload['order_ids'] ?? [];

        $query = Order::query()
            ->with(['user:id,name,phone', 'shipper:id,name'])
            ->orderBy('id');

        if ($selectionMode === 'filtered') {
            $this->filterBuilder->apply($query, $filters);
        } else {
            $cleanIds = array_values(array_unique(array_filter(array_map('intval', $orderIds), fn ($id) => $id > 0)));
            if (empty($cleanIds)) {
                throw ValidationException::withMessages([
                    'order_ids' => ['Vui lòng chọn ít nhất 1 đơn hàng để xuất dữ liệu.'],
                ]);
            }
            $query->whereIn('id', $cleanIds);
        }

        $totalExported = (clone $query)->count();
        $this->transitionService->recordOperationAudit(
            actorType: 'admin',
            actorId: $actor->id,
            order: null,
            action: 'bulk_export_csv',
            fromStatus: null,
            toStatus: null,
            status: 'success',
            reasonCode: null,
            message: "Xuất CSV {$totalExported} đơn hàng ({$selectionMode}).",
            metadata: ['selection_mode' => $selectionMode, 'count' => $totalExported],
        );

        $filename = 'MobieX_Orders_'.now()->format('Ymd_His').'.csv';

        return response()->streamDownload(function () use ($query): void {
            $out = fopen('php://output', 'w');
            // UTF-8 BOM for clean Vietnamese Excel display
            fwrite($out, "\xEF\xBB\xBF");
            fputcsv($out, [
                'Mã đơn hàng',
                'Người nhận',
                'SĐT nhận',
                'Địa chỉ giao',
                'Shipper',
                'Phương thức TT',
                'Trạng thái TT',
                'Trạng thái đơn',
                'Tổng tiền (VND)',
                'Ngày tạo',
            ]);

            // Least-privilege export: NO payment secrets, gateway signatures, tokens, or buyer emails
            $query->chunkById(250, function ($orders) use ($out): void {
                foreach ($orders as $order) {
                    $address = implode(', ', array_filter([
                        $order->shipping_address_line,
                        $order->shipping_ward_name,
                        $order->shipping_province_name,
                    ]));
                    fputcsv($out, [
                        $order->order_code ?: '#'.$order->id,
                        $order->recipient_name ?: $order->shipping_name ?: ($order->user?->name ?? 'Khách lẻ'),
                        $order->recipient_phone ?: $order->shipping_phone ?: ($order->user?->phone ?? ''),
                        $address,
                        $order->shipper?->name ?? 'Chưa phân công',
                        strtoupper((string) $order->payment_method),
                        $order->payment_status,
                        $order->status,
                        number_format((float) $order->total_amount, 0, '.', ''),
                        optional($order->created_at)->format('Y-m-d H:i:s'),
                    ]);
                }
            });

            fclose($out);
        }, $filename, [
            'Content-Type' => 'text/csv; charset=UTF-8',
        ]);
    }

    protected function executeSingleBatchItem(
        OrderBulkBatch $batch,
        OrderBulkBatchItem $item,
        ?User $shipperUser,
        ?string $note,
        ?string $expectedFrom
    ): array {
        if ($batch->action === 'assign_shipper') {
            if (! $shipperUser) {
                return [
                    'execution_status' => 'failed',
                    'from_status' => $item->from_status,
                    'to_status' => null,
                    'reason_code' => 'INVALID_SHIPPER',
                    'message' => 'Nhân viên giao hàng không tồn tại.',
                    'retryable' => false,
                ];
            }

            $res = $this->transitionService->executeShipperAssignment(
                orderId: (int) $item->order_id,
                shipper: $shipperUser,
                actorId: $batch->user_id,
                actorType: 'admin',
                note: $note ?: 'Phân công hàng loạt qua lô '.$batch->batch_code,
                context: ['batch_id' => $batch->id, 'audit_action' => 'bulk_assign_shipper'],
            );

            $status = $res['ok'] ? 'success' : ($res['bucket'] === 'failed' ? 'failed' : 'skipped');

            return [
                'execution_status' => $status,
                'from_status' => $res['order']?->status ?? $item->from_status,
                'to_status' => $res['order']?->status ?? $item->from_status,
                'reason_code' => $res['code'],
                'message' => $res['message'],
                'retryable' => $res['retryable'] ?? false,
            ];
        }

        $targetStatus = $batch->target_status;
        if (! $targetStatus) {
            return [
                'execution_status' => 'failed',
                'from_status' => $item->from_status,
                'to_status' => null,
                'reason_code' => 'MISSING_TARGET_STATUS',
                'message' => 'Thiếu trạng thái đích.',
                'retryable' => false,
            ];
        }

        $res = $this->transitionService->executeTransition(
            orderId: (int) $item->order_id,
            targetStatus: $targetStatus,
            actorId: $batch->user_id,
            actorType: 'admin',
            note: $note ?: "Xử lý hàng loạt ({$batch->batch_code})",
            context: [
                'batch_id' => $batch->id,
                'audit_action' => "bulk_{$batch->action}",
                'expected_status' => $expectedFrom,
            ],
        );

        $status = $res['ok']
            ? 'success'
            : ($res['bucket'] === 'failed' ? 'failed' : 'skipped');

        return [
            'execution_status' => $status,
            'from_status' => $res['from_status'] ?? $item->from_status,
            'to_status' => $res['to_status'],
            'reason_code' => $res['code'],
            'message' => $res['message'],
            'retryable' => $res['retryable'] ?? false,
        ];
    }

    protected function refreshBatchSummary(int $batchId): void
    {
        $batch = OrderBulkBatch::query()->find($batchId);
        if (! $batch) {
            return;
        }

        $counts = OrderBulkBatchItem::query()
            ->where('batch_id', $batchId)
            ->selectRaw('execution_status, COUNT(*) as total')
            ->groupBy('execution_status')
            ->pluck('total', 'execution_status');

        $success = (int) ($counts['success'] ?? 0);
        $skipped = (int) ($counts['skipped'] ?? 0);
        $failed = (int) ($counts['failed'] ?? 0);
        $pending = (int) ($counts['pending'] ?? 0);
        $processed = $success + $skipped + $failed;

        $status = $batch->status;
        $finishedAt = $batch->finished_at;
        $durationMs = $batch->duration_ms;

        if ($pending === 0) {
            if ($failed > 0 && $success === 0 && $skipped === 0) {
                $status = 'failed';
            } elseif ($failed > 0) {
                $status = 'partial_failed';
            } else {
                $status = 'completed';
            }
            $finishedAt = $finishedAt ?? now();
            if ($batch->started_at && $durationMs === null) {
                $durationMs = max(1, (int) $batch->started_at->diffInMilliseconds($finishedAt));
            }
        }

        $batch->update([
            'status' => $status,
            'processed_count' => $processed,
            'success_count' => $success,
            'skipped_count' => $skipped,
            'failed_count' => $failed,
            'finished_at' => $finishedAt,
            'duration_ms' => $durationMs,
        ]);
    }

    protected function validateOrderForAction(
        Order $order,
        string $action,
        ?string $targetStatus,
        ?User $shipperUser,
        ?string $expectedStatus
    ): array {
        if ($expectedStatus !== null && $order->status !== $expectedStatus) {
            return [
                'bucket' => 'conflict',
                'code' => 'STATUS_CONFLICT',
                'message' => "Xung đột trạng thái: đơn đang ở {$order->status}, kỳ vọng {$expectedStatus}.",
            ];
        }

        if ($action === 'assign_shipper') {
            if (in_array($order->status, ['cancelled', 'delivered'], true)) {
                return [
                    'bucket' => 'ineligible',
                    'code' => 'ORDER_STATUS_CONFLICT',
                    'message' => "Không thể phân công shipper cho đơn ở trạng thái {$order->status}.",
                ];
            }
            if ($shipperUser && (int) $order->shipper_id === (int) $shipperUser->id) {
                return [
                    'bucket' => 'already_processed',
                    'code' => 'SHIPPER_ALREADY_ASSIGNED',
                    'message' => "Đơn đã được phân công cho {$shipperUser->name}.",
                ];
            }

            return [
                'bucket' => 'eligible',
                'code' => null,
                'message' => 'Đủ điều kiện phân công shipper.',
            ];
        }

        $res = $this->transitionService->validateTransition($order, (string) $targetStatus, [
            'expected_status' => $expectedStatus,
        ]);

        return [
            'bucket' => $res['bucket'],
            'code' => $res['code'],
            'message' => $res['message'],
        ];
    }

    protected function assertActionParametersValid(string $action, array $parameters): void
    {
        if ($action === 'update_status') {
            $target = $parameters['target_status'] ?? null;
            $allowed = ['confirmed', 'processing', 'shipping', 'received', 'delivered', 'cancelled'];
            if (! is_string($target) || ! in_array(strtolower($target), $allowed, true)) {
                throw ValidationException::withMessages([
                    'parameters.target_status' => ['Trạng thái đích không hợp lệ.'],
                ]);
            }
        }

        if ($action === 'assign_shipper') {
            $shipperId = (int) ($parameters['shipper_id'] ?? 0);
            $shipper = $shipperId > 0 ? User::query()->find($shipperId) : null;
            if (! $shipper || ! $shipper->is_active || (! $shipper->hasRole('shipper') && ! $shipper->hasPermission('shipper.orders'))) {
                throw ValidationException::withMessages([
                    'parameters.shipper_id' => ['Nhân viên giao hàng không hợp lệ hoặc đã ngừng hoạt động.'],
                ]);
            }
        }
    }

    /**
     * @return list<int>
     */
    protected function resolveTargetOrderIds(string $selectionMode, array $orderIds, array $filters): array
    {
        if ($selectionMode === 'filtered') {
            return $this->filterBuilder->resolveMatchingIds($filters, self::MAX_SELECTION_LIMIT);
        }

        return array_values(array_unique(array_filter(
            array_map('intval', $orderIds),
            fn ($id) => $id > 0
        )));
    }

    protected function describeAction(string $action, ?string $targetStatus, ?User $shipper): string
    {
        return match ($action) {
            'confirm' => 'Xác nhận đơn hàng (Chờ xác nhận → Đã xác nhận)',
            'prepare' => 'Chuyển sang chuẩn bị hàng (Đã xác nhận → Đang chuẩn bị)',
            'cancel' => 'Hủy đơn hàng & hoàn trả tồn kho / coupon / thanh toán',
            'assign_shipper' => 'Phân công nhân viên giao hàng: '.($shipper?->name ?? 'N/A'),
            'update_status' => "Chuyển trạng thái đơn hàng sang: {$targetStatus}",
            default => $action,
        };
    }
}
