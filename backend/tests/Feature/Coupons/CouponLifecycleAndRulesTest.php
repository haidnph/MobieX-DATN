<?php

namespace Tests\Feature\Coupons;

use App\Models\Brand;
use App\Models\Cart;
use App\Models\CartItem;
use App\Models\Category;
use App\Models\Coupon;
use App\Models\Inventory;
use App\Models\Order;
use App\Models\Product;
use App\Models\ProductVariant;
use App\Models\ShippingMethod;
use App\Models\User;
use Database\Seeders\RolePermissionSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Tests\TestCase;

class CouponLifecycleAndRulesTest extends TestCase
{
    use RefreshDatabase;

    private User $admin;

    private User $customer1;

    private User $customer2;

    private ShippingMethod $shippingMethod;

    private Category $categoryPhones;

    private Category $categoryAccessories;

    private ProductVariant $variantPhone;

    private ProductVariant $variantAccessory;

    private Inventory $inventoryPhone;

    private Inventory $inventoryAccessory;

    protected function setUp(): void
    {
        parent::setUp();

        $this->seed(RolePermissionSeeder::class);

        $this->admin = User::factory()->create([
            'name' => 'Admin Coupon Manager',
            'email' => 'admin_coupon@mobiex.vn',
            'is_active' => true,
        ]);
        $this->admin->assignRole('admin');

        $this->customer1 = User::factory()->create([
            'name' => 'Khách Hàng 1',
            'email' => 'customer1@mobiex.vn',
            'is_active' => true,
        ]);
        $this->customer1->assignRole('customer');

        $this->customer2 = User::factory()->create([
            'name' => 'Khách Hàng 2',
            'email' => 'customer2@mobiex.vn',
            'is_active' => true,
        ]);
        $this->customer2->assignRole('customer');

        $this->shippingMethod = ShippingMethod::create([
            'name' => 'Tiêu chuẩn',
            'code' => 'STANDARD',
            'fee' => 30000,
            'is_active' => true,
        ]);

        $brand = Brand::create(['name' => 'Apple', 'slug' => 'apple', 'is_active' => true]);

        $this->categoryPhones = Category::create(['name' => 'Phones', 'slug' => 'phones', 'is_active' => true]);
        $this->categoryAccessories = Category::create(['name' => 'Accessories', 'slug' => 'accessories', 'is_active' => true]);

        $productPhone = Product::create([
            'category_id' => $this->categoryPhones->id,
            'brand_id' => $brand->id,
            'product_type' => 'phone',
            'name' => 'iPhone 16 Pro',
            'slug' => 'iphone-16-pro',
            'status' => 'active',
        ]);

        $this->variantPhone = ProductVariant::create([
            'product_id' => $productPhone->id,
            'sku' => 'IP16P-TEST',
            'name' => '128GB Black',
            'price' => 30000000,
            'cost_price' => 25000000,
            'status' => 'active',
            'option_signature' => 'sig-ip16p-test',
        ]);

        $this->inventoryPhone = Inventory::create([
            'product_variant_id' => $this->variantPhone->id,
            'quantity' => 100,
            'reserved_quantity' => 0,
        ]);

        $productAcc = Product::create([
            'category_id' => $this->categoryAccessories->id,
            'brand_id' => $brand->id,
            'product_type' => 'accessory',
            'name' => 'Củ sạc 20W',
            'slug' => 'cu-sac-20w',
            'status' => 'active',
        ]);

        $this->variantAccessory = ProductVariant::create([
            'product_id' => $productAcc->id,
            'sku' => 'ACC-20W-TEST',
            'name' => 'Trắng',
            'price' => 500000,
            'cost_price' => 300000,
            'status' => 'active',
            'option_signature' => 'sig-acc-20w-test',
        ]);

        $this->inventoryAccessory = Inventory::create([
            'product_variant_id' => $this->variantAccessory->id,
            'quantity' => 100,
            'reserved_quantity' => 0,
        ]);
    }

    private function createCoupon(array $overrides = []): Coupon
    {
        static $seq = 1;
        $code = $overrides['code'] ?? 'COUPON'.($seq++);

        return Coupon::create(array_merge([
            'code' => strtoupper($code),
            'name' => 'Giảm giá kiểm thử',
            'discount_type' => 'percent',
            'discount_value' => 10,
            'min_order_amount' => 0,
            'usage_limit' => 100,
            'used_count' => 0,
            'reserved_count' => 0,
            'is_active' => true,
        ], $overrides));
    }

