<?php

namespace Tests\Feature\Coupons;

use App\Models\Brand;
use App\Models\Cart;
use App\Models\CartItem;
use App\Models\Category;
use App\Models\Coupon;
use App\Models\FlashSale;
use App\Models\FlashSaleItem;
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

class FlashSaleCouponRulesTest extends TestCase
{
    use RefreshDatabase;

    private User $admin;

    private User $customer;

    private ShippingMethod $shippingMethod;

    private ProductVariant $variantNormalA;

    private ProductVariant $variantNormalB;

    private ProductVariant $variantFlashSale;

    private FlashSale $flashSale;

    private FlashSaleItem $flashSaleItem;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seed(RolePermissionSeeder::class);

        $this->admin = User::factory()->create([
            'name' => 'Admin User',
            'email' => 'admin_yc08@mobiex.vn',
            'is_active' => true,
        ]);
        $this->admin->assignRole('admin');

        $this->customer = User::factory()->create([
            'name' => 'Khách Hàng YC08',
            'email' => 'customer_yc08@mobiex.vn',
            'is_active' => true,
        ]);
        $this->customer->assignRole('customer');

        $this->shippingMethod = ShippingMethod::create([
            'name' => 'Giao hàng tiêu chuẩn',
            'code' => 'STANDARD',
            'fee' => 30000,
            'is_active' => true,
        ]);

        $brand = Brand::create(['name' => 'Brand Test', 'slug' => 'brand-test', 'is_active' => true]);
        $category = Category::create(['name' => 'Category Test', 'slug' => 'cat-test', 'is_active' => true]);

        // 1. Normal Product A (price = 300.000)
        $prodA = Product::create([
            'category_id' => $category->id,
            'brand_id' => $brand->id,
            'product_type' => 'phone',
            'name' => 'Sản phẩm thường A',
            'slug' => 'prod-normal-a',
            'status' => 'active',
        ]);
        $this->variantNormalA = ProductVariant::create([
            'product_id' => $prodA->id,
            'sku' => 'NORM-A-300K',
            'name' => 'Bản 300K',
            'price' => 300000,
            'status' => 'active',
            'is_active' => true,
        ]);
        Inventory::create([
            'product_variant_id' => $this->variantNormalA->id,
            'quantity' => 100,
            'reserved_quantity' => 0,
        ]);

        // 2. Normal Product B (price = 500.000)
        $prodB = Product::create([
            'category_id' => $category->id,
            'brand_id' => $brand->id,
            'product_type' => 'phone',
            'name' => 'Sản phẩm thường B',
            'slug' => 'prod-normal-b',
            'status' => 'active',
        ]);
        $this->variantNormalB = ProductVariant::create([
            'product_id' => $prodB->id,
            'sku' => 'NORM-B-500K',
            'name' => 'Bản 500K',
            'price' => 500000,
            'status' => 'active',
            'is_active' => true,
        ]);
        Inventory::create([
            'product_variant_id' => $this->variantNormalB->id,
            'quantity' => 100,
            'reserved_quantity' => 0,
        ]);

        // 3. Flash Sale Product (regular price = 500.000, sale_price = 200.000 / 350.000)
        $prodFS = Product::create([
            'category_id' => $category->id,
            'brand_id' => $brand->id,
            'product_type' => 'phone',
            'name' => 'Sản phẩm Flash Sale',
            'slug' => 'prod-flash-sale',
            'status' => 'active',
        ]);
        $this->variantFlashSale = ProductVariant::create([
            'product_id' => $prodFS->id,
            'sku' => 'FS-A-500K',
            'name' => 'Bản Flash Sale',
            'price' => 500000,
            'status' => 'active',
            'is_active' => true,
        ]);
        Inventory::create([
            'product_variant_id' => $this->variantFlashSale->id,
            'quantity' => 100,
            'reserved_quantity' => 0,
        ]);

        // Active Flash Sale Campaign
        $this->flashSale = FlashSale::create([
            'name' => 'Flash Sale Cuối Tuần',
            'slug' => 'flash-sale-cuoi-tuan',
            'start_at' => now()->subHour(),
            'end_at' => now()->addHours(2),
            'status' => 'active',
        ]);

