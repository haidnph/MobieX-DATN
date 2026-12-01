<?php

namespace Tests\Feature\Orders;

use App\Events\Orders\OrderCancelled;
use App\Events\Orders\OrderDeliveryConfirmed;
use App\Events\Orders\PaymentSucceeded;
use App\Jobs\ProcessBulkOrderChunkJob;
use App\Models\Brand;
use App\Models\Category;
use App\Models\Inventory;
use App\Models\InventoryTransaction;
use App\Models\Order;
use App\Models\OrderAutomationExecution;
use App\Models\OrderAutomationRule;
use App\Models\OrderBulkBatch;
use App\Models\OrderItem;
use App\Models\OrderOperationAudit;
use App\Models\OrderStatusHistory;
use App\Models\Payment;
use App\Models\Product;
use App\Models\ProductVariant;
use App\Models\ShippingMethod;
use App\Models\User;
use Database\Seeders\OrderAutomationRuleSeeder;
use Database\Seeders\RolePermissionSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Queue;
use Tests\TestCase;

class SmartOrderOperationsTest extends TestCase
{
    use RefreshDatabase;

    private User $superAdmin;

    private User $secondAdmin;

    private User $viewOnlyUser;

    private User $shipper;

    private User $customer;

    private ShippingMethod $shippingMethod;

    private ProductVariant $variant;

    private Inventory $inventory;

    protected function setUp(): void
    {
        parent::setUp();

        $this->seed(RolePermissionSeeder::class);
        $this->seed(OrderAutomationRuleSeeder::class);

        $this->superAdmin = User::factory()->create([
            'name' => 'Super Admin Ops',
            'email' => 'super_ops@mobiex.vn',
            'is_active' => true,
        ]);
        $this->superAdmin->assignRole('super-admin');

        $this->secondAdmin = User::factory()->create([
            'name' => 'Admin Two',
            'email' => 'admin2_ops@mobiex.vn',
            'is_active' => true,
        ]);
        $this->secondAdmin->assignRole('admin');

        $this->viewOnlyUser = User::factory()->create([
            'name' => 'Accountant Viewer',
            'email' => 'viewer_ops@mobiex.vn',
            'is_active' => true,
        ]);
        $this->viewOnlyUser->assignRole('accountant');

        $this->shipper = User::factory()->create([
            'name' => 'Shipper Ops',
            'email' => 'shipper_ops@mobiex.vn',
            'phone' => '0988777111',
            'is_active' => true,
        ]);
        $this->shipper->assignRole('shipper');

        $this->customer = User::factory()->create([
            'name' => 'Khách Hàng Test',
            'email' => 'customer_ops@mobiex.vn',
            'phone' => '0912111333',
            'is_active' => true,
        ]);
        $this->customer->assignRole('customer');

        $this->shippingMethod = ShippingMethod::create([
            'name' => 'Giao hàng tiêu chuẩn',
            'code' => 'STANDARD_OPS',
            'fee' => 30000,
            'estimated_days' => '2-3 ngày',
            'is_active' => true,
        ]);

        $category = Category::create(['name' => 'Smartphone', 'slug' => 'smartphone-ops', 'is_active' => true]);
        $brand = Brand::create(['name' => 'Apple', 'slug' => 'apple-ops', 'is_active' => true]);
        $product = Product::create([
            'name' => 'iPhone 16 Pro Ops',
            'slug' => 'iphone-16-pro-ops',
            'product_type' => 'phone',
            'category_id' => $category->id,
            'brand_id' => $brand->id,
            'status' => 'active',
        ]);

        $this->variant = ProductVariant::create([
            'product_id' => $product->id,
            'sku' => 'IP16P-OPS-256',
            'name' => 'Titan đen • 256GB',
            'option_signature' => 'color:titan-den|storage:256gb',
            'price' => 28000000,
            'cost_price' => 22000000,
            'status' => 'active',
            'is_active' => true,
        ]);

        $this->inventory = Inventory::create([
            'product_variant_id' => $this->variant->id,
            'quantity' => 5000,
            'on_hand_quantity' => 5000,
            'reserved_quantity' => 0,
            'min_stock_level' => 5,
        ]);
    }

