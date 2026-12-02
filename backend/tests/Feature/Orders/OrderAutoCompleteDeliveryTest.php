<?php

namespace Tests\Feature\Orders;

use App\Models\Brand;
use App\Models\Category;
use App\Models\Inventory;
use App\Models\Order;
use App\Models\OrderItem;
use App\Models\Permission;
use App\Models\Product;
use App\Models\ProductVariant;
use App\Models\ReturnRequest;
use App\Models\Role;
use App\Models\ShippingMethod;
use App\Models\User;
use App\Services\OrderOperations\AutomationEngine;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class OrderAutoCompleteDeliveryTest extends TestCase
{
    use RefreshDatabase;

    private User $admin;

    private User $customer;

    private ShippingMethod $shipping;

    private ProductVariant $variant;

    protected function setUp(): void
    {
        parent::setUp();

        $permManage = Permission::firstOrCreate(['slug' => 'orders.manage'], ['name' => 'Manage Orders']);
        $role = Role::firstOrCreate(['slug' => 'admin'], ['name' => 'Admin', 'is_system' => true]);
        $role->permissions()->syncWithoutDetaching([$permManage->id]);

        $this->admin = User::factory()->create(['is_active' => true]);
        $this->admin->roles()->attach($role->id);
        $this->customer = User::factory()->create(['is_active' => true]);

        $this->shipping = ShippingMethod::create([
            'name' => 'Standard',
            'code' => 'STD-AUTO',
            'fee' => 0,
            'is_active' => true,
        ]);

        $brand = Brand::factory()->create(['status' => true]);
        $category = Category::factory()->create(['status' => true]);
        $product = Product::create([
            'brand_id' => $brand->id,
            'category_id' => $category->id,
            'product_type' => 'phone',
            'name' => 'Auto Complete Phone',
            'slug' => 'auto-complete-phone',
            'status' => 'active',
        ]);
        $this->variant = ProductVariant::create([
            'product_id' => $product->id,
            'sku' => 'AUTO-1',
            'option_signature' => 'Black',
            'price' => 10000000,
            'is_active' => true,
        ]);
        Inventory::create([
            'product_variant_id' => $this->variant->id,
            'on_hand_quantity' => 10,
            'reserved_quantity' => 0,
            'min_stock' => 1,
        ]);
    }

    private function createShippingOrder(array $overrides = []): Order
    {
        $order = Order::create(array_merge([
            'user_id' => $this->customer->id,
            'order_code' => 'ORD-AUTO-'.uniqid(),
            'shipping_method_id' => $this->shipping->id,
            'shipping_method_code' => $this->shipping->code,
            'shipping_method_name' => $this->shipping->name,
            'subtotal' => 10000000,
            'discount_amount' => 0,
            'shipping_fee' => 0,
            'total_amount' => 10000000,
            'currency_code' => 'VND',
            'shipping_name' => $this->customer->name,
            'shipping_phone' => '0912345678',
            'shipping_province_code' => '01',
            'shipping_province_name' => 'Hà Nội',
            'shipping_ward_code' => '001',
            'shipping_ward_name' => 'Ba Đình',
            'shipping_address_line' => '123 Auto St',
            'payment_method' => 'cod',
            'payment_status' => 'pending',
            'status' => 'shipping',
        ], $overrides));

        OrderItem::create([
            'order_id' => $order->id,
            'product_id' => $this->variant->product_id,
            'product_variant_id' => $this->variant->id,
            'product_name' => 'Auto Complete Phone',
            'variant_name' => 'Black',
            'sku' => 'AUTO-1',
            'price' => 10000000,
            'quantity' => 1,
        ]);

        return $order;
    }

    public function test_plain_shipping_order_without_carrier_proof_is_never_auto_completed(): void
    {
        $plainShipping = $this->createShippingOrder([
            'created_at' => now()->subDays(10),
        ]);

        $summary = app(AutomationEngine::class)->runScheduledDeliveryLifecycle();
        $this->assertSame(0, $summary['notified']);
        $this->assertSame(0, $summary['auto_completed']);
        $this->assertSame('shipping', $plainShipping->fresh()->status);
    }

    public function test_carrier_confirmed_order_receives_pre_notice_then_auto_completes_once_past_due(): void
    {
        $order = $this->createShippingOrder();

        // Admin records carrier delivery proof & waiting window
        $this->actingAs($this->admin, 'sanctum')
            ->postJson("/api/admin/orders/{$order->id}/confirm-carrier-delivery", [
                'proof' => 'GHN-POD-888999',
                'waiting_hours' => 72,
            ])
            ->assertOk()
            ->assertJsonPath('data.carrier_delivery_status', 'carrier_delivered')
            ->assertJsonPath('data.carrier_delivery_proof', 'GHN-POD-888999');

        // Simulate entering final 24h pre-notice window before due
        $order->update(['auto_complete_due_at' => now()->addHours(12)]);

        $step1 = app(AutomationEngine::class)->runScheduledDeliveryLifecycle();
        $this->assertSame(1, $step1['notified']);
        $this->assertSame(0, $step1['auto_completed']);
        $this->assertNotNull($order->fresh()->auto_complete_notified_at);
        $this->assertSame('shipping', $order->fresh()->status);

        // Simulate deadline reached -> Step 2 transitions to delivered and settles COD
        $order->update(['auto_complete_due_at' => now()->subMinute()]);

        $step2 = app(AutomationEngine::class)->runScheduledDeliveryLifecycle();
        $this->assertSame(0, $step2['notified']);
        $this->assertSame(1, $step2['auto_completed']);

        $fresh = $order->fresh();
        $this->assertSame('delivered', $fresh->status);
        $this->assertSame('paid', $fresh->payment_status);
        $this->assertNotNull($fresh->auto_completed_at);

        // Re-running scheduler is strictly idempotent
        $step3 = app(AutomationEngine::class)->runScheduledDeliveryLifecycle();
        $this->assertSame(0, $step3['auto_completed']);
    }

    public function test_order_with_open_return_request_is_not_auto_completed(): void
    {
        $disputed = $this->createShippingOrder([
            'status' => 'received',
            'customer_confirmed_received_at' => now()->subDays(5),
            'auto_complete_due_at' => now()->subHour(),
            'auto_complete_notified_at' => now()->subDay(),
        ]);

        ReturnRequest::create([
            'return_code' => 'RET-DISPUTE-1',
            'order_id' => $disputed->id,
            'user_id' => $this->customer->id,
            'status' => 'pending',
            'reason' => 'Defective screen',
            'return_type' => 'refund',
            'refund_amount' => 10000000,
        ]);

        $summary = app(AutomationEngine::class)->runScheduledDeliveryLifecycle();
        $this->assertSame(0, $summary['auto_completed']);
        $this->assertGreaterThanOrEqual(1, $summary['skipped_disputed']);
        $this->assertSame('received', $disputed->fresh()->status);
    }
}
