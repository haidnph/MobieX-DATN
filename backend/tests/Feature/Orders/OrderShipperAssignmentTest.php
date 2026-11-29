<?php

namespace Tests\Feature\Orders;

use App\Models\Brand;
use App\Models\Category;
use App\Models\Inventory;
use App\Models\Order;
use App\Models\OrderItem;
use App\Models\OrderAssignmentHistory;
use App\Models\OrderRecipientHistory;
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
            'name' => 'Shipper Nguyễn Văn Giao',
            'email' => 'shipper1@mobiex.vn',
            'phone' => '0988000111',
            'is_active' => true,
        ]);
        $this->shipper1->assignRole('shipper');

        $this->shipper2 = User::factory()->create([
            'name' => 'Shipper Trần Văn Chuyển',
            'email' => 'shipper2@mobiex.vn',
            'phone' => '0988000222',
            'is_active' => true,
        ]);
        $this->shipper2->assignRole('shipper');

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
     * TC-03.05: Phân công rồi đổi nhân viên và lịch sử bất biến.
     */
    public function test_tc_03_05_assignment_reassignment_and_immutable_history(): void
    {
        $order = $this->createOrderForTest(['status' => 'confirmed', 'shipper_id' => null]);

        // 1. ADM-ORD-ASSIGN SHP1
        $assign1 = $this->actingAs($this->admin, 'sanctum')->postJson("/api/admin/orders/{$order->id}/assign", [
            'shipper_id' => $this->shipper1->id,
            'note' => 'Phân công đợt 1 cho shipper 1',
        ]);
        $assign1->assertOk()
            ->assertJsonPath('data.shipper.id', $this->shipper1->id);

        // 2. ADM-ORD-ASSIGN đổi sang SHP2
        $assign2 = $this->actingAs($this->admin, 'sanctum')->postJson("/api/admin/orders/{$order->id}/assign", [
            'shipper_id' => $this->shipper2->id,
            'note' => 'Điều chuyển cho shipper 2',
        ]);
        $assign2->assertOk()
            ->assertJsonPath('data.shipper.id', $this->shipper2->id);

        // 3. Kiểm tra danh sách của cả hai shipper
        $shp1List = $this->actingAs($this->shipper1, 'sanctum')->getJson('/api/shipper/orders');
        $shp1List->assertOk();
        $this->assertNotContains($order->id, collect($shp1List->json('data'))->pluck('id')->all());

        $shp2List = $this->actingAs($this->shipper2, 'sanctum')->getJson('/api/shipper/orders');
        $shp2List->assertOk();
        $this->assertContains($order->id, collect($shp2List->json('data'))->pluck('id')->all());

        // 4. Lịch sử có đủ 2 bản ghi bất biến (null -> SHP1) và (SHP1 -> SHP2)
        $historyRes = $this->actingAs($this->admin, 'sanctum')->getJson("/api/admin/orders/{$order->id}/assignment-history");
        $historyRes->assertOk();
        $records = $historyRes->json('data');

        $this->assertCount(2, $records);
        $this->assertNull($records[0]['from_shipper_id']);
        $this->assertSame($this->shipper1->id, $records[0]['to_shipper_id']);
        $adminId0 = is_array($records[0]['assigned_by']) ? $records[0]['assigned_by']['id'] : $records[0]['assigned_by'];
        $this->assertSame($this->admin->id, $adminId0);

        $this->assertSame($this->shipper1->id, $records[1]['from_shipper_id']);
        $this->assertSame($this->shipper2->id, $records[1]['to_shipper_id']);
        $adminId1 = is_array($records[1]['assigned_by']) ? $records[1]['assigned_by']['id'] : $records[1]['assigned_by'];
        $this->assertSame($this->admin->id, $adminId1);

        // 5. Không có API sửa hoặc xóa lịch sử (PUT/DELETE trả 404/405)
        $this->actingAs($this->admin, 'sanctum')->putJson("/api/admin/orders/{$order->id}/assignment-history", [])
            ->assertStatus(405);
        $this->actingAs($this->admin, 'sanctum')->deleteJson("/api/admin/orders/{$order->id}/assignment-history")
            ->assertStatus(405);
    }

    /**
     * TC-03.06: Phân công sai đối tượng (ngừng hoạt động, không có vai trò) hoặc sai trạng thái (hủy, hoàn tất).
     */
    public function test_tc_03_06_ineligible_shipper_or_invalid_status(): void
    {
        $order = $this->createOrderForTest(['status' => 'confirmed']);

        // 1. Shipper đã ngừng hoạt động (is_active = false) -> 422
        $inactiveShipper = User::factory()->create([
            'is_active' => false,
        ]);
        $inactiveShipper->assignRole('shipper');

        $resInactive = $this->actingAs($this->admin, 'sanctum')->postJson("/api/admin/orders/{$order->id}/assign", [
            'shipper_id' => $inactiveShipper->id,
        ]);
        $resInactive->assertUnprocessable()->assertJsonValidationErrors(['shipper_id']);

        // 2. Gán user không có vai trò shipper (customer U1 hoặc admin ADM1) -> 422
        $resNotShipper = $this->actingAs($this->admin, 'sanctum')->postJson("/api/admin/orders/{$order->id}/assign", [
            'shipper_id' => $this->customer->id,
        ]);
        $resNotShipper->assertUnprocessable()->assertJsonValidationErrors(['shipper_id']);

        // 3. Gán shipper cho đơn đã hủy hoặc đã hoàn tất -> 409
        $cancelledOrder = $this->createOrderForTest(['status' => 'cancelled']);
        $resCancel = $this->actingAs($this->admin, 'sanctum')->postJson("/api/admin/orders/{$cancelledOrder->id}/assign", [
            'shipper_id' => $this->shipper1->id,
        ]);
        $resCancel->assertStatus(409);

        $deliveredOrder = $this->createOrderForTest(['status' => 'delivered']);
        $resDelivered = $this->actingAs($this->admin, 'sanctum')->postJson("/api/admin/orders/{$deliveredOrder->id}/assign", [
            'shipper_id' => $this->shipper1->id,
        ]);
        $resDelivered->assertStatus(409);

        // 4. Đơn cũ của shipper đã nghỉ việc vẫn hiển thị người phụ trách lịch sử
        $oldDeliveredOrder = $this->createOrderForTest([
            'status' => 'delivered',
            'shipper_id' => $inactiveShipper->id,
        ]);
        $resOld = $this->actingAs($this->admin, 'sanctum')->getJson("/api/admin/orders/{$oldDeliveredOrder->id}");
        $resOld->assertOk()
            ->assertJsonPath('data.shipper.id', $inactiveShipper->id);
    }

    /**
     * TC-03.07 (P0): Shipper chỉ thấy và thao tác đơn của mình; cấm vào Admin; dữ liệu tối thiểu.
     */
    public function test_tc_03_07_shipper_access_control_and_least_privilege(): void
    {
        $order1 = $this->createOrderForTest(['shipper_id' => $this->shipper1->id]);
        $order2 = $this->createOrderForTest(['shipper_id' => $this->shipper2->id]);

        // 1. SHP1 gọi SHP-ORD-LIST: chỉ có order1, không có order2
        $listRes = $this->actingAs($this->shipper1, 'sanctum')->getJson('/api/shipper/orders');
        $listRes->assertOk();
        $ids = collect($listRes->json('data'))->pluck('id')->all();
        $this->assertContains($order1->id, $ids);
        $this->assertNotContains($order2->id, $ids);

        // Thao tác xem chi tiết hoặc cập nhật order2 của SHP2 -> 403
        $this->actingAs($this->shipper1, 'sanctum')->getJson("/api/shipper/orders/{$order2->id}")
            ->assertForbidden();

        $this->actingAs($this->shipper1, 'sanctum')->patchJson("/api/shipper/orders/{$order2->id}/status", [
            'status' => 'delivered',
        ])->assertForbidden();

        // 2. SHP1 gọi ADM-ORD-LIST -> 403
        $this->actingAs($this->shipper1, 'sanctum')->getJson('/api/admin/orders')
            ->assertForbidden();

        // 3. Đọc response của order1 qua SHP-ORD-DETAIL: chỉ có thông tin cần thiết giao hàng
        $detailRes = $this->actingAs($this->shipper1, 'sanctum')->getJson("/api/shipper/orders/{$order1->id}");
        $detailRes->assertOk()
            ->assertJsonPath('data.order_code', $order1->order_code)
            ->assertJsonPath('data.recipient.name', 'Người Nhận B')
            ->assertJsonPath('data.recipient.phone', '0988776655')
            ->assertJsonPath('data.recipient.address', 'Số 10 Phạm Hùng');

        $this->assertEquals(28030000, (float) $detailRes->json('data.cod_amount_to_collect'));

        // KHÔNG CÓ email người đặt, voucher, chi phí vốn hay thông tin tài khoản buyer
        $detailRes->assertJsonMissingPath('data.buyer')
            ->assertJsonMissingPath('data.customer_email')
            ->assertJsonMissingPath('data.coupon')
            ->assertJsonMissingPath('data.discount_amount')
            ->assertJsonMissingPath('data.items.0.cost_price');
    }

    /**
     * TC-03.08: Thông tin người nhận nhất quán giữa Admin, Print và Shipper; sửa theo trạng thái.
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

        // 1. Kiểm tra nhất quán ở cả 3 nơi
        $admGet = $this->actingAs($this->admin, 'sanctum')->getJson("/api/admin/orders/{$order->id}");
        $admPrint = $this->actingAs($this->admin, 'sanctum')->getJson("/api/admin/orders/{$order->id}/print");
        $shpGet = $this->actingAs($this->shipper1, 'sanctum')->getJson("/api/shipper/orders/{$order->id}");

        $this->assertSame('Tên Gốc', $admGet->json('data.recipient.name'));
        $this->assertSame('Tên Gốc', $admPrint->json('data.recipient.name'));
        $this->assertSame('Tên Gốc', $shpGet->json('data.recipient.name'));

        // 2. ADM-ORD-RECIPIENT sửa khi đơn ở PREPARING (confirmed) -> 200
        $updateRes = $this->actingAs($this->admin, 'sanctum')->patchJson("/api/admin/orders/{$order->id}/recipient", [
            'name' => 'Tên Đã Sửa Mới',
            'phone' => '+84988333444',
            'address' => 'Số 88 Trần Duy Hưng',
        ]);
        $updateRes->assertOk();

        // Cả 3 nơi đều đồng bộ tên mới
        $admGetAfter = $this->actingAs($this->admin, 'sanctum')->getJson("/api/admin/orders/{$order->id}");
        $admPrintAfter = $this->actingAs($this->admin, 'sanctum')->getJson("/api/admin/orders/{$order->id}/print");
        $shpGetAfter = $this->actingAs($this->shipper1, 'sanctum')->getJson("/api/shipper/orders/{$order->id}");

        $this->assertSame('Tên Đã Sửa Mới', $admGetAfter->json('data.recipient.name'));
        $this->assertSame('Tên Đã Sửa Mới', $admPrintAfter->json('data.recipient.name'));
        $this->assertSame('Tên Đã Sửa Mới', $shpGetAfter->json('data.recipient.name'));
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