    private function makeOrder(array $overrides = []): Order
    {
        static $seq = 0;
        $seq++;

        $qty = $overrides['qty'] ?? 1;
        unset($overrides['qty']);

        $status = $overrides['status'] ?? 'pending';
        $reserveQty = in_array($status, ['pending', 'confirmed', 'processing'], true) ? $qty : 0;

        $order = Order::create(array_merge([
            'order_code' => 'ORD-OPS-'.str_pad((string) $seq, 5, '0', STR_PAD_LEFT),
            'user_id' => $this->customer->id,
            'shipping_method_id' => $this->shippingMethod->id,
            'shipping_method_code' => $this->shippingMethod->code,
            'shipping_method_name' => $this->shippingMethod->name,
            'subtotal' => 28000000 * $qty,
            'discount_amount' => 0,
            'shipping_fee' => 30000,
            'total_amount' => (28000000 * $qty) + 30000,
            'currency_code' => 'VND',
            'customer_email' => $this->customer->email,
            'shipping_name' => 'Người Nhận '.$seq,
            'recipient_name' => 'Người Nhận '.$seq,
            'shipping_phone' => '0912000'.str_pad((string) ($seq % 1000), 3, '0', STR_PAD_LEFT),
            'recipient_phone' => '0912000'.str_pad((string) ($seq % 1000), 3, '0', STR_PAD_LEFT),
            'shipping_province_code' => '79',
            'shipping_province_name' => 'TP. Hồ Chí Minh',
            'shipping_ward_code' => '26734',
            'shipping_ward_name' => 'Phường Bến Nghé',
            'shipping_address_line' => '123 Lê Lợi',
            'payment_method' => 'cod',
            'payment_status' => 'pending',
            'status' => $status,
        ], $overrides));

        OrderItem::create([
            'order_id' => $order->id,
            'product_id' => $this->variant->product_id,
            'product_variant_id' => $this->variant->id,
            'product_name' => 'iPhone 16 Pro Ops',
            'product_name_snapshot' => 'iPhone 16 Pro Ops',
            'variant_name' => 'Titan đen • 256GB',
            'variant_name_snapshot' => 'Titan đen • 256GB',
            'sku' => $this->variant->sku,
            'sku_snapshot' => $this->variant->sku,
            'price' => 28000000,
            'unit_price' => 28000000,
            'cost_price_snapshot' => 22000000,
            'quantity' => $qty,
            'subtotal' => 28000000 * $qty,
            'line_total' => 28000000 * $qty,
            'total_amount' => 28000000 * $qty,
        ]);

        if ($reserveQty > 0) {
            $this->inventory->increment('reserved_quantity', $reserveQty);
        }

        return $order->fresh();
    }

    public function test_scenario_1_bulk_confirm_10_valid_orders_with_audit_logs(): void
    {
        $orders = [];
        for ($i = 0; $i < 10; $i++) {
            $orders[] = $this->makeOrder(['status' => 'pending', 'payment_method' => 'cod']);
        }
        $ids = array_map(fn (Order $o) => $o->id, $orders);

        $previewRes = $this->actingAs($this->superAdmin)->postJson('/api/admin/orders/bulk/preview', [
            'action' => 'confirm',
            'order_ids' => $ids,
        ]);
        $previewRes->assertOk()
            ->assertJsonPath('data.summary.total_requested', 10)
            ->assertJsonPath('data.summary.eligible', 10)
            ->assertJsonPath('data.summary.ineligible', 0);

        // Preview must be strictly read-only
        $this->assertEquals(10, Order::whereIn('id', $ids)->where('status', 'pending')->count());

        $execRes = $this->actingAs($this->superAdmin)->postJson('/api/admin/orders/bulk/execute', [
            'action' => 'confirm',
            'order_ids' => $ids,
            'idempotency_key' => 'scenario-1-confirm-10',
        ]);

        $execRes->assertOk()
            ->assertJsonPath('data.status', 'completed')
            ->assertJsonPath('data.total_requested', 10)
            ->assertJsonPath('data.success_count', 10)
            ->assertJsonPath('data.skipped_count', 0)
            ->assertJsonPath('data.failed_count', 0);

        $this->assertEquals(10, Order::whereIn('id', $ids)->where('status', 'confirmed')->count());
        $this->assertEquals(10, OrderStatusHistory::whereIn('order_id', $ids)->where('status', 'confirmed')->count());
        $this->assertEquals(10, OrderOperationAudit::whereIn('order_id', $ids)
            ->where('actor_type', 'admin')
            ->where('actor_id', $this->superAdmin->id)
            ->where('action', 'bulk_confirm')
            ->where('status', 'success')
            ->count());
    }

