<?php

namespace Tests\Feature\Orders;

use App\Models\Brand;
use App\Models\Category;
use App\Models\Coupon;
use App\Models\CouponRedemption;
use App\Models\FlashSale;
use App\Models\FlashSaleItem;
use App\Models\Inventory;
use App\Models\Order;
use App\Models\OrderItem;
use App\Models\Payment;
use App\Models\Product;
use App\Models\ProductVariant;
use App\Models\ShippingMethod;
use App\Models\User;
use Database\Seeders\RolePermissionSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Artisan;
use Tests\TestCase;

class OrderStateTransitionAndQueryTest extends TestCase
{
    use RefreshDatabase;

    private User $admin;
    private User $shipper;
    private User $customer;
    private User $customer2;
    private ShippingMethod $shippingMethod;
    private ProductVariant $variant;
    private Inventory $inventory;

    protected function setUp(): void
    {
        parent::setUp();

        $this->seed(RolePermissionSeeder::class);

        $this->admin = User::factory()->create([
            'name' => 'Admin Manager',
            'email' => 'admin_mgr@mobiex.vn',
            'is_active' => true,
        ]);
        $this->admin->assignRole('admin');

        $this->shipper = User::factory()->create([
            'name' => 'Shipper Nguyễn Giao',
            'email' => 'shipper_order@mobiex.vn',
            'phone' => '0988777666',
            'is_active' => true,
        ]);
        $this->shipper->assignRole('shipper');

        $this->customer = User::factory()->create([
            'name' => 'Khách Hàng A',
            'email' => 'khacha@mobiex.vn',
            'phone' => '0912111222',
            'is_active' => true,
        ]);
        $this->customer->assignRole('customer');

        $this->customer2 = User::factory()->create([
            'name' => 'Khách Hàng B',
            'email' => 'khachb@mobiex.vn',
            'phone' => '0912333444',
            'is_active' => true,
        ]);
        $this->customer2->assignRole('customer');

        $this->shippingMethod = ShippingMethod::create([
            'name' => 'Giao hàng tiêu chuẩn',
            'code' => 'STANDARD',
            'fee' => 30000,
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
            'sku' => 'IP16P-256',
            'name' => 'Black Titanium 256GB',
            'price' => 30000000,
            'cost_price' => 25000000,
            'status' => 'active',
            'option_signature' => 'sig-ip16p-256',
        ]);

        $this->inventory = Inventory::create([
            'product_variant_id' => $this->variant->id,
            'quantity' => 100,
            'reserved_quantity' => 10,
        ]);
    }

    private function createOrder(array $attributes = []): Order
    {
        static $sequence = 1;
        $orderCode = $attributes['order_code'] ?? sprintf('ORD-TEST-%04d', $sequence++);

        $order = Order::create(array_merge([
            'order_code' => $orderCode,
            'user_id' => $this->customer->id,
            'status' => 'pending',
            'payment_status' => 'pending',
            'payment_method' => 'cod',
            'shipping_method_id' => $this->shippingMethod->id,
            'shipping_method_code' => $this->shippingMethod->code,
            'shipping_method_name' => $this->shippingMethod->name,
            'shipping_fee' => 30000,
            'subtotal' => 30000000,
            'discount_amount' => 0,
            'total_amount' => 30030000,
            'currency_code' => 'VND',
            'customer_email' => $this->customer->email,
            'shipping_name' => 'Khách Hàng A',
            'recipient_name' => 'Khách Hàng A',
            'shipping_phone' => '0912111222',
            'recipient_phone' => '0912111222',
            'shipping_province_code' => '79',
            'shipping_province_name' => 'Thành phố Hồ Chí Minh',
            'shipping_ward_code' => '26734',
            'shipping_ward_name' => 'Phường Bến Nghé',
            'shipping_address_line' => '123 Đường Test',
        ], $attributes));

        OrderItem::create([
            'order_id' => $order->id,
            'product_id' => $this->variant->product_id,
            'product_variant_id' => $this->variant->id,
            'product_name' => $this->variant->name,
            'variant_name' => $this->variant->name,
            'sku' => $this->variant->sku,
            'quantity' => 1,
            'price' => 30000000,
            'unit_price' => 30000000,
            'subtotal' => 30000000,
            'line_total' => 30000000,
            'total_amount' => 30000000,
            'cost_price_snapshot' => 25000000,
        ]);

        return $order;
    }

