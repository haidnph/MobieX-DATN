<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Models\Order;
use App\Models\OrderAutomationExecution;
use App\Models\OrderAutomationRule;
use App\Models\OrderBulkBatch;
use App\Models\OrderOperationAudit;
use App\Services\OrderOperations\AutomationEngine;
use App\Services\OrderOperations\OrderTransitionService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

class AdminOrderAutomationController extends Controller
{
    public function __construct(
        protected AutomationEngine $automationEngine,
        protected OrderTransitionService $transitionService,
    ) {
    }

    public function dashboard(): JsonResponse
    {
        $this->automationEngine->ensureDefaultRules();

        $totalRules = OrderAutomationRule::query()->count();
        $activeRules = OrderAutomationRule::query()->where('is_active', true)->count();

        $autoSuccessCount = OrderAutomationExecution::query()
            ->where('execution_mode', 'auto')
            ->where('status', 'success')
            ->count();

        $autoFailedCount = OrderAutomationExecution::query()
            ->where('execution_mode', 'auto')
            ->where('status', 'failed')
            ->count();

        $pendingOrdersCount = Order::query()->where('status', 'pending')->count();
        $attentionOrdersCount = Order::query()
            ->whereNotNull('attention_flag')
            ->whereNotIn('status', ['delivered', 'cancelled'])
            ->count();

        $attentionOrders = Order::query()
            ->whereNotNull('attention_flag')
            ->whereNotIn('status', ['delivered', 'cancelled'])
            ->with(['user:id,name,phone', 'shipper:id,name'])
            ->latest('attention_flagged_at')
            ->limit(15)
            ->get([
                'id',
                'order_code',
                'user_id',
                'shipper_id',
                'shipping_name',
                'shipping_phone',
                'total_amount',
                'payment_method',
                'payment_status',
                'status',
                'attention_flag',
                'attention_flagged_at',
                'created_at',
            ]);

        $recentExecutions = OrderAutomationExecution::query()
            ->with('rule:id,name,code')
            ->latest('id')
            ->limit(12)
            ->get();

        $recentBatches = OrderBulkBatch::query()
            ->with('user:id,name')
            ->latest('id')
            ->limit(8)
            ->get();

        return response()->json([
            'data' => [
                'kpis' => [
                    'total_rules' => $totalRules,
                    'active_rules' => $activeRules,
                    'auto_success_count' => $autoSuccessCount,
                    'auto_failed_count' => $autoFailedCount,
                    'pending_orders_count' => $pendingOrdersCount,
                    'attention_orders_count' => $attentionOrdersCount,
                ],
                'attention_orders' => $attentionOrders,
                'recent_executions' => $recentExecutions,
                'recent_batches' => $recentBatches,
            ],
        ]);
    }

    public function rules(): JsonResponse
    {
        $this->automationEngine->ensureDefaultRules();

        $rules = OrderAutomationRule::query()
            ->with(['updatedBy:id,name', 'createdBy:id,name'])
            ->orderBy('priority')
            ->orderBy('id')
            ->get();

        return response()->json([
            'data' => $rules,
        ]);
    }

    public function updateRule(Request $request, int $id): JsonResponse
    {
        $rule = OrderAutomationRule::query()->findOrFail($id);

        $validated = $request->validate([
            'name' => ['sometimes', 'string', 'min:3', 'max:150'],
            'description' => ['sometimes', 'nullable', 'string', 'max:1000'],
            'priority' => ['sometimes', 'integer', 'min:1', 'max:1000'],
            'is_active' => ['sometimes', 'boolean'],
            'confirm_high_impact' => ['sometimes', 'boolean'],
            'conditions' => ['sometimes', 'array'],
            'conditions.stale_hours' => ['sometimes', 'nullable', 'numeric', 'min:0.1', 'max:720'],
            'conditions.min_total' => ['sometimes', 'nullable', 'numeric', 'min:0'],
            'conditions.max_total' => ['sometimes', 'nullable', 'numeric', 'min:0'],
            'action_config' => ['sometimes', 'array'],
            'action_config.note' => ['sometimes', 'nullable', 'string', 'max:255'],
            'action_config.message' => ['sometimes', 'nullable', 'string', 'max:255'],
        ]);

        if (
            isset($validated['is_active'])
            && $validated['is_active'] === true
            && ! $rule->is_active
            && ($rule->is_high_impact || $rule->require_confirmation)
            && empty($validated['confirm_high_impact'])
        ) {
            return response()->json([
                'message' => 'Quy tắc có tác động nghiệp vụ lớn yêu cầu xác nhận rõ trước khi kích hoạt.',
                'code' => 'HIGH_IMPACT_CONFIRMATION_REQUIRED',
            ], 422);
        }

        $nextConditions = array_merge($rule->conditions ?? [], $validated['conditions'] ?? []);
        $nextActionConfig = array_merge($rule->action_config ?? [], $validated['action_config'] ?? []);

        $rule->update([
            'name' => $validated['name'] ?? $rule->name,
            'description' => array_key_exists('description', $validated) ? $validated['description'] : $rule->description,
            'priority' => $validated['priority'] ?? $rule->priority,
            'is_active' => $validated['is_active'] ?? $rule->is_active,
            'conditions' => $nextConditions,
            'action_config' => $nextActionConfig,
            'updated_by' => $request->user()?->id,
        ]);

        $this->transitionService->recordOperationAudit(
            actorType: 'admin',
            actorId: $request->user()?->id,
            order: null,
            action: 'automation_rule_updated',
            fromStatus: null,
            toStatus: null,
            status: 'success',
            reasonCode: null,
            message: "Cập nhật quy tắc tự động: {$rule->name} (active=".(int) $rule->is_active.')',
            ruleId: $rule->id,
        );

        return response()->json([
            'message' => 'Cập nhật quy tắc tự động hóa thành công.',
            'data' => $rule->fresh(['updatedBy:id,name']),
        ]);
    }