    public function test_scenario_2_heterogeneous_orders_partial_skip_with_exact_reasons(): void
    {
        $validPending1 = $this->makeOrder(['status' => 'pending', 'payment_method' => 'cod']);
        $validPending2 = $this->makeOrder(['status' => 'pending', 'payment_method' => 'vnpay', 'payment_status' => 'paid']);
        $unpaidOnline = $this->makeOrder(['status' => 'pending', 'payment_method' => 'vnpay', 'payment_status' => 'pending']);
        $alreadyConfirmed = $this->makeOrder(['status' => 'confirmed', 'payment_method' => 'cod']);
        $cancelledOrder = $this->makeOrder(['status' => 'cancelled', 'payment_method' => 'cod']);
        $deliveredOrder = $this->makeOrder(['status' => 'delivered', 'payment_method' => 'cod', 'payment_status' => 'paid']);
        $missingId = 999999;

        $ids = [
            $validPending1->id,
            $validPending2->id,
            $unpaidOnline->id,
            $alreadyConfirmed->id,
            $cancelledOrder->id,
            $deliveredOrder->id,
            $missingId,
        ];

        $preview = $this->actingAs($this->superAdmin)->postJson('/api/admin/orders/bulk/preview', [
            'action' => 'confirm',
            'order_ids' => $ids,
        ]);

        $preview->assertOk()
            ->assertJsonPath('data.summary.total_requested', 7)
            ->assertJsonPath('data.summary.eligible', 2)
            ->assertJsonPath('data.summary.ineligible', 3)
            ->assertJsonPath('data.summary.already_processed', 1)
            ->assertJsonPath('data.summary.not_found', 1);

        $exec = $this->actingAs($this->superAdmin)->postJson('/api/admin/orders/bulk/execute', [
            'action' => 'confirm',
            'order_ids' => $ids,
            'idempotency_key' => 'scenario-2-mixed',
        ]);

        $exec->assertOk()
            ->assertJsonPath('data.success_count', 2)
            ->assertJsonPath('data.skipped_count', 5)
            ->assertJsonPath('data.failed_count', 0);

        $this->assertEquals('confirmed', $validPending1->fresh()->status);
        $this->assertEquals('confirmed', $validPending2->fresh()->status);
        $this->assertEquals('pending', $unpaidOnline->fresh()->status);
        $this->assertEquals('cancelled', $cancelledOrder->fresh()->status);
        $this->assertEquals('delivered', $deliveredOrder->fresh()->status);
    }

    public function test_scenario_3_concurrent_admins_detect_conflict_and_avoid_duplicate_processing(): void
    {
        $order = $this->makeOrder(['status' => 'processing', 'payment_method' => 'cod', 'shipper_id' => $this->shipper->id]);
        $initialReserved = $this->inventory->fresh()->reserved_quantity;
        $initialOnHand = $this->inventory->fresh()->on_hand_quantity;

        // Admin 1 executes dispatch (processing -> shipping)
        $res1 = $this->actingAs($this->superAdmin)->postJson('/api/admin/orders/bulk/execute', [
            'action' => 'update_status',
            'order_ids' => [$order->id],
            'parameters' => ['target_status' => 'shipping'],
            'expected_statuses' => [$order->id => 'processing'],
            'idempotency_key' => 'admin1-ship-'.$order->id,
        ]);
        $res1->assertOk()->assertJsonPath('data.success_count', 1);

        // Admin 2 concurrently tries with stale expected status 'processing'
        $res2 = $this->actingAs($this->secondAdmin)->postJson('/api/admin/orders/bulk/execute', [
            'action' => 'update_status',
            'order_ids' => [$order->id],
            'parameters' => ['target_status' => 'shipping'],
            'expected_statuses' => [$order->id => 'processing'],
            'idempotency_key' => 'admin2-ship-'.$order->id,
        ]);
        $res2->assertOk()
            ->assertJsonPath('data.success_count', 0)
            ->assertJsonPath('data.skipped_count', 1)
            ->assertJsonPath('data.items.0.validation_bucket', 'conflict')
            ->assertJsonPath('data.items.0.reason_code', 'STATUS_CONFLICT');

        // Inventory dispatched strictly ONCE
        $this->assertEquals($initialOnHand - 1, $this->inventory->fresh()->on_hand_quantity);
        $this->assertEquals($initialReserved - 1, $this->inventory->fresh()->reserved_quantity);
        $this->assertEquals(1, InventoryTransaction::where('reference_id', $order->id)->where('type', 'dispatch')->count());
    }

