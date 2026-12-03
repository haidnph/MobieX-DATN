<?php

namespace Tests\Feature\Orders;

use App\Models\Brand;
use App\Models\Category;
use App\Models\Order;
use App\Models\OrderItem;
use App\Models\OrderStatusHistory;
use App\Models\Product;
use App\Models\ProductVariant;
use App\Models\Role;
use App\Models\ShippingMethod;
use App\Models\User;
use Database\Seeders\RolePermissionSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class BatchOrderPrintTest extends TestCase
{
    use RefreshDatabase;

    protected User $admin;

    protected User $regularUser;

    protected User $customerUser;

    protected ProductVariant $variant;

    protected ShippingMethod $shippingMethod;

    protected function setUp(): void
    {
        parent::setUp();

        $this->seed(RolePermissionSeeder::class);

        $adminRole = Role::where('slug', 'admin')->first();
        $this->admin = User::factory()->create([
            'is_active' => true,
        ]);
        $this->admin->roles()->attach($adminRole);

        $this->regularUser = User::factory()->create([
            'is_active' => true,
        ]);

        $customerRole = Role::where('slug', 'customer')->first();
        $this->customerUser = User::factory()->create([
            'is_active' => true,
        ]);
        if ($customerRole) {
            $this->customerUser->roles()->attach($customerRole);
        }

        $category = Category::create([
            'name' => 'Điện thoại thông minh',
            'slug' => 'dien-thoai-thong-minh',
            'is_active' => true,
        ]);

        $brand = Brand::create([
            'name' => 'Apple',
            'slug' => 'apple',
            'is_active' => true,
        ]);

        $product = Product::create([
            'name' => 'iPhone 15 Pro Max',
            'slug' => 'iphone-15-pro-max',
            'category_id' => $category->id,
            'brand_id' => $brand->id,
            'status' => 'active',
            'product_type' => 'phone',
        ]);

        $this->variant = ProductVariant::create([
            'product_id' => $product->id,
            'sku' => 'IP15PM-256-TN',
            'price' => 30000000,
            'is_active' => true,
        ]);

        $this->shippingMethod = ShippingMethod::create([
            'name' => 'Hỏa tốc nội thành',
            'code' => 'EXPRESS_VN',
            'cost' => 30000,
            'is_active' => true,
        ]);
    }

    protected function createOrder(array $overrides = []): Order
    {
        static $seq = 1000;
        $seq++;

        $order = Order::create(array_merge([
            'order_code' => 'ORD-'.$seq,
            'user_id' => $this->regularUser->id,
            'shipping_method_id' => $this->shippingMethod->id,
            'shipping_method_code' => 'EXPRESS_VN',
            'shipping_method_name' => 'Hỏa tốc nội thành',
            'shipping_name' => 'Nguyễn Văn '.$seq,
            'shipping_phone' => '0987654321',
            'recipient_name' => 'Người nhận '.$seq,
            'recipient_phone' => '0912345678',
            'shipping_address_line' => '123 Đường Số '.$seq,
            'shipping_ward_code' => '26734',
            'shipping_ward_name' => 'Phường Bến Nghé',
            'shipping_province_code' => '79',
            'shipping_province_name' => 'TP Hồ Chí Minh',
            'payment_method' => 'cod',
            'payment_status' => 'pending',
            'status' => 'pending',
            'subtotal' => 30000000,
            'subtotal_amount' => 30000000,
            'shipping_fee' => 30000,
            'discount_amount' => 0,
            'total_amount' => 30030000,
            'created_at' => now(),
            'updated_at' => now(),
        ], $overrides));

        OrderItem::create([
            'order_id' => $order->id,
            'product_id' => $this->variant->product_id,
            'product_variant_id' => $this->variant->id,
            'product_name' => 'iPhone 15 Pro Max',
            'product_name_snapshot' => 'iPhone 15 Pro Max',
            'variant_name' => 'Titan Tự Nhiên - 256GB',
            'variant_name_snapshot' => 'Titan Tự Nhiên - 256GB',
            'sku' => $this->variant->sku,
            'sku_snapshot' => $this->variant->sku,
            'quantity' => 1,
            'price' => 30000000,
        ]);

        return $order;
    }

    /**
     * TC-04.01: In đúng 10 đơn chọn xuyên nhiều trang (D-08).
     */
    public function test_tc_04_01_print_exactly_10_selected_orders(): void
    {
        $orders = [];
        for ($i = 0; $i < 12; $i++) {
            $orders[] = $this->createOrder();
        }

        $selectedIds = array_slice(array_map(fn ($o) => $o->id, $orders), 0, 10);
        $this->assertCount(10, $selectedIds);

        $response = $this->actingAs($this->admin, 'sanctum')
            ->postJson('/api/admin/orders/batch-print', [
                'order_ids' => $selectedIds,
            ]);

        $response->assertStatus(200)
            ->assertJsonPath('count', 10)
            ->assertJsonPath('total_slips', 10);

        $data = $response->json('data');
        $this->assertCount(10, $data);

        $returnedCodes = array_column($data, 'order_code');
        $expectedCodes = array_slice(array_map(fn ($o) => $o->order_code, $orders), 0, 10);
        $this->assertEquals($expectedCodes, $returnedCodes);
    }

    /**
     * TC-04.02: Bỏ chọn một đơn trước khi in (10 -> 9 phiếu).
     */
    public function test_tc_04_02_deselect_order_before_print(): void
    {
        $orders = [];
        for ($i = 0; $i < 10; $i++) {
            $orders[] = $this->createOrder();
        }

        // Bỏ chọn đơn thứ 5 (index 4)
        $nineIds = array_map(fn ($o) => $o->id, array_values(array_filter($orders, fn ($k) => $k !== 4, ARRAY_FILTER_USE_KEY)));
        $this->assertCount(9, $nineIds);

        $response = $this->actingAs($this->admin, 'sanctum')
            ->postJson('/api/admin/orders/batch-print', [
                'order_ids' => $nineIds,
            ]);

        $response->assertStatus(200)
            ->assertJsonPath('count', 9);

        $deselectedOrder = $orders[4];
        $returnedIds = array_column($response->json('data'), 'order_id');
        $this->assertNotContains($deselectedOrder->id, $returnedIds);
    }

    /**
     * TC-04.04 (P0): Dữ liệu dài, tiếng Việt đủ dấu và nội dung HTML độc hại (XSS Prevention).
     */
    public function test_tc_04_04_vietnamese_diacritics_and_xss_protection(): void
    {
        $vietnameseName = 'Nguyễn Thị Đặng Ưu';
        $maliciousScript = '<script>alert("XSS")</script>';
        $maliciousImg = '"><img src=x onerror=alert(1)>';
        $longNote = str_repeat('Ghi chú giao hàng cẩn thận không vỡ kính. ', 20);

        $order = $this->createOrder([
            'recipient_name' => $vietnameseName.' '.$maliciousScript,
            'shipping_name' => $vietnameseName.' '.$maliciousScript,
            'customer_note' => $longNote.' '.$maliciousImg,
        ]);

        // Add 30 items
        for ($i = 2; $i <= 30; $i++) {
            $v = ProductVariant::create([
                'product_id' => $this->variant->product_id,
                'sku' => 'SKU-TEST-'.$i,
                'price' => 1000000,
                'option_signature' => 'sig-'.$i,
                'is_active' => true,
            ]);
            OrderItem::create([
                'order_id' => $order->id,
                'product_id' => $this->variant->product_id,
                'product_variant_id' => $v->id,
                'product_name' => 'Sản phẩm thử nghiệm dòng thứ '.$i,
                'product_name_snapshot' => 'Sản phẩm thử nghiệm dòng thứ '.$i.' với độ dài tiêu đề dài hơn một trăm ký tự nhằm kiểm thử hiển thị phiếu in không bị tràn lề',
                'variant_name' => 'Phiên bản tiêu chuẩn '.$i,
                'variant_name_snapshot' => 'Phiên bản tiêu chuẩn '.$i,
                'sku' => 'SKU-TEST-'.$i,
                'sku_snapshot' => 'SKU-TEST-'.$i,
                'quantity' => 1,
                'price' => 1000000,
            ]);
        }

        // Test JSON API returns proper UTF-8 data
        $response = $this->actingAs($this->admin, 'sanctum')
            ->postJson('/api/admin/orders/batch-print', [
                'order_ids' => [$order->id],
            ]);

        $response->assertStatus(200);
        $slip = $response->json('data.0');
        $this->assertStringContainsString($vietnameseName, $slip['recipient']['name']);
        $this->assertCount(30, $slip['items']);

        // Test HTML preview strictly escapes malicious scripts
        $htmlResponse = $this->actingAs($this->admin, 'sanctum')
            ->get('/api/admin/orders/batch-print?order_ids='.$order->id.'&format=html');

        $htmlResponse->assertStatus(200);
        $htmlContent = $htmlResponse->getContent();

        // Must declare UTF-8
        $this->assertStringContainsString('charset="UTF-8"', $htmlContent);
        // Must contain Vietnamese diacritics intact
        $this->assertStringContainsString('Nguyễn Thị Đặng Ưu', $htmlContent);
        // Must NOT contain unescaped executable script tags
        $this->assertStringNotContainsString('<script>alert("XSS")</script>', $htmlContent);
        $this->assertStringNotContainsString('<img src=x onerror=alert(1)>', $htmlContent);
        // Must contain escaped versions
        $this->assertStringContainsString('&lt;script&gt;alert(&quot;XSS&quot;)&lt;/script&gt;', $htmlContent);
    }

    /**
     * TC-04.05: Đơn hủy mang nhãn "ĐÃ HỦY", id không tồn tại -> 422, id trùng loại bỏ, in lại an toàn.
     */
    public function test_tc_04_05_cancelled_orders_missing_ids_and_deduplication(): void
    {
        $normalOrder = $this->createOrder(['status' => 'confirmed']);
        $cancelledOrder = $this->createOrder(['status' => 'cancelled']);

        // 1. In đơn thường + đơn hủy
        $res1 = $this->actingAs($this->admin, 'sanctum')
            ->postJson('/api/admin/orders/batch-print', [
                'order_ids' => [$normalOrder->id, $cancelledOrder->id],
            ]);

        $res1->assertStatus(200)->assertJsonPath('count', 2);
        $slips = $res1->json('data');
        $this->assertFalse($slips[0]['is_cancelled']);
        $this->assertNull($slips[0]['cancel_label']);
        $this->assertTrue($slips[1]['is_cancelled']);
        $this->assertEquals('ĐÃ HỦY', $slips[1]['cancel_label']);

        // 2. ID không tồn tại (999999999) -> 422 nêu rõ id lỗi
        $res2 = $this->actingAs($this->admin, 'sanctum')
            ->postJson('/api/admin/orders/batch-print', [
                'order_ids' => [$normalOrder->id, 999999999],
            ]);

        $res2->assertStatus(422)
            ->assertJsonPath('code', 'ORDER_NOT_FOUND')
            ->assertJsonFragment(['missing_ids' => [999999999]]);

        // 3. ID trùng [Đ1, Đ1, Đ2] -> tự động loại trùng, đúng 2 phiếu
        $res3 = $this->actingAs($this->admin, 'sanctum')
            ->postJson('/api/admin/orders/batch-print', [
                'order_ids' => [$normalOrder->id, $normalOrder->id, $cancelledOrder->id],
            ]);

        $res3->assertStatus(200)->assertJsonPath('count', 2);

        // 4. In lại đơn đã in: nội dung hoàn toàn giống lần đầu
        $res4 = $this->actingAs($this->admin, 'sanctum')
            ->postJson('/api/admin/orders/batch-print', [
                'order_ids' => [$normalOrder->id],
            ]);

        $res4->assertStatus(200);
        $this->assertEquals($slips[0], $res4->json('data.0'));
    }

    /**
     * TC-04.06: Từ chối in khi chưa chọn đơn (mảng rỗng, null, chuỗi rỗng).
     */
    public function test_tc_04_06_reject_empty_order_selection(): void
    {
        // Mảng rỗng
        $res1 = $this->actingAs($this->admin, 'sanctum')
            ->postJson('/api/admin/orders/batch-print', [
                'order_ids' => [],
            ]);
        $res1->assertStatus(422)->assertJsonPath('code', 'EMPTY_ORDER_SELECTION');

        // Thiếu trường order_ids
        $res2 = $this->actingAs($this->admin, 'sanctum')
            ->postJson('/api/admin/orders/batch-print', []);
        $res2->assertStatus(422)->assertJsonPath('code', 'EMPTY_ORDER_SELECTION');

        // null
        $res3 = $this->actingAs($this->admin, 'sanctum')
            ->postJson('/api/admin/orders/batch-print', ['order_ids' => null]);
        $res3->assertStatus(422)->assertJsonPath('code', 'EMPTY_ORDER_SELECTION');
    }

    /**
     * TC-04.07: Giới hạn số đơn một lần in (Decision D-08: 50 PASS, 51 -> 422 TOO_MANY_ORDERS, 1000 blocked).
     */
    public function test_tc_04_07_batch_print_limits(): void
    {
        $orders = [];
        for ($i = 0; $i < 50; $i++) {
            $orders[] = $this->createOrder();
        }

        $fiftyIds = array_map(fn ($o) => $o->id, $orders);

        // 50 đơn: Thành công
        $res50 = $this->actingAs($this->admin, 'sanctum')
            ->postJson('/api/admin/orders/batch-print', [
                'order_ids' => $fiftyIds,
            ]);
        $res50->assertStatus(200)->assertJsonPath('count', 50);

        // 51 đơn: 422 TOO_MANY_ORDERS kèm hướng dẫn
        $fiftyOneIds = array_merge($fiftyIds, [99999999]);
        $res51 = $this->actingAs($this->admin, 'sanctum')
            ->postJson('/api/admin/orders/batch-print', [
                'order_ids' => $fiftyOneIds,
            ]);
        $res51->assertStatus(422)
            ->assertJsonPath('code', 'TOO_MANY_ORDERS');

        // 1000 đơn: Blocked 422 TOO_MANY_ORDERS mà không crash
        $thousandIds = range(1, 1000);
        $res1000 = $this->actingAs($this->admin, 'sanctum')
            ->postJson('/api/admin/orders/batch-print', [
                'order_ids' => $thousandIds,
            ]);
        $res1000->assertStatus(422)->assertJsonPath('code', 'TOO_MANY_ORDERS');
    }

    /**
     * TC-04.08: In không làm thay đổi bất kỳ dữ liệu nào của đơn hàng (Idempotent & Zero Side Effects).
     */
    public function test_tc_04_08_batch_print_has_zero_side_effects(): void
    {
        $orders = [];
        for ($i = 0; $i < 5; $i++) {
            $orders[] = $this->createOrder();
        }

        // Snapshot original order states and history count
        $snapshots = [];
        foreach ($orders as $o) {
            $snapshots[$o->id] = [
                'status' => $o->status,
                'payment_status' => $o->payment_status,
                'shipper_id' => $o->shipper_id,
                'updated_at' => (string) $o->updated_at,
                'history_count' => OrderStatusHistory::where('order_id', $o->id)->count(),
            ];
        }

        $orderIds = array_keys($snapshots);

        // Perform print twice
        $this->actingAs($this->admin, 'sanctum')
            ->postJson('/api/admin/orders/batch-print', ['order_ids' => $orderIds])
            ->assertStatus(200);

        $this->actingAs($this->admin, 'sanctum')
            ->postJson('/api/admin/orders/batch-print', ['order_ids' => $orderIds])
            ->assertStatus(200);

        // Verify database records are 100% identical
        foreach ($orders as $o) {
            $fresh = $o->fresh();
            $snap = $snapshots[$o->id];

            $this->assertEquals($snap['status'], $fresh->status);
            $this->assertEquals($snap['payment_status'], $fresh->payment_status);
            $this->assertEquals($snap['shipper_id'], $fresh->shipper_id);
            $this->assertEquals($snap['updated_at'], (string) $fresh->updated_at);
            $this->assertEquals($snap['history_count'], OrderStatusHistory::where('order_id', $o->id)->count());
        }
    }

    /**
     * TC-04.09 (P0): Phân quyền in phiếu (Unauthenticated: 401, Regular/Shipper: 403, Admin: 200).
     */
    public function test_tc_04_09_authorization_and_permission_enforcement(): void
    {
        $order = $this->createOrder();

        // 1. Không có token -> 401
        $resGuest = $this->postJson('/api/admin/orders/batch-print', [
            'order_ids' => [$order->id],
        ]);
        $resGuest->assertStatus(401);

        // 2. Regular user -> 403
        $resUser = $this->actingAs($this->regularUser, 'sanctum')
            ->postJson('/api/admin/orders/batch-print', [
                'order_ids' => [$order->id],
            ]);
        $resUser->assertStatus(403);

        // 3. Customer user (không có quyền orders.view trong Admin) -> 403
        $resCustomer = $this->actingAs($this->customerUser, 'sanctum')
            ->postJson('/api/admin/orders/batch-print', [
                'order_ids' => [$order->id],
            ]);
        $resCustomer->assertStatus(403);

        // 4. Admin có quyền -> 200
        $resAdmin = $this->actingAs($this->admin, 'sanctum')
            ->postJson('/api/admin/orders/batch-print', [
                'order_ids' => [$order->id],
            ]);
        $resAdmin->assertStatus(200);
    }
}
