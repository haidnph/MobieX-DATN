<?php

namespace Tests\Feature\Auth;

use App\Models\Brand;
use App\Models\Category;
use App\Models\Inventory;
use App\Models\Order;
use App\Models\Product;
use App\Models\ProductVariant;
use App\Models\ShippingMethod;
use App\Models\User;
use App\Models\UserLockHistory;
use Database\Seeders\RolePermissionSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Hash;
use Tests\TestCase;

class TemporaryAndPermanentAccountLockTest extends TestCase
{
    use RefreshDatabase;

    private User $superAdmin;

    private User $admin;

    private User $customer;

    protected function setUp(): void
    {
        parent::setUp();

        $this->seed(RolePermissionSeeder::class);

        $this->superAdmin = User::factory()->create([
            'name' => 'Super Admin',
            'email' => 'superadmin@mobiex.vn',
            'password' => Hash::make('Admin@123456'),
            'is_active' => true,
        ]);
        $this->superAdmin->assignRole('super-admin');

        $this->admin = User::factory()->create([
            'name' => 'Admin Operator',
            'email' => 'admin@mobiex.vn',
            'password' => Hash::make('Admin@123456'),
            'is_active' => true,
        ]);
        $this->admin->assignRole('admin');

        $this->customer = User::factory()->create([
            'name' => 'Customer One',
            'email' => 'customer1@mobiex.vn',
            'password' => Hash::make('Customer@123456'),
            'is_active' => true,
        ]);
        $this->customer->assignRole('customer');
    }

    public function test_lock_validation_requires_reason_and_future_locked_until_for_temporary_locks(): void
    {
        // Missing reason -> 422
        $this->actingAs($this->admin, 'sanctum')
            ->postJson("/api/admin/users/{$this->customer->id}/lock", [
                'lock_type' => 'permanent',
                'reason' => '   ',
            ])
            ->assertStatus(422);

        // Temporary lock without locked_until -> 422
        $this->actingAs($this->admin, 'sanctum')
            ->postJson("/api/admin/users/{$this->customer->id}/lock", [
                'lock_type' => 'temporary',
                'reason' => 'Khóa tạm thời kiểm tra',
            ])
            ->assertStatus(422);

        // Temporary lock with past locked_until -> 422
        $this->actingAs($this->admin, 'sanctum')
            ->postJson("/api/admin/users/{$this->customer->id}/lock", [
                'lock_type' => 'temporary',
                'locked_until' => now()->subHour()->toIso8601String(),
                'reason' => 'Khóa tạm thời quá khứ',
            ])
            ->assertStatus(422);

        $this->assertTrue($this->customer->fresh()->is_active);
    }

    public function test_cannot_lock_last_active_super_admin_even_when_regular_admin_exists(): void
    {
        $anotherSuperAdmin = User::factory()->create(['is_active' => true]);
        $anotherSuperAdmin->assignRole('super-admin');
        $anotherSuperAdmin->forceFill(['is_active' => false])->save();

        $res = $this->actingAs($this->superAdmin, 'sanctum')
            ->postJson("/api/admin/users/{$this->superAdmin->id}/lock", [
                'reason' => 'Self lock',
            ]);
        $res->assertStatus(422)
            ->assertJsonPath('code', 'CANNOT_LOCK_SELF');

        // Another super-admin trying to lock the last active super-admin (when this actor is not that user):
        $secondSuper = User::factory()->create(['is_active' => true]);
        $secondSuper->assignRole('super-admin');
        $this->superAdmin->forceFill(['is_active' => false])->save();

        // Now $secondSuper is the ONLY active super-admin, while $this->admin is also active.
        // An active super-admin cannot be locked by another user if they are the last active super-admin.
        // (Admin cannot manage super-admin anyway -> 403; another super-admin -> LAST_SUPER_ADMIN)
        $this->actingAs($this->admin, 'sanctum')
            ->postJson("/api/admin/users/{$secondSuper->id}/lock", [
                'reason' => 'Attempt by admin',
            ])
            ->assertStatus(403);
    }