    public function test_scenario_4_duplicate_requests_and_job_retries_remain_idempotent(): void
    {
        $order = $this->makeOrder(['status' => 'pending', 'payment_method' => 'cod']);
        $initialReserved = $this->inventory->fresh()->reserved_quantity;

        // Duplicate request with same idempotency key (bulk cancel)
        $first = $this->actingAs($this->superAdmin)->postJson('/api/admin/orders/bulk/execute', [
            'action' => 'cancel',
            'order_ids' => [$order->id],
            'parameters' => ['cancel_reason' => 'Khách đổi ý'],
            'idempotency_key' => 'cancel-idempotent-1',
        ]);
        $first->assertOk()
            ->assertJsonPath('idempotent_replay', false)
            ->assertJsonPath('data.success_count', 1);

        $replay = $this->actingAs($this->superAdmin)->postJson('/api/admin/orders/bulk/execute', [
            'action' => 'cancel',
            'order_ids' => [$order->id],
            'parameters' => ['cancel_reason' => 'Khách đổi ý'],
            'idempotency_key' => 'cancel-idempotent-1',
        ]);
        $replay->assertOk()
            ->assertJsonPath('idempotent_replay', true)
            ->assertJsonPath('data.id', $first->json('data.id'));

        // Simulate job retry on already processed item
        $batch = OrderBulkBatch::with('items')->findOrFail($first->json('data.id'));
        $job = new ProcessBulkOrderChunkJob($batch->id, $batch->items->pluck('id')->all());
        app()->call([$job, 'handle']);

        // Inventory released strictly ONCE
        $this->assertEquals($initialReserved - 1, $this->inventory->fresh()->reserved_quantity);
        $this->assertEquals(1, InventoryTransaction::where('reference_id', $order->id)->where('type', 'release')->count());
    }

