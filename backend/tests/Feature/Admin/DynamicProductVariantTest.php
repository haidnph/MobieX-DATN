<?php

namespace Tests\Feature\Admin;

use App\Models\Attribute;
use App\Models\AttributeValue;
use App\Models\Brand;
use App\Models\Category;
use App\Models\Permission;
use App\Models\Product;
use App\Models\ProductVariant;
use App\Models\Role;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class DynamicProductVariantTest extends TestCase
{
    use RefreshDatabase;

    private User $adminUser;
    private Category $category;
    private Brand $brand;

    protected function setUp(): void
    {
        parent::setUp();

        $adminRole = Role::firstOrCreate(
            ['slug' => 'admin'],
            ['name' => 'Quản trị viên', 'description' => 'Admin role', 'is_system' => true]
        );
        $manageProducts = Permission::firstOrCreate(
            ['slug' => 'products.manage'],
            ['name' => 'Manage products']
        );
        $publishProducts = Permission::firstOrCreate(
            ['slug' => 'products.publish'],
            ['name' => 'Publish products']
        );
        $adminRole->permissions()->syncWithoutDetaching([$manageProducts->id, $publishProducts->id]);

        $this->adminUser = User::factory()->create(['is_active' => true]);
        $this->adminUser->roles()->attach($adminRole->id);

        $this->category = Category::create([
            'name' => 'Điện thoại',
            'slug' => 'dien-thoai',
            'status' => true,
        ]);
        $this->brand = Brand::create([
            'name' => 'Xiaomi',
            'slug' => 'xiaomi',
            'status' => true,
        ]);
    }

    public function test_admin_can_create_product_with_dynamic_attributes_and_variants(): void
    {
        $response = $this->actingAs($this->adminUser, 'sanctum')
            ->postJson('/api/admin/products', [
                'name' => 'Xiaomi 15 Ultra Dynamic',
                'slug' => 'xiaomi-15-ultra-dynamic',
                'category_id' => $this->category->id,
                'brand_id' => $this->brand->id,
                'status' => 'active',
                'variants' => [
                    [
                        'sku' => 'XM15U-DEN-16-SD8E',
                        'price' => 29990000,
                        'compare_price' => 32990000,
                        'quantity' => 15,
                        'is_active' => true,
                        'attributes' => [
                            ['name' => 'Màu sắc', 'value' => 'Đen'],
                            ['name' => 'RAM', 'value' => '16GB'],
                            ['name' => 'CPU', 'value' => 'Snapdragon 8 Elite'],
                        ],
                    ],
                    [
                        'sku' => 'XM15U-TRANG-16-SD8E',
                        'price' => 30990000,
                        'compare_price' => null,
                        'quantity' => 8,
                        'is_active' => true,
                        'attributes' => [
                            ['name' => 'Màu sắc', 'value' => 'Trắng'],
                            ['name' => 'RAM', 'value' => '16GB'],
                            ['name' => 'CPU', 'value' => 'Snapdragon 8 Elite'],
                        ],
                    ],
                ],
            ]);

        $response->assertCreated()
            ->assertJsonPath('data.name', 'Xiaomi 15 Ultra Dynamic')
            ->assertJsonCount(2, 'data.variants');

        $this->assertDatabaseHas('attributes', ['name' => 'CPU']);
        $this->assertDatabaseHas('attribute_values', ['value' => 'Snapdragon 8 Elite']);
        $this->assertDatabaseHas('product_variants', [
            'sku' => 'XM15U-DEN-16-SD8E',
            'price' => 29990000,
            'compare_price' => 32990000,
            'is_active' => true,
        ]);
        $this->assertDatabaseHas('inventories', [
            'on_hand_quantity' => 15,
        ]);

        // Verify Client Product Detail endpoint returns dynamic attributes cleanly
        $this->getJson('/api/products/xiaomi-15-ultra-dynamic')
            ->assertOk()
            ->assertJsonCount(2, 'data.variants');
    }

    public function test_store_rejects_duplicate_dynamic_attribute_combinations(): void
    {
        $response = $this->actingAs($this->adminUser, 'sanctum')
            ->postJson('/api/admin/products', [
                'name' => 'Test Duplicate Variant',
                'slug' => 'test-duplicate-variant',
                'category_id' => $this->category->id,
                'brand_id' => $this->brand->id,
                'status' => 'active',
                'variants' => [
                    [
                        'price' => 10000000,
                        'quantity' => 5,
                        'attributes' => [
                            ['name' => 'Chất liệu', 'value' => 'Titan'],
                            ['name' => 'Kích thước', 'value' => '6.7 inch'],
                        ],
                    ],
                    [
                        'price' => 11000000,
                        'quantity' => 3,
                        'attributes' => [
                            ['name' => 'kích thước', 'value' => '6.7 inch'],
                            ['name' => 'chất liệu', 'value' => 'titan'],
                        ],
                    ],
                ],
            ]);

        $response->assertUnprocessable();
        $this->assertDatabaseMissing('products', ['slug' => 'test-duplicate-variant']);
    }

    public function test_store_rejects_compare_price_not_greater_than_price(): void
    {
        $response = $this->actingAs($this->adminUser, 'sanctum')
            ->postJson('/api/admin/products', [
                'name' => 'Test Invalid Compare Price',
                'slug' => 'test-invalid-compare-price',
                'category_id' => $this->category->id,
                'brand_id' => $this->brand->id,
                'status' => 'active',
                'variants' => [
                    [
                        'price' => 15000000,
                        'compare_price' => 12000000,
                        'quantity' => 2,
                        'attributes' => [
                            ['name' => 'Màu sắc', 'value' => 'Bạc'],
                        ],
                    ],
                ],
            ]);

        $response->assertUnprocessable();
    }

    public function test_admin_can_update_existing_variants_and_append_new_dynamic_variants_without_overwriting(): void
    {
        $createRes = $this->actingAs($this->adminUser, 'sanctum')
            ->postJson('/api/admin/products', [
                'name' => 'Galaxy Z Dynamic',
                'slug' => 'galaxy-z-dynamic',
                'category_id' => $this->category->id,
                'brand_id' => $this->brand->id,
                'status' => 'active',
                'variants' => [
                    [
                        'sku' => 'GZD-BLACK-256',
                        'price' => 25000000,
                        'quantity' => 10,
                        'is_active' => true,
                        'attributes' => [
                            ['name' => 'Màu sắc', 'value' => 'Đen'],
                            ['name' => 'ROM', 'value' => '256GB'],
                        ],
                    ],
                ],
            ])
            ->assertCreated();

        $productId = $createRes->json('data.id');
        $variantId = $createRes->json('data.variants.0.id');

        // Update existing variant and append a new dynamic variant
        $updateRes = $this->actingAs($this->adminUser, 'sanctum')
            ->putJson("/api/admin/products/{$productId}", [
                'variant_updates' => [
                    [
                        'id' => $variantId,
                        'sku' => 'GZD-BLACK-256-UPDATED',
                        'price' => 24500000,
                        'compare_price' => 27000000,
                        'quantity' => 18,
                        'is_active' => false,
                    ],
                ],
                'new_variants' => [
                    [
                        'sku' => 'GZD-SILVER-512',
                        'price' => 28900000,
                        'quantity' => 6,
                        'is_active' => true,
                        'attributes' => [
                            ['name' => 'Màu sắc', 'value' => 'Bạc'],
                            ['name' => 'ROM', 'value' => '512GB'],
                        ],
                    ],
                ],
            ]);

        $updateRes->assertOk()
            ->assertJsonCount(2, 'data.variants');

        $this->assertDatabaseHas('product_variants', [
            'id' => $variantId,
            'sku' => 'GZD-BLACK-256-UPDATED',
            'price' => 24500000,
            'compare_price' => 27000000,
            'is_active' => false,
        ]);
        $this->assertDatabaseHas('inventories', [
            'product_variant_id' => $variantId,
            'on_hand_quantity' => 18,
        ]);
        $this->assertDatabaseHas('product_variants', [
            'product_id' => $productId,
            'sku' => 'GZD-SILVER-512',
            'price' => 28900000,
            'is_active' => true,
        ]);

        // Attempt to append a duplicate of existing variant -> must fail validation
        $this->actingAs($this->adminUser, 'sanctum')
            ->putJson("/api/admin/products/{$productId}", [
                'new_variants' => [
                    [
                        'price' => 29000000,
                        'quantity' => 1,
                        'attributes' => [
                            ['name' => 'Màu sắc', 'value' => 'Bạc'],
                            ['name' => 'ROM', 'value' => '512GB'],
                        ],
                    ],
                ],
            ])
            ->assertUnprocessable();
    }
}