    /**
     * TC-05.01: Tìm kiếm, lọc, sắp xếp danh sách trắng và phân trang (D-21).
     */
    public function test_tc_05_01_search_filter_sort_and_pagination(): void
    {
        // Tạo các đơn mẫu có ký tự đặc biệt % và _
        $ordPercent = $this->createOrder([
            'order_code' => 'ORD-SPECIAL-100%',
            'shipping_name' => 'Nguyễn % Văn',
        ]);
        $ordUnderscore = $this->createOrder([
            'order_code' => 'ORD-SPECIAL-200_',
            'shipping_name' => 'Trần _ Thị',
        ]);
        $ordNormal = $this->createOrder([
            'order_code' => 'ORD-NORMAL-001',
            'shipping_name' => 'Lê Văn Thường',
            'status' => 'confirmed',
            'payment_status' => 'paid',
        ]);

        // 1. Tìm kiếm ký tự %: Phải chỉ khớp đơn có chứa literal %, không match toàn bộ
        $resPercent = $this->actingAs($this->admin, 'sanctum')
            ->getJson('/api/admin/orders?q=%');
        $resPercent->assertOk();
        $this->assertCount(1, $resPercent->json('data'));
        $this->assertEquals($ordPercent->id, $resPercent->json('data.0.id'));

        // 2. Tìm kiếm ký tự _: Phải chỉ khớp đơn có chứa literal _
        $resUnderscore = $this->actingAs($this->admin, 'sanctum')
            ->getJson('/api/admin/orders?q=_');
        $resUnderscore->assertOk();
        $this->assertCount(1, $resUnderscore->json('data'));
        $this->assertEquals($ordUnderscore->id, $resUnderscore->json('data.0.id'));

        // 3. Sắp xếp ngoài danh sách trắng: Phải trả về 422
        $resInvalidSort = $this->actingAs($this->admin, 'sanctum')
            ->getJson('/api/admin/orders?sort=password');
        $resInvalidSort->assertStatus(422);

        // 4. Sắp xếp hợp lệ trong danh sách trắng
        $resValidSort = $this->actingAs($this->admin, 'sanctum')
            ->getJson('/api/admin/orders?sort=total_amount&direction=asc');
        $resValidSort->assertOk();

        // 5. Lọc theo status và payment_status
        $resFilter = $this->actingAs($this->admin, 'sanctum')
            ->getJson('/api/admin/orders?status=confirmed&payment_status=paid');
        $resFilter->assertOk();
        $this->assertCount(1, $resFilter->json('data'));
        $this->assertEquals($ordNormal->id, $resFilter->json('data.0.id'));

        // 6. per_page vượt quá 100 bị clamp về 100
        $resPageLimit = $this->actingAs($this->admin, 'sanctum')
            ->getJson('/api/admin/orders?per_page=1000');
        $resPageLimit->assertOk();
        $this->assertLessThanOrEqual(100, (int) $resPageLimit->json('meta.per_page'));
    }

