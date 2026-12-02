<?php

namespace Tests\Feature\Catalog;

use App\Models\Brand;
use App\Models\Category;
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

class ProductPricingAndRatingIntegrityTest extends TestCase
{
    use RefreshDatabase;

    private function createProductAdmin(): User
    {
        $admin = User::factory()->create(['is_active' => true]);
        $perms = collect(['products.manage', 'products.publish', 'products.view'])->map(
            fn (string $slug) => Permission::firstOrCreate(['slug' => $slug], ['name' => $slug])
        );
        $role = Role::firstOrCreate(
            ['slug' => 'product-admin'],
            ['name' => 'Product Admin', 'is_system' => true]
        );
        $role->permissions()->sync($perms->pluck('id')->all());
        $admin->roles()->sync([$role->id]);

        return $admin;
    }

    public function test_newly_created_product_without_promotion_or_reviews_has_zero_discount_and_null_rating(): void
    {
        $brand = Brand::factory()->create(['status' => true]);
        $category = Category::factory()->create(['status' => true]);
        $admin = $this->createProductAdmin();

        $res = $this->withToken($admin->createToken('test')->plainTextToken)
            ->postJson('/api/admin/products', [
                'name' => 'Phone Clean Baseline',
                'slug' => 'phone-clean-baseline',
                'brand_id' => $brand->id,
                'category_id' => $category->id,
                'status' => 'active',
                'price' => 12000000,
                'image_url' => 'https://example.com/phone.jpg',
            ]);

        $res->assertCreated()
            ->assertJsonPath('data.discount_percent', 0)
            ->assertJsonPath('data.compare_price_max', null)
            ->assertJsonPath('data.rating_average', null)
            ->assertJsonPath('data.reviews_count', 0)
            ->assertJsonPath('data.variants.0.inventory.on_hand_quantity', 0);

        $detail = $this->getJson('/api/products/phone-clean-baseline');
        $detail->assertOk()
            ->assertJsonPath('data.discount_percent', 0)
            ->assertJsonPath('data.compare_price_max', null)
            ->assertJsonPath('data.rating_average', null)
            ->assertJsonPath('data.reviews_count', 0);
    }

    public function test_multi_variant_price_gap_does_not_fabricate_50_percent_discount(): void
    {
        $brand = Brand::factory()->create(['status' => true]);
        $category = Category::factory()->create(['status' => true]);

        $product = Product::create([
            'brand_id' => $brand->id,
            'category_id' => $category->id,
            'product_type' => 'phone',
            'name' => 'Multi Variant Phone',
            'slug' => 'multi-variant-phone',
            'status' => 'active',
        ]);

        ProductVariant::create([
            'product_id' => $product->id,
            'sku' => 'MV-128',
            'option_signature' => '128GB',
            'price' => 10000000,
            'compare_price' => null,
            'is_active' => true,
        ]);
        ProductVariant::create([
            'product_id' => $product->id,
            'sku' => 'MV-512',
            'option_signature' => '512GB',
            'price' => 20000000,
            'compare_price' => null,
            'is_active' => true,
        ]);

        $res = $this->getJson('/api/products?keyword=Multi+Variant+Phone');
        $res->assertOk();
        $found = collect($res->json('data.data'))->firstWhere('id', $product->id);

        $this->assertNotNull($found);
        $this->assertSame(0, $found['discount_percent']);
        $this->assertNull($found['compare_price_max']);
        $this->assertNull($found['rating_average']);
        $this->assertSame(0, $found['reviews_count']);
    }

    public function test_rating_average_counts_only_approved_reviews_and_rejects_invalid_compare_price(): void
    {
        $brand = Brand::factory()->create(['status' => true]);
        $category = Category::factory()->create(['status' => true]);
        $admin = $this->createProductAdmin();
        $buyer1 = User::factory()->create(['is_active' => true]);
        $buyer2 = User::factory()->create(['is_active' => true]);

        // Reject creating product without explicit price
        $this->withToken($admin->createToken('t1')->plainTextToken)
            ->postJson('/api/admin/products', [
                'name' => 'No Price Phone',
                'slug' => 'no-price-phone',
                'brand_id' => $brand->id,
                'category_id' => $category->id,
                'status' => 'active',
            ])
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['price']);

        // Reject compare_price <= price
        $this->withToken($admin->createToken('t2')->plainTextToken)
            ->postJson('/api/admin/products', [
                'name' => 'Bad Compare Price',
                'slug' => 'bad-compare-price',
                'brand_id' => $brand->id,
                'category_id' => $category->id,
                'status' => 'active',
                'price' => 15000000,
                'compare_price' => 14000000,
            ])
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['compare_price']);

        $product = Product::create([
            'brand_id' => $brand->id,
            'category_id' => $category->id,
            'product_type' => 'phone',
            'name' => 'Rated Phone',
            'slug' => 'rated-phone',
            'status' => 'active',
        ]);
        $variant = ProductVariant::create([
            'product_id' => $product->id,
            'sku' => 'RATED-1',
            'option_signature' => 'Default',
            'price' => 10000000,
            'compare_price' => 12500000,
            'is_active' => true,
        ]);

        $shippingMethod = ShippingMethod::create([
            'name' => 'Standard',
            'code' => 'standard-rate-test',
            'cost' => 0,
            'is_active' => true,
        ]);

        $order = Order::create([
            'user_id' => $buyer1->id,
            'shipping_method_id' => $shippingMethod->id,
            'shipping_method_code' => 'standard-rate-test',
            'shipping_method_name' => 'Standard',
            'order_code' => 'ORD-RATE-1',
            'status' => 'delivered',
            'payment_method' => 'cod',
            'payment_status' => 'paid',
            'subtotal' => 10000000,
            'shipping_fee' => 0,
            'total_amount' => 10000000,
            'shipping_name' => $buyer1->name,
            'shipping_phone' => '0900000001',
            'shipping_province_code' => '01',
            'shipping_province_name' => 'Hà Nội',
            'shipping_ward_code' => '001',
            'shipping_ward_name' => 'Phúc Xá',
            'shipping_address_line' => 'HN',
        ]);
        $oi1 = OrderItem::create([
            'order_id' => $order->id,
            'product_id' => $product->id,
            'product_variant_id' => $variant->id,
            'product_name' => $product->name,
            'variant_name' => 'Default',
            'sku' => 'RATED-1',
            'price' => 10000000,
            'quantity' => 1,
            'subtotal' => 10000000,
        ]);
        $oi2 = OrderItem::create([
            'order_id' => $order->id,
            'product_id' => $product->id,
            'product_variant_id' => $variant->id,
            'product_name' => $product->name,
            'variant_name' => 'Default',
            'sku' => 'RATED-1',
            'price' => 10000000,
            'quantity' => 1,
            'subtotal' => 10000000,
        ]);

        Review::create([
            'product_id' => $product->id,
            'user_id' => $buyer1->id,
            'order_item_id' => $oi1->id,
            'rating' => 4,
            'status' => 'approved',
        ]);
        Review::create([
            'product_id' => $product->id,
            'user_id' => $buyer2->id,
            'order_item_id' => $oi2->id,
            'rating' => 1,
            'status' => 'hidden',
        ]);

        $detail = $this->getJson('/api/products/rated-phone');
        $detail->assertOk()
            ->assertJsonPath('data.discount_percent', 20)
            ->assertJsonPath('data.reviews_count', 1)
            ->assertJsonPath('data.rating_average', 4);
    }
}
