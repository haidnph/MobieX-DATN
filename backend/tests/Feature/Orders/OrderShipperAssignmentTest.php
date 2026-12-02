<?php

namespace Tests\Feature\Orders;

use App\Models\Brand;
use App\Models\Category;
use App\Models\Inventory;
use App\Models\Order;
use App\Models\OrderItem;
use App\Models\Product;
use App\Models\ProductVariant;
use App\Models\ShippingMethod;
use App\Models\User;
use Database\Seeders\RolePermissionSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class OrderShipperAssignmentTest extends TestCase
{
    use RefreshDatabase;

    private User $admin;

    private User $shipper1;

    private User $shipper2;

    private User $customer;

    private ShippingMethod $shippingMethod;

    private ProductVariant $variant;

    protected function setUp(): void
    {
        parent::setUp();

        $this->seed(RolePermissionSeeder::class);

        $this->admin = User::factory()->create([
            'name' => 'Admin User',
            'email' => 'admin@mobiex.vn',
            'is_active' => true,
        ]);
        $this->admin->assignRole('admin');

        $this->shipper1 = User::factory()->create([
            'name' => 'Legacy Shipper Nguyễn Văn Giao',
            'email' => 'shipper1@mobiex.vn',
            'phone' => '0988000111',
            'is_active' => false,
        ]);

        $this->shipper2 = User::factory()->create([
            'name' => 'Legacy Shipper Trần Văn Chuyển',
            'email' => 'shipper2@mobiex.vn',
            'phone' => '0988000222',
            'is_active' => false,
        ]);

        $this->customer = User::factory()->create([
            'name' => 'Người Đặt A',
            'email' => 'buyer_a@mobiex.vn',
            'phone' => '0912000333',
            'is_active' => true,
        ]);
        $this->customer->assignRole('customer');

        $this->shippingMethod = ShippingMethod::create([
            'name' => 'Giao hàng tiêu chuẩn',
            'code' => 'STANDARD',
            'cost' => 30000,
            'is_active' => true,
        ]);

        $category = Category::create([
            'name' => 'Phones',
            'slug' => 'phones',
            'is_active' => true,
        ]);

        $brand = Brand::create([
            'name' => 'Apple',
            'slug' => 'apple',
            'is_active' => true,
        ]);

        $product = Product::create([
            'category_id' => $category->id,
            'brand_id' => $brand->id,
            'product_type' => 'phone',
            'name' => 'iPhone 16 Pro',
            'slug' => 'iphone-16-pro',
            'status' => 'active',
        ]);

        $this->variant = ProductVariant::create([
            'product_id' => $product->id,
            'sku' => 'IP16P-128',
            'name' => 'Black Titanium 128GB',
            'price' => 28000000,
            'stock_quantity' => 50,
            'is_active' => true,
            'status' => 'active',
        ]);

        Inventory::create([
            'product_variant_id' => $this->variant->id,
            'quantity' => 100,
            'reserved_quantity' => 0,
        ]);
    }

    private function createOrderForTest(array $overrides = []): Order
    {
        $order = Order::create(array_merge([
            'order_code' => 'ORD-TEST-'.uniqid(),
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
            'shipping_name' => 'Người Nhận B',
            'recipient_name' => 'Người Nhận B',
            'shipping_phone' => '0988776655',
            'recipient_phone' => '0988776655',
            'shipping_province_code' => 'HN',
            'shipping_province_name' => 'Hà Nội',
            'shipping_ward_code' => 'CG',
            'shipping_ward_name' => 'Dịch Vọng Hậu',
            'shipping_address_line' => 'Số 10 Phạm Hùng',
            'shipping_latitude' => 21.0285,
            'shipping_longitude' => 105.7823,
            'payment_method' => 'cod',
            'payment_status' => 'pending',
            'status' => 'pending',
        ], $overrides));

        OrderItem::create([
            'order_id' => $order->id,
            'product_variant_id' => $this->variant->id,
            'product_id' => $this->variant->product_id,
            'product_name' => 'iPhone 16 Pro',
            'variant_name' => 'Black Titanium 128GB',
            'sku' => 'IP16P-128',
            'price' => 28000000,
            'quantity' => 1,
            'line_total' => 28000000,
        ]);

        return $order;
    }

    /**
     * TC-03.01: Người đặt khác người nhận: lưu riêng và trả về hai khối buyer / recipient.
     */
    public function test_tc_03_01_distinct_buyer_and_recipient(): void
    {
        // 1. CHECKOUT với thông tin người nhận B (khác người đặt A)
        $checkoutRes = $this->actingAs($this->customer, 'sanctum')->postJson('/api/orders', [
            'recipient' => [
                'name' => 'Lê Thị B',
                'phone' => '0987654321',
                'address' => 'Số 20 Cầu Giấy, Hà Nội',
            ],
            'shipping_city' => 'Hà Nội',
            'shipping_district' => 'Cầu Giấy',
            'shipping_ward' => 'Dịch Vọng Hậu',
            'buy_now_variant_id' => $this->variant->id,
            'buy_now_quantity' => 1,
            'payment_method' => 'cod',
        ]);

        $checkoutRes->assertCreated();
        $orderId = $checkoutRes->json('data.id');

        // 2. ADM-ORD-GET đơn vừa tạo
        $adminRes = $this->actingAs($this->admin, 'sanctum')->getJson("/api/admin/orders/{$orderId}");

        $adminRes->assertOk()
            ->assertJsonPath('data.buyer.id', $this->customer->id)
            ->assertJsonPath('data.buyer.name', $this->customer->name)
            ->assertJsonPath('data.buyer.email', $this->customer->email)
            ->assertJsonPath('data.recipient.name', 'Lê Thị B')
            ->assertJsonPath('data.recipient.phone', '0987654321')
            ->assertJsonPath('data.recipient.address_line', 'Số 20 Cầu Giấy, Hà Nội');

        // Kiểm tra cơ sở dữ liệu
        $this->assertDatabaseHas('orders', [
            'id' => $orderId,
            'user_id' => $this->customer->id,
            'recipient_name' => 'Lê Thị B',
            'recipient_phone' => '0987654321',
            'shipping_name' => 'Lê Thị B',
            'shipping_phone' => '0987654321',
        ]);
    }

    /**
     * TC-03.02: Kiểm tra dữ liệu người nhận (SĐT Việt Nam, chuẩn hóa +84, từ chối ký tự lạ/quá dài).
     */
    public function test_tc_03_02_recipient_validation_and_normalization(): void
    {
        // 1. SĐT sai định dạng -> 422 tại recipient.phone
        $invalidPhones = ['091234567', '09123456789', 'abc', '0912 345 678', ''];
        foreach ($invalidPhones as $badPhone) {
            $res = $this->actingAs($this->customer, 'sanctum')->postJson('/api/orders', [
                'recipient' => [
                    'name' => 'Người Nhận Hợp Lệ',
                    'phone' => $badPhone,
                    'address' => '123 Đường Test',
                ],
                'buy_now_variant_id' => $this->variant->id,
                'buy_now_quantity' => 1,
                'payment_method' => 'cod',
            ]);
            $res->assertUnprocessable()->assertJsonValidationErrors(['recipient.phone']);
        }

        // 2. Tên người nhận: rỗng, quá dài (>150), ký tự điều khiển
        $resControlName = $this->actingAs($this->customer, 'sanctum')->postJson('/api/orders', [
            'recipient' => [
                'name' => "Nguyen Van B\x00\x08",
                'phone' => '0987654321',
                'address' => '123 Đường Test',
            ],
            'buy_now_variant_id' => $this->variant->id,
            'buy_now_quantity' => 1,
            'payment_method' => 'cod',
        ]);
        $resControlName->assertUnprocessable()->assertJsonValidationErrors(['recipient.name']);

        $resOverName = $this->actingAs($this->customer, 'sanctum')->postJson('/api/orders', [
            'recipient' => [
                'name' => str_repeat('A', 160),
                'phone' => '0987654321',
                'address' => '123 Đường Test',
            ],
            'buy_now_variant_id' => $this->variant->id,
            'buy_now_quantity' => 1,
            'payment_method' => 'cod',
        ]);
        $resOverName->assertUnprocessable()->assertJsonValidationErrors(['recipient.name']);

        // 3. Chuẩn hóa +84 về 0xxxxxxxxx
        $resNorm = $this->actingAs($this->customer, 'sanctum')->postJson('/api/orders', [
            'recipient' => [
                'name' => 'Trần Thị Có Dấu Tiếng Việt',
                'phone' => '+84987654321',
                'address' => 'Số 10 Lê Duẩn',
            ],
            'buy_now_variant_id' => $this->variant->id,
            'buy_now_quantity' => 1,
            'payment_method' => 'cod',
        ]);
        $resNorm->assertCreated();
        $this->assertDatabaseHas('orders', [
            'recipient_phone' => '0987654321',
            'recipient_name' => 'Trần Thị Có Dấu Tiếng Việt',
        ]);
    }

    /**
     * TC-03.03: Đơn của khách vãng lai: user_id = null; user khác không đọc được (403/404).
     */
    public function test_tc_03_03_guest_order_and_access_control(): void
    {
        // 1. CHECKOUT không có token
        $guestRes = $this->postJson('/api/orders', [
            'customer_email' => 'guest@example.com',
            'recipient' => [
                'name' => 'Khách Vãng Lai',
                'phone' => '0977112233',
                'address' => 'Khách Sạn Mường Thanh, Hà Nội',
            ],
            'buy_now_variant_id' => $this->variant->id,
            'buy_now_quantity' => 1,
            'payment_method' => 'cod',
        ]);

        $guestRes->assertCreated();
        $guestOrderId = $guestRes->json('data.id');

        $this->assertDatabaseHas('orders', [
            'id' => $guestOrderId,
            'user_id' => null,
            'shipping_name' => 'Khách Vãng Lai',
        ]);

        // 2. Admin xem đơn: hiển thị buyer là guest
        $adminRes = $this->actingAs($this->admin, 'sanctum')->getJson("/api/admin/orders/{$guestOrderId}");
        $adminRes->assertOk()
            ->assertJsonPath('data.buyer.id', null)
            ->assertJsonPath('data.buyer.is_guest', true);

        // 3. U1 (người dùng khác) gọi ORD-GET với đơn đó -> 403 Forbidden
        $this->actingAs($this->customer, 'sanctum')->getJson("/api/orders/{$guestOrderId}")
            ->assertForbidden();
    }

    /**
     * TC-03.04: Đơn chưa phân công vận chuyển (ADM-ORD-LIST?shipper=unassigned).
     */
    public function test_tc_03_04_unassigned_orders_filter(): void
    {
        $unassignedOrder = $this->createOrderForTest(['shipper_id' => null]);
        $assignedOrder = $this->createOrderForTest(['shipper_id' => $this->shipper1->id]);

        // 1. Lọc đơn chưa gán shipper
        $res = $this->actingAs($this->admin, 'sanctum')->getJson('/api/admin/orders?shipper=unassigned');
        $res->assertOk();

        $ids = collect($res->json('data'))->pluck('id')->all();
        $this->assertContains($unassignedOrder->id, $ids);
        $this->assertNotContains($assignedOrder->id, $ids);

        // 2. ADM-ORD-GET đơn chưa gán: shipper = null
        $getRes = $this->actingAs($this->admin, 'sanctum')->getJson("/api/admin/orders/{$unassignedOrder->id}");
        $getRes->assertOk()
            ->assertJsonPath('data.shipper', null);
    }

    /**
     * Item 10: Vai trò Shipper và API cổng Shipper/gán Shipper đã bị loại bỏ (410 Gone),
     * đồng thời Admin và Kho có thể chuyển trực tiếp sang shipping không cần shipper_id.
     */
    public function test_shipper_role_and_endpoints_are_decommissioned(): void
    {
        $this->assertDatabaseMissing('roles', ['slug' => 'shipper']);
        $this->assertDatabaseMissing('permissions', ['slug' => 'shipper.orders']);

        $order = $this->createOrderForTest(['status' => 'processing', 'shipper_id' => null]);
        Inventory::where('product_variant_id', $this->variant->id)->increment('reserved_quantity', 1);

        // Legacy shipper portal endpoints return 410 Gone
        $this->actingAs($this->admin, 'sanctum')
            ->getJson('/api/shipper/orders')
            ->assertStatus(410)
            ->assertJsonPath('code', 'SHIPPER_ROLE_DECOMMISSIONED');

        // Legacy assign shipper endpoint returns 410 Gone
        $this->actingAs($this->admin, 'sanctum')
            ->postJson("/api/admin/orders/{$order->id}/assign", [
                'shipper_id' => $this->shipper1->id,
            ])
            ->assertStatus(410)
            ->assertJsonPath('code', 'SHIPPER_ROLE_DECOMMISSIONED');

        // Warehouse / Admin can move processing -> shipping directly without shipper
        $warehouse = User::factory()->create(['is_active' => true]);
        $warehouse->assignRole('warehouse');

        $this->actingAs($warehouse, 'sanctum')
            ->patchJson("/api/admin/orders/{$order->id}/status", ['status' => 'shipping'])
            ->assertOk()
            ->assertJsonPath('data.status', 'shipping');
    }

    /**
     * Item 10: Migration vô hiệu hóa tài khoản chỉ giữ vai trò Shipper và thu hồi token,
     * nhưng vẫn bảo toàn dữ liệu đơn hàng lịch sử và lịch sử phân công cũ.
     */
    public function test_migration_disables_legacy_shipper_accounts_while_preserving_historical_orders(): void
    {
        $shipperRole = \App\Models\Role::create([
            'name' => 'Nhân viên giao hàng',
            'slug' => 'shipper',
            'description' => 'Legacy',
            'is_system' => true,
        ]);
        $shipperPerm = \App\Models\Permission::create([
            'name' => 'Đơn hàng giao',
            'slug' => 'shipper.orders',
        ]);
        $shipperRole->permissions()->attach($shipperPerm->id);

        $legacyShipper = User::factory()->create(['is_active' => true]);
        $legacyShipper->roles()->attach($shipperRole->id);
        $legacyShipper->createToken('legacy-shipper-token');

        $historicalOrder = $this->createOrderForTest([
            'status' => 'delivered',
            'shipper_id' => $legacyShipper->id,
        ]);
        \App\Models\OrderAssignmentHistory::create([
            'order_id' => $historicalOrder->id,
            'from_shipper_id' => null,
            'to_shipper_id' => $legacyShipper->id,
            'assigned_by' => $this->admin->id,
            'note' => 'Lịch sử phân công cũ',
            'created_at' => now(),
        ]);

        $migration = require database_path('migrations/2026_12_02_130000_decommission_shipper_role_and_permissions.php');
        $migration->up();

        $this->assertDatabaseHas('users', [
            'id' => $legacyShipper->id,
            'is_active' => false,
        ]);
        $this->assertDatabaseCount('personal_access_tokens', 0);
        $this->assertDatabaseMissing('roles', ['slug' => 'shipper']);
        $this->assertDatabaseMissing('permissions', ['slug' => 'shipper.orders']);

        // Historical order & assignment log are preserved intact
        $this->assertEquals($legacyShipper->id, $historicalOrder->fresh()->shipper_id);
        $this->assertDatabaseHas('order_assignment_histories', [
            'order_id' => $historicalOrder->id,
            'to_shipper_id' => $legacyShipper->id,
        ]);

        // Admin order detail & immutable assignment history remain readable
        $this->actingAs($this->admin, 'sanctum')
            ->getJson("/api/admin/orders/{$historicalOrder->id}")
            ->assertOk()
            ->assertJsonPath('data.shipper.id', $legacyShipper->id);

        $this->actingAs($this->admin, 'sanctum')
            ->getJson("/api/admin/orders/{$historicalOrder->id}/assignment-history")
            ->assertOk()
            ->assertJsonCount(1, 'data');
    }

    /**
     * TC-03.08: Thông tin người nhận nhất quán giữa Admin và Print; sửa theo trạng thái.
     */
    public function test_tc_03_08_recipient_consistency_across_views_and_status_guard(): void
    {
        $order = $this->createOrderForTest([
            'status' => 'confirmed',
            'shipper_id' => $this->shipper1->id,
            'recipient_name' => 'Tên Gốc',
            'recipient_phone' => '0911222333',
            'shipping_address_line' => 'Địa Chỉ Gốc',
        ]);

        // 1. Kiểm tra nhất quán giữa Admin detail & Print
        $admGet = $this->actingAs($this->admin, 'sanctum')->getJson("/api/admin/orders/{$order->id}");
        $admPrint = $this->actingAs($this->admin, 'sanctum')->getJson("/api/admin/orders/{$order->id}/print");

        $this->assertSame('Tên Gốc', $admGet->json('data.recipient.name'));
        $this->assertSame('Tên Gốc', $admPrint->json('data.recipient.name'));

        // 2. ADM-ORD-RECIPIENT sửa khi đơn ở PREPARING (confirmed) -> 200
        $updateRes = $this->actingAs($this->admin, 'sanctum')->patchJson("/api/admin/orders/{$order->id}/recipient", [
            'name' => 'Tên Đã Sửa Mới',
            'phone' => '+84988333444',
            'address' => 'Số 88 Trần Duy Hưng',
        ]);
        $updateRes->assertOk();

        // Đồng bộ tên mới trên cả Admin detail và Print
        $admGetAfter = $this->actingAs($this->admin, 'sanctum')->getJson("/api/admin/orders/{$order->id}");
        $admPrintAfter = $this->actingAs($this->admin, 'sanctum')->getJson("/api/admin/orders/{$order->id}/print");

        $this->assertSame('Tên Đã Sửa Mới', $admGetAfter->json('data.recipient.name'));
        $this->assertSame('Tên Đã Sửa Mới', $admPrintAfter->json('data.recipient.name'));
        $this->assertSame('0988333444', $admGetAfter->json('data.recipient.phone'));

        // Kiểm tra audit log
        $this->assertDatabaseHas('order_recipient_histories', [
            'order_id' => $order->id,
            'old_name' => 'Tên Gốc',
            'new_name' => 'Tên Đã Sửa Mới',
            'new_phone' => '0988333444',
            'updated_by' => $this->admin->id,
        ]);

        // 3. Khi đơn chuyển sang SHIPPING, DELIVERED hoặc CANCELLED -> 409, dữ liệu không đổi
        $order->status = 'shipping';
        $order->save();

        $this->actingAs($this->admin, 'sanctum')->patchJson("/api/admin/orders/{$order->id}/recipient", [
            'name' => 'Cố Tình Sửa Khi Đang Giao',
            'phone' => '0988999888',
        ])->assertStatus(409);

        $order->refresh();
        $this->assertSame('Tên Đã Sửa Mới', $order->recipient_name);
    }
}