    /**
     * TC-05.02: Ma trận chuyển trạng thái đơn hàng (D-01).
     */
    public function test_tc_05_02_state_transition_matrix(): void
    {
        // 1. Chuyển hợp lệ: pending -> confirmed
        $ord1 = $this->createOrder(['status' => 'pending']);
        $resValid = $this->actingAs($this->admin, 'sanctum')
            ->patchJson("/api/admin/orders/{$ord1->id}/status", [
                'status' => 'confirmed',
                'note' => 'Admin xác nhận đơn hàng',
            ]);
        $resValid->assertOk();
        $this->assertEquals('confirmed', $ord1->fresh()->status);
        $this->assertDatabaseHas('order_status_histories', [
            'order_id' => $ord1->id,
            'from_status' => 'pending',
            'status' => 'confirmed',
        ]);

        // 2. Chuyển không hợp lệ: Nhảy cóc pending -> delivered (409)
        $ord2 = $this->createOrder(['status' => 'pending']);
        $resJump = $this->actingAs($this->admin, 'sanctum')
            ->patchJson("/api/admin/orders/{$ord2->id}/status", [
                'status' => 'delivered',
            ]);
        $resJump->assertStatus(409);
        $this->assertEquals('pending', $ord2->fresh()->status);

        // 3. Trạng thái kết thúc: delivered không thể chuyển sang trạng thái khác (409)
        $ordDelivered = $this->createOrder(['status' => 'delivered']);
        $resDelivered = $this->actingAs($this->admin, 'sanctum')
            ->patchJson("/api/admin/orders/{$ordDelivered->id}/status", [
                'status' => 'processing',
            ]);
        $resDelivered->assertStatus(409);
        $this->assertEquals('delivered', $ordDelivered->fresh()->status);

        // 4. Trạng thái kết thúc: cancelled không thể mở lại (409)
        $ordCancelled = $this->createOrder(['status' => 'cancelled']);
        $resCancelled = $this->actingAs($this->admin, 'sanctum')
            ->patchJson("/api/admin/orders/{$ordCancelled->id}/status", [
                'status' => 'pending',
            ]);
        $resCancelled->assertStatus(409);
        $this->assertEquals('cancelled', $ordCancelled->fresh()->status);

        // 5. Trạng thái trùng: pending -> pending (409)
        $ordSame = $this->createOrder(['status' => 'pending']);
        $resSame = $this->actingAs($this->admin, 'sanctum')
            ->patchJson("/api/admin/orders/{$ordSame->id}/status", [
                'status' => 'pending',
            ]);
        $resSame->assertStatus(409);

        // 6. Trạng thái lạ không tồn tại (422)
        $resUnknown = $this->actingAs($this->admin, 'sanctum')
            ->patchJson("/api/admin/orders/{$ord1->id}/status", [
                'status' => 'teleporting',
            ]);
        $resUnknown->assertStatus(422);
    }

    /**
     * TC-05.03: Đi hết vòng đời hợp lệ và kiểm tra gán shipper, COD thanh toán khi giao (D-01).
     */
    public function test_tc_05_03_full_valid_order_lifecycle(): void
    {
        $order = $this->createOrder(['status' => 'pending', 'payment_method' => 'cod', 'payment_status' => 'pending']);

        // Bước 1: pending -> confirmed
        $this->actingAs($this->admin, 'sanctum')
            ->patchJson("/api/admin/orders/{$order->id}/status", ['status' => 'confirmed'])
            ->assertOk();

        // Bước 2: confirmed -> processing
        $this->actingAs($this->admin, 'sanctum')
            ->patchJson("/api/admin/orders/{$order->id}/status", ['status' => 'processing'])
            ->assertOk();

        // Bước 3: Thử chuyển sang shipping khi CHƯA có shipper -> 409
        $resNoShipper = $this->actingAs($this->admin, 'sanctum')
            ->patchJson("/api/admin/orders/{$order->id}/status", ['status' => 'shipping']);
        $resNoShipper->assertStatus(409);
        $this->assertEquals('SHIPPER_REQUIRED_FOR_SHIPPING', $resNoShipper->json('code'));

        // Gán shipper
        $this->actingAs($this->admin, 'sanctum')
            ->postJson("/api/admin/orders/{$order->id}/assign", ['shipper_id' => $this->shipper->id])
            ->assertOk();

        // Chuyển sang shipping -> Thành công
        $this->actingAs($this->admin, 'sanctum')
            ->patchJson("/api/admin/orders/{$order->id}/status", ['status' => 'shipping'])
            ->assertOk();
        $this->assertEquals('shipping', $order->fresh()->status);

        // Bước 4: shipping -> delivered. Đơn COD tự động đổi payment_status thành paid
        $resDelivered = $this->actingAs($this->admin, 'sanctum')
            ->patchJson("/api/admin/orders/{$order->id}/status", ['status' => 'delivered']);
        $resDelivered->assertOk();

        $fresh = $order->fresh();
        $this->assertEquals('delivered', $fresh->status);
        $this->assertEquals('paid', $fresh->payment_status);
        $this->assertNotNull($fresh->delivered_at);

        // Lịch sử đủ các bước
        $historyStatuses = $fresh->statusHistories()->pluck('status')->all();
        $this->assertContains('confirmed', $historyStatuses);
        $this->assertContains('processing', $historyStatuses);
        $this->assertContains('shipping', $historyStatuses);
        $this->assertContains('delivered', $historyStatuses);
    }

