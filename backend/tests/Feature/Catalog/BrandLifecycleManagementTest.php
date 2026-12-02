<?php

namespace Tests\Feature\Catalog;

use App\Models\Brand;
use App\Models\Category;
use App\Models\Permission;
use App\Models\Product;
use App\Models\Role;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class BrandLifecycleManagementTest extends TestCase
{
    use RefreshDatabase;

    private function createBrandAndProductAdmin(): User
    {
        $admin = User::factory()->create(['is_active' => true]);
        $perms = collect(['brands.manage', 'products.manage', 'products.publish'])->map(
            fn (string $slug) => Permission::firstOrCreate(['slug' => $slug], ['name' => $slug])
        );
        $role = Role::firstOrCreate(
            ['slug' => 'catalog-admin-test'],
            ['name' => 'Catalog Admin', 'is_system' => true]
        );
        $role->permissions()->sync($perms->pluck('id')->all());
        $admin->roles()->sync([$role->id]);

        return $admin;
    }

    public function test_admin_can_list_filter_deactivate_and_restore_brands_preserving_linked_products(): void
    {
        $admin = $this->createBrandAndProductAdmin();
        $category = Category::factory()->create(['status' => true]);
        $brandActive = Brand::factory()->create(['name' => 'Apple', 'slug' => 'apple', 'status' => true]);
        $brandInactive = Brand::factory()->create(['name' => 'LG Mobile', 'slug' => 'lg-mobile', 'status' => false]);

        $product = Product::create([
            'brand_id' => $brandActive->id,
            'category_id' => $category->id,
            'product_type' => 'phone',
            'name' => 'iPhone Historical',
            'slug' => 'iphone-historical',
            'status' => 'active',
        ]);

        // Public list hides inactive brand
        $this->getJson('/api/brands')
            ->assertOk()
            ->assertJsonMissing(['slug' => 'lg-mobile']);

        // Admin index shows BOTH active and inactive brands with products_count
        $adminList = $this->actingAs($admin, 'sanctum')
            ->getJson('/api/admin/brands?status=all');
        $adminList->assertOk();
        $appleEntry = collect($adminList->json('data'))->firstWhere('id', $brandActive->id);
        $lgEntry = collect($adminList->json('data'))->firstWhere('id', $brandInactive->id);
        $this->assertNotNull($appleEntry);
        $this->assertNotNull($lgEntry);
        $this->assertSame(1, $appleEntry['products_count']);

        // Cannot delete brand linked to products (409)
        $this->actingAs($admin, 'sanctum')
            ->deleteJson("/api/brands/{$brandActive->id}")
            ->assertConflict();

        // Admin deactivates linked brand cleanly with count feedback
        $this->actingAs($admin, 'sanctum')
            ->postJson("/api/admin/brands/{$brandActive->id}/deactivate")
            ->assertOk()
            ->assertJsonPath('products_count', 1)
            ->assertJsonPath('data.brand.status', false);

        // Linked product & historical reference remain untouched
        $this->assertDatabaseHas('products', [
            'id' => $product->id,
            'brand_id' => $brandActive->id,
        ]);

        // Cannot assign inactive brand when creating a new product
        $this->actingAs($admin, 'sanctum')
            ->postJson('/api/admin/products', [
                'name' => 'Blocked Brand Product',
                'slug' => 'blocked-brand-product',
                'brand_id' => $brandActive->id,
                'category_id' => $category->id,
                'status' => 'active',
                'price' => 10000000,
            ])
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['brand_id']);

        // Admin restores brand and it becomes assignable & visible again
        $this->actingAs($admin, 'sanctum')
            ->postJson("/api/admin/brands/{$brandActive->id}/restore")
            ->assertOk()
            ->assertJsonPath('data.brand.status', true);

        $this->actingAs($admin, 'sanctum')
            ->postJson('/api/admin/products', [
                'name' => 'Allowed Brand Product',
                'slug' => 'allowed-brand-product',
                'brand_id' => $brandActive->id,
                'category_id' => $category->id,
                'status' => 'active',
                'price' => 10000000,
            ])
            ->assertCreated();
    }
}