    private function addVariantToCart(User $user, ProductVariant $variant, int $qty = 1): Cart
    {
        $cart = Cart::firstOrCreate(['user_id' => $user->id, 'status' => 'active']);
        CartItem::create([
            'cart_id' => $cart->id,
            'product_variant_id' => $variant->id,
            'quantity' => $qty,
            'price_snapshot' => $variant->price,
        ]);

        return $cart;
    }

    /**
     * TC-07.01: Không xóa cứng voucher thông thường, chỉ ngừng hoặc kích hoạt lại (D-03).
     */
    public function test_tc_07_01_cannot_hard_delete_coupon_returns_409(): void
    {
        $coupon = $this->createCoupon(['code' => 'NODELETE']);

        // Gọi lệnh DELETE bằng Admin
        $res = $this->actingAs($this->admin, 'sanctum')
            ->deleteJson("/api/admin/coupons/{$coupon->id}");

        // D-03: Tuyệt đối không xóa cứng, trả về 409
        $res->assertStatus(409);
        $this->assertEquals('COUPON_CANNOT_BE_DELETED', $res->json('code'));

        // Kiểm tra trong database bản ghi vẫn tồn tại nguyên vẹn
        $this->assertDatabaseHas('coupons', ['id' => $coupon->id, 'code' => 'NODELETE']);
    }

    /**
     * TC-07.02 & TC-07.05: Ngừng mã và kích hoạt lại mã giảm giá (D-02, D-03).
     */
    public function test_tc_07_02_and_05_deactivate_and_reactivate_coupon(): void
    {
        $coupon = $this->createCoupon(['code' => 'TOGGLE10']);
        $this->addVariantToCart($this->customer1, $this->variantPhone, 1);

        // 1. Admin ngừng kích hoạt mã
        $deactivateRes = $this->actingAs($this->admin, 'sanctum')
            ->postJson("/api/admin/coupons/{$coupon->id}/deactivate");
        $deactivateRes->assertOk();
        $this->assertFalse($coupon->fresh()->is_active);

        // 2. Khách hàng kiểm tra giỏ hàng với mã đã ngừng -> bị đánh dấu không hợp lệ
        $cartRes = $this->actingAs($this->customer1, 'sanctum')
            ->getJson('/api/cart?coupon_code=TOGGLE10');
        $cartRes->assertOk();
        $this->assertNotNull($cartRes->json('data.coupon_invalid_reason'));
        $this->assertEquals(0, $cartRes->json('data.discount_amount'));

        // 3. Khách hàng cố tình checkout với mã đã ngừng -> nhận 422 COUPON_INACTIVE
        $checkoutRes = $this->actingAs($this->customer1, 'sanctum')
            ->postJson('/api/orders', [
                'shipping_name' => 'Người Nhận',
                'shipping_phone' => '0912111222',
                'shipping_address_line' => '123 Đường Test',
                'shipping_method_id' => $this->shippingMethod->id,
                'payment_method' => 'cod',
                'coupon_code' => 'TOGGLE10',
            ]);
        $checkoutRes->assertStatus(422);
        $this->assertEquals('COUPON_INACTIVE', $checkoutRes->json('code'));

        // 4. Admin kích hoạt lại mã
        $activateRes = $this->actingAs($this->admin, 'sanctum')
            ->postJson("/api/admin/coupons/{$coupon->id}/activate");
        $activateRes->assertOk();
        $this->assertTrue($coupon->fresh()->is_active);

        // 5. Khách hàng checkout lại -> Thành công (201)
        $checkoutSuccessRes = $this->actingAs($this->customer1, 'sanctum')
            ->postJson('/api/orders', [
                'shipping_name' => 'Người Nhận',
                'shipping_phone' => '0912111222',
                'shipping_address_line' => '123 Đường Test',
                'shipping_method_id' => $this->shippingMethod->id,
                'payment_method' => 'cod',
                'coupon_code' => 'TOGGLE10',
            ]);
        $checkoutSuccessRes->assertCreated();
    }

