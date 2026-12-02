<?php

namespace Tests\Feature\Catalog;

use App\Models\Brand;
use App\Models\Cart;
use App\Models\CartItem;
use App\Models\Category;
use App\Models\FlashSale;
use App\Models\FlashSaleItem;
use App\Models\Inventory;
use App\Models\InventoryTransaction;
use App\Models\Order;
use App\Models\OrderItem;
use App\Models\Permission;
use App\Models\Product;
use App\Models\ProductVariant;
use App\Models\Review;
use App\Models\Role;
use App\Models\ShippingMethod;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class ProductDiscontinueLifecycleTest extends TestCase
{
    use RefreshDatabase;

    private function createProductAdmin(): User
    {
        $admin = User::factory()->create(['is_active' => true]);
        $perms = collect(['products.manage', 'products.publish', 'products.view'])->map(
            fn (string $slug) => Permission::firstOrCreate(['slug' => $slug], ['name' => $slug])
        );
        $role = Role::firstOrCreate(
            ['slug' => 'product-admin-discontinue'],
            ['name' => 'Product Admin', 'is_system' => true]
        );
        $role->permissions()->sync($perms->pluck('id')->all());
        $admin->roles()->sync([$role->id]);

        return $admin;
    }

    public function test_discontinuing_product_preserves_history_warns_flash_sale_and_blocks_cart_and_checkout(): void
    {
        $admin = $this->createProductAdmin();
        $buyer = User::factory()->create(['is_active' => true]);
        $brand = Brand::factory()->create(['status' => true]);
        $category = Category::factory()->create(['status' => true]);
        $shipping = ShippingMethod::create([
            'name' => 'Standard',
            'code' => 'std-disc',
            'cost' => 0,
            'is_active' => true,
        ]);

        $product = Product::create([
            'brand_id' => $brand->id,
            'category_id' => $category->id,
            'product_type' => 'phone',
            'name' => 'Flagship Discontinue Phone',
            'slug' => 'flagship-discontinue-phone',
            'status' => 'active',
        ]);
        $variant = ProductVariant::create([
            'product_id' => $product->id,
            'sku' => 'DISC-PHONE-1',
            'option_signature' => 'Black | 256GB',
            'price' => 25000000,
            'is_active' => true,
        ]);
        $inventory = Inventory::create([
            'product_variant_id' => $variant->id,
            'on_hand_quantity' => 15,
            'reserved_quantity' => 0,
            'min_stock' => 2,
        ]);
        InventoryTransaction::create([
            'product_variant_id' => $variant->id,
            'type' => 'import',
            'quantity_delta' => 15,
            'idempotency_key' => 'test-disc-init-1',
            'note' => 'Initial import',
        ]);

        // Historical delivered order + review must stay untouched
        $historicalOrder = Order::create([
            'user_id' => $buyer->id,
            'shipping_method_id' => $shipping->id,
            'shipping_method_code' => $shipping->code,
            'shipping_method_name' => $shipping->name,
            'order_code' => 'ORD-HIST-01',
            'status' => 'delivered',
            'payment_method' => 'cod',
            'payment_status' => 'paid',
            'subtotal' => 25000000,
            'shipping_fee' => 0,
            'total_amount' => 25000000,
            'shipping_name' => $buyer->name,
            'shipping_phone' => '0911111111',
            'shipping_province_code' => '01',
            'shipping_province_name' => 'HN',
            'shipping_ward_code' => '001',
            'shipping_ward_name' => 'Ba Dinh',
            'shipping_address_line' => '123 Street',
        ]);
        $oi = OrderItem::create([
            'order_id' => $historicalOrder->id,
            'product_id' => $product->id,
            'product_variant_id' => $variant->id,
            'product_name' => $product->name,
            'variant_name' => $variant->option_signature,
            'sku' => $variant->sku,
            'price' => 25000000,
            'quantity' => 1,
            'subtotal' => 25000000,
        ]);
        Review::create([
            'product_id' => $product->id,
            'user_id' => $buyer->id,
            'order_item_id' => $oi->id,
            'rating' => 5,
            'status' => 'approved',
        ]);

        // Product also participates in an active flash sale AND is in buyer's active cart
        $flashSale = FlashSale::create([
            'name' => 'Mega Sale Cuối Tuần',
            'slug' => 'mega-sale-cuoi-tuan',
            'start_at' => now()->subHour(),
            'end_at' => now()->addHours(3),
            'status' => 'active',
        ]);
        FlashSaleItem::create([
            'flash_sale_id' => $flashSale->id,
            'product_variant_id' => $variant->id,
            'sale_price' => 21990000,
            'quantity_limit' => 5,
        ]);

        $cart = Cart::create(['user_id' => $buyer->id, 'status' => 'active']);
        $cartItem = CartItem::create([
            'cart_id' => $cart->id,
            'product_variant_id' => $variant->id,
            'quantity' => 1,
        ]);

        // Admin discontinues product via DELETE /api/admin/products/{id}
        $discRes = $this->actingAs($admin, 'sanctum')
            ->deleteJson("/api/admin/products/{$product->id}");

        $discRes->assertOk()
            ->assertJsonPath('is_deactivated', true)
            ->assertJsonPath('data.status', 'inactive');
        $this->assertNotEmpty($discRes->json('warnings'));

        // Product row + variants + stock + order item + history preserved
        $this->assertDatabaseHas('products', [
            'id' => $product->id,
            'status' => 'inactive',
            'deleted_at' => null,
        ]);
        $this->assertDatabaseHas('product_variants', [
            'id' => $variant->id,
            'is_active' => 0,
        ]);
        $this->assertDatabaseHas('inventories', [
            'id' => $inventory->id,
            'on_hand_quantity' => 15,
        ]);
        $this->assertDatabaseHas('order_items', [
            'id' => $oi->id,
            'price' => 25000000,
        ]);
        $this->assertDatabaseHas('product_status_histories', [
            'product_id' => $product->id,
            'from_status' => 'active',
            'to_status' => 'inactive',
            'action' => 'discontinue',
            'changed_by_user_id' => $admin->id,
        ]);

        // Storefront completely excludes discontinued product
        $this->getJson('/api/products?keyword=Flagship+Discontinue')
            ->assertOk()
            ->assertJsonCount(0, 'data.data');
        $this->getJson('/api/products?suggest=1&keyword=Flagship+Discontinue')
            ->assertOk()
            ->assertJsonCount(0, 'data.products');
        $this->getJson('/api/products/flagship-discontinue-phone')->assertNotFound();

        // Cart API retains discontinued item cleanly with explicit warning & zero subtotal
        $this->actingAs($buyer, 'sanctum')
            ->getJson('/api/cart')
            ->assertOk()
            ->assertJsonPath('data.has_discontinued_items', true)
            ->assertJsonPath('data.items.0.is_discontinued', true)
            ->assertJsonPath('data.subtotal', 0);

        // Cart quantity update & Add-to-cart & Order creation reject discontinued product
        $this->actingAs($buyer, 'sanctum')
            ->putJson("/api/cart/items/{$cartItem->id}", ['quantity' => 2])
            ->assertUnprocessable();

        $this->actingAs($buyer, 'sanctum')
            ->postJson('/api/cart/items', ['variant_id' => $variant->id, 'quantity' => 1])
            ->assertUnprocessable();

        $this->actingAs($buyer, 'sanctum')
            ->postJson('/api/orders', [
                'shipping_method_id' => $shipping->id,
                'shipping_name' => 'Buyer',
                'shipping_phone' => '0900000000',
                'shipping_province_code' => '01',
                'shipping_province_name' => 'HN',
                'shipping_ward_code' => '001',
                'shipping_ward_name' => 'Ba Dinh',
                'shipping_address_line' => '123 Street',
                'payment_method' => 'cod',
            ])
            ->assertUnprocessable();
    }

    public function test_restore_validates_readiness_and_logs_history(): void
    {
        $admin = $this->createProductAdmin();
        $brand = Brand::factory()->create(['status' => true]);
        $category = Category::factory()->create(['status' => true]);

        $product = Product::create([
            'brand_id' => $brand->id,
            'category_id' => $category->id,
            'product_type' => 'phone',
            'name' => 'Restorable Phone',
            'slug' => 'restorable-phone',
            'status' => 'inactive',
        ]);
        $variant = ProductVariant::create([
            'product_id' => $product->id,
            'sku' => 'REST-1',
            'option_signature' => 'Default',
            'price' => 15000000,
            'is_active' => false,
        ]);
        $inventory = Inventory::create([
            'product_variant_id' => $variant->id,
            'on_hand_quantity' => 0,
            'reserved_quantity' => 0,
            'min_stock' => 2,
        ]);

        // Cannot restore while available stock is 0
        $this->actingAs($admin, 'sanctum')
            ->postJson("/api/admin/products/{$product->id}/restore")
            ->assertUnprocessable();

        // Top up stock and restore
        $inventory->update(['on_hand_quantity' => 5]);

        $this->actingAs($admin, 'sanctum')
            ->postJson("/api/admin/products/{$product->id}/restore")
            ->assertOk()
            ->assertJsonPath('data.status', 'active');

        $this->assertDatabaseHas('product_variants', [
            'id' => $variant->id,
            'is_active' => 1,
        ]);
        $this->assertDatabaseHas('product_status_histories', [
            'product_id' => $product->id,
            'from_status' => 'inactive',
            'to_status' => 'active',
            'action' => 'restore',
        ]);
    }
}
