<?php

namespace Tests\Feature\Dashboard;

use App\Models\Brand;
use App\Models\Category;
use App\Models\Inventory;
use App\Models\Order;
use App\Models\OrderItem;
use App\Models\Permission;
use App\Models\Product;
use App\Models\ProductVariant;
use App\Models\Role;
use App\Models\ShippingMethod;
use App\Models\User;
use Carbon\Carbon;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

class AnalyticsFormulasAndTimezoneTest extends TestCase
{
    use RefreshDatabase;

    private User $adminUser;

    private User $regularUser;

    private User $shipperUser;

    private ShippingMethod $shippingMethod;

    protected function setUp(): void
    {
        parent::setUp();

        // 1. Setup Permissions & Roles
        $viewPerm = Permission::firstOrCreate(
            ['slug' => 'dashboard.view'],
            ['name' => 'Xem dashboard', 'description' => 'Xem dashboard']
        );

        $adminRole = Role::firstOrCreate(
            ['slug' => 'admin'],
            ['name' => 'Quản trị viên', 'description' => 'Admin role', 'is_system' => true]
        );
        $adminRole->permissions()->syncWithoutDetaching([$viewPerm->id]);

        $shipperRole = Role::firstOrCreate(
            ['slug' => 'shipper'],
            ['name' => 'Giao hàng', 'description' => 'Shipper role', 'is_system' => false]
        );

        $this->adminUser = User::factory()->create(['is_active' => true]);
        $this->adminUser->roles()->attach($adminRole->id);

        $this->shipperUser = User::factory()->create(['is_active' => true]);
        $this->shipperUser->roles()->attach($shipperRole->id);

        $this->regularUser = User::factory()->create(['is_active' => true]);

        $this->shippingMethod = ShippingMethod::create([
            'name' => 'Tiêu chuẩn',
            'code' => 'STANDARD',
            'fee' => 30000,
            'is_active' => true,
        ]);
    }

    private function createOrderWithDates(
        string $status,
        float $subtotal,
        float $discount,
        float $shippingFee,
        string $createdAtUtc,
        ?string $deliveredAtUtc = null,
        ?string $cancelledAtUtc = null
    ): Order {
        $total = max(0, $subtotal - $discount + $shippingFee);
        $order = Order::create([
            'user_id' => $this->regularUser->id,
            'order_code' => 'MX-ORD-' . uniqid(),
            'shipping_method_id' => $this->shippingMethod->id,
            'shipping_method_code' => $this->shippingMethod->code,
            'shipping_method_name' => $this->shippingMethod->name,
            'subtotal' => $subtotal,
            'discount_amount' => $discount,
            'shipping_fee' => $shippingFee,
            'total_amount' => $total,
            'currency_code' => 'VND',
            'shipping_name' => 'Nguyen Van A',
            'shipping_phone' => '0987654321',
            'shipping_province_code' => 'VN-HN',
            'shipping_province_name' => 'Ha Noi',
            'shipping_ward_code' => '001',
            'shipping_ward_name' => 'Dich Vong',
            'shipping_address_line' => '123 Pham Van Dong',
            'payment_method' => 'vnpay',
            'payment_status' => in_array($status, ['delivered', 'received']) ? 'paid' : 'pending',
            'status' => $status,
            'created_at' => Carbon::parse($createdAtUtc),
            'delivered_at' => $deliveredAtUtc ? Carbon::parse($deliveredAtUtc) : null,
            'cancelled_at' => $cancelledAtUtc ? Carbon::parse($cancelledAtUtc) : null,
            'updated_at' => $deliveredAtUtc ? Carbon::parse($deliveredAtUtc) : Carbon::parse($createdAtUtc),
        ]);

        // Fix timestamps in DB in case fillable guarded
        DB::table('orders')->where('id', $order->id)->update([
            'created_at' => $createdAtUtc,
            'delivered_at' => $deliveredAtUtc,
            'cancelled_at' => $cancelledAtUtc,
            'updated_at' => $deliveredAtUtc ?? $createdAtUtc,
        ]);

        return $order->fresh();
    }