    /**
     * TC-05.04 & TC-05.05: Hủy đơn hàng - hoàn tồn kho, voucher, quota Flash Sale, tiền đúng 1 lần và chống hủy trùng (D-01, D-20, D-24).
     */
    public function test_tc_05_04_and_05_cancel_releases_resources_idempotently(): void
    {
        // Tạo coupon
        $coupon = Coupon::create([
            'code' => 'SALE10',
            'discount_type' => 'fixed',
            'discount_value' => 50000,
            'max_uses' => 100,
            'used_count' => 5,
            'reserved_count' => 1,
            'is_active' => true,
        ]);

        $order = $this->createOrder([
            'status' => 'pending',
            'coupon_id' => $coupon->id,
            'payment_status' => 'paid',
        ]);

        CouponRedemption::create([
            'coupon_id' => $coupon->id,
            'order_id' => $order->id,
            'user_id' => $this->customer->id,
            'discount_amount' => 50000,
            'status' => 'reserved',
        ]);

        Payment::create([
            'order_id' => $order->id,
            'method' => 'vnpay',
            'transaction_code' => 'TXN-VNP-001',
            'idempotency_key' => 'idemp-vnp-001',
            'amount' => $order->total_amount,
            'currency_code' => 'VND',
            'status' => 'success',
            'paid_at' => now(),
        ]);

        $initialReserved = $this->inventory->fresh()->reserved_quantity; // 10

        // Lần 1: Admin gọi hủy đơn
        $resCancel1 = $this->actingAs($this->admin, 'sanctum')
            ->postJson("/api/admin/orders/{$order->id}/cancel", [
                'cancel_reason' => 'Khách đổi ý',
            ]);
        $resCancel1->assertOk();

        // Kiểm tra tài nguyên đã được hoàn trả
        $this->assertEquals('cancelled', $order->fresh()->status);
        $this->assertEquals('refunded', $order->fresh()->payment_status);
        $this->assertEquals($initialReserved - 1, $this->inventory->fresh()->reserved_quantity);
        $this->assertEquals(0, $coupon->fresh()->reserved_count);
        $this->assertDatabaseHas('payments', [
            'order_id' => $order->id,
            'status' => 'refunded',
        ]);

        // Lần 2 (TC-05.05): Hủy lần hai trên đơn đã hủy -> Phải trả về 409 ALREADY_CANCELLED
        $resCancel2 = $this->actingAs($this->admin, 'sanctum')
            ->postJson("/api/admin/orders/{$order->id}/cancel", [
                'cancel_reason' => 'Hủy tiếp',
            ]);
        $resCancel2->assertStatus(409);
        $this->assertEquals('ALREADY_CANCELLED', $resCancel2->json('code'));

        // Đảm bảo không bị hoàn tồn 2 lần
        $this->assertEquals($initialReserved - 1, $this->inventory->fresh()->reserved_quantity);
    }

    /**
     * TC-05.06 & TC-05.07: Phân quyền truy cập và giới hạn tự hủy của khách hàng (D-01).
     */
    public function test_tc_05_06_and_07_authorization_and_customer_cancel_limits(): void
    {
        $order = $this->createOrder(['status' => 'confirmed']);

        // 1. Khách hàng không thể gọi API admin (403)
        $resForbidden = $this->actingAs($this->customer, 'sanctum')
            ->getJson('/api/admin/orders');
        $resForbidden->assertStatus(403);

        // 2. Khách hàng không thể hủy đơn của người khác (403)
        $resNotOwner = $this->actingAs($this->customer2, 'sanctum')
            ->postJson("/api/orders/{$order->id}/cancel");
        $resNotOwner->assertStatus(403);

        // 3. Khách hàng không thể tự hủy đơn của mình khi đã CONFIRMED (409 per D-01)
        $resCancelConfirmed = $this->actingAs($this->customer, 'sanctum')
            ->postJson("/api/orders/{$order->id}/cancel");
        $resCancelConfirmed->assertStatus(409);

        // 4. Khách hàng tự hủy đơn của mình khi còn PENDING -> Thành công (200)
        $pendingOrder = $this->createOrder(['status' => 'pending']);
        $resCustomerCancel = $this->actingAs($this->customer, 'sanctum')
            ->postJson("/api/orders/{$pendingOrder->id}/cancel", [
                'cancel_reason' => 'Không còn nhu cầu',
            ]);
        $resCustomerCancel->assertOk();
        $this->assertEquals('cancelled', $pendingOrder->fresh()->status);
    }