    /**
     * TC-07.04: Đơn đã tạo không đổi khi mã bị ngừng hoặc sửa (D-03).
     */
    public function test_tc_07_04_order_preserves_coupon_snapshot_when_coupon_modified(): void
    {
        $coupon = $this->createCoupon([
            'code' => 'SNAPSHOT10',
            'discount_type' => 'percent',
            'discount_value' => 10,
        ]);

        $this->addVariantToCart($this->customer1, $this->variantPhone, 1);

        // Đặt hàng thành công với voucher 10%
        $orderRes = $this->actingAs($this->customer1, 'sanctum')
            ->postJson('/api/orders', [
                'shipping_name' => 'Người Nhận',
                'shipping_phone' => '0912111222',
                'shipping_address_line' => '123 Đường Test',
                'shipping_method_id' => $this->shippingMethod->id,
                'payment_method' => 'cod',
                'coupon_code' => 'SNAPSHOT10',
            ]);
        $orderRes->assertCreated();
        $orderId = $orderRes->json('data.id');

        $order = Order::findOrFail($orderId);
        $originalDiscount = (float) $order->discount_amount;
        $originalTotal = (float) $order->total_amount;
        $this->assertGreaterThan(0, $originalDiscount);

        // Admin sửa voucher (giảm từ 10% xuống 5%) và ngừng hoạt động
        $coupon->update([
            'discount_value' => 5,
            'is_active' => false,
        ]);

        // Kiểm tra snapshot đơn hàng trong DB không bị thay đổi
        $freshOrder = $order->fresh();
        $this->assertEquals('SNAPSHOT10', $freshOrder->coupon_code);
        $this->assertEquals($originalDiscount, (float) $freshOrder->discount_amount);
        $this->assertEquals($originalTotal, (float) $freshOrder->total_amount);
    }

    /**
     * TC-07.06: Hiệu lực theo thời gian và lượt dùng (D-02, D-07).
     */
    public function test_tc_07_06_time_validity_and_quota_boundaries(): void
    {
        $now = Carbon::parse('2026-11-29 14:00:00');
        Carbon::setTestNow($now);

        $couponTime = $this->createCoupon([
            'code' => 'TIMEWINDOW',
            'start_at' => $now->copy()->addMinutes(10),
            'end_at' => $now->copy()->addMinutes(60),
        ]);

        $this->addVariantToCart($this->customer1, $this->variantPhone, 1);

        // 1. Áp dụng trước thời gian bắt đầu (start - 1s) -> 422 COUPON_NOT_STARTED
        Carbon::setTestNow($now->copy()->addMinutes(10)->subSecond());
        $resEarly = $this->actingAs($this->customer1, 'sanctum')
            ->postJson('/api/cart/apply-coupon', ['coupon_code' => 'TIMEWINDOW']);
        $resEarly->assertStatus(422);
        $this->assertEquals('COUPON_NOT_STARTED', $resEarly->json('code'));

        // 2. Áp dụng đúng thời điểm bắt đầu (start) -> 200 Thành công
        Carbon::setTestNow($now->copy()->addMinutes(10));
        $resStart = $this->actingAs($this->customer1, 'sanctum')
            ->postJson('/api/cart/apply-coupon', ['coupon_code' => 'TIMEWINDOW']);
        $resStart->assertOk();

        // 3. Áp dụng tại thời điểm trước kết thúc 1s (end - 1s) -> 200 Thành công
        Carbon::setTestNow($now->copy()->addMinutes(60)->subSecond());
        $resEndNear = $this->actingAs($this->customer1, 'sanctum')
            ->postJson('/api/cart/apply-coupon', ['coupon_code' => 'TIMEWINDOW']);
        $resEndNear->assertOk();

        // 4. Áp dụng đúng thời điểm kết thúc trở đi (end) -> 422 COUPON_EXPIRED
        Carbon::setTestNow($now->copy()->addMinutes(60));
        $resExpired = $this->actingAs($this->customer1, 'sanctum')
            ->postJson('/api/cart/apply-coupon', ['coupon_code' => 'TIMEWINDOW']);
        $resExpired->assertStatus(422);
        $this->assertEquals('COUPON_EXPIRED', $resExpired->json('code'));

        // 5. Kiểm tra mã hết lượt sử dụng -> 422 COUPON_EXHAUSTED
        Carbon::setTestNow($now->copy()->addMinutes(20));
        $couponExhausted = $this->createCoupon([
            'code' => 'EXHAUSTED',
            'usage_limit' => 5,
            'used_count' => 5,
        ]);
        $resExhausted = $this->actingAs($this->customer1, 'sanctum')
            ->postJson('/api/cart/apply-coupon', ['coupon_code' => 'EXHAUSTED']);
        $resExhausted->assertStatus(422);
        $this->assertEquals('COUPON_EXHAUSTED', $resExhausted->json('code'));

        Carbon::setTestNow();
    }