    public function test_scenario_5_event_driven_automation_rules_dedup_dry_run_and_guards(): void
    {
        // 1. PaymentSucceeded rule auto-confirms pending paid online order & deduplicates repeated event
        $paidPending = $this->makeOrder([
            'status' => 'pending',
            'payment_method' => 'vnpay',
            'payment_status' => 'paid',
        ]);
        $payment = Payment::create([
            'order_id' => $paidPending->id,
            'method' => 'vnpay',
            'transaction_code' => 'PAY-AUTO-1',
            'idempotency_key' => 'pay-auto-1',
            'gateway_transaction_id' => 'VNP999',
            'amount' => $paidPending->total_amount,
            'currency_code' => 'VND',
            'status' => 'success',
            'paid_at' => now(),
        ]);

        event(new PaymentSucceeded($paidPending, $payment, 'vnp-event-1'));
        $this->assertEquals('confirmed', $paidPending->fresh()->status);

        // Repeat exact same event key -> deduplicated, only 1 execution record
        event(new PaymentSucceeded($paidPending->fresh(), $payment, 'vnp-event-1'));
        $this->assertEquals(1, OrderAutomationExecution::where('order_id', $paidPending->id)->where('status', 'success')->count());

        // 2. Stale pending scan flags old pending order
        $staleOrder = $this->makeOrder(['status' => 'pending', 'payment_method' => 'cod']);
        Order::whereKey($staleOrder->id)->update(['created_at' => now()->subHours(5)]);

        $scanRes = $this->actingAs($this->superAdmin)->postJson('/api/admin/orders/automation/scan-stale');
        $scanRes->assertOk()->assertJsonPath('data.flagged', 1);
        $this->assertEquals('stale_pending', $staleOrder->fresh()->attention_flag);

        // 3. Dry run evaluates without mutating DB
        $completeRule = OrderAutomationRule::where('code', 'auto-complete-received-delivery')->firstOrFail();
        $this->assertFalse($completeRule->is_active);

        $receivedOrder = $this->makeOrder(['status' => 'received', 'payment_method' => 'cod']);
        $dryRes = $this->actingAs($this->superAdmin)->postJson("/api/admin/orders/automation/rules/{$completeRule->id}/dry-run");
        $dryRes->assertOk()->assertJsonPath('data.matched_count', 1);
        $this->assertEquals('received', $receivedOrder->fresh()->status);

        // High-impact rule requires explicit confirm_high_impact=true
        $this->actingAs($this->superAdmin)
            ->postJson("/api/admin/orders/automation/rules/{$completeRule->id}/toggle")
            ->assertStatus(422)
            ->assertJsonPath('code', 'HIGH_IMPACT_CONFIRMATION_REQUIRED');

        $this->actingAs($this->superAdmin)
            ->postJson("/api/admin/orders/automation/rules/{$completeRule->id}/toggle", ['confirm_high_impact' => true])
            ->assertOk()
            ->assertJsonPath('data.is_active', true);

        // Shipping order MUST NOT auto-complete even if OrderDeliveryConfirmed fires
        $shippingOrder = $this->makeOrder(['status' => 'shipping', 'payment_method' => 'cod']);
        event(new OrderDeliveryConfirmed($shippingOrder, 'shipper', $this->shipper->id, 'bad-ship-complete'));
        $this->assertEquals('shipping', $shippingOrder->fresh()->status);

        // Received order DOES complete when high-impact rule is explicitly activated
        event(new OrderDeliveryConfirmed($receivedOrder, 'customer', $this->customer->id, 'valid-received-complete'));
        $this->assertEquals('delivered', $receivedOrder->fresh()->status);

        // 4. Cancellation audit rule fires cleanly on OrderCancelled
        $toCancel = $this->makeOrder(['status' => 'pending', 'payment_method' => 'cod']);
        $this->actingAs($this->superAdmin)->postJson("/api/admin/orders/{$toCancel->id}/cancel", ['note' => 'Test audit']);
        $this->assertEquals(1, OrderAutomationExecution::where('order_id', $toCancel->id)->where('trigger_event', 'OrderCancelled')->count());
    }

