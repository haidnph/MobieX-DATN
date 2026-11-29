<?php

namespace Tests\Feature\Auth;

use App\Models\Brand;
use App\Models\Category;
use App\Models\Order;
use App\Models\OrderItem;
use App\Models\Product;
use App\Models\ProductVariant;
use App\Models\Role;
use App\Models\ShippingMethod;
use App\Models\User;
use Database\Seeders\RolePermissionSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Password;
use Tests\TestCase;

class AccountLockSessionRevocationTest extends TestCase
{
    use RefreshDatabase;

    private User $superAdmin;
    private User $admin;
    private User $shipper;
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
            'email' => 'admin_op@mobiex.vn',
            'password' => Hash::make('Admin@123456'),
            'is_active' => true,
        ]);
        $this->admin->assignRole('admin');

        $this->shipper = User::factory()->create([
            'name' => 'Shipper Nguyễn Giao',
            'email' => 'shipper_test@mobiex.vn',
            'phone' => '0988111222',
            'password' => Hash::make('Shipper@123456'),
            'is_active' => true,
        ]);
        $this->shipper->assignRole('shipper');

        $this->customer = User::factory()->create([
            'name' => 'Khách Hàng Khóa',
            'email' => 'ulock@mobiex.vn',
            'password' => Hash::make('Customer@123456'),
            'is_active' => true,
        ]);
        $this->customer->assignRole('customer');
    }

    private function clearAuth(): void
    {
        $this->app['auth']->forgetGuards();
        app('auth')->forgetGuards();
    }

    /**
     * TC-06.01: Khóa tài khoản đang đăng nhập trên hai thiết bị, thu hồi token ngay lập tức (D-12).
     */
    public function test_tc_06_01_lock_user_logged_in_on_two_devices_revokes_tokens_immediately(): void
    {
        // 1. Tạo 2 token đại diện cho 2 thiết bị
        $t1 = $this->customer->createToken('device-1')->plainTextToken;
        $t2 = $this->customer->createToken('device-2')->plainTextToken;

        $this->assertCount(2, $this->customer->tokens);

        // Xác nhận cả 2 token hoạt động bình thường trước khi khóa
        $this->withHeader('Authorization', "Bearer {$t1}")
            ->getJson('/api/me')
            ->assertOk();

        $this->withHeader('Authorization', "Bearer {$t2}")
            ->getJson('/api/me')
            ->assertOk();

        // 2. Admin gọi khóa tài khoản kèm lý do
        $lockRes = $this->actingAs($this->admin, 'sanctum')
            ->postJson("/api/admin/users/{$this->customer->id}/lock", [
                'reason' => 'Vi phạm chính sách thanh toán',
            ]);
        $lockRes->assertOk();
        $this->assertFalse($this->customer->fresh()->is_active);
        $this->assertEquals('Vi phạm chính sách thanh toán', $this->customer->fresh()->lock_reason);

        // 3. Cả T1 và T2 phải nhận 401 ngay sau khi khóa (không chờ hết hạn)
        $this->clearAuth();
        $this->withHeader('Authorization', "Bearer {$t1}")
            ->getJson('/api/me')
            ->assertStatus(401);

        $this->clearAuth();
        $this->withHeader('Authorization', "Bearer {$t2}")
            ->getJson('/api/me')
            ->assertStatus(401);

        // 4. Đăng nhập lại bằng mật khẩu đúng -> Phải nhận 403 ACCOUNT_LOCKED kèm lý do hiển thị, không cấp token
        $loginRes = $this->postJson('/api/auth/login', [
            'email' => 'ulock@mobiex.vn',
            'password' => 'Customer@123456',
        ]);

        $loginRes->assertStatus(403);
        $this->assertEquals('ACCOUNT_LOCKED', $loginRes->json('code'));
        $this->assertStringContainsString('Vi phạm chính sách thanh toán', $loginRes->json('message'));
        $this->assertNull($loginRes->json('data.token'));
    }

    /**
     * TC-06.02 & TC-06.03: Access token cũ không dùng được và không thể cấp token mới (D-12).
     */
    public function test_tc_06_02_and_03_old_tokens_and_refresh_fail(): void
    {
        $token = $this->customer->createToken('test-session')->plainTextToken;

        // Khóa tài khoản
        $this->actingAs($this->admin, 'sanctum')
            ->postJson("/api/admin/users/{$this->customer->id}/lock", [
                'reason' => 'Khóa để kiểm thử',
            ])->assertOk();

        // 1. Thử gọi các endpoint bảo vệ bằng token cũ -> 100% nhận 401
        $this->clearAuth();
        $this->withHeader('Authorization', "Bearer {$token}")
            ->getJson('/api/me')
            ->assertStatus(401);

        $this->clearAuth();
        $this->withHeader('Authorization', "Bearer {$token}")
            ->getJson('/api/orders')
            ->assertStatus(401);

        // 2. Thử làm mới token bằng endpoint refresh -> Nhận 401
        $this->clearAuth();
        $this->withHeader('Authorization', "Bearer {$token}")
            ->postJson('/api/auth/refresh')
            ->assertStatus(401);
    }

    /**
     * TC-06.05: Khóa trong lúc request nghiệp vụ đang chạy - bảo toàn đơn đã commit, chặn request sau khóa (D-12).
     */
    public function test_tc_06_05_requests_after_lock_fail_and_committed_transactions_preserved(): void
    {
        $token = $this->customer->createToken('checkout-session')->plainTextToken;

        $shippingMethod = ShippingMethod::create([
            'name' => 'Tiêu chuẩn',
            'code' => 'STD-LOCK',
            'fee' => 30000,
            'is_active' => true,
        ]);

        // Đơn đã commit trước khi khóa
        $preLockOrder = Order::create([
            'order_code' => 'ORD-PRE-LOCK-001',
            'user_id' => $this->customer->id,
            'status' => 'pending',
            'payment_status' => 'pending',
            'payment_method' => 'cod',
            'shipping_method_id' => $shippingMethod->id,
            'shipping_method_code' => $shippingMethod->code,
            'shipping_method_name' => $shippingMethod->name,
            'shipping_fee' => 30000,
            'subtotal' => 10000000,
            'discount_amount' => 0,
            'total_amount' => 10030000,
            'currency_code' => 'VND',
            'shipping_name' => 'Người Mua',
            'shipping_phone' => '0912111222',
            'shipping_province_code' => '79',
            'shipping_province_name' => 'TP.HCM',
            'shipping_ward_code' => '12345',
            'shipping_ward_name' => 'Phường 1',
            'shipping_address_line' => '123 Đường Mua',
        ]);

        // Khóa tài khoản
        $this->actingAs($this->admin, 'sanctum')
            ->postJson("/api/admin/users/{$this->customer->id}/lock", [
                'reason' => 'Khóa giữa phiên thao tác',
            ])->assertOk();

        // Request bắt đầu sau khi khóa -> nhận 401
        $this->clearAuth();
        $resAfterLock = $this->withHeader('Authorization', "Bearer {$token}")
            ->getJson('/api/orders');
        $resAfterLock->assertStatus(401);

        // Đơn đã commit trước khi khóa được bảo toàn nguyên vẹn
        $this->assertDatabaseHas('orders', [
            'id' => $preLockOrder->id,
            'order_code' => 'ORD-PRE-LOCK-001',
            'status' => 'pending',
        ]);
    }

    /**
     * TC-06.06: Mở khóa không khôi phục phiên cũ, người dùng phải đăng nhập lại (D-12).
     */
    public function test_tc_06_06_unlock_does_not_restore_old_sessions(): void
    {
        $oldToken = $this->customer->createToken('old-session')->plainTextToken;

        // 1. Khóa tài khoản
        $this->actingAs($this->admin, 'sanctum')
            ->postJson("/api/admin/users/{$this->customer->id}/lock", [
                'reason' => 'Khóa tạm thời',
            ])->assertOk();

        // 2. Mở khóa tài khoản
        $unlockRes = $this->actingAs($this->admin, 'sanctum')
            ->postJson("/api/admin/users/{$this->customer->id}/unlock", [
                'reason' => 'Đã giải quyết khiếu nại',
            ]);
        $unlockRes->assertOk();
        $this->assertTrue($this->customer->fresh()->is_active);

        // 3. Dùng token cũ gọi API -> Vẫn phải nhận 401 (token cũ vô hiệu vĩnh viễn)
        $this->clearAuth();
        $this->withHeader('Authorization', "Bearer {$oldToken}")
            ->getJson('/api/me')
            ->assertStatus(401);

        // 4. Đăng nhập lại bằng mật khẩu đúng -> Thành công (200) với token mới
        $loginRes = $this->postJson('/api/auth/login', [
            'email' => 'ulock@mobiex.vn',
            'password' => 'Customer@123456',
        ]);
        $loginRes->assertOk();
        $this->assertNotEmpty($loginRes->json('data.token'));
    }

    /**
     * TC-06.07: Giới hạn thao tác khóa và nhật ký (D-17).
     */
    public function test_tc_06_07_lock_restrictions_and_audit_log(): void
    {
        // 1. Khách hàng và Shipper không có quyền gọi khóa tài khoản (403)
        $this->actingAs($this->customer, 'sanctum')
            ->postJson("/api/admin/users/{$this->shipper->id}/lock")
            ->assertStatus(403);

        $this->actingAs($this->shipper, 'sanctum')
            ->postJson("/api/admin/users/{$this->customer->id}/lock")
            ->assertStatus(403);

        // 2. Admin không thể tự khóa chính mình (422 CANNOT_LOCK_SELF)
        $selfLockRes = $this->actingAs($this->admin, 'sanctum')
            ->postJson("/api/admin/users/{$this->admin->id}/lock");
        $selfLockRes->assertStatus(422);
        $this->assertEquals('CANNOT_LOCK_SELF', $selfLockRes->json('code'));

        // 3. Không thể khóa admin cuối cùng đang hoạt động (422 LAST_ADMIN)
        // Tạo 1 admin duy nhất
        $loneAdmin = User::factory()->create(['is_active' => true]);
        $loneAdmin->assignRole('admin');
        // Tắt các admin khác
        User::whereIn('id', [$this->superAdmin->id, $this->admin->id])->update(['is_active' => false]);

        $lastAdminRes = $this->actingAs($loneAdmin, 'sanctum')
            ->postJson("/api/admin/users/{$loneAdmin->id}/lock");
        $lastAdminRes->assertStatus(422);

        // Bật lại admin
        $this->superAdmin->forceFill(['is_active' => true])->save();
        $this->admin->forceFill(['is_active' => true])->save();

        // 4. Khóa tài khoản đã khóa -> 409 ALREADY_LOCKED
        $this->customer->forceFill(['is_active' => false])->save();
        $alreadyLockedRes = $this->actingAs($this->admin, 'sanctum')
            ->postJson("/api/admin/users/{$this->customer->id}/lock");
        $alreadyLockedRes->assertStatus(409);
        $this->assertEquals('ALREADY_LOCKED', $alreadyLockedRes->json('code'));

        // 5. Mở khóa tài khoản đang hoạt động -> 409 ALREADY_ACTIVE
        $this->shipper->forceFill(['is_active' => true])->save();
        $alreadyActiveRes = $this->actingAs($this->admin, 'sanctum')
            ->postJson("/api/admin/users/{$this->shipper->id}/unlock");
        $alreadyActiveRes->assertStatus(409);
        $this->assertEquals('ALREADY_ACTIVE', $alreadyActiveRes->json('code'));

        // 6. Xem lịch sử khóa / mở khóa
        // Thực hiện 1 cặp lock/unlock hợp lệ
        $target = User::factory()->create(['is_active' => true]);
        $target->assignRole('customer');

        $this->actingAs($this->admin, 'sanctum')
            ->postJson("/api/admin/users/{$target->id}/lock", ['reason' => 'Khóa test nhật ký'])
            ->assertOk();

        $this->actingAs($this->admin, 'sanctum')
            ->postJson("/api/admin/users/{$target->id}/unlock", ['reason' => 'Mở khóa test'])
            ->assertOk();

        $historyRes = $this->actingAs($this->admin, 'sanctum')
            ->getJson("/api/admin/users/{$target->id}/lock-history");
        $historyRes->assertOk();
        $this->assertCount(2, $historyRes->json('data'));

        // Khách thường xem lịch sử -> 403
        $this->customer->forceFill(['is_active' => true])->save();
        $this->actingAs($this->customer, 'sanctum')
            ->getJson("/api/admin/users/{$target->id}/lock-history")
            ->assertStatus(403);
    }

    /**
     * TC-06.08: Khóa shipper đang có đơn đang giao, cảnh báo số đơn mở và bảo toàn dữ liệu (D-17).
     */
    public function test_tc_06_08_lock_shipper_with_open_orders(): void
    {
        $shipperToken = $this->shipper->createToken('shipper-app')->plainTextToken;

        $shippingMethod = ShippingMethod::create([
            'name' => 'Hỏa tốc',
            'code' => 'EXPRESS',
            'fee' => 50000,
            'is_active' => true,
        ]);

        // Tạo đơn hàng đang giao bởi shipper
        $order = Order::create([
            'order_code' => 'ORD-SHIPPER-001',
            'user_id' => $this->customer->id,
            'shipper_id' => $this->shipper->id,
            'status' => 'shipping',
            'payment_status' => 'pending',
            'payment_method' => 'cod',
            'shipping_method_id' => $shippingMethod->id,
            'shipping_method_code' => $shippingMethod->code,
            'shipping_method_name' => $shippingMethod->name,
            'shipping_fee' => 50000,
            'subtotal' => 10000000,
            'discount_amount' => 0,
            'total_amount' => 10050000,
            'currency_code' => 'VND',
            'shipping_name' => 'Người Nhận',
            'shipping_phone' => '0988777666',
            'shipping_province_code' => '79',
            'shipping_province_name' => 'TP.HCM',
            'shipping_ward_code' => '12345',
            'shipping_ward_name' => 'Phường 1',
            'shipping_address_line' => '123 Đường Ship',
        ]);

        // 1. Admin khóa shipper -> Trả về cảnh báo có đơn mở
        $lockRes = $this->actingAs($this->admin, 'sanctum')
            ->postJson("/api/admin/users/{$this->shipper->id}/lock", [
                'reason' => 'Shipper vi phạm kỷ luật',
            ]);
        $lockRes->assertOk();
        $this->assertEquals(1, $lockRes->json('data.open_orders_count'));
        $this->assertNotNull($lockRes->json('data.warning'));

        // 2. Shipper dùng token cũ gọi API -> 401
        $this->clearAuth();
        $this->withHeader('Authorization', "Bearer {$shipperToken}")
            ->getJson('/api/shipper/orders')
            ->assertStatus(401);

        // Đơn hàng vẫn giữ nguyên trạng thái 'shipping' và shipper_id
        $this->assertEquals('shipping', $order->fresh()->status);
        $this->assertEquals($this->shipper->id, $order->fresh()->shipper_id);

        // 3. Admin có thể tái phân công đơn sang shipper khác
        $shipper2 = User::factory()->create(['is_active' => true]);
        $shipper2->assignRole('shipper');

        $this->actingAs($this->admin, 'sanctum')
            ->postJson("/api/admin/orders/{$order->id}/assign", [
                'shipper_id' => $shipper2->id,
            ])->assertOk();

        $this->assertEquals($shipper2->id, $order->fresh()->shipper_id);
    }

    /**
     * TC-06.09: Tài khoản đang bị khóa không đăng nhập hoặc lấy lại phiên qua bất kỳ kênh nào (D-22).
     */
    public function test_tc_06_09_locked_user_cannot_login_or_bypass_via_reset_password(): void
    {
        // Khóa tài khoản
        $this->actingAs($this->admin, 'sanctum')
            ->postJson("/api/admin/users/{$this->customer->id}/lock", [
                'reason' => 'Khóa vĩnh viễn do gian lận',
            ])->assertOk();

        // 1. Đăng nhập bằng mật khẩu đúng -> 403 ACCOUNT_LOCKED
        $this->postJson('/api/auth/login', [
            'email' => 'ulock@mobiex.vn',
            'password' => 'Customer@123456',
        ])->assertStatus(403);

        // 2. Đặt lại mật khẩu qua forgot password
        $token = Password::broker()->createToken($this->customer);

        $resetRes = $this->postJson('/api/auth/reset-password', [
            'token' => $token,
            'email' => 'ulock@mobiex.vn',
            'password' => 'NewPassword@123456',
            'password_confirmation' => 'NewPassword@123456',
        ]);
        $resetRes->assertOk();

        // Kiểm tra tài khoản vẫn KHÔNG tự động mở khóa
        $this->assertFalse($this->customer->fresh()->is_active);

        // 3. Đăng nhập bằng mật khẩu mới vừa đặt -> Vẫn bị chặn 403 ACCOUNT_LOCKED
        $loginNewRes = $this->postJson('/api/auth/login', [
            'email' => 'ulock@mobiex.vn',
            'password' => 'NewPassword@123456',
        ]);
        $loginNewRes->assertStatus(403);
        $this->assertEquals('ACCOUNT_LOCKED', $loginNewRes->json('code'));
        $this->assertCount(0, $this->customer->fresh()->tokens);

        // 4. Chỉ sau khi Admin mở khóa mới đăng nhập được bằng mật khẩu mới
        $this->actingAs($this->admin, 'sanctum')
            ->postJson("/api/admin/users/{$this->customer->id}/unlock")
            ->assertOk();

        $loginUnlockedRes = $this->postJson('/api/auth/login', [
            'email' => 'ulock@mobiex.vn',
            'password' => 'NewPassword@123456',
        ]);
        $loginUnlockedRes->assertOk();
        $this->assertNotEmpty($loginUnlockedRes->json('data.token'));
    }
}
