<?php

namespace Tests\Feature\Admin;

use App\Models\Brand;
use App\Models\Category;
use App\Models\Permission;
use App\Models\Product;
use App\Models\Role;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class ProductSpecificationSyncTest extends TestCase
{
    use RefreshDatabase;

    private User $adminUser;

    private Product $product;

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
        $adminRole->permissions()->syncWithoutDetaching([$manageProducts->id]);

        $this->adminUser = User::factory()->create(['is_active' => true]);
        $this->adminUser->roles()->attach($adminRole->id);

        $category = Category::create([
            'name' => 'Điện thoại',
            'slug' => 'dien-thoai',
            'status' => true,
        ]);
        $brand = Brand::create([
            'name' => 'Apple',
            'slug' => 'apple',
            'status' => true,
        ]);

        $this->product = Product::create([
            'name' => 'iPhone 16 Pro Max',
            'slug' => 'iphone-16-pro-max',
            'category_id' => $category->id,
            'brand_id' => $brand->id,
            'product_type' => 'phone',
            'status' => 'active',
        ]);
    }

    public function test_guest_cannot_update_product_specifications(): void
    {
        $this->putJson("/api/admin/products/{$this->product->id}", [
            'specifications' => [['name' => 'RAM', 'value' => '8GB']],
        ])->assertUnauthorized();
    }

    public function test_admin_saves_and_replaces_flexible_specifications_with_the_product(): void
    {
        $this->actingAs($this->adminUser, 'sanctum')
            ->putJson("/api/admin/products/{$this->product->id}", [
                'specifications' => [
                    ['name' => 'Màn hình', 'value' => '6.7 inch', 'sort_order' => 0],
                    ['name' => 'RAM', 'value' => '8GB', 'sort_order' => 1],
                ],
            ])
            ->assertOk()
            ->assertJsonPath('data.specifications.0.definition.name', 'Màn hình')
            ->assertJsonPath('data.specifications.0.value_text', '6.7 inch');

        $this->assertDatabaseHas('product_specifications', [
            'product_id' => $this->product->id,
            'value_text' => '8GB',
            'sort_order' => 1,
        ]);

        $this->actingAs($this->adminUser, 'sanctum')
            ->putJson("/api/admin/products/{$this->product->id}", [
                'specifications' => [['name' => 'Pin', 'value' => '4,685mAh']],
            ])
            ->assertOk()
            ->assertJsonCount(1, 'data.specifications')
            ->assertJsonPath('data.specifications.0.definition.name', 'Pin');

        $this->assertDatabaseMissing('product_specifications', [
            'product_id' => $this->product->id,
            'value_text' => '8GB',
        ]);
    }

    public function test_admin_can_clear_all_product_specifications(): void
    {
        $this->actingAs($this->adminUser, 'sanctum')
            ->putJson("/api/admin/products/{$this->product->id}", [
                'specifications' => [['name' => 'RAM', 'value' => '8GB']],
            ])
            ->assertOk();

        $this->actingAs($this->adminUser, 'sanctum')
            ->putJson("/api/admin/products/{$this->product->id}", [
                'specifications' => [],
            ])
            ->assertOk()
            ->assertJsonCount(0, 'data.specifications');
    }
}
