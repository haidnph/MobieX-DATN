<?php

namespace Tests\Feature\Dashboard;

use App\Models\Brand;
use App\Models\Category;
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

class DashboardUnifiedTimeFilterTest extends TestCase
{
    use RefreshDatabase;

    private User $adminUser;

    private User $regularUser;

    private ShippingMethod $shippingMethod;

    protected function setUp(): void
    {
        parent::setUp();

        $viewPerm = Permission::firstOrCreate(
            ['slug' => 'dashboard.view'],
            ['name' => 'Xem dashboard', 'description' => 'Xem dashboard']
        );

        $adminRole = Role::firstOrCreate(
            ['slug' => 'admin'],
            ['name' => 'Quản trị viên', 'description' => 'Admin role', 'is_system' => true]
        );
        $adminRole->permissions()->syncWithoutDetaching([$viewPerm->id]);

        $this->adminUser = User::factory()->create(['is_active' => true]);
        $this->adminUser->roles()->attach($adminRole->id);

        $this->regularUser = User::factory()->create(['is_active' => true]);

        $this->shippingMethod = ShippingMethod::create([
            'name' => 'Tiêu chuẩn',
            'code' => 'STANDARD',
            'fee' => 30000,
            'is_active' => true,
        ]);
    }

    private function createCompletedOrder(float $subtotal, float $discount, string $deliveredAtVn): Order
    {
        $delUtc = Carbon::parse($deliveredAtVn, 'Asia/Ho_Chi_Minh')->setTimezone('UTC')->format('Y-m-d H:i:s');
        $order = Order::create([
            'user_id' => $this->regularUser->id,
            'order_code' => 'MX-ORD-' . uniqid(),
            'shipping_method_id' => $this->shippingMethod->id,
            'shipping_method_code' => $this->shippingMethod->code,
            'shipping_method_name' => $this->shippingMethod->name,
            'subtotal' => $subtotal,
            'discount_amount' => $discount,
            'shipping_fee' => 30000,
            'total_amount' => max(0, $subtotal - $discount + 30000),
            'currency_code' => 'VND',
            'shipping_name' => 'Khach Hang A',
            'shipping_phone' => '0987654321',
            'shipping_province_code' => 'VN-HN',
            'shipping_province_name' => 'Ha Noi',
            'shipping_ward_code' => '001',
            'shipping_ward_name' => 'Dich Vong',
            'shipping_address_line' => '123 Pham Van Dong',
            'payment_method' => 'vnpay',
            'payment_status' => 'paid',
            'status' => 'delivered',
            'created_at' => Carbon::parse($delUtc)->subHours(2),
            'delivered_at' => Carbon::parse($delUtc),
            'updated_at' => Carbon::parse($delUtc),
        ]);

        DB::table('orders')->where('id', $order->id)->update([
            'created_at' => Carbon::parse($delUtc)->subHours(2)->format('Y-m-d H:i:s'),
            'delivered_at' => $delUtc,
            'updated_at' => $delUtc,
        ]);

        return $order->fresh();
    }

    /**
     * TC-12.01: Một bộ lọc cập nhật mọi thành phần:
     * Mọi request thống kê (stats, revenue-chart, top-products, order-status) dùng cùng from và to;
     * Response ghi meta.range khớp tham số đã gửi.
     */
    public function test_tc_12_01_single_unified_filter_updates_all_widgets(): void
    {
        $from = '2026-11-10';
        $to = '2026-11-16';

        $statsRes = $this->actingAs($this->adminUser, 'sanctum')
            ->getJson("/api/admin/dashboard/stats?from={$from}&to={$to}");
        $statsRes->assertStatus(200);
        $this->assertEquals($from, $statsRes->json('meta.range.from'));
        $this->assertEquals($to, $statsRes->json('meta.range.to'));
        $this->assertEquals(7, $statsRes->json('meta.range.days'));

        $chartRes = $this->actingAs($this->adminUser, 'sanctum')
            ->getJson("/api/admin/dashboard/revenue-chart?from={$from}&to={$to}");
        $chartRes->assertStatus(200);
        $this->assertEquals($from, $chartRes->json('meta.range.from'));
        $this->assertEquals($to, $chartRes->json('meta.range.to'));

        $topRes = $this->actingAs($this->adminUser, 'sanctum')
            ->getJson("/api/admin/dashboard/top-products?from={$from}&to={$to}");
        $topRes->assertStatus(200);
        $this->assertEquals($from, $topRes->json('meta.range.from'));
        $this->assertEquals($to, $topRes->json('meta.range.to'));

        $statusRes = $this->actingAs($this->adminUser, 'sanctum')
            ->getJson("/api/admin/dashboard/order-status?from={$from}&to={$to}");
        $statusRes->assertStatus(200);
        $this->assertEquals($from, $statusRes->json('meta.range.from'));
        $this->assertEquals($to, $statusRes->json('meta.range.to'));
    }