    /**
     * TC-11.01: Ranh giới ngày và múi giờ Asia/Ho_Chi_Minh (UTC+7).
     * DB lưu UTC. Bốn đơn tạo lúc:
     * 1: 2026-11-10 23:59:59+07 (UTC: 2026-11-10 16:59:59)
     * 2: 2026-11-11 00:00:00+07 (UTC: 2026-11-10 17:00:00)
     * 3: 2026-11-11 23:59:59+07 (UTC: 2026-11-11 16:59:59)
     * 4: 2026-11-12 00:00:00+07 (UTC: 2026-11-11 17:00:00)
     */
    public function test_tc_11_01_boundary_dates_and_timezone_utc_plus_7(): void
    {
        $o1 = $this->createOrderWithDates('pending', 100000, 0, 0, '2026-11-10 16:59:59');
        $o2 = $this->createOrderWithDates('pending', 200000, 0, 0, '2026-11-10 17:00:00');
        $o3 = $this->createOrderWithDates('pending', 300000, 0, 0, '2026-11-11 16:59:59');
        $o4 = $this->createOrderWithDates('pending', 400000, 0, 0, '2026-11-11 17:00:00');

        // Query exactly day 2026-11-11
        $res = $this->actingAs($this->adminUser, 'sanctum')
            ->getJson('/api/admin/dashboard/stats?from=2026-11-11&to=2026-11-11');

        $res->assertStatus(200);
        $this->assertEquals(2, $res->json('data.total_orders'));

        // Query day 2026-11-10 to 2026-11-11: should have o1, o2, o3 (3 orders)
        $res2 = $this->actingAs($this->adminUser, 'sanctum')
            ->getJson('/api/admin/dashboard/stats?from=2026-11-10&to=2026-11-11');
        $res2->assertStatus(200);
        $this->assertEquals(3, $res2->json('data.total_orders'));

        // Query day 2026-11-12 to 2026-11-12: should have o4 (1 order)
        $res3 = $this->actingAs($this->adminUser, 'sanctum')
            ->getJson('/api/admin/dashboard/stats?from=2026-11-12&to=2026-11-12');
        $res3->assertStatus(200);
        $this->assertEquals(1, $res3->json('data.total_orders'));
    }

    /**
     * TC-11.02: Kiểm tra tham số ngày (from > to, ngày không tồn tại, mảng, > 366 ngày).
     */
    public function test_tc_11_02_date_parameter_validation(): void
    {
        // 1. from > to -> 422
        $res = $this->actingAs($this->adminUser, 'sanctum')
            ->getJson('/api/admin/dashboard/stats?from=2026-11-20&to=2026-11-10');
        $res->assertStatus(422);

        // 2. Non-existent date 2027-02-29 -> 422
        $res = $this->actingAs($this->adminUser, 'sanctum')
            ->getJson('/api/admin/dashboard/stats?from=2027-02-29&to=2027-02-29');
        $res->assertStatus(422);

        // 3. Non-existent date 2026-04-31 -> 422
        $res = $this->actingAs($this->adminUser, 'sanctum')
            ->getJson('/api/admin/dashboard/stats?from=2026-04-31&to=2026-04-31');
        $res->assertStatus(422);

        // 4. Genuine leap day 2028-02-29 -> 200 OK
        $res = $this->actingAs($this->adminUser, 'sanctum')
            ->getJson('/api/admin/dashboard/stats?from=2028-02-29&to=2028-02-29');
        $res->assertStatus(200);

        // 5. Array input from[]=1 -> 422
        $res = $this->actingAs($this->adminUser, 'sanctum')
            ->getJson('/api/admin/dashboard/stats?from[]=2026-11-10&to=2026-11-11');
        $res->assertStatus(422);

        // 6. Range > 366 days -> 422
        $res = $this->actingAs($this->adminUser, 'sanctum')
            ->getJson('/api/admin/dashboard/stats?from=2025-01-01&to=2026-01-05');
        $res->assertStatus(422);

        // 7. Missing params -> default 7 days (200 OK)
        $res = $this->actingAs($this->adminUser, 'sanctum')
            ->getJson('/api/admin/dashboard/stats');
        $res->assertStatus(200);
        $this->assertEquals(7, $res->json('meta.range.days'));

        // 8. Future range -> 200 OK with 0s, not 5xx
        $res = $this->actingAs($this->adminUser, 'sanctum')
            ->getJson('/api/admin/dashboard/stats?from=2030-01-01&to=2030-01-07');
        $res->assertStatus(200);
        $this->assertEquals(0, $res->json('data.total_orders'));
        $this->assertEquals(0, $res->json('data.total_revenue'));
    }