    /**
     * TC-07.08: Idempotency-Key chống tạo đơn trùng khi timeout (D-23).
     */
    public function test_tc_07_08_idempotency_key_prevents_duplicate_orders(): void
    {
        $idempKey = 'idemp-uuid-11223344';
        $payload = [
            'shipping_name' => 'Nguyễn Idempotent',
            'shipping_phone' => '0912111222',
            'shipping_address_line' => '123 Đường Idemp',
            'shipping_method_id' => $this->shippingMethod->id,
            'payment_method' => 'cod',
            'buy_now_variant_id' => $this->variantPhone->id,
            'buy_now_quantity' => 1,
        ];

        // 1. Gửi lần 1 với Idempotency-Key
        $res1 = $this->actingAs($this->customer1, 'sanctum')
            ->withHeader('Idempotency-Key', $idempKey)
            ->postJson('/api/orders', $payload);
        $res1->assertCreated();
        $orderId1 = $res1->json('data.id');

        // 2. Gửi lại cùng payload và cùng Idempotency-Key -> Trả về cùng order_id
        $res2 = $this->actingAs($this->customer1, 'sanctum')
            ->withHeader('Idempotency-Key', $idempKey)
            ->postJson('/api/orders', $payload);
        $res2->assertCreated();
        $this->assertEquals($orderId1, $res2->json('data.id'));

        // Chỉ có đúng 1 đơn hàng trong database
        $this->assertEquals(1, Order::where('user_id', $this->customer1->id)->count());

        // 3. Gửi cùng key nhưng payload khác -> 422 IDEMPOTENCY_KEY_REUSED
        $resDiff = $this->actingAs($this->customer1, 'sanctum')
            ->withHeader('Idempotency-Key', $idempKey)
            ->postJson('/api/orders', array_merge($payload, ['shipping_name' => 'Tên Khác']));
        $resDiff->assertStatus(422);
        $this->assertEquals('IDEMPOTENCY_KEY_REUSED', $resDiff->json('code'));

        // 4. Gửi không có header khi có cờ yêu cầu -> 422 IDEMPOTENCY_KEY_REQUIRED
        $this->flushHeaders();
        $resMissing = $this->actingAs($this->customer1, 'sanctum')
            ->withHeader('X-Require-Idempotency', 'true')
            ->postJson('/api/orders', $payload);
        $resMissing->assertStatus(422);
        $this->assertEquals('IDEMPOTENCY_KEY_REQUIRED', $resMissing->json('code'));
    }

    /**
     * TC-07.09: Tạo, sửa và chuẩn hóa mã giảm giá (D-14).
     */
    public function test_tc_07_09_coupon_normalization_and_validation_rules(): void
    {
        $this->createCoupon(['code' => 'SALE10']);

        // 1. Tạo mã trùng chữ thường hoặc thừa khoảng trắng -> Chuẩn hóa và báo trùng 422
        $resDupLower = $this->actingAs($this->admin, 'sanctum')
            ->postJson('/api/admin/coupons', [
                'code' => 'sale10',
                'discount_type' => 'percent',
                'discount_value' => 10,
            ]);
        $resDupLower->assertStatus(422);

        $resDupSpace = $this->actingAs($this->admin, 'sanctum')
            ->postJson('/api/admin/coupons', [
                'code' => '  SALE10  ',
                'discount_type' => 'percent',
                'discount_value' => 10,
            ]);
        $resDupSpace->assertStatus(422);

        // 2. Tạo mã với phần trăm sai: 0, 101, -5 -> 422
        $this->actingAs($this->admin, 'sanctum')
            ->postJson('/api/admin/coupons', [
                'code' => 'INVALID_PCT',
                'discount_type' => 'percent',
                'discount_value' => 101,
            ])->assertStatus(422);

        $this->actingAs($this->admin, 'sanctum')
            ->postJson('/api/admin/coupons', [
                'code' => 'INVALID_PCT2',
                'discount_type' => 'percent',
                'discount_value' => 0,
            ])->assertStatus(422);

        // 3. Khách áp dụng mã chữ thường có khoảng trắng -> chuẩn hóa và áp dụng thành công
        $this->addVariantToCart($this->customer1, $this->variantPhone, 1);
        $resApplyTrim = $this->actingAs($this->customer1, 'sanctum')
            ->postJson('/api/cart/apply-coupon', ['coupon_code' => '  sale10  ']);
        $resApplyTrim->assertOk();
        $this->assertEquals('SALE10', $resApplyTrim->json('data.coupon_code'));
    }