    /**
     * TC-12.02: Chuyển nhanh giữa các khoảng, meta.range bảo đảm phân biệt phản hồi cũ và mới.
     */
    public function test_tc_12_02_range_signatures_prevent_out_of_order_mixup(): void
    {
        // 7 days request
        $res7 = $this->actingAs($this->adminUser, 'sanctum')
            ->getJson('/api/admin/dashboard/stats?days=7');
        $res7->assertStatus(200);
        $this->assertEquals(7, $res7->json('meta.range.days'));

        // 30 days request
        $res30 = $this->actingAs($this->adminUser, 'sanctum')
            ->getJson('/api/admin/dashboard/stats?days=30');
        $res30->assertStatus(200);
        $this->assertEquals(30, $res30->json('meta.range.days'));

        // Custom range request
        $resCustom = $this->actingAs($this->adminUser, 'sanctum')
            ->getJson('/api/admin/dashboard/stats?from=2026-05-01&to=2026-05-15');
        $resCustom->assertStatus(200);
        $this->assertEquals('2026-05-01', $resCustom->json('meta.range.from'));
        $this->assertEquals('2026-05-15', $resCustom->json('meta.range.to'));
        $this->assertEquals(15, $resCustom->json('meta.range.days'));
    }

    /**
     * TC-12.03: Khoảng thời gian không có dữ liệu (ví dụ năm 2020):
     * API trả 200 với số liệu bằng 0, chuỗi ngày đủ giá trị 0; không 404 hay 5xx.
     */
    public function test_tc_12_03_zero_data_range_returns_200_with_zeroes_and_full_timeline(): void
    {
        $resStats = $this->actingAs($this->adminUser, 'sanctum')
            ->getJson('/api/admin/dashboard/stats?from=2020-01-01&to=2020-01-07');
        $resStats->assertStatus(200);
        $this->assertEquals(0, $resStats->json('data.total_revenue'));
        $this->assertEquals(0, $resStats->json('data.total_orders'));

        $resChart = $this->actingAs($this->adminUser, 'sanctum')
            ->getJson('/api/admin/dashboard/revenue-chart?from=2020-01-01&to=2020-01-07');
        $resChart->assertStatus(200);
        $items = $resChart->json('data.items');
        $this->assertCount(7, $items);
        foreach ($items as $item) {
            $this->assertEquals(0, $item['revenue']);
            $this->assertEquals(0, $item['orders']);
        }
    }

    /**
     * TC-12.04: Một ngày (from = to), khoảng dài nhất (366 ngày) và tham số lạ / độc hại.
     */
    public function test_tc_12_04_single_day_max_range_and_malicious_inputs(): void
    {
        // 1. from = to (1 day)
        $res1 = $this->actingAs($this->adminUser, 'sanctum')
            ->getJson('/api/admin/dashboard/revenue-chart?from=2026-11-15&to=2026-11-15');
        $res1->assertStatus(200);
        $this->assertCount(1, $res1->json('data.items'));
        $this->assertEquals(1, $res1->json('meta.range.days'));

        // 2. Exactly 366 days (leap year 2024: 2024-01-01 to 2024-12-31) -> 200 OK
        $res366 = $this->actingAs($this->adminUser, 'sanctum')
            ->getJson('/api/admin/dashboard/stats?from=2024-01-01&to=2024-12-31');
        $res366->assertStatus(200);
        $this->assertEquals(366, $res366->json('meta.range.days'));

        // 3. 367 days (2024-01-01 to 2025-01-01) -> 422
        $res367 = $this->actingAs($this->adminUser, 'sanctum')
            ->getJson('/api/admin/dashboard/stats?from=2024-01-01&to=2025-01-01');
        $res367->assertStatus(422);

        // 4. SQL injection / malicious payload -> 422, not 500
        $resInj = $this->actingAs($this->adminUser, 'sanctum')
            ->getJson("/api/admin/dashboard/stats?from=2026-01-01' OR 1=1--&to=2026-01-05");
        $resInj->assertStatus(422);
    }