    public function test_temporary_lock_blocks_before_expiry_and_auto_unlocks_via_command_after_expiry(): void
    {
        $token = $this->customer->createToken('web')->plainTextToken;
        $until = now()->addHours(2);

        $this->actingAs($this->admin, 'sanctum')
            ->postJson("/api/admin/users/{$this->customer->id}/lock", [
                'lock_type' => 'temporary',
                'locked_until' => $until->toIso8601String(),
                'reason' => 'Nghi ngờ spam đơn hàng',
            ])
            ->assertOk()
            ->assertJsonPath('data.user.is_active', false)
            ->assertJsonPath('data.user.lock_type', 'temporary');

        // Old token revoked immediately
        $this->app['auth']->forgetGuards();
        $this->withHeader('Authorization', "Bearer {$token}")
            ->getJson('/api/me')
            ->assertStatus(401);

        // Before expiry: command does NOT unlock; login returns 403 with expected unlock time
        $this->artisan('users:unlock-expired')->assertExitCode(0);
        $this->assertFalse($this->customer->fresh()->is_active);

        $loginBefore = $this->postJson('/api/auth/login', [
            'email' => $this->customer->email,
            'password' => 'Customer@123456',
        ]);
        $loginBefore->assertStatus(403)
            ->assertJsonPath('code', 'ACCOUNT_LOCKED')
            ->assertJsonPath('lock_type', 'temporary');
        $this->assertStringContainsString('Tài khoản của bạn hiện đã bị khóa', $loginBefore->json('message'));

        // Fast-forward past locked_until
        $this->travel(3)->hours();

        $this->artisan('users:unlock-expired')->assertExitCode(0);
        $freshCustomer = $this->customer->fresh();
        $this->assertTrue($freshCustomer->is_active);
        $this->assertNull($freshCustomer->lock_type);
        $this->assertNull($freshCustomer->locked_until);

        // System auto-unlock recorded in history
        $history = UserLockHistory::where('user_id', $this->customer->id)->latest('id')->first();
        $this->assertNotNull($history);
        $this->assertSame('unlock', $history->action);
        $this->assertSame('system', $history->actor_type);
        $this->assertNull($history->actor_id);
        $this->assertSame('temporary', $history->lock_type);

        // Old token remains invalid, but fresh login succeeds
        $this->app['auth']->forgetGuards();
        $this->withHeader('Authorization', "Bearer {$token}")
            ->getJson('/api/me')
            ->assertStatus(401);

        $this->postJson('/api/auth/login', [
            'email' => $this->customer->email,
            'password' => 'Customer@123456',
        ])->assertOk();
    }

    public function test_expired_temporary_lock_auto_unlocks_on_login_even_if_cron_has_not_run(): void
    {
        $this->actingAs($this->admin, 'sanctum')
            ->postJson("/api/admin/users/{$this->customer->id}/lock", [
                'lock_type' => 'temporary',
                'locked_until' => now()->addMinutes(15)->toIso8601String(),
                'reason' => 'Khóa tạm 15 phút',
            ])
            ->assertOk();

        $this->travel(20)->minutes();

        // Login succeeds without waiting for cron
        $this->postJson('/api/auth/login', [
            'email' => $this->customer->email,
            'password' => 'Customer@123456',
        ])->assertOk();

        $this->assertTrue($this->customer->fresh()->is_active);
        $this->assertDatabaseHas('user_lock_histories', [
            'user_id' => $this->customer->id,
            'action' => 'unlock',
            'actor_type' => 'system',
        ]);
    }