    /**
     * TC-07.11: Giới hạn lượt dùng mã theo từng người dùng (D-19).
     */
    public function test_tc_07_11_per_user_limit_enforced(): void
    {
        $coupon = $this->createCoupon([
            'code' => 'ONEPERUSER',
            'discount_type' => 'fixed',
            'discount_value' => 50000,
            'max_uses_per_customer' => 1,
            'usage_limit' => 100,
        ]);

        $this->addVariantToCart($this->customer1, $this->variantPhone, 1);

        // Đơn 1: Dùng mã thành công
        $orderRes = $this->actingAs($this->customer1, 'sanctum')
            ->postJson('/api/orders', [
                'shipping_name' => 'Khách 1',
                'shipping_phone' => '0912111222',
                'shipping_address_line' => '123 Đường Test',
                'shipping_method_id' => $this->shippingMethod->id,
                'payment_method' => 'cod',
                'coupon_code' => 'ONEPERUSER',
            ]);
        $orderRes->assertCreated();

        // Đơn 2: Khách 1 dùng lại mã đó -> 422 COUPON_USER_LIMIT
        $this->addVariantToCart($this->customer1, $this->variantPhone, 1);
        $order2Res = $this->actingAs($this->customer1, 'sanctum')
            ->postJson('/api/orders', [
                'shipping_name' => 'Khách 1 Đơn 2',
                'shipping_phone' => '0912111222',
                'shipping_address_line' => '123 Đường Test',
                'shipping_method_id' => $this->shippingMethod->id,
                'payment_method' => 'cod',
                'coupon_code' => 'ONEPERUSER',
            ]);
        $order2Res->assertStatus(422);
        $this->assertEquals('COUPON_USER_LIMIT', $order2Res->json('code'));

        // Khách 2 chưa dùng mã -> Vẫn dùng được thành công
        $this->addVariantToCart($this->customer2, $this->variantPhone, 1);
        $orderCust2Res = $this->actingAs($this->customer2, 'sanctum')
            ->postJson('/api/orders', [
                'shipping_name' => 'Khách 2',
                'shipping_phone' => '0912333444',
                'shipping_address_line' => '456 Đường Test',
                'shipping_method_id' => $this->shippingMethod->id,
                'payment_method' => 'cod',
                'coupon_code' => 'ONEPERUSER',
            ]);
        $orderCust2Res->assertCreated();
    }

    /**
     * TC-07.12: Phạm vi áp dụng mã theo danh mục (D-04, D-19).
     */
    public function test_tc_07_12_coupon_category_scope(): void
    {
        $couponCategory = $this->createCoupon([
            'code' => 'PHONEONLY10',
            'discount_type' => 'percent',
            'discount_value' => 10,
        ]);
        // Gắn phạm vi: Chỉ áp dụng cho danh mục Phones
        $couponCategory->categories()->sync([$this->categoryPhones->id]);

        // 1. Giỏ hàng CHỈ CÓ phụ kiện (không thuộc Phones) -> Bị từ chối COUPON_NOT_APPLICABLE
        $cartAcc = Cart::create(['user_id' => $this->customer1->id, 'status' => 'active']);
        CartItem::create([
            'cart_id' => $cartAcc->id,
            'product_variant_id' => $this->variantAccessory->id,
            'quantity' => 1,
            'price_snapshot' => 500000,
        ]);

        $resCartAcc = $this->actingAs($this->customer1, 'sanctum')
            ->postJson('/api/cart/apply-coupon', ['coupon_code' => 'PHONEONLY10']);
        $resCartAcc->assertStatus(422);
        $this->assertEquals('COUPON_NOT_APPLICABLE', $resCartAcc->json('code'));

        // 2. Giỏ hàng HỖN HỢP: 1 Phone (30.000.000) + 1 Phụ kiện (500.000)
        CartItem::create([
            'cart_id' => $cartAcc->id,
            'product_variant_id' => $this->variantPhone->id,
            'quantity' => 1,
            'price_snapshot' => 30000000,
        ]);

        $resCartMixed = $this->actingAs($this->customer1, 'sanctum')
            ->postJson('/api/cart/apply-coupon', ['coupon_code' => 'PHONEONLY10']);
        $resCartMixed->assertOk();
        // Chỉ giảm 10% trên 30.000.000 (3.000.000), phụ kiện 500.000 không được giảm
        $this->assertEquals(3000000, (float) $resCartMixed->json('data.discount_amount'));
    }