    public function toggleRule(Request $request, int $id): JsonResponse
    {
        $rule = OrderAutomationRule::query()->findOrFail($id);
        $nextActive = ! $rule->is_active;

        if ($nextActive && ($rule->is_high_impact || $rule->require_confirmation) && ! $request->boolean('confirm_high_impact')) {
            return response()->json([
                'message' => 'Quy tắc có tác động lớn cần xác nhận trước khi bật.',
                'code' => 'HIGH_IMPACT_CONFIRMATION_REQUIRED',
            ], 422);
        }

        $rule->update([
            'is_active' => $nextActive,
            'updated_by' => $request->user()?->id,
        ]);

        $this->transitionService->recordOperationAudit(
            actorType: 'admin',
            actorId: $request->user()?->id,
            order: null,
            action: $nextActive ? 'automation_rule_enabled' : 'automation_rule_disabled',
            fromStatus: null,
            toStatus: null,
            status: 'success',
            reasonCode: null,
            message: ($nextActive ? 'Bật' : 'Tắt')." quy tắc: {$rule->name}",
            ruleId: $rule->id,
        );

        return response()->json([
            'message' => $nextActive ? 'Đã kích hoạt quy tắc tự động.' : 'Đã tạm dừng quy tắc tự động.',
            'data' => $rule->fresh(['updatedBy:id,name']),
        ]);
    }

    public function dryRun(Request $request, int $id): JsonResponse
    {
        $rule = OrderAutomationRule::query()->findOrFail($id);
        $limit = (int) $request->input('limit', 25);

        $result = $this->automationEngine->dryRunRule($rule, $limit, $request->user()?->id);

        return response()->json([
            'message' => 'Chạy thử quy tắc (Dry Run) hoàn tất. Không có dữ liệu đơn hàng nào bị thay đổi.',
            'data' => $result,
        ]);
    }

    public function scanStale(Request $request): JsonResponse
    {
        $result = $this->automationEngine->scanStalePendingOrders($request->user()?->id);
        $delivery = $this->automationEngine->runScheduledDeliveryLifecycle($request->user()?->id);

        return response()->json([
            'message' => "Đã quét {$result['scanned']} đơn chờ quá hạn (gắn cờ {$result['flagged']} đơn), gửi thông báo {$delivery['notified']} đơn & tự động hoàn tất {$delivery['auto_completed']} đơn.",
            'data' => array_merge($result, ['delivery_lifecycle' => $delivery]),
        ]);
    }

    public function executions(Request $request): JsonResponse
    {
        $query = OrderAutomationExecution::query()
            ->with(['rule:id,name,code', 'executedBy:id,name'])
            ->latest('id');

        if ($request->filled('rule_id')) {
            $query->where('rule_id', (int) $request->query('rule_id'));
        }
        if ($request->filled('status')) {
            $query->where('status', (string) $request->query('status'));
        }
        if ($request->filled('execution_mode')) {
            $query->where('execution_mode', (string) $request->query('execution_mode'));
        }

        $perPage = min(max((int) $request->query('per_page', 20), 1), 100);

        return response()->json($query->paginate($perPage));
    }

    public function audits(Request $request): JsonResponse
    {
        $query = OrderOperationAudit::query()
            ->with(['actor:id,name,email', 'rule:id,name,code', 'batch:id,batch_code,action'])
            ->latest('id');

        if ($request->filled('actor_type') && in_array($request->query('actor_type'), ['admin', 'automation', 'system'], true)) {
            $query->where('actor_type', $request->query('actor_type'));
        }
        if ($request->filled('status')) {
            $query->where('status', (string) $request->query('status'));
        }
        if ($request->filled('order_id')) {
            $query->where('order_id', (int) $request->query('order_id'));
        }

        $perPage = min(max((int) $request->query('per_page', 20), 1), 100);

        return response()->json($query->paginate($perPage));
    }
}
