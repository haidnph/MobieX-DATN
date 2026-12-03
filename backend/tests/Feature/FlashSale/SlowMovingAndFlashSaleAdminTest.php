<?php

namespace Tests\Feature\FlashSale;

use App\Models\Brand;
use App\Models\Category;
use App\Models\FlashSale;
use App\Models\FlashSaleItem;
use App\Models\Inventory;
use App\Models\InventoryTransaction;
use App\Models\Order;
use App\Models\OrderItem;
use App\Models\Product;
use App\Models\ProductVariant;
use App\Models\ShippingMethod;
use App\Models\User;
use Carbon\Carbon;
use Database\Seeders\RolePermissionSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

class SlowMovingAndFlashSaleAdminTest extends TestCase
{
    use RefreshDatabase;

    private User $admin;

    private User $customer;

    private User $warehouseUser;

    private Category $category;

    private Brand $brand;

    private ShippingMethod $shippingMethod;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seed(RolePermissionSeeder::class);

        $this->admin = User::factory()->create([
            'name' => 'Admin Flash Sale',
            'email' => 'admin_fs@mobiex.vn',
            'is_active' => true,
        ]);
        $this->admin->assignRole('admin');

        $this->customer = User::factory()->create([
            'name' => 'Customer User',
            'email' => 'customer_fs@mobiex.vn',
            'is_active' => true,
        ]);
        $this->customer->assignRole('customer');

        $this->warehouseUser = User::factory()->create([
            'name' => 'Warehouse Staff',
            'email' => 'warehouse_fs@mobiex.vn',
            'is_active' => true,
        ]);
        $this->warehouseUser->assignRole('warehouse');