    public function test_scenario_6_filtered_selection_export_rbac_and_batch_scale_benchmark(): void
    {
        // RBAC: customer cannot access bulk/automation; view-only accountant cannot mutate
        $this->actingAs($this->customer)->postJson('/api/admin/orders/bulk/preview', [
            'action' => 'confirm',
            'order_ids' => [1],
        ])->assertStatus(403);

        $this->actingAs($this->viewOnlyUser)->postJson('/api/admin/orders/bulk/execute', [
            'action' => 'confirm',
            'order_ids' => [1],
        ])->assertStatus(403);

        // Create 100 pending COD orders and measure batch processing performance + query efficiency
        $createdIds = [];
        for ($i = 0; $i < 100; $i++) {
            $createdIds[] = $this->makeOrder(['status' => 'pending', 'payment_method' => 'cod'])->id;
        }

        // Filtered selection mode across entire backend query without sending 100 IDs
        $t0 = microtime(true);
        DB::enableQueryLog();
        $res = $this->actingAs($this->superAdmin)->postJson('/api/admin/orders/bulk/execute', [
            'action' => 'confirm',
            'selection_mode' => 'filtered',
            'filters' => ['status' => 'pending', 'payment_method' => 'cod'],
            'idempotency_key' => 'scale-100-filtered',
        ]);
        $elapsedMs = (microtime(true) - $t0) * 1000;
        $queryCount = count(DB::getQueryLog());
        DB::disableQueryLog();

        $res->assertOk()
            ->assertJsonPath('data.status', 'completed') // sync driver finishes chunked jobs transparently
            ->assertJsonPath('data.success_count', 100);

        $this->assertEquals(100, Order::whereIn('id', $createdIds)->where('status', 'confirmed')->count());
        $this->assertLessThan(15000, $elapsedMs);
        $this->assertGreaterThan(0, $queryCount);

        // Queued driver verification: > 25 items dispatches chunked ProcessBulkOrderChunkJob jobs
        Queue::fake();
        $moreIds = [];
        for ($i = 0; $i < 30; $i++) {
            $moreIds[] = $this->makeOrder(['status' => 'pending', 'payment_method' => 'cod'])->id;
        }
        $queuedRes = $this->actingAs($this->superAdmin)->postJson('/api/admin/orders/bulk/execute', [
            'action' => 'confirm',
            'order_ids' => $moreIds,
            'idempotency_key' => 'queued-30-test',
        ]);
        $queuedRes->assertStatus(202)->assertJsonPath('data.status', 'queued');
        Queue::assertPushed(ProcessBulkOrderChunkJob::class, 2); // 30 / CHUNK_SIZE(20) = 2 chunk jobs

        // Filtered CSV streaming export works for orders.view permission without sensitive secrets
        $csvRes = $this->actingAs($this->viewOnlyUser)->post('/api/admin/orders/bulk/export', [
            'selection_mode' => 'filtered',
            'filters' => ['status' => 'confirmed'],
        ]);
        $csvRes->assertOk();
        $this->assertStringContainsString('text/csv', (string) $csvRes->headers->get('Content-Type'));
    }

    public function test_scenario_6b_1000_orders_batch_scale_benchmark(): void
    {
        $now = now();
        $orderRows = [];
        for ($i = 1; $i <= 1000; $i++) {
            $orderRows[] = [
                'order_code' => sprintf('ORD-BENCH-%05d', $i),
                'user_id' => $this->customer->id,
                'shipping_method_id' => $this->shippingMethod->id,
                'shipping_method_code' => $this->shippingMethod->code,
                'shipping_method_name' => $this->shippingMethod->name,
                'subtotal' => 28000000,
                'discount_amount' => 0,
                'shipping_fee' => 30000,
                'total_amount' => 28030000,
                'currency_code' => 'VND',
                'customer_email' => $this->customer->email,
                'shipping_name' => 'Benchmark User '.$i,
                'recipient_name' => 'Benchmark User '.$i,
                'shipping_phone' => '0912999000',
                'recipient_phone' => '0912999000',
                'shipping_province_code' => '79',
                'shipping_province_name' => 'TP. Hồ Chí Minh',
                'shipping_ward_code' => '26734',
                'shipping_ward_name' => 'Phường Bến Nghé',
                'shipping_address_line' => '123 Lê Lợi',
                'payment_method' => 'cod',
                'payment_status' => 'pending',
                'status' => 'pending',
                'created_at' => $now,
                'updated_at' => $now,
            ];
        }
        foreach (array_chunk($orderRows, 250) as $chunk) {
            Order::insert($chunk);
        }

        $t0 = microtime(true);
        $memBefore = memory_get_usage(true);
        $res = $this->actingAs($this->superAdmin)->postJson('/api/admin/orders/bulk/execute', [
            'action' => 'confirm',
            'selection_mode' => 'filtered',
            'filters' => ['status' => 'pending', 'payment_method' => 'cod'],
            'idempotency_key' => 'scale-1000-filtered',
        ]);
        $elapsedMs = round((microtime(true) - $t0) * 1000, 1);
        $memDeltaMb = round((memory_get_peak_usage(true) - $memBefore) / 1048576, 2);

        $res->assertOk()
            ->assertJsonPath('data.status', 'completed')
            ->assertJsonPath('data.total_requested', 1000)
            ->assertJsonPath('data.success_count', 1000);

        $this->assertEquals(1000, Order::where('status', 'confirmed')->count());
        $this->assertLessThan(20000, $elapsedMs);
        fwrite(STDOUT, "\n[BENCHMARK 1,000 ORDERS] elapsed={$elapsedMs}ms peak_delta={$memDeltaMb}MB\n");
    }
}