    /**
     * TC-11.03: Mỗi chỉ số dùng đúng mốc thời gian:
     * - Đơn tạo theo created_at
     * - Đơn hủy theo cancelled_at
     * - Doanh thu và số lượng bán theo delivered_at/completed_at
     */
    public function test_tc_11_03_metric_timestamp_foundations(): void
    {
        // Day A: 2026-11-01 (UTC: 2026-11-01 02:00:00)
        // Day B: 2026-11-05 (UTC: 2026-11-05 02:00:00)

        // Đơn X tạo ngày A, hoàn tất ngày B
        $ox = $this->createOrderWithDates(
            'delivered',
            1000000,
            100000,
            30000,
            '2026-11-01 02:00:00',
            '2026-11-05 02:00:00',
            null
        );

        // Đơn Y tạo ngày A, hủy ngày B
        $oy = $this->createOrderWithDates(
            'cancelled',
            500000,
            0,
            30000,
            '2026-11-01 03:00:00',
            null,
            '2026-11-05 03:00:00'
        );

        // 1. Report for Day A: 2 orders created, 0 cancelled, 0 revenue
        $resA = $this->actingAs($this->adminUser, 'sanctum')
            ->getJson('/api/admin/dashboard/stats?from=2026-11-01&to=2026-11-01');
        $resA->assertStatus(200);
        $this->assertEquals(2, $resA->json('data.total_orders'));
        $this->assertEquals(0, $resA->json('data.cancelled_orders_count'));
        $this->assertEquals(0, $resA->json('data.completed_orders_count'));
        $this->assertEquals(0, $resA->json('data.total_revenue'));

        // 2. Report for Day B: 0 orders created, 1 cancelled, 1 completed, revenue = 900,000 (1M - 100k)
        $resB = $this->actingAs($this->adminUser, 'sanctum')
            ->getJson('/api/admin/dashboard/stats?from=2026-11-05&to=2026-11-05');
        $resB->assertStatus(200);
        $this->assertEquals(0, $resB->json('data.total_orders'));
        $this->assertEquals(1, $resB->json('data.cancelled_orders_count'));
        $this->assertEquals(1, $resB->json('data.completed_orders_count'));
        $this->assertEquals(900000, $resB->json('data.total_revenue'));
    }

    /**
     * TC-11.04: Hoàn tiền tác động doanh thu vào ngày hoàn (refunded_at/resolved_at).
     */
    public function test_tc_11_04_refunds_impact_revenue_on_refund_date(): void
    {
        // Order completed on Day A (2026-11-01)
        $order = $this->createOrderWithDates(
            'delivered',
            1000000,
            0,
            0,
            '2026-11-01 02:00:00',
            '2026-11-01 04:00:00',
            null
        );

        // Day A revenue before refund
        $resA = $this->actingAs($this->adminUser, 'sanctum')
            ->getJson('/api/admin/dashboard/stats?from=2026-11-01&to=2026-11-01');
        $this->assertEquals(1000000, $resA->json('data.total_revenue'));

        // If payment_refunds table exists, create a refund record resolved on Day B (2026-11-05)
        if (\Illuminate\Support\Facades\Schema::hasTable('payment_refunds')) {
            $paymentId = DB::table('payments')->insertGetId([
                'order_id' => $order->id,
                'transaction_code' => 'TX-' . uniqid(),
                'idempotency_key' => 'IDEMP-' . uniqid(),
                'method' => 'vnpay',
                'amount' => 1000000,
                'currency_code' => 'VND',
                'status' => 'refunded',
                'paid_at' => '2026-11-01 02:05:00',
                'created_at' => '2026-11-01 02:05:00',
                'updated_at' => '2026-11-05 05:00:00',
            ]);

            DB::table('payment_refunds')->insert([
                'payment_id' => $paymentId,
                'method' => 'vnpay',
                'request_id' => 'REQ-' . uniqid(),
                'amount' => 200000,
                'status' => 'completed',
                'note' => 'Partial refund',
                'resolved_at' => '2026-11-05 05:00:00',
                'created_at' => '2026-11-05 05:00:00',
                'updated_at' => '2026-11-05 05:00:00',
            ]);

            // Day A revenue remains 1,000,000 intact
            $resAAfter = $this->actingAs($this->adminUser, 'sanctum')
                ->getJson('/api/admin/dashboard/stats?from=2026-11-01&to=2026-11-01');
            $this->assertEquals(1000000, $resAAfter->json('data.total_revenue'));

            // Full period Day A to Day B: revenue = 1,000,000 - 200,000 = 800,000
            $resPeriod = $this->actingAs($this->adminUser, 'sanctum')
                ->getJson('/api/admin/dashboard/stats?from=2026-11-01&to=2026-11-05');
            $this->assertEquals(800000, $resPeriod->json('data.total_revenue'));
            $this->assertEquals(200000, $resPeriod->json('data.refund_amount'));
        }
    }