        $this->category = Category::create(['name' => 'Điện thoại', 'slug' => 'dien-thoai', 'is_active' => true]);
        $this->brand = Brand::create(['name' => 'Apple', 'slug' => 'apple', 'is_active' => true]);
        $this->shippingMethod = ShippingMethod::create([
            'name' => 'Giao hàng tiêu chuẩn',
            'code' => 'STANDARD',
            'fee' => 30000,
            'is_active' => true,
        ]);
    }

    private function createProductWithVariant(string $name, string $sku, float $price, int $stock, int $reserved = 0, int $createdDaysAgo = 20, string $status = 'active', bool $isVariantActive = true): array
    {
        $product = Product::create([
            'category_id' => $this->category->id,
            'brand_id' => $this->brand->id,
            'product_type' => 'phone',
            'name' => $name,
            'slug' => strtolower(str_replace(' ', '-', $name)).'-'.uniqid(),
            'status' => $status,
        ]);
        DB::table('products')->where('id', $product->id)->update([
            'created_at' => now()->subDays($createdDaysAgo),
            'updated_at' => now()->subDays($createdDaysAgo),
        ]);

        $variant = ProductVariant::create([
            'product_id' => $product->id,
            'sku' => $sku,
            'name' => $name.' 128GB',
            'price' => $price,
            'status' => $status,
            'is_active' => $isVariantActive,
        ]);
        DB::table('product_variants')->where('id', $variant->id)->update([
            'created_at' => now()->subDays($createdDaysAgo),
            'updated_at' => now()->subDays($createdDaysAgo),
        ]);

        $inventory = Inventory::create([
            'product_variant_id' => $variant->id,
            'on_hand_quantity' => $stock + $reserved,
            'reserved_quantity' => $reserved,
        ]);

        return [$product->fresh(), $variant->fresh(), $inventory];
    }

    /**
     * TC-09.01: Lọc sản phẩm bán chậm theo ngưỡng (D-05).
     * SP-A tồn 50, không bán trong 30 ngày.
     * SP-B tồn 50, bán 10.
     * SP-C tồn 3 (< 10 min_stock).
     * SP-D tồn 50, không bán nhưng tạo 3 ngày trước (< 14 ngày).
     * Chỉ SP-A xuất hiện!
     */
    public function test_tc_09_01_filter_slow_moving_products_by_thresholds(): void
    {
        // SP-A: Tạo 25 ngày trước, tồn 50, 0 bán -> ĐỦ ĐIỀU KIỆN
        [$spA, $varA] = $this->createProductWithVariant('Sản Phẩm A', 'SP-A-TEST', 500000, 50, 0, 25);

        // SP-B: Tạo 25 ngày trước, tồn 50, bán 10 -> BỊ LOẠI VÌ CÓ BÁN
        [$spB, $varB] = $this->createProductWithVariant('Sản Phẩm B', 'SP-B-TEST', 500000, 50, 0, 25);
        $orderB = Order::create([
            'user_id' => $this->customer->id,
            'shipping_method_id' => $this->shippingMethod->id,
            'shipping_method_code' => $this->shippingMethod->code,
            'shipping_method_name' => $this->shippingMethod->name,
            'shipping_fee' => 0,
            'shipping_name' => 'Nguyen Van B',
            'shipping_phone' => '0901234567',
            'shipping_province_code' => '01',
            'shipping_province_name' => 'Ha Noi',
            'shipping_ward_code' => '001',
            'shipping_ward_name' => 'Ba Dinh',
            'shipping_address_line' => '123 Test St',
            'payment_method' => 'cod',
            'order_code' => 'ORD-B-SALE',
            'status' => 'processing',
            'subtotal' => 5000000,
            'total_amount' => 5000000,
        ]);
        DB::table('orders')->where('id', $orderB->id)->update([
            'created_at' => now()->subDays(5),
            'updated_at' => now()->subDays(5),
        ]);
        OrderItem::create([
            'order_id' => $orderB->id,
            'product_id' => $spB->id,
            'product_variant_id' => $varB->id,
            'product_name' => $spB->name,
            'sku' => $varB->sku,
            'price' => 500000,
            'quantity' => 10,
        ]);

        // SP-C: Tạo 25 ngày trước, tồn 3 (< 10 min_stock) -> BỊ LOẠI VÌ TỒN ÍT
        [$spC, $varC] = $this->createProductWithVariant('Sản Phẩm C', 'SP-C-TEST', 500000, 3, 0, 25);

        // SP-D: Tạo 3 ngày trước (< 14 ngày), tồn 50, 0 bán -> BỊ LOẠI VÌ MỚI TẠO
        [$spD, $varD] = $this->createProductWithVariant('Sản Phẩm D', 'SP-D-TEST', 500000, 50, 0, 3);

        // Gọi API ADM-SLOW
        $res = $this->actingAs($this->admin, 'sanctum')
            ->getJson('/api/admin/inventory/slow-moving?days=30&min_stock=10');

        $res->assertOk();
        $items = collect($res->json('data'));
        $itemIds = $items->pluck('id')->all();

        $this->assertContains($spA->id, $itemIds, 'SP-A phải có trong danh sách bán chậm');
        $this->assertNotContains($spB->id, $itemIds, 'SP-B đã bán 10 chiếc không được xuất hiện');
        $this->assertNotContains($spC->id, $itemIds, 'SP-C tồn 3 < 10 không được xuất hiện');
        $this->assertNotContains($spD->id, $itemIds, 'SP-D tạo 3 ngày trước không được xuất hiện');
    }

    /**
     * TC-09.02: Không có dữ liệu ngày nhập kho (D-05).
     * Sản phẩm chỉ có tồn hiện tại, không có lịch sử nhập -> stock_age_days = null, is_long_inventory = false.
     */
    public function test_tc_09_02_slow_moving_without_import_history_has_null_stock_age(): void
    {
        [$prod, $var] = $this->createProductWithVariant('Sản Phẩm Không Nhập Kho', 'SP-NO-IMPORT', 400000, 20, 0, 30);

        $res = $this->actingAs($this->admin, 'sanctum')
            ->getJson('/api/admin/inventory/slow-moving?days=30&min_stock=10');

        $res->assertOk();
        $matched = collect($res->json('data'))->firstWhere('id', $prod->id);
        $this->assertNotNull($matched);
        $this->assertTrue($matched['is_slow_moving']);
        $this->assertNull($matched['stock_age_days']);
        $this->assertFalse($matched['is_long_inventory']);

        // Ghi nhận một giao dịch nhập kho 40 ngày trước
        $tx = InventoryTransaction::create([
            'product_variant_id' => $var->id,
            'user_id' => $this->admin->id,
            'type' => 'import',
            'quantity_delta' => 20,
            'reserved_delta' => 0,
            'unit_cost' => 250000,
            'reference_type' => 'import_voucher',
            'reference_id' => 1,
            'idempotency_key' => 'import_test_key_1',
        ]);
        DB::table('inventory_transactions')->where('id', $tx->id)->update([
            'created_at' => now()->subDays(40),
        ]);

        $resWithImport = $this->actingAs($this->admin, 'sanctum')
            ->getJson('/api/admin/inventory/slow-moving?days=30&min_stock=10');
        $matchedWithImport = collect($resWithImport->json('data'))->firstWhere('id', $prod->id);
        $this->assertNotNull($matchedWithImport['stock_age_days']);
        $this->assertTrue($matchedWithImport['is_long_inventory']);
        $this->assertGreaterThanOrEqual(39, $matchedWithImport['stock_age_days']);
    }

    /**
     * TC-09.03: Loại sản phẩm hết hàng hoặc ngừng kinh doanh (D-05, D-10).
     */
    public function test_tc_09_03_exclude_out_of_stock_or_inactive_products_and_variants(): void
    {
        // 1. Tồn = 0
        [$prodOOS, $varOOS] = $this->createProductWithVariant('Sản Phẩm Hết Hàng', 'SP-OOS', 500000, 0, 0, 30);

        // 2. Sản phẩm inactive
        [$prodInact, $varInact] = $this->createProductWithVariant('Sản Phẩm Ngừng Bán', 'SP-INACT-PROD', 500000, 30, 0, 30, 'inactive');

        // 3. Biến thể inactive
        [$prodVarInact, $varInact2] = $this->createProductWithVariant('Sản Phẩm Biến Thể Tắt', 'SP-INACT-VAR', 500000, 30, 0, 30, 'active', false);

        $res = $this->actingAs($this->admin, 'sanctum')
            ->getJson('/api/admin/inventory/slow-moving?days=30&min_stock=10');
        $res->assertOk();

        $ids = collect($res->json('data'))->pluck('id')->all();
        $this->assertNotContains($prodOOS->id, $ids);
        $this->assertNotContains($prodInact->id, $ids);
        $this->assertNotContains($prodVarInact->id, $ids);

        // Thử tạo Flash Sale với sản phẩm hết hàng -> 422 OUT_OF_STOCK
        $now = now();
        $resFSCreateOOS = $this->actingAs($this->admin, 'sanctum')->postJson('/api/admin/flash-sales', [
            'name' => 'Chiến dịch Test Hết Hàng',
            'slug' => 'chien-dich-test-het-hang',
            'start_at' => $now->copy()->addHour()->toISOString(),
            'end_at' => $now->copy()->addHours(3)->toISOString(),
            'items' => [
                ['product_variant_id' => $varOOS->id, 'sale_price' => 300000, 'quantity_limit' => 5],
            ],
        ]);
        $resFSCreateOOS->assertStatus(422);
        $this->assertEquals('OUT_OF_STOCK', $resFSCreateOOS->json('code'));

        // Thử tạo Flash Sale với sản phẩm inactive -> 422 INACTIVE_PRODUCT
        $resFSCreateInact = $this->actingAs($this->admin, 'sanctum')->postJson('/api/admin/flash-sales', [
            'name' => 'Chiến dịch Test Ngừng Bán',
            'slug' => 'chien-dich-test-ngung-ban',
            'start_at' => $now->copy()->addHour()->toISOString(),
            'end_at' => $now->copy()->addHours(3)->toISOString(),
            'items' => [
                ['product_variant_id' => $varInact->id, 'sale_price' => 300000, 'quantity_limit' => 5],
            ],
        ]);
        $resFSCreateInact->assertStatus(422);
        $this->assertEquals('INACTIVE_PRODUCT', $resFSCreateInact->json('code'));
    }

    /**
     * TC-09.04: Từ chối cấu hình Flash Sale không hợp lệ (D-10).
     */
    public function test_tc_09_04_reject_invalid_flash_sale_configurations(): void
    {
        [$prod, $var] = $this->createProductWithVariant('iPhone 15 Thường', 'IP15-FS-TEST', 500000, 8, 0, 20);
        $now = now();

        $basePayload = [
            'name' => 'Chiến dịch Kiểm thử Lỗi',
            'slug' => 'chien-dich-kiem-thu-loi',
            'start_at' => $now->copy()->addHour()->toISOString(),
            'end_at' => $now->copy()->addHours(3)->toISOString(),
            'items' => [
                ['product_variant_id' => $var->id, 'sale_price' => 400000, 'quantity_limit' => 8],
            ],
        ];

        // 1. Giá sale >= giá thường (500.000 hoặc 500.001) -> 422
        $p1 = $basePayload;
        $p1['items'][0]['sale_price'] = 500000;
        $this->actingAs($this->admin, 'sanctum')->postJson('/api/admin/flash-sales', $p1)->assertStatus(422);

        $p2 = $basePayload;
        $p2['items'][0]['sale_price'] = 500001;
        $this->actingAs($this->admin, 'sanctum')->postJson('/api/admin/flash-sales', $p2)->assertStatus(422);

        // 2. Giá sale <= 0 -> 422
        $p3 = $basePayload;
        $p3['items'][0]['sale_price'] = 0;
        $this->actingAs($this->admin, 'sanctum')->postJson('/api/admin/flash-sales', $p3)->assertStatus(422);

        $p4 = $basePayload;
        $p4['items'][0]['sale_price'] = -100;
        $this->actingAs($this->admin, 'sanctum')->postJson('/api/admin/flash-sales', $p4)->assertStatus(422);

        // 3. Giá sale là số thập phân (349.5) -> 422
        $p5 = $basePayload;
        $p5['items'][0]['sale_price'] = 349.5;
        $this->actingAs($this->admin, 'sanctum')->postJson('/api/admin/flash-sales', $p5)->assertStatus(422);

        // 4. Số lượng <= 0 hoặc vượt tồn khả dụng (8 chấp nhận, 9 bị 422)
        $p6 = $basePayload;
        $p6['items'][0]['quantity_limit'] = 0;
        $this->actingAs($this->admin, 'sanctum')->postJson('/api/admin/flash-sales', $p6)->assertStatus(422);

        $p7 = $basePayload;
        $p7['items'][0]['quantity_limit'] = 9;
        $this->actingAs($this->admin, 'sanctum')->postJson('/api/admin/flash-sales', $p7)->assertStatus(422);

        // 5. end_at <= start_at hoặc start_at trong quá khứ -> 422
        $p8 = $basePayload;
        $p8['end_at'] = $basePayload['start_at'];
        $this->actingAs($this->admin, 'sanctum')->postJson('/api/admin/flash-sales', $p8)->assertStatus(422);

        $p9 = $basePayload;
        $p9['start_at'] = $now->copy()->subMinutes(10)->toISOString();
        $this->actingAs($this->admin, 'sanctum')->postJson('/api/admin/flash-sales', $p9)->assertStatus(422);

        // Đảm bảo không có chiến dịch nào được tạo
        $this->assertEquals(0, FlashSale::count());
    }

    /**
     * TC-09.05: Chồng lịch Flash Sale cho cùng một biến thể (D-16, D-24).
     * [20:00, 22:00) và [21:00, 23:00) chồng nhau -> 409 FS_OVERLAP.
     * [20:00, 22:00) và [22:00, 23:00) liền kề -> Hợp lệ 201.
     * Chồng 1 giây [21:59:59, 23:00) -> 409 FS_OVERLAP.
     */
    public function test_tc_09_05_overlapping_flash_sale_schedules(): void
    {
        [$prod, $var] = $this->createProductWithVariant('Biến Thể Test Lịch', 'SKU-SCHED-TEST', 500000, 50, 0, 20);

        $futureDay = now()->addDays(5)->startOfDay();
        $t20 = $futureDay->copy()->setTime(20, 0, 0);
        $t22 = $futureDay->copy()->setTime(22, 0, 0);
        $t23 = $futureDay->copy()->setTime(23, 0, 0);

        // 1. Tạo đợt 1: [20:00, 22:00)
        $res1 = $this->actingAs($this->admin, 'sanctum')->postJson('/api/admin/flash-sales', [
            'name' => 'Chiến dịch Đợt 1',
            'slug' => 'chien-dich-dot-1',
            'start_at' => $t20->toISOString(),
            'end_at' => $t22->toISOString(),
            'status' => 'scheduled',
            'items' => [
                ['product_variant_id' => $var->id, 'sale_price' => 350000, 'quantity_limit' => 10],
            ],
        ]);
        $res1->assertCreated();

        // 2. Tạo đợt 2 chồng lịch: [21:00, 23:00) -> 409 FS_OVERLAP
        $resOverlap = $this->actingAs($this->admin, 'sanctum')->postJson('/api/admin/flash-sales', [
            'name' => 'Chiến dịch Đợt 2 Chồng Lịch',
            'slug' => 'chien-dich-dot-2-chong-lich',
            'start_at' => $t20->copy()->addHour()->toISOString(), // 21:00
            'end_at' => $t23->toISOString(),
            'status' => 'scheduled',
            'items' => [
                ['product_variant_id' => $var->id, 'sale_price' => 340000, 'quantity_limit' => 10],
            ],
        ]);
        $resOverlap->assertStatus(409);
        $this->assertEquals('FS_OVERLAP', $resOverlap->json('code'));

        // 3. Tạo đợt liền kề: [22:00, 23:00) (bắt đầu = kết thúc đợt trước) -> 201 Thành công
        $resContiguous = $this->actingAs($this->admin, 'sanctum')->postJson('/api/admin/flash-sales', [
            'name' => 'Chiến dịch Đợt Liền Kề',
            'slug' => 'chien-dich-dot-lien-ke',
            'start_at' => $t22->toISOString(), // 22:00:00 đúng bằng kết thúc đợt 1
            'end_at' => $t23->toISOString(),
            'status' => 'scheduled',
            'items' => [
                ['product_variant_id' => $var->id, 'sale_price' => 360000, 'quantity_limit' => 10],
            ],
        ]);
        $resContiguous->assertCreated();

        // 4. Tạo đợt chồng 1 giây: [21:59:59, 23:00) -> 409 FS_OVERLAP
        $resOverlap1Sec = $this->actingAs($this->admin, 'sanctum')->postJson('/api/admin/flash-sales', [
            'name' => 'Chiến dịch Chồng 1 Giây',
            'slug' => 'chien-dich-chong-1-giay',
            'start_at' => $t22->copy()->subSecond()->toISOString(), // 21:59:59
            'end_at' => $t23->toISOString(),
            'status' => 'scheduled',
            'items' => [
                ['product_variant_id' => $var->id, 'sale_price' => 370000, 'quantity_limit' => 10],
            ],
        ]);
        $resOverlap1Sec->assertStatus(409);
        $this->assertEquals('FS_OVERLAP', $resOverlap1Sec->json('code'));
    }

    /**
     * TC-09.06: Tồn khả dụng khi tính số lượng Flash Sale (D-10).
     * Tồn vật lý 10; 3 đang giữ chỗ -> tồn khả dụng là 7.
     * Số lượng 7 được chấp nhận; 8 bị 422.
     */
    public function test_tc_09_06_available_stock_limits_flash_sale_quantity(): void
    {
        // Tồn vật lý 10, giữ chỗ 3 -> khả dụng 7
        [$prod, $var] = $this->createProductWithVariant('Sản Phẩm Giữ Chỗ', 'SP-RESERVED-7', 500000, 7, 3, 20);

        $now = now();
        // 1. Tạo số lượng 8 -> Bị 422
        $resFail = $this->actingAs($this->admin, 'sanctum')->postJson('/api/admin/flash-sales', [
            'name' => 'Chiến dịch Quá Tồn',
            'slug' => 'chien-dich-qua-ton',
            'start_at' => $now->copy()->addHour()->toISOString(),
            'end_at' => $now->copy()->addHours(2)->toISOString(),
            'items' => [
                ['product_variant_id' => $var->id, 'sale_price' => 350000, 'quantity_limit' => 8],
            ],
        ]);
        $resFail->assertStatus(422);

        // 2. Tạo số lượng 7 -> Thành công 201
        $resPass = $this->actingAs($this->admin, 'sanctum')->postJson('/api/admin/flash-sales', [
            'name' => 'Chiến dịch Đúng Tồn',
            'slug' => 'chien-dich-dung-ton',
            'start_at' => $now->copy()->addHour()->toISOString(),
            'end_at' => $now->copy()->addHours(2)->toISOString(),
            'items' => [
                ['product_variant_id' => $var->id, 'sale_price' => 350000, 'quantity_limit' => 7],
            ],
        ]);
        $resPass->assertCreated();
    }

    /**
     * TC-09.07: Sửa, kết thúc và xóa chương trình đang chạy (D-10).
     */
    public function test_tc_09_07_modify_pause_end_and_delete_campaign(): void
    {
        [$prod, $var] = $this->createProductWithVariant('Sản Phẩm Vòng Đời FS', 'SP-LIFECYCLE', 500000, 30, 0, 20);

        $sale = FlashSale::create([
            'name' => 'Flash Sale Đang Chạy',
            'slug' => 'flash-sale-dang-chay',
            'start_at' => now()->subMinutes(10),
            'end_at' => now()->addHour(),
            'status' => 'active',
        ]);
        $saleItem = FlashSaleItem::create([
            'flash_sale_id' => $sale->id,
            'product_variant_id' => $var->id,
            'sale_price' => 350000,
            'quantity_limit' => 10,
            'quantity_sold' => 1, // Đã bán 1
            'quantity_reserved' => 0,
        ]);

        // 1. Đổi giá sale khi đang chạy -> 422 FS_RUNNING_LOCKED
        $resChangePrice = $this->actingAs($this->admin, 'sanctum')->patchJson("/api/admin/flash-sales/{$sale->id}", [
            'items' => [
                ['product_variant_id' => $var->id, 'sale_price' => 300000, 'quantity_limit' => 10],
            ],
        ]);
        $resChangePrice->assertStatus(422);
        $this->assertEquals('FS_RUNNING_LOCKED', $resChangePrice->json('code'));

        // 2. Giảm số lượng xuống 0 hoặc dưới sold_qty -> 422 FS_RUNNING_LOCKED
        $resReduceQty = $this->actingAs($this->admin, 'sanctum')->patchJson("/api/admin/flash-sales/{$sale->id}", [
            'items' => [
                ['product_variant_id' => $var->id, 'sale_price' => 350000, 'quantity_limit' => 5], // < 10
            ],
        ]);
        $resReduceQty->assertStatus(422);
        $this->assertEquals('FS_RUNNING_LOCKED', $resReduceQty->json('code'));

        // 3. Tăng số lượng trong giới hạn tồn khả dụng -> 200 Thành công
        $resIncreaseQty = $this->actingAs($this->admin, 'sanctum')->patchJson("/api/admin/flash-sales/{$sale->id}", [
            'items' => [
                ['product_variant_id' => $var->id, 'sale_price' => 350000, 'quantity_limit' => 15],
            ],
        ]);
        $resIncreaseQty->assertOk();
        $this->assertEquals(15, $saleItem->fresh()->quantity_limit);

        // 4. Tạm dừng chương trình (PAUSE)
        $resPause = $this->actingAs($this->admin, 'sanctum')->patchJson("/api/admin/flash-sales/{$sale->id}/pause");
        $resPause->assertOk();
        $this->assertEquals('paused', $sale->fresh()->status);

        // 5. Kết thúc chương trình (END)
        $resEnd = $this->actingAs($this->admin, 'sanctum')->patchJson("/api/admin/flash-sales/{$sale->id}/end");
        $resEnd->assertOk();
        $this->assertEquals('ended', $sale->fresh()->status);

        // 6. Xóa chương trình đã có lượt bán -> 409 CANNOT_DELETE_FLASH_SALE_WITH_ORDERS
        $resDeleteWithOrders = $this->actingAs($this->admin, 'sanctum')->deleteJson("/api/admin/flash-sales/{$sale->id}");
        $resDeleteWithOrders->assertStatus(409);
        $this->assertEquals('CANNOT_DELETE_FLASH_SALE_WITH_ORDERS', $resDeleteWithOrders->json('code'));

        // 7. Xóa chương trình chưa có đơn -> 200 Thành công
        $emptySale = FlashSale::create([
            'name' => 'Chiến dịch Trống',
            'slug' => 'chien-dich-trong',
            'start_at' => now()->addHour(),
            'end_at' => now()->addHours(2),
            'status' => 'scheduled',
        ]);
        FlashSaleItem::create([
            'flash_sale_id' => $emptySale->id,
            'product_variant_id' => $var->id,
            'sale_price' => 350000,
            'quantity_limit' => 5,
            'quantity_sold' => 0,
            'quantity_reserved' => 0,
        ]);

        $resDeleteEmpty = $this->actingAs($this->admin, 'sanctum')->deleteJson("/api/admin/flash-sales/{$emptySale->id}");
        $resDeleteEmpty->assertOk();
        $this->assertNull(FlashSale::find($emptySale->id));
    }

    /**
     * TC-09.08: Phân quyền và trường hệ thống của Flash Sale.
     * Khách hàng, nhân viên kho, người dùng chưa đăng nhập không được gọi API quản trị.
     * Client cố tình gửi trường hệ thống sold_qty, status=running, created_by thì không được ghi đè.
     */
    public function test_tc_09_08_rbac_and_system_field_safeguards(): void
    {
        // 1. Chưa đăng nhập -> 401
        $this->getJson('/api/admin/inventory/slow-moving')->assertUnauthorized();
        $this->postJson('/api/admin/flash-sales', [])->assertUnauthorized();

        // 2. Customer -> 403
        $this->actingAs($this->customer, 'sanctum')->getJson('/api/admin/inventory/slow-moving')->assertForbidden();
        $this->actingAs($this->customer, 'sanctum')->postJson('/api/admin/flash-sales', [])->assertForbidden();

        // 3. Warehouse staff -> 403
        $this->actingAs($this->warehouseUser, 'sanctum')->getJson('/api/admin/inventory/slow-moving')->assertForbidden();
        $this->actingAs($this->warehouseUser, 'sanctum')->postJson('/api/admin/flash-sales', [])->assertForbidden();

        // 4. Admin gửi trường hệ thống bị bỏ qua / không ghi đè trái phép
        [$prod, $var] = $this->createProductWithVariant('Sản Phẩm Bảo Mật', 'SP-SEC-TEST', 500000, 20, 0, 20);
        $now = now();

        $res = $this->actingAs($this->admin, 'sanctum')->postJson('/api/admin/flash-sales', [
            'name' => 'Chiến dịch Bảo Mật',
            'slug' => 'chien-dich-bao-mat',
            'start_at' => $now->copy()->addHour()->toISOString(),
            'end_at' => $now->copy()->addHours(2)->toISOString(),
            'sold_qty' => 999,
            'quantity_sold' => 999,
            'created_by_user_id' => 99999,
            'items' => [
                [
                    'product_variant_id' => $var->id,
                    'sale_price' => 350000,
                    'quantity_limit' => 5,
                    'sold_qty' => 99,
                ],
            ],
        ]);
        $res->assertCreated();
        $sale = FlashSale::find($res->json('data.id'));

        // created_by_user_id phải là admin đang đăng nhập, không phải 99999
        $this->assertEquals($this->admin->id, $sale->created_by_user_id);

        $item = $sale->items->first();
        $this->assertEquals(0, $item->quantity_sold);
        $this->assertEquals(0, $item->quantity_reserved);
    }

    public function test_paused_flash_sale_blocks_overlapping_variant_allows_update_and_resume(): void
    {
        [$prod, $var] = $this->createProductWithVariant('Sản Phẩm Tạm Dừng', 'SP-PAUSE-FS', 2000000, 30, 0, 20);
        $start = now()->addHours(2);
        $end = now()->addHours(4);

        $createRes = $this->actingAs($this->admin, 'sanctum')->postJson('/api/admin/flash-sales', [
            'name' => 'Giờ vàng 20h',
            'slug' => 'gio-vang-20h',
            'campaign_type' => 'golden_hour',
            'golden_hour_slot' => '20:00-22:00',
            'status' => 'scheduled',
            'start_at' => $start->toIso8601String(),
            'end_at' => $end->toIso8601String(),
            'items' => [
                ['product_variant_id' => $var->id, 'sale_price' => 1500000, 'quantity_limit' => 5],
            ],
        ]);
        $createRes->assertCreated()
            ->assertJsonPath('data.campaign_type', 'golden_hour')
            ->assertJsonPath('data.golden_hour_slot', '20:00-22:00');
        $saleId = $createRes->json('data.id');

        // Pause campaign
        $this->actingAs($this->admin, 'sanctum')
            ->patchJson("/api/admin/flash-sales/{$saleId}/pause")
            ->assertOk()
            ->assertJsonPath('data.status', 'paused');

        // Editing paused campaign keeping status='paused' must succeed (previously rejected by validation)
        $this->actingAs($this->admin, 'sanctum')
            ->patchJson("/api/admin/flash-sales/{$saleId}", [
                'name' => 'Giờ vàng 20h Updated',
                'status' => 'paused',
            ])
            ->assertOk()
            ->assertJsonPath('data.status', 'paused');

        // Overlapping variant against paused campaign must still be blocked 409 FS_OVERLAP
        $this->actingAs($this->admin, 'sanctum')->postJson('/api/admin/flash-sales', [
            'name' => 'Chiến dịch trùng khi đang pause',
            'slug' => 'trung-khi-pause',
            'status' => 'scheduled',
            'start_at' => $start->copy()->addMinutes(30)->toIso8601String(),
            'end_at' => $end->copy()->addHour()->toIso8601String(),
            'items' => [
                ['product_variant_id' => $var->id, 'sale_price' => 1400000, 'quantity_limit' => 3],
            ],
        ])->assertStatus(409)->assertJsonPath('code', 'FS_OVERLAP');

        // Resume transitions back cleanly to scheduled/active
        $this->actingAs($this->admin, 'sanctum')
            ->patchJson("/api/admin/flash-sales/{$saleId}/resume")
            ->assertOk()
            ->assertJsonPath('data.status', 'scheduled');
    }

    public function test_lifecycle_sync_command_promotes_scheduled_and_ends_overdue_campaigns(): void
    {
        [$prod, $var] = $this->createProductWithVariant('Sản Phẩm Auto Sync', 'SP-SYNC-FS', 1000000, 20, 0, 20);

        $dueToActivate = FlashSale::create([
            'created_by_user_id' => $this->admin->id,
            'name' => 'Chiến dịch đến giờ mở',
            'slug' => 'den-gio-mo',
            'status' => 'scheduled',
            'start_at' => now()->subMinutes(5),
            'end_at' => now()->addHours(2),
        ]);
        $dueToActivate->items()->create([
            'product_variant_id' => $var->id,
            'sale_price' => 800000,
            'quantity_limit' => 5,
        ]);

        $dueToEnd = FlashSale::create([
            'created_by_user_id' => $this->admin->id,
            'name' => 'Chiến dịch đã quá hạn',
            'slug' => 'da-qua-han',
            'status' => 'active',
            'start_at' => now()->subHours(4),
            'end_at' => now()->subMinute(),
        ]);

        $this->artisan('flash-sales:sync-lifecycle')->assertExitCode(0);

        $this->assertEquals('active', $dueToActivate->fresh()->status);
        $this->assertEquals('ended', $dueToEnd->fresh()->status);
        $this->assertDatabaseHas('flash_sale_histories', [
            'flash_sale_id' => $dueToActivate->id,
            'action' => 'auto_activated',
        ]);
        $this->assertDatabaseHas('flash_sale_histories', [
            'flash_sale_id' => $dueToEnd->id,
            'action' => 'auto_ended',
        ]);
    }
}
