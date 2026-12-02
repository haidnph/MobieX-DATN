<?php

namespace Tests\Feature\Orders;

use App\Models\Brand;
use App\Models\Cart;
use App\Models\CartItem;
use App\Models\Category;
use App\Models\Inventory;
use App\Models\Order;
use App\Models\OrderItem;
use App\Models\Product;
use App\Models\ProductVariant;
use App\Models\ShippingMethod;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class OrderReorderTest extends TestCase
{
    use RefreshDatabase;

    private User $customer;

    private User $otherCustomer;

    private ShippingMethod $shipping;

    protected function setUp(): void
    {
        parent::setUp();
        $this->customer = User::factory()->create(['is_active' => true]);
        $this->otherCustomer = User::factory()->create(['is_active' => true]);
        $this->shipping = ShippingMethod::create([
            'name' => 'Standard',
            'code' => 'STD-REORDER',
            'fee' => 0,
            'is_active' => true,
        ]);
    }

    private function createOrder(User $owner, string $status, array $items): Order
    {
        $order = Order::create([
            'user_id' => $owner->id,
            'order_code' => 'REORD-'.uniqid(),
            'shipping_method_id' => $this->shipping->id,
            'shipping_method_code' => $this->shipping->code,
            'shipping_method_name' => $this->shipping->name,
            'subtotal' => 10000000,
            'discount_amount' => 1000000,
            'shipping_fee' => 0,
            'total_amount' => 9000000,
            'currency_code' => 'VND',
            'shipping_name' => $owner->name,
            'shipping_phone' => '0912345678',
            'shipping_province_code' => '01',
            'shipping_province_name' => 'Hà Nội',
            'shipping_ward_code' => '001',
            'shipping_ward_name' => 'Phúc Xá',
            'shipping_address_line' => '123 Reorder St',
            'payment_method' => 'cod',
            'payment_status' => $status === 'delivered' ? 'paid' : 'pending',
            'status' => $status,
        ]);

        foreach ($items as $item) {
            OrderItem::create(array_merge([
                'order_id' => $order->id,
            ], $item));
        }

        return $order;
    }

    public function test_reorder_rejects_in_progress_orders_and_unauthorized_users(): void
    {
        $brand = Brand::factory()->create(['status' => true]);
        $category = Category::factory()->create(['status' => true]);
        $product = Product::create([
            'brand_id' => $brand->id,
            'category_id' => $category->id,
            'product_type' => 'phone',
            'name' => 'Reorder Phone',
            'slug' => 'reorder-phone',
            'status' => 'active',
        ]);
        $variant = ProductVariant::create([
            'product_id' => $product->id,
            'sku' => 'REORD-1',
            'option_signature' => 'Black',
            'price' => 10000000,
            'is_active' => true,
        ]);

        $pendingOrder = $this->createOrder($this->customer, 'processing', [[
            'product_id' => $product->id,
            'product_variant_id' => $variant->id,
            'product_name' => $product->name,
            'variant_name' => 'Black',
            'sku' => $variant->sku,
            'price' => 10000000,
            'quantity' => 1,
        ]]);

        $this->actingAs($this->customer, 'sanctum')
            ->postJson("/api/orders/{$pendingOrder->id}/reorder")
            ->assertUnprocessable();

        $deliveredOrder = $this->createOrder($this->customer, 'delivered', [[
            'product_id' => $product->id,
            'product_variant_id' => $variant->id,
            'product_name' => $product->name,
            'variant_name' => 'Black',
            'sku' => $variant->sku,
            'price' => 10000000,
            'quantity' => 1,
        ]]);

        $this->actingAs($this->otherCustomer, 'sanctum')
            ->postJson("/api/orders/{$deliveredOrder->id}/reorder")
            ->assertForbidden();
    }

    public function test_reorder_recomputes_current_price_and_reports_discontinued_or_out_of_stock_items(): void
    {
        $brand = Brand::factory()->create(['status' => true]);
        $category = Category::factory()->create(['status' => true]);

        // Product 1: active, price increased, variant label updated
        $pActive = Product::create([
            'brand_id' => $brand->id,
            'category_id' => $category->id,
            'product_type' => 'phone',
            'name' => 'Phone Active Upgraded',
            'slug' => 'phone-active-upgraded',
            'status' => 'active',
        ]);
        $vActive = ProductVariant::create([
            'product_id' => $pActive->id,
            'sku' => 'ACT-NEW',
            'option_signature' => 'Titan Mới | 256GB',
            'price' => 22000000,
            'is_active' => true,
        ]);
        Inventory::create([
            'product_variant_id' => $vActive->id,
            'on_hand_quantity' => 10,
            'reserved_quantity' => 0,
            'min_stock' => 2,
        ]);

        // Product 2: discontinued
        $pDiscontinued = Product::create([
            'brand_id' => $brand->id,
            'category_id' => $category->id,
            'product_type' => 'phone',
            'name' => 'Phone Discontinued Old',
            'slug' => 'phone-discontinued-old',
            'status' => 'inactive',
        ]);
        $vDiscontinued = ProductVariant::create([
            'product_id' => $pDiscontinued->id,
            'sku' => 'DISC-OLD',
            'option_signature' => 'Black',
            'price' => 10000000,
            'is_active' => false,
        ]);

        // Product 3: active but out of stock
        $pOutOfStock = Product::create([
            'brand_id' => $brand->id,
            'category_id' => $category->id,
            'product_type' => 'phone',
            'name' => 'Phone Zero Stock',
            'slug' => 'phone-zero-stock',
            'status' => 'active',
        ]);
        $vOutOfStock = ProductVariant::create([
            'product_id' => $pOutOfStock->id,
            'sku' => 'OOS-OLD',
            'option_signature' => 'Silver',
            'price' => 15000000,
            'is_active' => true,
        ]);
        Inventory::create([
            'product_variant_id' => $vOutOfStock->id,
            'on_hand_quantity' => 0,
            'reserved_quantity' => 0,
            'min_stock' => 2,
        ]);

        $cancelledOrder = $this->createOrder($this->customer, 'cancelled', [
            [
                'product_id' => $pActive->id,
                'product_variant_id' => $vActive->id,
                'product_name' => $pActive->name,
                'variant_name' => 'Đen Cũ | 256GB',
                'sku' => $vActive->sku,
                'price' => 19000000,
                'quantity' => 2,
            ],
            [
                'product_id' => $pDiscontinued->id,
                'product_variant_id' => $vDiscontinued->id,
                'product_name' => $pDiscontinued->name,
                'variant_name' => 'Black',
                'sku' => $vDiscontinued->sku,
                'price' => 10000000,
                'quantity' => 1,
            ],
            [
                'product_id' => $pOutOfStock->id,
                'product_variant_id' => $vOutOfStock->id,
                'product_name' => $pOutOfStock->name,
                'variant_name' => 'Silver',
                'sku' => $vOutOfStock->sku,
                'price' => 15000000,
                'quantity' => 1,
            ],
        ]);

        // Preview mode checks without mutating cart
        $previewRes = $this->actingAs($this->customer, 'sanctum')
            ->postJson("/api/orders/{$cancelledOrder->id}/reorder", ['preview' => true]);

        $previewRes->assertOk()
            ->assertJsonPath('data.preview', true)
            ->assertJsonPath('data.requires_confirmation', true)
            ->assertJsonCount(1, 'data.eligible_items')
            ->assertJsonCount(2, 'data.unavailable_items')
            ->assertJsonPath('data.eligible_items.0.old_price', 19000000)
            ->assertJsonPath('data.eligible_items.0.current_price', 22000000)
            ->assertJsonPath('data.eligible_items.0.price_changed', true)
            ->assertJsonPath('data.eligible_items.0.variant_changed', true);

        $this->assertSame(0, Cart::where('user_id', $this->customer->id)->count());

        // Execute reorder: adds ONLY eligible item to cart at live price, does NOT create any new Order
        $orderCountBefore = Order::count();
        $execRes = $this->actingAs($this->customer, 'sanctum')
            ->postJson("/api/orders/{$cancelledOrder->id}/reorder", ['preview' => false]);

        $execRes->assertOk()
            ->assertJsonPath('data.added_count', 1)
            ->assertJsonCount(2, 'data.unavailable_items');

        $this->assertSame($orderCountBefore, Order::count());
        $cart = Cart::where('user_id', $this->customer->id)->first();
        $this->assertNotNull($cart);
        $this->assertSame(2, CartItem::where('cart_id', $cart->id)->where('product_variant_id', $vActive->id)->value('quantity'));

        // Cart endpoint computes live price (22M * 2 = 44M), NOT old 19M or old coupon discount
        $this->actingAs($this->customer, 'sanctum')
            ->getJson('/api/cart')
            ->assertOk()
            ->assertJsonPath('data.subtotal', 44000000)
            ->assertJsonPath('data.discount', 0);
    }
}
