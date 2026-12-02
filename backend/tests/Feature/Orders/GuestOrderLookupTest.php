<?php

namespace Tests\Feature\Orders;

use App\Models\Brand;
use App\Models\Category;
use App\Models\Order;
use App\Models\OrderItem;
use App\Models\OrderStatusHistory;
use App\Models\Product;
use App\Models\ProductVariant;
use App\Models\ShippingMethod;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class GuestOrderLookupTest extends TestCase
{
    use RefreshDatabase;

    private Order $order;

    protected function setUp(): void
    {
        parent::setUp();

        $shippingMethod = ShippingMethod::create([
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
            'name' => 'iPhone 16 Pro Max',
            'slug' => 'iphone-16-pro-max',
            'status' => 'active',
        ]);

        $variant = ProductVariant::create([
            'product_id' => $product->id,
            'sku' => 'IP16PM-256',
            'name' => 'Titan Sa Mạc 256GB',
            'price' => 34990000,
            'stock_quantity' => 20,
            'is_active' => true,
            'status' => 'active',
        ]);

        $customer = User::factory()->create([
            'name' => 'Nguyễn Văn A',
            'phone' => '0987654321',
            'is_active' => true,
        ]);

        $this->order = Order::create([
            'order_code' => 'ORD-TRACK-123456',
            'user_id' => $customer->id,
            'shipping_method_id' => $shippingMethod->id,
            'shipping_method_code' => $shippingMethod->code,
            'shipping_method_name' => $shippingMethod->name,
            'subtotal' => 34990000,
            'discount_amount' => 0,
            'shipping_fee' => 30000,
            'total_amount' => 35020000,
            'currency_code' => 'VND',
            'shipping_name' => 'Nguyễn Văn A',
            'shipping_phone' => '0987654321',
            'shipping_province_code' => '01',
            'shipping_province_name' => 'Hà Nội',
            'shipping_ward_code' => '001',
            'shipping_ward_name' => 'Dịch Vọng Hậu',
            'shipping_address_line' => 'Số 1 Phạm Văn Đồng, Cầu Giấy',
            'payment_method' => 'cod',
            'payment_status' => 'pending',
            'status' => 'processing',
        ]);

        OrderItem::create([
            'order_id' => $this->order->id,
            'product_variant_id' => $variant->id,
            'product_id' => $product->id,
            'product_name' => $product->name,
            'variant_name' => $variant->name,
            'sku' => $variant->sku,
            'price' => $variant->price,
            'quantity' => 1,
            'total' => $variant->price,
        ]);

        OrderStatusHistory::create([
            'order_id' => $this->order->id,
            'status' => 'processing',
            'note' => 'Đang đóng gói kiện hàng',
        ]);
    }

    public function test_guest_can_lookup_order_by_code_and_phone(): void
    {
        $response = $this->postJson('/api/orders/lookup', [
            'order_code' => 'ORD-TRACK-123456',
            'phone' => '0987654321',
        ]);

        $response->assertOk()
            ->assertJson([
                'status' => true,
                'data' => [
                    'order_code' => 'ORD-TRACK-123456',
                    'shipping_name' => 'Nguyễn Văn A',
                    'status' => 'processing',
                ],
            ])
            ->assertJsonStructure([
                'status',
                'data' => [
                    'order_code',
                    'status',
                    'items',
                    'status_histories',
                ],
            ])
            ->assertJsonMissingPath('data.payments');
    }

    public function test_guest_cannot_lookup_with_wrong_phone(): void
    {
        $response = $this->postJson('/api/orders/lookup', [
            'order_code' => 'ORD-TRACK-123456',
            'phone' => '0911111111',
        ]);

        $response->assertStatus(404)
            ->assertJson([
                'status' => false,
            ]);
    }

    public function test_guest_cannot_lookup_with_only_a_partial_phone_number(): void
    {
        $response = $this->postJson('/api/orders/lookup', [
            'order_code' => 'ORD-TRACK-123456',
            'phone' => '098765',
        ]);

        $response->assertNotFound()
            ->assertJson(['status' => false]);
    }

    public function test_lookup_validates_required_fields(): void
    {
        $response = $this->postJson('/api/orders/lookup', []);
        $response->assertStatus(422)
            ->assertJsonValidationErrors(['order_code', 'phone']);
    }

    public function test_guest_can_checkout_multi_item_cart_and_track_order(): void
    {
        $variant = ProductVariant::firstOrFail();
        \App\Models\Inventory::create([
            'product_variant_id' => $variant->id,
            'on_hand_quantity' => 10,
            'reserved_quantity' => 0,
            'min_stock' => 1,
        ]);

        // 1. Guest can request Buy Now quote without logging in
        $this->postJson('/api/checkout/buy-now/quote', [
            'variant_id' => $variant->id,
            'quantity' => 2,
        ])->assertOk()->assertJsonPath('data.subtotal', 69980000);

        // 2. Guest can submit a cart items[] COD checkout without a token
        $createRes = $this->postJson('/api/orders', [
            'customer_email' => 'guest-buyer@example.com',
            'shipping_name' => 'Khách Vãng Lai B',
            'shipping_phone' => '0966554433',
            'shipping_address_line' => '123 Nguyễn Trãi',
            'shipping_city' => 'Hà Nội',
            'payment_method' => 'cod',
            'items' => [
                ['variant_id' => $variant->id, 'quantity' => 2],
            ],
        ]);

        $createRes->assertCreated();
        $orderCode = $createRes->json('data.order_code');
        $this->assertNull($createRes->json('data.user_id'));

        // 3. Guest can immediately track the newly placed order
        $this->postJson('/api/orders/lookup', [
            'order_code' => $orderCode,
            'phone' => '0966554433',
        ])->assertOk()->assertJsonPath('data.order_code', $orderCode);
    }

    public function test_guest_is_strictly_blocked_from_using_coupons_cart_api_and_reviews(): void
    {
        $variant = ProductVariant::firstOrFail();
        \App\Models\Inventory::create([
            'product_variant_id' => $variant->id,
            'on_hand_quantity' => 10,
            'reserved_quantity' => 0,
            'min_stock' => 1,
        ]);

        $coupon = \App\Models\Coupon::create([
            'code' => 'GUESTBLOCK10',
            'name' => 'Guest Blocked Voucher',
            'discount_type' => 'fixed',
            'discount_value' => 50000,
            'min_order_amount' => 0,
            'is_active' => true,
            'start_at' => now()->subDay(),
            'end_at' => now()->addDay(),
        ]);

        // Guest cannot apply coupon in cart
        $this->postJson('/api/cart/apply-coupon', ['coupon_code' => $coupon->code])
            ->assertUnauthorized();

        // Guest cannot apply coupon in buy-now quote
        $this->postJson('/api/checkout/buy-now/quote', [
            'variant_id' => $variant->id,
            'quantity' => 1,
            'coupon_code' => $coupon->code,
        ])->assertUnauthorized()->assertJsonPath('code', 'COUPON_AUTH_REQUIRED');

        // Guest cannot submit order with coupon_code
        $this->postJson('/api/orders', [
            'shipping_name' => 'Khách Vãng Lai Coupon',
            'shipping_phone' => '0966554422',
            'shipping_address_line' => '123 Cầu Giấy',
            'shipping_city' => 'Hà Nội',
            'payment_method' => 'cod',
            'coupon_code' => $coupon->code,
            'items' => [
                ['variant_id' => $variant->id, 'quantity' => 1],
            ],
        ])->assertUnauthorized()->assertJsonPath('code', 'COUPON_AUTH_REQUIRED');

        // Guest cannot submit a product review
        $this->postJson("/api/products/{$variant->product_id}/reviews", [
            'order_item_id' => 1,
            'rating' => 5,
            'content' => 'Guest review attempt',
        ])->assertUnauthorized();
    }
}