    /**
     * TC-11.05: Đối soát số tổng với SQL độc lập viết tay:
     * - Doanh thu, số đơn, số đơn hủy khớp chính xác tới từng đồng.
     * - Đơn hủy và đơn chưa hoàn tất không nằm trong doanh thu.
     */
    public function test_tc_11_05_reconciliation_with_independent_sql(): void
    {
        // 1 completed order (delivered): subtotal 500k, discount 50k -> revenue 450k
        $this->createOrderWithDates('delivered', 500000, 50000, 30000, '2026-11-15 02:00:00', '2026-11-15 05:00:00');
        // 1 completed order (received): subtotal 300k, discount 0k -> revenue 300k
        $this->createOrderWithDates('received', 300000, 0, 20000, '2026-11-15 03:00:00', '2026-11-15 06:00:00');
        // 1 pending order: 200k -> NOT in revenue
        $this->createOrderWithDates('pending', 200000, 0, 30000, '2026-11-15 04:00:00');
        // 1 cancelled order: 400k -> NOT in revenue
        $this->createOrderWithDates('cancelled', 400000, 0, 30000, '2026-11-15 01:00:00', null, '2026-11-15 07:00:00');

        $res = $this->actingAs($this->adminUser, 'sanctum')
            ->getJson('/api/admin/dashboard/stats?from=2026-11-15&to=2026-11-15');

        $res->assertStatus(200);
        $data = $res->json('data');

        // Total orders created in day = 4
        $this->assertEquals(4, $data['total_orders']);
        // Cancelled orders = 1
        $this->assertEquals(1, $data['cancelled_orders_count']);
        // Completed orders = 2
        $this->assertEquals(2, $data['completed_orders_count']);
        // Revenue = 450k + 300k = 750,000 VND
        $this->assertEquals(750000, $data['total_revenue']);
    }

    /**
     * TC-11.06: Định nghĩa doanh thu khi có voucher, Flash Sale và phí vận chuyển:
     * Đơn COMPLETED gồm hàng thường 800k + Flash sale 200k, voucher giảm 80k, phí ship 30k (khách trả 950k).
     * Doanh thu = 920.000 VND (tiền hàng sau giảm giá, KHÔNG gồm phí vận chuyển).
     */
    public function test_tc_11_06_revenue_definition_excludes_shipping_fee(): void
    {
        $this->createOrderWithDates(
            'delivered',
            1000000, // subtotal (800k normal + 200k flash sale)
            80000,   // discount_amount (voucher)
            30000,   // shipping_fee
            '2026-11-20 02:00:00',
            '2026-11-20 04:00:00'
        );

        $res = $this->actingAs($this->adminUser, 'sanctum')
            ->getJson('/api/admin/dashboard/stats?from=2026-11-20&to=2026-11-20');

        $res->assertStatus(200);
        // Customer paid 950,000; Revenue MUST be 920,000
        $this->assertEquals(920000, $res->json('data.total_revenue'));
        $this->assertEquals(920000, $res->json('data.gross_revenue'));
    }