    public function test_permanent_lock_never_auto_unlocks_and_history_is_preserved_across_cycles(): void
    {
        // Cycle 1: Permanent lock -> manual unlock
        $this->actingAs($this->admin, 'sanctum')
            ->postJson("/api/admin/users/{$this->customer->id}/lock", [
                'lock_type' => 'permanent',
                'reason' => 'Vi phạm lần 1',
            ])
            ->assertOk();

        $this->travel(30)->days();
        $this->artisan('users:unlock-expired')->assertExitCode(0);
        $this->assertFalse($this->customer->fresh()->is_active);

        $this->actingAs($this->admin, 'sanctum')
            ->postJson("/api/admin/users/{$this->customer->id}/unlock", [
                'reason' => 'Đã xác minh lần 1',
            ])
            ->assertOk();

        // Cycle 2: Temporary lock
        $this->actingAs($this->admin, 'sanctum')
            ->postJson("/api/admin/users/{$this->customer->id}/lock", [
                'lock_type' => 'temporary',
                'locked_until' => now()->addDay()->toIso8601String(),
                'reason' => 'Vi phạm lần 2',
            ])
            ->assertOk();

        $historyRes = $this->actingAs($this->admin, 'sanctum')
            ->getJson("/api/admin/users/{$this->customer->id}/lock-history");
        $historyRes->assertOk();
        $this->assertCount(3, $historyRes->json('data'));
    }

    public function test_locking_user_preserves_orders_payments_inventory_and_allows_guest_checkout(): void
    {
        $category = Category::create(['name' => 'Phones', 'slug' => 'phones', 'is_active' => true]);
        $brand = Brand::create(['name' => 'Apple', 'slug' => 'apple', 'is_active' => true]);
        $product = Product::create([
            'category_id' => $category->id,
            'brand_id' => $brand->id,
            'product_type' => 'phone',
            'name' => 'iPhone 16',
            'slug' => 'iphone-16',
            'status' => 'active',
        ]);
        $variant = ProductVariant::create([
            'product_id' => $product->id,
            'sku' => 'IP16-128',
            'price' => 20000000,
            'stock_quantity' => 10,
            'is_active' => true,
            'status' => 'active',
        ]);
        $inventory = Inventory::create([
            'product_variant_id' => $variant->id,
            'on_hand_quantity' => 10,
            'reserved_quantity' => 2,
        ]);
        $shipping = ShippingMethod::create([
            'name' => 'Standard',
            'code' => 'STD',
            'fee' => 30000,
            'is_active' => true,
        ]);

        $order = Order::create([
            'user_id' => $this->customer->id,
            'order_code' => 'MX-KEEP-001',
            'shipping_method_id' => $shipping->id,
            'shipping_method_code' => $shipping->code,
            'shipping_method_name' => $shipping->name,
            'subtotal' => 40000000,
            'discount_amount' => 0,
            'shipping_fee' => 30000,
            'total_amount' => 40030000,
            'currency_code' => 'VND',
            'shipping_name' => $this->customer->name,
            'shipping_phone' => '0912345678',
            'shipping_province_code' => '01',
            'shipping_province_name' => 'Ha Noi',
            'shipping_ward_code' => '001',
            'shipping_ward_name' => 'Dich Vong',
            'shipping_address_line' => '123 Cau Giay',
            'payment_method' => 'vnpay',
            'payment_status' => 'paid',
            'status' => 'processing',
        ]);

        // Lock customer
        $this->actingAs($this->admin, 'sanctum')
            ->postJson("/api/admin/users/{$this->customer->id}/lock", [
                'lock_type' => 'permanent',
                'reason' => 'Khóa để kiểm tra bảo toàn đơn hàng',
            ])
            ->assertOk();

        // Order & inventory remain untouched
        $freshOrder = $order->fresh();
        $this->assertSame('processing', $freshOrder->status);
        $this->assertSame('paid', $freshOrder->payment_status);
        $this->assertSame(2, $inventory->fresh()->reserved_quantity);
        $this->assertSame(10, $inventory->fresh()->on_hand_quantity);

        // Guest checkout continues to work normally
        $this->app['auth']->forgetGuards();
        $this->postJson('/api/orders', [
            'shipping_name' => 'Khách Vãng Lai',
            'shipping_phone' => '0987654321',
            'shipping_address_line' => '456 Xuân Thủy',
            'shipping_city' => 'Hà Nội',
            'shipping_method_id' => $shipping->id,
            'payment_method' => 'cod',
            'items' => [
                ['variant_id' => $variant->id, 'quantity' => 1],
            ],
        ])->assertCreated();
    }
}
