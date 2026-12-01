<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Models\OrderBulkBatch;
use App\Services\OrderOperations\BulkOrderEngine;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;
use Symfony\Component\HttpFoundation\StreamedResponse;

class AdminOrderBulkController extends Controller
{
    public function __construct(
        protected BulkOrderEngine $bulkEngine,
    ) {
    }

    public function preview(Request $request): JsonResponse
    {
        $validated = $this->validateBulkPayload($request);
        $preview = $this->bulkEngine->preview($validated, $request->user());

        return response()->json([
            'data' => $preview,
        ]);
    }

    public function execute(Request $request): JsonResponse
    {
        $validated = $this->validateBulkPayload($request, requireIdempotencyOptional: true);
        $result = $this->bulkEngine->execute($validated, $request->user());

        $batch = $result['batch'];
        $statusCode = $batch->status === 'queued' ? 202 : 200;

        return response()->json([
            'message' => $result['idempotent_replay']
                ? 'Yêu cầu đã được xử lý trước đó (idempotent replay).'
                : ($batch->status === 'queued'
                    ? 'Đã đưa lô xử lý hàng loạt vào hàng đợi.'
                    : 'Hoàn tất xử lý đơn hàng hàng loạt.'),
            'idempotent_replay' => $result['idempotent_replay'],
            'data' => $batch,
        ], $statusCode);
    }

    public function batches(Request $request): JsonResponse
    {
        $perPage = min(max((int) $request->query('per_page', 15), 1), 50);
        $batches = OrderBulkBatch::query()
            ->with('user:id,name,email')
            ->latest('id')
            ->paginate($perPage);

        return response()->json($batches);
    }

    public function showBatch(int $id): JsonResponse
    {
        $batch = OrderBulkBatch::query()
            ->with(['user:id,name,email', 'items'])
            ->findOrFail($id);

        return response()->json([
            'data' => $batch,
        ]);
    }

    public function retryBatch(Request $request, int $id): JsonResponse
    {
        $batch = $this->bulkEngine->retryFailedItems($id, $request->user());

        return response()->json([
            'message' => 'Đã thử lại các đơn hàng gặp lỗi tạm thời.',
            'data' => $batch,
        ]);
    }

    public function export(Request $request): StreamedResponse
    {
        $validated = $request->validate([
            'selection_mode' => ['nullable', Rule::in(['ids', 'filtered'])],
            'order_ids' => ['nullable', 'array', 'max:5000'],
            'order_ids.*' => ['integer', 'min:1'],
            'filters' => ['nullable', 'array'],
        ]);

        return $this->bulkEngine->exportCsv($validated, $request->user());
    }

    protected function validateBulkPayload(Request $request, bool $requireIdempotencyOptional = false): array
    {
        $rules = [
            'action' => ['required', 'string', Rule::in(['confirm', 'prepare', 'update_status', 'assign_shipper', 'cancel'])],
            'selection_mode' => ['nullable', 'string', Rule::in(['ids', 'filtered'])],
            'order_ids' => ['required_unless:selection_mode,filtered', 'array', 'min:1', 'max:5000'],
            'order_ids.*' => ['integer', 'min:1'],
            'filters' => ['nullable', 'array'],
            'filters.exclude_ids' => ['nullable', 'array'],
            'filters.exclude_ids.*' => ['integer', 'min:1'],
            'parameters' => ['nullable', 'array'],
            'expected_statuses' => ['nullable', 'array'],
            'async' => ['nullable', 'boolean'],
        ];

        if ($requireIdempotencyOptional) {
            $rules['idempotency_key'] = ['nullable', 'string', 'max:120'];
        }

        return $request->validate($rules);
    }
}