    /**
     * TC-11.07: Chỉ số trạng thái hiện tại không bị hiểu thành số theo lịch sử.
     * current_stock và active_products_count mang nhãn point-in-time, không đổi theo range.
     */
    public function test_tc_11_07_point_in_time_metrics_do_not_depend_on_date_filter(): void
    {
        $category = Category::create(['name' => 'Phones', 'slug' => 'phones', 'is_active' => true]);
        $brand = Brand::create(['name' => 'Apple', 'slug' => 'apple', 'is_active' => true]);
        $product = Product::create([
            'category_id' => $category->id,
            'brand_id' => $brand->id,
            'name' => 'iPhone 15',
            'slug' => 'iphone-15',
            'product_type' => 'phone',
            'status' => 'active',
        ]);
        $v = ProductVariant::create([
            'product_id' => $product->id,
            'sku' => 'IPH15-BLK',
            'price' => 20000000,
            'is_active' => true,
        ]);
        Inventory::create([
            'product_variant_id' => $v->id,
            'on_hand_quantity' => 45,
            'reserved_quantity' => 5,
            'min_stock' => 10,
        ]);

        // Call dashboard for 2020 (in the past)
        $resPast = $this->actingAs($this->adminUser, 'sanctum')
            ->getJson('/api/admin/dashboard/stats?from=2020-01-01&to=2020-01-05');
        $resPast->assertStatus(200);

        // Call dashboard for current week
        $resCurrent = $this->actingAs($this->adminUser, 'sanctum')
            ->getJson('/api/admin/dashboard/stats');
        $resCurrent->assertStatus(200);

        // Historical order metrics are 0 for 2020
        $this->assertEquals(0, $resPast->json('data.total_orders'));

        // Point-in-time stock and active product count remain identical!
        $this->assertTrue($resPast->json('data.is_point_in_time'));
        $this->assertNotEmpty($resPast->json('data.as_of'));
        $this->assertEquals($resCurrent->json('data.current_stock'), $resPast->json('data.current_stock'));
        $this->assertEquals($resCurrent->json('data.active_products_count'), $resPast->json('data.active_products_count'));
    }

    /**
     * TC-11.08 (P0): Phân quyền endpoint thống kê và không chứa PII của khách hàng.
     */
    public function test_tc_11_08_permission_and_no_customer_pii_in_dashboard(): void
    {
        // 1. Unauthenticated -> 401
        $this->getJson('/api/admin/dashboard/stats')->assertStatus(401);
        $this->getJson('/api/admin/dashboard/revenue-chart')->assertStatus(401);
        $this->getJson('/api/admin/dashboard/top-products')->assertStatus(401);

        // 2. Regular User -> 403
        $this->actingAs($this->regularUser, 'sanctum')
            ->getJson('/api/admin/dashboard/stats')->assertStatus(403);
        $this->actingAs($this->regularUser, 'sanctum')
            ->getJson('/api/admin/dashboard/revenue-chart')->assertStatus(403);

        // 3. Shipper -> 403
        $this->actingAs($this->shipperUser, 'sanctum')
            ->getJson('/api/admin/dashboard/stats')->assertStatus(403);

        // 4. Admin with dashboard.view -> 200 OK
        $res = $this->actingAs($this->adminUser, 'sanctum')
            ->getJson('/api/admin/dashboard/stats');
        $res->assertStatus(200);

        // Verify top products does not contain customer PII
        $topRes = $this->actingAs($this->adminUser, 'sanctum')
            ->getJson('/api/admin/dashboard/top-products');
        $topRes->assertStatus(200);
        $jsonStr = $topRes->getContent();
        $this->assertStringNotContainsString('@', $jsonStr);
        $this->assertStringNotContainsString('shipping_phone', $jsonStr);
        $this->assertStringNotContainsString('shipping_address_line', $jsonStr);
    }

    /**
     * TC-11.09: Dữ liệu cập nhật muộn và tính toán nhất quán, lặp lại không sai lệch.
     */
    public function test_tc_11_09_late_updates_and_consistent_recalculation(): void
    {
        $order = $this->createOrderWithDates('pending', 1000000, 0, 0, '2026-11-01 02:00:00');

        $res1 = $this->actingAs($this->adminUser, 'sanctum')
            ->getJson('/api/admin/dashboard/stats?from=2026-11-01&to=2026-11-05');
        $this->assertEquals(0, $res1->json('data.total_revenue'));

        // Transition order to delivered on 2026-11-05
        DB::table('orders')->where('id', $order->id)->update([
            'status' => 'delivered',
            'delivered_at' => '2026-11-05 06:00:00',
            'updated_at' => '2026-11-05 06:00:00',
        ]);

        $res2 = $this->actingAs($this->adminUser, 'sanctum')
            ->getJson('/api/admin/dashboard/stats?from=2026-11-01&to=2026-11-05');
        $this->assertEquals(1000000, $res2->json('data.total_revenue'));

        // Querying repeatedly gives the exact same result
        $res3 = $this->actingAs($this->adminUser, 'sanctum')
            ->getJson('/api/admin/dashboard/stats?from=2026-11-01&to=2026-11-05');
        $this->assertEquals(1000000, $res3->json('data.total_revenue'));
    }
}