    public function test_admin_coupon_filters_history_and_disables_stacking(): void
    {
        $createRes = $this->actingAs($this->admin, 'sanctum')
            ->postJson('/api/admin/coupons', [
                'code' => 'LIFECYCLE10',
                'name' => 'Voucher Test Lifecycle',
                'discount_type' => 'percent',
                'discount_value' => 10,
                'is_stackable' => true, // Attempted stackable flag must be ignored/forced false
                'show_on_home' => true,
                'start_at' => now()->addDays(2)->toIso8601String(),
                'end_at' => now()->addDays(10)->toIso8601String(),
            ]);

        $createRes->assertStatus(201)
            ->assertJsonPath('data.is_stackable', false);

        $couponId = $createRes->json('data.id');
        $this->assertDatabaseHas('coupon_histories', [
            'coupon_id' => $couponId,
            'action' => 'created',
        ]);

        // Filter upcoming coupons
        $upcomingRes = $this->actingAs($this->admin, 'sanctum')
            ->getJson('/api/admin/coupons?lifecycle_status=upcoming&search=LIFECYCLE10');
        $upcomingRes->assertOk()
            ->assertJsonPath('data.0.id', $couponId)
            ->assertJsonPath('data.0.lifecycle_status', 'upcoming');

        // Deactivate & activate log audit trail
        $this->actingAs($this->admin, 'sanctum')
            ->postJson("/api/admin/coupons/{$couponId}/deactivate")
            ->assertOk();
        $this->actingAs($this->admin, 'sanctum')
            ->postJson("/api/admin/coupons/{$couponId}/activate")
            ->assertOk();

        $detailRes = $this->actingAs($this->admin, 'sanctum')
            ->getJson("/api/admin/coupons/{$couponId}");
        $detailRes->assertOk();
        $this->assertGreaterThanOrEqual(3, count($detailRes->json('data.histories') ?? []));
    }

    public function test_public_vouchers_showcase_returns_show_on_home_active_and_upcoming(): void
    {
        $activeHome = $this->createCoupon([
            'code' => 'HOMEACTIVE',
            'show_on_home' => true,
            'is_active' => true,
            'start_at' => now()->subDay(),
            'end_at' => now()->addDays(3),
        ]);
        $upcomingHome = $this->createCoupon([
            'code' => 'HOMEUPCOMING',
            'show_on_home' => true,
            'is_active' => true,
            'start_at' => now()->addDay(),
            'end_at' => now()->addDays(5),
        ]);
        $expiredHome = $this->createCoupon([
            'code' => 'HOMEEXPIRED',
            'show_on_home' => true,
            'is_active' => true,
            'start_at' => now()->subDays(10),
            'end_at' => now()->subDay(),
        ]);

        $res = $this->getJson('/api/vouchers/public?section=1');
        $res->assertOk();

        $rows = collect($res->json('data'));
        $this->assertTrue($rows->contains(fn ($r) => $r['code'] === 'HOMEACTIVE' && $r['voucher_phase'] === 'active'));
        $this->assertTrue($rows->contains(fn ($r) => $r['code'] === 'HOMEUPCOMING' && $r['voucher_phase'] === 'upcoming'));
        $this->assertFalse($rows->contains(fn ($r) => $r['code'] === 'HOMEEXPIRED'));
    }
}