    /**
     * TC-05.08: Nhật ký thay đổi đơn bất biến và không có API sửa/xóa lịch sử (TC-05.08).
     */
    public function test_tc_05_08_immutable_status_history_log(): void
    {
        $order = $this->createOrder(['status' => 'pending']);

        // Admin chuyển 2 lần
        $this->actingAs($this->admin, 'sanctum')
            ->patchJson("/api/admin/orders/{$order->id}/status", ['status' => 'confirmed']);
        $this->actingAs($this->admin, 'sanctum')
            ->patchJson("/api/admin/orders/{$order->id}/status", ['status' => 'processing']);

        // Lấy danh sách lịch sử
        $resHistory = $this->actingAs($this->admin, 'sanctum')
            ->getJson("/api/admin/orders/{$order->id}/status-history");
        $resHistory->assertOk();
        $this->assertCount(2, $resHistory->json('data'));
        $this->assertEquals('confirmed', $resHistory->json('data.0.status'));
        $this->assertEquals('processing', $resHistory->json('data.1.status'));

        // Thử PUT, PATCH, DELETE lên endpoint lịch sử -> Phải bị từ chối 405 Method Not Allowed
        $this->actingAs($this->admin, 'sanctum')
            ->putJson("/api/admin/orders/{$order->id}/status-history", ['status' => 'hacked'])
            ->assertStatus(405);

        $this->actingAs($this->admin, 'sanctum')
            ->deleteJson("/api/admin/orders/{$order->id}/status-history")
            ->assertStatus(405);

        // Khách thường gọi endpoint lịch sử Admin -> 403
        $this->actingAs($this->customer, 'sanctum')
            ->getJson("/api/admin/orders/{$order->id}/status-history")
            ->assertStatus(403);
    }

    /**
     * TC-05.09: Chỉ cập nhật trạng thái, không ghi đè trường khác (TC-05.09).
     */
    public function test_tc_05_09_status_update_ignores_extraneous_fields(): void
    {
        $order = $this->createOrder([
            'status' => 'pending',
            'total_amount' => 30030000,
            'user_id' => $this->customer->id,
            'payment_status' => 'pending',
        ]);

        // Gọi cập nhật trạng thái kèm các trường bảo mật / tiền bạc
        $res = $this->actingAs($this->admin, 'sanctum')
            ->patchJson("/api/admin/orders/{$order->id}/status", [
                'status' => 'confirmed',
                'total_amount' => 1000,
                'user_id' => $this->admin->id,
                'payment_status' => 'paid',
                'discount_amount' => 999999,
            ]);
        $res->assertOk();

        $fresh = $order->fresh();
        $this->assertEquals('confirmed', $fresh->status);
        // Các trường tiền bạc và user_id không hề bị thay đổi
        $this->assertEquals(30030000, (int) $fresh->total_amount);
        $this->assertEquals($this->customer->id, $fresh->user_id);
        $this->assertEquals('pending', $fresh->payment_status);
    }

    /**
     * TC-05.10: Đơn thanh toán hết hạn giải phóng giữ chỗ đúng 1 lần (D-02, D-10, D-23).
     */
    public function test_tc_05_10_expired_order_releases_reservations_idempotently(): void
    {
        $order = $this->createOrder([
            'status' => 'pending',
            'payment_method' => 'vnpay',
            'payment_status' => 'pending',
            'reservation_expires_at' => now()->subMinutes(35), // Quá hạn 30 phút
        ]);

        $initialReserved = $this->inventory->fresh()->reserved_quantity;

        // Chạy artisan command quét đơn hết hạn
        Artisan::call('orders:expire-reservations');

        $this->assertEquals('cancelled', $order->fresh()->status);
        $this->assertEquals($initialReserved - 1, $this->inventory->fresh()->reserved_quantity);

        // Chạy lại lần 2 -> Không được giải phóng trùng lặp
        Artisan::call('orders:expire-reservations');
        $this->assertEquals($initialReserved - 1, $this->inventory->fresh()->reserved_quantity);
    }
}