        $this->flashSaleItem = FlashSaleItem::create([
            'flash_sale_id' => $this->flashSale->id,
            'product_variant_id' => $this->variantFlashSale->id,
            'sale_price' => 200000,
            'quantity_limit' => 10,
            'quantity_sold' => 0,
            'quantity_reserved' => 0,
            'max_per_customer' => 5,
        ]);
    }

    private function createCoupon(array $overrides = []): Coupon
    {
        static $seq = 1;

        return Coupon::create(array_merge([
            'code' => 'COUPON'.($seq++),
            'name' => 'Mã giảm giá kiểm thử',
            'discount_type' => 'percent',
            'discount_value' => 10,
            'min_order_amount' => 0,
            'max_discount' => null,
            'usage_limit' => 100,
            'is_active' => true,
            'applies_to_sale_items' => false,
            'is_stackable' => false,
        ], $overrides));
    }

    /**
     * TC-08.01: Giỏ hỗn hợp Flash Sale và hàng thường (D-04).
     * FS-A: 200.000đ (sale), Thường A: 300.000đ, Thường B: 500.000đ.
     * Mã SALE10 (10%, trần 100.000đ).
     * Giảm = 10% × 800.000 = 80.000đ. Tiền hàng sau giảm 920.000đ.
     */
    public function test_tc_08_01_mixed_cart_flash_sale_and_normal_goods(): void
    {
        $coupon = $this->createCoupon([
            'code' => 'SALE10',
            'discount_type' => 'percent',
            'discount_value' => 10,
            'max_discount' => 100000,
        ]);

        $cart = Cart::create(['user_id' => $this->customer->id, 'status' => 'active']);
        CartItem::create(['cart_id' => $cart->id, 'product_variant_id' => $this->variantFlashSale->id, 'quantity' => 1]); // 200k sale
        CartItem::create(['cart_id' => $cart->id, 'product_variant_id' => $this->variantNormalA->id, 'quantity' => 1]);   // 300k normal
        CartItem::create(['cart_id' => $cart->id, 'product_variant_id' => $this->variantNormalB->id, 'quantity' => 1]);   // 500k normal

        // 1. CART-COUPON SALE10
        $applyRes = $this->actingAs($this->customer, 'sanctum')
            ->postJson('/api/cart/apply-coupon', ['coupon_code' => 'SALE10']);
        $applyRes->assertOk();
        $this->assertEquals(1000000, (float) $applyRes->json('data.subtotal'));
        $this->assertEquals(800000, (float) $applyRes->json('data.eligible_subtotal'));
        $this->assertEquals(80000, (float) $applyRes->json('data.discount_amount'));
        $this->assertEquals(920000, (float) $applyRes->json('data.final_total'));

        // 2. GET CART với mã
        $cartRes = $this->actingAs($this->customer, 'sanctum')
            ->getJson('/api/cart?coupon_code=SALE10');
        $cartRes->assertOk();
        $this->assertEquals(80000, (float) $cartRes->json('data.discount'));
        $this->assertEquals(920000, (float) $cartRes->json('data.total'));

        // 3. CHECKOUT
        $orderRes = $this->actingAs($this->customer, 'sanctum')
            ->postJson('/api/orders', [
                'shipping_name' => 'Người Nhận Test',
                'shipping_phone' => '0988111222',
                'shipping_address_line' => '123 Đường Test, Hà Nội',
                'shipping_method_id' => $this->shippingMethod->id,
                'payment_method' => 'cod',
                'coupon_code' => 'SALE10',
            ]);
        $orderRes->assertCreated();
        $order = Order::find($orderRes->json('data.id'));
        $this->assertEquals(1000000, (float) $order->subtotal);
        $this->assertEquals(80000, (float) $order->discount_amount);
        $this->assertEquals(30000, (float) $order->shipping_fee);
        $this->assertEquals(950000, (float) $order->total_amount); // 920k + 30k fee
    }

    /**
     * TC-08.02: Toàn bộ giỏ là Flash Sale (D-04).
     * Mọi dòng trong giỏ đều là Flash Sale -> 422 COUPON_NOT_APPLICABLE.
     */
    public function test_tc_08_02_entire_cart_is_flash_sale_rejects_coupon(): void
    {
        $coupon = $this->createCoupon([
            'code' => 'SALE10',
            'discount_type' => 'percent',
            'discount_value' => 10,
        ]);

        $cart = Cart::create(['user_id' => $this->customer->id, 'status' => 'active']);
        CartItem::create(['cart_id' => $cart->id, 'product_variant_id' => $this->variantFlashSale->id, 'quantity' => 2]); // All Flash Sale

        // 1. Áp coupon vào giỏ -> 422 COUPON_NOT_APPLICABLE
        $applyRes = $this->actingAs($this->customer, 'sanctum')
            ->postJson('/api/cart/apply-coupon', ['coupon_code' => 'SALE10']);
        $applyRes->assertStatus(422);
        $this->assertEquals('COUPON_NOT_APPLICABLE', $applyRes->json('code'));

        // 2. Checkout kèm mã -> 422 COUPON_NOT_APPLICABLE
        $orderRes = $this->actingAs($this->customer, 'sanctum')
            ->postJson('/api/orders', [
                'shipping_name' => 'Người Nhận Test',
                'shipping_phone' => '0988111222',
                'shipping_address_line' => '123 Đường Test, Hà Nội',
                'shipping_method_id' => $this->shippingMethod->id,
                'payment_method' => 'cod',
                'coupon_code' => 'SALE10',
            ]);
        $orderRes->assertStatus(422);
        $this->assertEquals('COUPON_NOT_APPLICABLE', $orderRes->json('code'));

        // Lượt dùng không tăng
        $this->assertEquals(0, $coupon->fresh()->used_count);
        $this->assertEquals(0, $coupon->fresh()->reserved_count);
    }

    /**
     * TC-08.03: Ngưỡng tối thiểu tính trên nhóm đủ điều kiện (D-04).
     * MIN500 yêu cầu min_order_amount = 500.000đ.
     */
    public function test_tc_08_03_min_order_threshold_calculated_only_on_eligible_items(): void
    {
        $coupon = $this->createCoupon([
            'code' => 'MIN500',
            'discount_type' => 'fixed',
            'discount_value' => 50000,
            'min_order_amount' => 500000,
        ]);

        // Bước 1: 400.000đ Flash Sale + 200.000đ hàng thường -> tổng giỏ 600k nhưng nhóm đủ điều kiện chỉ 200k < 500k
        $cart = Cart::create(['user_id' => $this->customer->id, 'status' => 'active']);
        CartItem::create(['cart_id' => $cart->id, 'product_variant_id' => $this->variantFlashSale->id, 'quantity' => 2]); // 2 x 200k = 400k sale
        CartItem::create(['cart_id' => $cart->id, 'product_variant_id' => $this->variantNormalA->id, 'quantity' => 1]); // 1 x 300k (let's make normal 200k via custom)

        // Adjust variant normal A price to 200.000
        $this->variantNormalA->update(['price' => 200000]);

        $res1 = $this->actingAs($this->customer, 'sanctum')
            ->postJson('/api/cart/apply-coupon', ['coupon_code' => 'MIN500']);
        $res1->assertStatus(422);
        $this->assertEquals('COUPON_MIN_ORDER_NOT_MET', $res1->json('code'));

        // Bước 2: Giỏ chỉ có hàng thường: 499.999đ bị từ chối, 500.000đ được chấp nhận (biên >=)
        $this->variantNormalA->update(['price' => 499999]);
        CartItem::where('product_variant_id', $this->variantFlashSale->id)->delete();

        $resBoundaryFail = $this->actingAs($this->customer, 'sanctum')
            ->postJson('/api/cart/apply-coupon', ['coupon_code' => 'MIN500']);
        $resBoundaryFail->assertStatus(422);
        $this->assertEquals('COUPON_MIN_ORDER_NOT_MET', $resBoundaryFail->json('code'));

        $this->variantNormalA->update(['price' => 500000]);
        $resBoundaryPass = $this->actingAs($this->customer, 'sanctum')
            ->postJson('/api/cart/apply-coupon', ['coupon_code' => 'MIN500']);
        $resBoundaryPass->assertOk();

        // Bước 3: 400.000đ Flash Sale + 500.000đ hàng thường -> chấp nhận
        CartItem::create(['cart_id' => $cart->id, 'product_variant_id' => $this->variantFlashSale->id, 'quantity' => 2]); // 400k sale + 500k normal
        $resStep3 = $this->actingAs($this->customer, 'sanctum')
            ->postJson('/api/cart/apply-coupon', ['coupon_code' => 'MIN500']);
        $resStep3->assertOk();
    }

    /**
     * TC-08.04: Sửa giỏ sau khi đã áp mã (D-04).
     * Khi cập nhật giỏ hàng khiến không còn đủ điều kiện, mã bị gỡ, không giữ mức giảm cũ.
     */
    public function test_tc_08_04_cart_update_recalculates_coupon_and_drops_when_ineligible(): void
    {
        $coupon = $this->createCoupon([
            'code' => 'MIN500',
            'discount_type' => 'fixed',
            'discount_value' => 50000,
            'min_order_amount' => 500000,
        ]);

        $cart = Cart::create(['user_id' => $this->customer->id, 'status' => 'active']);
        $itemNormal = CartItem::create(['cart_id' => $cart->id, 'product_variant_id' => $this->variantNormalB->id, 'quantity' => 1]); // 500k normal

        // Ban đầu hợp lệ
        $res1 = $this->actingAs($this->customer, 'sanctum')->getJson('/api/cart?coupon_code=MIN500');
        $res1->assertOk();
        $this->assertEquals(50000, (float) $res1->json('data.discount'));

        // Xóa hàng thường, chỉ còn 1 mặt hàng 300k (không đủ min 500k)
        $itemNormal->delete();
        CartItem::create(['cart_id' => $cart->id, 'product_variant_id' => $this->variantNormalA->id, 'quantity' => 1]); // 300k normal

        $res2 = $this->actingAs($this->customer, 'sanctum')->getJson('/api/cart?coupon_code=MIN500');
        $res2->assertOk();
        // Không còn giữ mức giảm 50k, discount = 0, coupon_code = null
        $this->assertEquals(0, (float) $res2->json('data.discount'));
        $this->assertNull($res2->json('data.coupon_code'));
        $this->assertNotNull($res2->json('data.coupon_invalid_reason'));
    }

    /**
     * TC-08.05: Client không được quyết định số tiền giảm hay giá (D-06).
     * Backend bỏ qua mọi giá trị giả client gửi và tự tính lại.
     */
    public function test_tc_08_05_client_cannot_tamper_discount_or_prices(): void
    {
        $coupon = $this->createCoupon([
            'code' => 'SALE10',
            'discount_type' => 'percent',
            'discount_value' => 10,
        ]);

        $cart = Cart::create(['user_id' => $this->customer->id, 'status' => 'active']);
        CartItem::create(['cart_id' => $cart->id, 'product_variant_id' => $this->variantNormalB->id, 'quantity' => 1]); // 500k

        // Client cố tình gửi discount_amount=999999, total=1, shipping_fee=0
        $tamperedRes = $this->actingAs($this->customer, 'sanctum')
            ->postJson('/api/orders', [
                'shipping_name' => 'Hacker Test',
                'shipping_phone' => '0988111222',
                'shipping_address_line' => '123 Đường Test, Hà Nội',
                'shipping_method_id' => $this->shippingMethod->id,
                'payment_method' => 'cod',
                'coupon_code' => 'SALE10',
                'discount_amount' => 999999,
                'total' => 1,
                'total_amount' => 1,
                'shipping_fee' => 0,
            ]);

        $tamperedRes->assertCreated();
        $order = Order::find($tamperedRes->json('data.id'));

        // Backend tự tính: subtotal = 500k, discount = 10% * 500k = 50k, fee = 30k, total = 480k
        $this->assertEquals(500000, (float) $order->subtotal);
        $this->assertEquals(50000, (float) $order->discount_amount);
        $this->assertEquals(30000, (float) $order->shipping_fee);
        $this->assertEquals(480000, (float) $order->total_amount);
    }

    /**
     * TC-08.06: Kiểm tra xung đột mã cùng loại (D-04).
     * Áp dụng hai mã sản phẩm cùng lúc bị từ chối 422 COUPON_CONFLICT.
     */
    public function test_tc_08_06_two_product_coupons_conflict(): void
    {
        $coupon1 = $this->createCoupon(['code' => 'PROD1', 'discount_type' => 'percent', 'discount_value' => 10]);
        $coupon2 = $this->createCoupon(['code' => 'PROD2', 'discount_type' => 'percent', 'discount_value' => 20]);

        $cart = Cart::create(['user_id' => $this->customer->id, 'status' => 'active']);
        CartItem::create(['cart_id' => $cart->id, 'product_variant_id' => $this->variantNormalB->id, 'quantity' => 1]);

        $res = $this->actingAs($this->customer, 'sanctum')
            ->postJson('/api/orders', [
                'shipping_name' => 'Người Nhận Test',
                'shipping_phone' => '0988111222',
                'shipping_address_line' => '123 Đường Test, Hà Nội',
                'shipping_method_id' => $this->shippingMethod->id,
                'payment_method' => 'cod',
                'coupons' => ['PROD1', 'PROD2'],
            ]);

        $res->assertStatus(422);
        $this->assertEquals('COUPON_CONFLICT', $res->json('code'));
    }

    /**
     * TC-08.07: Trần giảm tối đa của mã phần trăm (D-04).
     * PCT20 giảm 20%, trần 100.000đ.
     */
    public function test_tc_08_07_percent_coupon_max_discount_cap(): void
    {
        $coupon = $this->createCoupon([
            'code' => 'PCT20',
            'discount_type' => 'percent',
            'discount_value' => 20,
            'max_discount' => 100000,
        ]);

        $cart = Cart::create(['user_id' => $this->customer->id, 'status' => 'active']);

        // 1. Giỏ 1.000.000đ: 20% = 200.000đ -> chạm trần 100.000đ
        $this->variantNormalB->update(['price' => 1000000]);
        $item = CartItem::create(['cart_id' => $cart->id, 'product_variant_id' => $this->variantNormalB->id, 'quantity' => 1]);

        $res1M = $this->actingAs($this->customer, 'sanctum')->postJson('/api/cart/apply-coupon', ['coupon_code' => 'PCT20']);
        $res1M->assertOk();
        $this->assertEquals(100000, (float) $res1M->json('data.discount_amount'));
        $this->assertEquals(900000, (float) $res1M->json('data.final_total'));

        // 2. Giỏ 500.000đ: 20% = 100.000đ -> bằng trần 100.000đ
        $this->variantNormalB->update(['price' => 500000]);
        $res500K = $this->actingAs($this->customer, 'sanctum')->postJson('/api/cart/apply-coupon', ['coupon_code' => 'PCT20']);
        $res500K->assertOk();
        $this->assertEquals(100000, (float) $res500K->json('data.discount_amount'));

        // 3. Giỏ 400.000đ: 20% = 80.000đ -> chưa chạm trần
        $this->variantNormalB->update(['price' => 400000]);
        $res400K = $this->actingAs($this->customer, 'sanctum')->postJson('/api/cart/apply-coupon', ['coupon_code' => 'PCT20']);
        $res400K->assertOk();
        $this->assertEquals(80000, (float) $res400K->json('data.discount_amount'));
    }

    /**
     * TC-08.08: Mã số tiền cố định không vượt giá trị nhóm đủ điều kiện (D-04).
     * FIX250 giảm 250.000đ; giỏ có 200.000đ hàng thường và 300.000đ Flash Sale.
     * Giảm = 200.000đ (không vượt nhóm đủ điều kiện), tiền hàng sau giảm 300.000đ (Flash Sale không bị trừ bù).
     */
    public function test_tc_08_08_fixed_coupon_cannot_exceed_eligible_goods(): void
    {
        $coupon = $this->createCoupon([
            'code' => 'FIX250',
            'discount_type' => 'fixed',
            'discount_value' => 250000,
        ]);

        $this->variantNormalA->update(['price' => 200000]);
        $this->flashSaleItem->update(['sale_price' => 300000]);

        $cart = Cart::create(['user_id' => $this->customer->id, 'status' => 'active']);
        CartItem::create(['cart_id' => $cart->id, 'product_variant_id' => $this->variantNormalA->id, 'quantity' => 1]);   // 200k normal
        CartItem::create(['cart_id' => $cart->id, 'product_variant_id' => $this->variantFlashSale->id, 'quantity' => 1]); // 300k Flash Sale

        // 1. Áp mã
        $applyRes = $this->actingAs($this->customer, 'sanctum')
            ->postJson('/api/cart/apply-coupon', ['coupon_code' => 'FIX250']);
        $applyRes->assertOk();
        $this->assertEquals(500000, (float) $applyRes->json('data.subtotal'));
        $this->assertEquals(200000, (float) $applyRes->json('data.eligible_subtotal'));
        $this->assertEquals(200000, (float) $applyRes->json('data.discount_amount')); // Giảm tối đa bằng hàng thường
        $this->assertEquals(300000, (float) $applyRes->json('data.final_total'));      // Flash Sale 300k giữ nguyên

        // 2. Checkout
        $orderRes = $this->actingAs($this->customer, 'sanctum')
            ->postJson('/api/orders', [
                'shipping_name' => 'Người Nhận Test',
                'shipping_phone' => '0988111222',
                'shipping_address_line' => '123 Đường Test, Hà Nội',
                'shipping_method_id' => $this->shippingMethod->id,
                'payment_method' => 'cod',
                'coupon_code' => 'FIX250',
            ]);
        $orderRes->assertCreated();
        $order = Order::find($orderRes->json('data.id'));
        $this->assertEquals(200000, (float) $order->discount_amount);
        $this->assertEquals(330000, (float) $order->total_amount); // 300k items + 30k fee
    }

    /**
     * TC-08.09: Làm tròn tiền VND theo nguyên tắc FLOOR (D-06, D-15).
     * 10% × 333.333 = 33.333,3 -> 33.333đ.
     * 10% × 333.335 = 33.333,5 -> 33.333đ (floor).
     */
    public function test_tc_08_09_floor_rounding_for_vnd(): void
    {
        $coupon = $this->createCoupon([
            'code' => 'PCT10',
            'discount_type' => 'percent',
            'discount_value' => 10,
        ]);

        $cart = Cart::create(['user_id' => $this->customer->id, 'status' => 'active']);

        // Case 1: Dòng 333.333đ
        $this->variantNormalA->update(['price' => 333333]);
        $item = CartItem::create(['cart_id' => $cart->id, 'product_variant_id' => $this->variantNormalA->id, 'quantity' => 1]);

        $res1 = $this->actingAs($this->customer, 'sanctum')->postJson('/api/cart/apply-coupon', ['coupon_code' => 'PCT10']);
        $res1->assertOk();
        $this->assertEquals(33333, (float) $res1->json('data.discount_amount'));
        $this->assertEquals(300000, (float) $res1->json('data.final_total'));

        // Case 2: Dòng 333.335đ -> 10% = 33.333,5 -> floor thành 33.333đ (D-15)
        $this->variantNormalA->update(['price' => 333335]);
        $res2 = $this->actingAs($this->customer, 'sanctum')->postJson('/api/cart/apply-coupon', ['coupon_code' => 'PCT10']);
        $res2->assertOk();
        $this->assertEquals(33333, (float) $res2->json('data.discount_amount'));
        $this->assertEquals(300002, (float) $res2->json('data.final_total'));
    }

    /**
     * TC-08.10: Một dòng hàng vừa hưởng sale vừa giá thường (D-04, D-10).
     * FS-A còn quota 1, giá sale 350.000đ, giá thường 500.000đ; mã SALE10 (trần 100.000đ).
     * Mua số lượng 3:
     * Dòng tách thành 1 × 350.000đ (sale) và 2 × 500.000đ (thường).
     * Mã chỉ giảm trên 1.000.000đ hàng thường (10% = 100.000đ, chạm trần).
     * Tiền hàng sau giảm: 1.250.000đ.
     * Flash Sale quantity_reserved / quantity_sold tăng đúng 1.
     */
    public function test_tc_08_10_single_line_split_sale_quota_and_normal_price(): void
    {
        $this->variantFlashSale->update(['price' => 500000]);
        $this->flashSaleItem->update([
            'sale_price' => 350000,
            'quantity_limit' => 5,
            'quantity_sold' => 4, // Quota còn lại đúng 1
            'quantity_reserved' => 0,
        ]);

        $coupon = $this->createCoupon([
            'code' => 'SALE10',
            'discount_type' => 'percent',
            'discount_value' => 10,
            'max_discount' => 100000,
        ]);

        $cart = Cart::create(['user_id' => $this->customer->id, 'status' => 'active']);
        CartItem::create([
            'cart_id' => $cart->id,
            'product_variant_id' => $this->variantFlashSale->id,
            'quantity' => 3, // Mua 3 cái
        ]);

        // 1. Áp mã giảm giá
        $applyRes = $this->actingAs($this->customer, 'sanctum')
            ->postJson('/api/cart/apply-coupon', ['coupon_code' => 'SALE10']);
        $applyRes->assertOk();
        // Subtotal = 1 × 350.000 + 2 × 500.000 = 1.350.000đ
        $this->assertEquals(1350000, (float) $applyRes->json('data.subtotal'));
        // Nhóm đủ điều kiện = 2 × 500.000 = 1.000.000đ (1 cái Flash Sale bị loại)
        $this->assertEquals(1000000, (float) $applyRes->json('data.eligible_subtotal'));
        // Giảm 10% trên 1.000.000đ = 100.000đ (chạm trần)
        $this->assertEquals(100000, (float) $applyRes->json('data.discount_amount'));
        // Tiền hàng sau giảm = 1.350.000 - 100.000 = 1.250.000đ
        $this->assertEquals(1250000, (float) $applyRes->json('data.final_total'));

        // 2. CHECKOUT
        $orderRes = $this->actingAs($this->customer, 'sanctum')
            ->postJson('/api/orders', [
                'shipping_name' => 'Người Nhận Test',
                'shipping_phone' => '0988111222',
                'shipping_address_line' => '123 Đường Test, Hà Nội',
                'shipping_method_id' => $this->shippingMethod->id,
                'payment_method' => 'cod',
                'coupon_code' => 'SALE10',
            ]);
        $orderRes->assertCreated();
        $order = Order::find($orderRes->json('data.id'));

        $this->assertEquals(1350000, (float) $order->subtotal);
        $this->assertEquals(100000, (float) $order->discount_amount);
        $this->assertEquals(1280000, (float) $order->total_amount); // 1.250.000 items + 30.000 fee

        // Kiểm tra tách 2 dòng order_items: 1 dòng sale (350k) và 1 dòng thường (2 x 500k)
        $orderItems = OrderItem::where('order_id', $order->id)->get();
        $this->assertCount(2, $orderItems);

        $saleLine = $orderItems->firstWhere('flash_sale_id', $this->flashSale->id);
        $this->assertNotNull($saleLine);
        $this->assertEquals(1, $saleLine->quantity);
        $this->assertEquals(350000, (float) $saleLine->price);

        $normalLine = $orderItems->firstWhere('flash_sale_id', null);
        $this->assertNotNull($normalLine);
        $this->assertEquals(2, $normalLine->quantity);
        $this->assertEquals(500000, (float) $normalLine->price);

        // Quota Flash Sale chỉ tăng đúng 1
        $this->assertEquals(1, $this->flashSaleItem->fresh()->quantity_reserved);
    }

    public function test_coupon_never_stacks_onto_flash_sale_items_even_if_legacy_flag_set(): void
    {
        $this->createCoupon([
            'code' => 'NOSTACK20',
            'discount_type' => 'percent',
            'discount_value' => 20,
            'applies_to_sale_items' => true,
            'is_stackable' => true,
        ]);

        $cart = Cart::create(['user_id' => $this->customer->id, 'status' => 'active']);
        CartItem::create([
            'cart_id' => $cart->id,
            'product_variant_id' => $this->variantFlashSale->id,
            'quantity' => 1,
        ]);

        $this->actingAs($this->customer, 'sanctum')
            ->postJson('/api/cart/apply-coupon', ['coupon_code' => 'NOSTACK20'])
            ->assertStatus(422)
            ->assertJsonPath('code', 'COUPON_NOT_APPLICABLE');

        $this->actingAs($this->customer, 'sanctum')
            ->postJson('/api/orders', [
                'shipping_name' => 'Người Nhận Test',
                'shipping_phone' => '0988111222',
                'shipping_address_line' => '123 Đường Test, Hà Nội',
                'shipping_method_id' => $this->shippingMethod->id,
                'payment_method' => 'cod',
                'coupon_code' => 'NOSTACK20',
            ])
            ->assertStatus(422)
            ->assertJsonPath('code', 'COUPON_NOT_APPLICABLE');
    }
}