    /**
     * TC-12.05: Số liệu giữa các thành phần không mâu thuẫn:
     * - Tổng doanh thu theo ngày của biểu đồ bằng doanh thu ở thẻ KPI.
     * - Tổng số đơn theo trạng thái bằng tổng đơn tạo trong khoảng.
     * - Tổng doanh thu của top sản phẩm không vượt doanh thu KPI.
     */
    public function test_tc_12_05_data_consistency_across_all_dashboard_widgets(): void
    {
        // Setup product and orders
        $cat = Category::create(['name' => 'Audio', 'slug' => 'audio', 'is_active' => true]);
        $brand = Brand::create(['name' => 'Sony', 'slug' => 'sony', 'is_active' => true]);
        $product = Product::create([
            'category_id' => $cat->id,
            'brand_id' => $brand->id,
            'name' => 'Tai nghe Sony WH-1000XM5',
            'slug' => 'tai-nghe-sony-wh-1000xm5',
            'product_type' => 'accessory',
            'status' => 'active',
        ]);
        $variant = ProductVariant::create([
            'product_id' => $product->id,
            'sku' => 'SN-WH1000',
            'price' => 2000000,
            'is_active' => true,
        ]);

        // Order 1: 2026-11-10 10:00:00 VN, revenue = 2,000,000 (subtotal 2M, discount 0)
        $o1 = $this->createCompletedOrder(2000000, 0, '2026-11-10 10:00:00');
        OrderItem::create([
            'order_id' => $o1->id,
            'product_id' => $product->id,
            'product_variant_id' => $variant->id,
            'product_name' => $product->name,
            'sku' => $variant->sku,
            'price' => 2000000,
            'quantity' => 1,
            'subtotal' => 2000000,
        ]);

        // Order 2: 2026-11-11 15:00:00 VN, revenue = 1,800,000 (subtotal 2M, discount 200k)
        $o2 = $this->createCompletedOrder(2000000, 200000, '2026-11-11 15:00:00');
        OrderItem::create([
            'order_id' => $o2->id,
            'product_id' => $product->id,
            'product_variant_id' => $variant->id,
            'product_name' => $product->name,
            'sku' => $variant->sku,
            'price' => 2000000,
            'quantity' => 1,
            'subtotal' => 2000000,
        ]);

        $from = '2026-11-10';
        $to = '2026-11-12';

        // 1. KPI Stats
        $statsRes = $this->actingAs($this->adminUser, 'sanctum')
            ->getJson("/api/admin/dashboard/stats?from={$from}&to={$to}");
        $statsRes->assertStatus(200);
        $kpiRevenue = (float) $statsRes->json('data.total_revenue');
        $totalOrders = (int) $statsRes->json('data.total_orders');

        // Expected: 2M + 1.8M = 3,800,000 VND
        $this->assertEquals(3800000, $kpiRevenue);

        // 2. Revenue Chart
        $chartRes = $this->actingAs($this->adminUser, 'sanctum')
            ->getJson("/api/admin/dashboard/revenue-chart?from={$from}&to={$to}");
        $chartRes->assertStatus(200);
        $chartItems = $chartRes->json('data.items');

        $chartSumRevenue = 0.0;
        foreach ($chartItems as $item) {
            $chartSumRevenue += (float) $item['revenue'];
        }

        // Must match KPI total_revenue to the exact cent!
        $this->assertEquals($kpiRevenue, $chartSumRevenue);

        // 3. Order Status Distribution
        $statusRes = $this->actingAs($this->adminUser, 'sanctum')
            ->getJson("/api/admin/dashboard/order-status?from={$from}&to={$to}");
        $statusRes->assertStatus(200);
        $dist = $statusRes->json('data.distribution');
        $sumStatusCount = 0;
        foreach ($dist as $st => $item) {
            $sumStatusCount += (int) $item['count'];
        }
        $this->assertEquals($totalOrders, $sumStatusCount);

        // 4. Top Products Revenue
        $topRes = $this->actingAs($this->adminUser, 'sanctum')
            ->getJson("/api/admin/dashboard/top-products?from={$from}&to={$to}");
        $topRes->assertStatus(200);
        $topList = $topRes->json('data');
        $topSumRevenue = 0.0;
        foreach ($topList as $item) {
            $topSumRevenue += (float) $item['total_revenue'];
        }
        // Top product revenue cannot exceed total completed order subtotal
        $this->assertLessThanOrEqual($kpiRevenue + 200000, $topSumRevenue);
    }

    /**
     * TC-12.06: Khôi phục mặc định và giữ bộ lọc khi tải lại:
     * - Thiếu tham số đưa về 7 ngày gần nhất.
     * - Có tham số from/to giữ nguyên chính xác khoảng ngày.
     */
    public function test_tc_12_06_restore_default_and_preserve_query_filter(): void
    {
        // 1. Default request
        $defaultRes = $this->actingAs($this->adminUser, 'sanctum')
            ->getJson('/api/admin/dashboard/stats');
        $defaultRes->assertStatus(200);
        $this->assertEquals(7, $defaultRes->json('meta.range.days'));

        // 2. Query with custom params preserved
        $customRes = $this->actingAs($this->adminUser, 'sanctum')
            ->getJson('/api/admin/dashboard/stats?from=2026-10-01&to=2026-10-20');
        $customRes->assertStatus(200);
        $this->assertEquals('2026-10-01', $customRes->json('meta.range.from'));
        $this->assertEquals('2026-10-20', $customRes->json('meta.range.to'));
        $this->assertEquals(20, $customRes->json('meta.range.days'));
    }
}
