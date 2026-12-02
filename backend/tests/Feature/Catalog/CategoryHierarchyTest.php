<?php

namespace Tests\Feature\Catalog;

use App\Models\Brand;
use App\Models\Category;
use App\Models\Permission;
use App\Models\Product;
use App\Models\Role;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class CategoryHierarchyTest extends TestCase
{
    use RefreshDatabase;

    /**
     * A category cannot be its own parent.
     */
    public function test_category_cannot_be_its_own_parent(): void
    {
        $this->authenticateAsCategoryManager();

        $category = Category::factory()->create([
            'parent_id' => null,
        ]);

        $this->patchJson(
            '/api/categories/'.$category->getKey(),
            [
                'parent_id' => $category->getKey(),
            ],
        )
            ->assertUnprocessable()
            ->assertJsonValidationErrors([
                'parent_id',
            ]);

        $this->assertDatabaseHas('categories', [
            'id' => $category->getKey(),
            'parent_id' => null,
        ]);
    }

    /**
     * A parent cannot become a child of its own direct child.
     *
     * Initial:
     * Root -> Child
     *
     * Invalid:
     * Root -> Child -> Root
     */
    public function test_category_cannot_become_child_of_its_direct_child(): void
    {
        $this->authenticateAsCategoryManager();

        $root = Category::factory()->create([
            'parent_id' => null,
        ]);

        $child = Category::factory()
            ->for($root, 'parent')
            ->create();

        $this->patchJson(
            '/api/categories/'.$root->getKey(),
            [
                'parent_id' => $child->getKey(),
            ],
        )
            ->assertUnprocessable()
            ->assertJsonValidationErrors([
                'parent_id',
            ]);

        $this->assertDatabaseHas('categories', [
            'id' => $root->getKey(),
            'parent_id' => null,
        ]);

        $this->assertDatabaseHas('categories', [
            'id' => $child->getKey(),
            'parent_id' => $root->getKey(),
        ]);
    }

    /**
     * A category cannot become a child of its grandchild.
     *
     * Initial:
     * Root -> Child -> Grandchild
     *
     * Invalid:
     * Root -> Child -> Grandchild -> Root
     */
    public function test_category_cannot_become_child_of_descendant_three_levels_away(): void
    {
        $this->authenticateAsCategoryManager();

        $root = Category::factory()->create([
            'name' => 'Phones',
            'slug' => 'phones',
            'parent_id' => null,
        ]);

        $child = Category::factory()
            ->for($root, 'parent')
            ->create([
                'name' => 'Smartphones',
                'slug' => 'smartphones',
            ]);

        $grandchild = Category::factory()
            ->for($child, 'parent')
            ->create([
                'name' => 'Android',
                'slug' => 'android',
            ]);

        $this->patchJson(
            '/api/categories/'.$root->getKey(),
            [
                'parent_id' => $grandchild->getKey(),
            ],
        )
            ->assertUnprocessable()
            ->assertJsonValidationErrors([
                'parent_id',
            ]);

        // The failed update must not modify the hierarchy.
        $this->assertDatabaseHas('categories', [
            'id' => $root->getKey(),
            'parent_id' => null,
        ]);

        $this->assertDatabaseHas('categories', [
            'id' => $child->getKey(),
            'parent_id' => $root->getKey(),
        ]);

        $this->assertDatabaseHas('categories', [
            'id' => $grandchild->getKey(),
            'parent_id' => $child->getKey(),
        ]);
    }

    /**
     * A category can be moved under an unrelated category.
     *
     * A valid move must not be rejected by cycle protection.
     */
    public function test_category_can_be_moved_under_an_unrelated_parent(): void
    {
        $this->authenticateAsCategoryManager();

        $oldParent = Category::factory()->create([
            'name' => 'Old Parent',
            'slug' => 'old-parent',
            'parent_id' => null,
        ]);

        $newParent = Category::factory()->create([
            'name' => 'New Parent',
            'slug' => 'new-parent',
            'parent_id' => null,
        ]);

        $category = Category::factory()
            ->for($oldParent, 'parent')
            ->create([
                'name' => 'Phones',
                'slug' => 'phones',
            ]);

        $child = Category::factory()
            ->for($category, 'parent')
            ->create([
                'name' => 'Android',
                'slug' => 'android',
            ]);

        $this->patchJson(
            '/api/categories/'.$category->getKey(),
            [
                'parent_id' => $newParent->getKey(),
            ],
        )
            ->assertOk()
            ->assertJsonPath(
                'data.category.id',
                $category->getKey(),
            )
            ->assertJsonPath(
                'data.category.parent_id',
                $newParent->getKey(),
            );

        // The category was moved successfully.
        $this->assertDatabaseHas('categories', [
            'id' => $category->getKey(),
            'parent_id' => $newParent->getKey(),
        ]);

        // Existing descendants must remain attached.
        $this->assertDatabaseHas('categories', [
            'id' => $child->getKey(),
            'parent_id' => $category->getKey(),
        ]);
    }

    /**
     * Admin endpoint returns both active and hidden categories along with products_count.
     */
    public function test_admin_categories_endpoint_returns_hidden_categories_and_product_counts(): void
    {
        $this->authenticateAsCategoryManager();

        $activeCat = Category::factory()->create(['name' => 'Điện thoại', 'status' => true]);
        $hiddenCat = Category::factory()->create(['name' => 'Phụ kiện cũ', 'status' => false]);
        $brand = Brand::factory()->create(['status' => true]);

        Product::create([
            'category_id' => $hiddenCat->getKey(),
            'brand_id' => $brand->getKey(),
            'product_type' => 'phone',
            'name' => 'Hidden Item 1',
            'slug' => 'hidden-item-1',
            'status' => 'active',
        ]);
        Product::create([
            'category_id' => $hiddenCat->getKey(),
            'brand_id' => $brand->getKey(),
            'product_type' => 'phone',
            'name' => 'Hidden Item 2',
            'slug' => 'hidden-item-2',
            'status' => 'active',
        ]);

        $response = $this->getJson('/api/admin/categories');

        $response->assertOk();
        $rows = collect($response->json('data'));
        $hiddenRow = $rows->firstWhere('id', $hiddenCat->getKey());

        $this->assertNotNull($hiddenRow);
        $this->assertFalse($hiddenRow['status']);
        $this->assertSame(2, $hiddenRow['products_count']);

        $activeRow = $rows->firstWhere('id', $activeCat->getKey());
        $this->assertNotNull($activeRow);
        $this->assertTrue($activeRow['status']);
        $this->assertSame(0, $activeRow['products_count']);
    }

    /**
     * Public catalog must hide products whose category or brand is disabled,
     * and assigning a product to a hidden category must return 422.
     */
    public function test_hidden_category_or_disabled_brand_excludes_products_and_blocks_assignment(): void
    {
        $admin = User::factory()->create();
        $role = Role::factory()->create(['name' => 'Catalog Super', 'slug' => 'catalog-super']);
        $catPerm = Permission::factory()->create(['name' => 'Manage Categories', 'slug' => 'categories.manage']);
        $prodPerm = Permission::factory()->create(['name' => 'Manage Products', 'slug' => 'products.manage']);
        $role->permissions()->attach([$catPerm->getKey(), $prodPerm->getKey()]);
        $admin->assignRole($role);
        Sanctum::actingAs($admin);

        $activeBrand = Brand::factory()->create(['status' => true]);
        $inactiveBrand = Brand::factory()->create(['status' => false]);
        $activeCategory = Category::factory()->create(['status' => true]);
        $hiddenCategory = Category::factory()->create(['status' => false]);

        $visibleProduct = Product::create([
            'name' => 'Visible Phone X',
            'slug' => 'visible-phone-x',
            'product_type' => 'phone',
            'brand_id' => $activeBrand->getKey(),
            'category_id' => $activeCategory->getKey(),
            'status' => 'active',
        ]);

        $hiddenCatProduct = Product::create([
            'name' => 'Hidden Category Phone',
            'slug' => 'hidden-category-phone',
            'product_type' => 'phone',
            'brand_id' => $activeBrand->getKey(),
            'category_id' => $hiddenCategory->getKey(),
            'status' => 'active',
        ]);

        $hiddenBrandProduct = Product::create([
            'name' => 'Disabled Brand Phone',
            'slug' => 'disabled-brand-phone',
            'product_type' => 'phone',
            'brand_id' => $inactiveBrand->getKey(),
            'category_id' => $activeCategory->getKey(),
            'status' => 'active',
        ]);

        // Public listing & detail must exclude hidden category / disabled brand products.
        $listResponse = $this->getJson('/api/products')->assertOk();
        $listedIds = collect($listResponse->json('data.data'))->pluck('id')->all();
        $this->assertContains($visibleProduct->getKey(), $listedIds);
        $this->assertNotContains($hiddenCatProduct->getKey(), $listedIds);
        $this->assertNotContains($hiddenBrandProduct->getKey(), $listedIds);

        // Filtering by hidden category must return empty list.
        $filtered = $this->getJson('/api/products?category_id='.$hiddenCategory->getKey())->assertOk();
        $this->assertCount(0, $filtered->json('data.data'));

        // Public detail returns 404 when category or brand is disabled.
        $this->getJson('/api/products/'.$hiddenCatProduct->getKey())->assertNotFound();
        $this->getJson('/api/products/'.$hiddenBrandProduct->getKey())->assertNotFound();

        // Assigning product to hidden category must return 422.
        $this->postJson('/api/products', [
            'name' => 'Blocked Hidden Category Item',
            'slug' => 'blocked-hidden-category-item',
            'product_type' => 'accessory',
            'brand_id' => $activeBrand->getKey(),
            'category_id' => $hiddenCategory->getKey(),
            'price' => 150000,
            'stock_quantity' => 5,
        ])->assertUnprocessable()->assertJsonValidationErrors(['category_id']);
    }

    /**
     * Create an active user with categories.manage permission.
     */
    private function authenticateAsCategoryManager(): User
    {
        $user = User::factory()->create();

        $role = Role::factory()->create([
            'name' => 'Category Manager',
            'slug' => 'category-manager',
        ]);

        $permission = Permission::factory()->create([
            'name' => 'Manage Categories',
            'slug' => 'categories.manage',
        ]);

        $role->permissions()->attach(
            $permission->getKey(),
        );

        $user->assignRole($role);

        Sanctum::actingAs($user);

        return $user;
    }
}
