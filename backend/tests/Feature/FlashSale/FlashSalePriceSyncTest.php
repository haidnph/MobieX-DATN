<?php

namespace Tests\Feature\FlashSale;

use App\Models\Brand;
use App\Models\Category;
use App\Models\FlashSale;
use App\Models\FlashSaleItem;
use App\Models\Inventory;
use App\Models\Order;
use App\Models\OrderItem;
use App\Models\Product;
use App\Models\ProductVariant;
use App\Models\ShippingMethod;
use App\Models\User;
use Carbon\Carbon;
use Database\Seeders\RolePermissionSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

class FlashSalePriceSyncTest extends TestCase
{
    use RefreshDatabase;

    private User $admin;
    private User $customer1;
    private User $customer2;
    private Category $category;
    private Brand $brand;
    private ShippingMethod $shippingMethod;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seed(RolePermissionSeeder::class);

        $this->admin = User::factory()->create([
            'name' => 'Admin User',
            'email' => 'admin_fs_sync@mobiex.vn',
            'is_active' => true,
        ]);
        $this->admin->assignRole('admin');

        $this->customer1 = User::factory()->create([
            'name' => 'Customer 1',
            'email' => 'customer1_fs@mobiex.vn',
            'is_active' => true,
        ]);
        $this->customer1->assignRole('customer');

        $this->customer2 = User::factory()->create([
            'name' => 'Customer 2',
            'email' => 'customer2_fs@mobiex.vn',
            'is_active' => true,
        ]);
        $this->customer2->assignRole('customer');

        $this->category = Category::create(['name' => 'Điện thoại', 'slug' => 'dien-thoai', 'is_active' => true]);
        $this->brand = Brand::create(['name' => 'Apple', 'slug' => 'apple', 'is_active' => true]);

        $this->shippingMethod = ShippingMethod::create([
            'name' => 'Giao hàng tiêu chuẩn',
            'code' => 'STANDARD',
            'fee' => 30000,
            'is_active' => true,
        ]);
    }

    private function createProductWithVariant(string $name, string $sku, float $price, int $stock, int $reserved = 0): array
    {
        $product = Product::create([
            'category_id' => $this->category->id,
            'brand_id' => $this->brand->id,
            'product_type' => 'phone',
            'name' => $name,
            'slug' => strtolower(str_replace(' ', '-', $name)) . '-' . uniqid(),
            'status' => 'active',
        ]);

        $variant = ProductVariant::create([
            'product_id' => $product->id,
            'sku' => $sku,
            'name' => $name . ' 128GB',
            'price' => $price,
            'is_active' => true,
        ]);

        $inventory = Inventory::create([
            'product_variant_id' => $variant->id,
            'on_hand_quantity' => $stock + $reserved,
            'reserved_quantity' => $reserved,
        ]);

        return [$product->fresh(['variants.inventory']), $variant->fresh(), $inventory];
    }

    /**
     * TC-10.01: Ranh giới thời gian bắt đầu và kết thúc [start_at, end_at) (D-07, D-10, D-16).
     * FS-A giá 350.000đ, giá thường 500.000đ, hiệu lực [20:00:00, 22:00:00).
     * 19:59:59: giá thường (500k)
     * 20:00:00: giá sale (350k)
     * 21:59:59: giá sale (350k)
     * 22:00:00: giá thường (500k)
     * API trả server_time dạng ISO-8601.
     */
    public function test_tc_10_01_time_boundaries_half_open_interval(): void
    {
        [$product, $variant] = $this->createProductWithVariant('iPhone 15', 'IP15-128', 500000, 20);

        $fs = FlashSale::create([
            'created_by_user_id' => $this->admin->id,
            'name' => 'Flash Sale Giờ Vàng',
            'slug' => 'fs-gio-vang',
            'start_at' => Carbon::parse('2026-11-29 20:00:00'),
            'end_at' => Carbon::parse('2026-11-29 22:00:00'),
            'status' => 'active',
        ]);

        FlashSaleItem::create([
            'flash_sale_id' => $fs->id,
            'product_variant_id' => $variant->id,
            'sale_price' => 350000,
            'quantity_limit' => 10,
            'quantity_reserved' => 0,
            'quantity_sold' => 0,
        ]);

        // Mốc 1: 19:59:59 (Trước giờ sale 1 giây) -> Giá thường
        Carbon::setTestNow(Carbon::parse('2026-11-29 19:59:59'));
        Cache::flush();
        $resBefore = $this->getJson("/api/products/{$product->id}");
        $resBefore->assertOk();
        $this->assertNotEmpty($resBefore->json('server_time'));
        $dataBefore = $resBefore->json('data');
        $this->assertEquals(500000, $dataBefore['variants'][0]['price']);
        $this->assertNull($dataBefore['variants'][0]['flash_sale_price'] ?? null);

        // Mốc 2: 20:00:00 (Bắt đầu sale) -> Giá sale 350.000
        Carbon::setTestNow(Carbon::parse('2026-11-29 20:00:00'));
        Cache::flush();
        $resStart = $this->getJson("/api/products/{$product->id}");
        $resStart->assertOk();
        $dataStart = $resStart->json('data');
        $this->assertEquals(350000, $dataStart['variants'][0]['flash_sale_price']);
        $this->assertEquals(350000, $dataStart['min_price']);

        // Mốc 3: 21:59:59 (Ngay trước kết thúc 1 giây) -> Giá sale 350.000
        Carbon::setTestNow(Carbon::parse('2026-11-29 21:59:59'));
        Cache::flush();
        $resBeforeEnd = $this->getJson("/api/products/{$product->id}");
        $resBeforeEnd->assertOk();
        $dataBeforeEnd = $resBeforeEnd->json('data');
        $this->assertEquals(350000, $dataBeforeEnd['variants'][0]['flash_sale_price']);

        // Mốc 4: 22:00:00 (Kết thúc sale) -> Giá thường 500.000
        Carbon::setTestNow(Carbon::parse('2026-11-29 22:00:00'));
        Cache::flush();
        $resEnd = $this->getJson("/api/products/{$product->id}");
        $resEnd->assertOk();
        $dataEnd = $resEnd->json('data');
        $this->assertEquals(500000, $dataEnd['min_price']);
        $this->assertNull($dataEnd['variants'][0]['flash_sale_price'] ?? null);

        Carbon::setTestNow();
    }

    /**
     * TC-10.02: Giá đồng nhất ở mọi API, màn hình và sau cache; sắp xếp lọc theo giá hiệu lực (D-06, D-16).
     */
    public function test_tc_10_02_price_consistency_and_effective_price_sorting_and_filtering(): void
    {
        Carbon::setTestNow(Carbon::parse('2026-11-29 20:30:00'));

        // SP 1: Thường 600.000đ, sale còn 300.000đ
        [$p1, $v1] = $this->createProductWithVariant('Sản Phẩm Sale Khủng', 'SP1-SALE', 600000, 10);

        // SP 2: Thường 400.000đ, không sale
        [$p2, $v2] = $this->createProductWithVariant('Sản Phẩm Giá Cố Định', 'SP2-NORMAL', 400000, 10);

        $fs = FlashSale::create([
            'created_by_user_id' => $this->admin->id,
            'name' => 'Flash Sale Đồng Bộ',
            'slug' => 'fs-dong-bo',
            'start_at' => Carbon::parse('2026-11-29 20:00:00'),
            'end_at' => Carbon::parse('2026-11-29 22:00:00'),
            'status' => 'active',
        ]);

        FlashSaleItem::create([
            'flash_sale_id' => $fs->id,
            'product_variant_id' => $v1->id,
            'sale_price' => 300000,
            'quantity_limit' => 5,
            'quantity_reserved' => 0,
            'quantity_sold' => 0,
        ]);

        // 1. Kiểm tra PRD-LIST: SP1 phải có min_price = 300.000, final_price = 300.000
        $resList = $this->getJson('/api/products');
        $resList->assertOk();
        $items = collect($resList->json('data.data'));
        $item1 = $items->firstWhere('id', $p1->id);
        $this->assertEquals(300000, $item1['min_price']);

        // 2. Kiểm tra PRD-DETAIL: SP1 có flash_sale_price = 300.000
        $resDetail = $this->getJson("/api/products/{$p1->id}");
        $resDetail->assertOk();
        $this->assertEquals(300000, $resDetail->json('data.variants.0.flash_sale_price'));

        // 3. Kiểm tra CART-GET: Thêm vào giỏ và xem giá
        $this->actingAs($this->customer1, 'sanctum')->postJson('/api/cart/items', [
            'product_variant_id' => $v1->id,
            'quantity' => 1,
        ])->assertOk();

        $resCart = $this->actingAs($this->customer1, 'sanctum')->getJson('/api/cart');
        $resCart->assertOk();
        $cartItem = collect($resCart->json('data.items'))->firstWhere('variant_id', $v1->id);
        $this->assertEquals(300000, $cartItem['price']);

        // 4. Lọc theo giá hiệu lực: PRD-LIST?min_price=250000&max_price=350000
        // SP1 giá gốc 600k nhưng sale 300k -> Phải xuất hiện! SP2 giá 400k -> Không xuất hiện!
        $resFilter = $this->getJson('/api/products?min_price=250000&max_price=350000');
        $resFilter->assertOk();
        $filteredIds = collect($resFilter->json('data.data'))->pluck('id')->all();
        $this->assertContains($p1->id, $filteredIds, 'SP1 giá sale 300k nằm trong khoảng [250k, 350k]');
        $this->assertNotContains($p2->id, $filteredIds, 'SP2 giá 400k nằm ngoài khoảng [250k, 350k]');

        // 5. Sắp xếp theo giá tăng dần (price_asc):
        // Giá hiệu lực SP1 (300k) < SP2 (400k) -> SP1 phải đứng trước SP2 (mặc dù giá gốc SP1 600k > 400k)!
        $resSort = $this->getJson('/api/products?sort_by=price_asc');
        $resSort->assertOk();
        $sortedItems = $resSort->json('data.data');
        $pos1 = array_search($p1->id, array_column($sortedItems, 'id'));
        $pos2 = array_search($p2->id, array_column($sortedItems, 'id'));
        $this->assertLessThan($pos2, $pos1, 'SP1 giá hiệu lực 300k phải đứng trước SP2 giá 400k khi sort price_asc');

        Carbon::setTestNow();
    }

    /**
     * TC-10.03: Biến thể có giá sale khác nhau; min_price hiển thị giá hiệu lực thấp nhất.
     */
    public function test_tc_10_03_variants_with_different_sale_prices(): void
    {
        Carbon::setTestNow(Carbon::parse('2026-11-29 20:30:00'));

        $product = Product::create([
            'category_id' => $this->category->id,
            'brand_id' => $this->brand->id,
            'product_type' => 'phone',
            'name' => 'Áo Thun Cao Cấp P-TEE',
            'slug' => 'ao-thun-p-tee',
            'status' => 'active',
        ]);

        // Biến thể 1: Thường 500.000, Sale 350.000
        $var1 = ProductVariant::create([
            'product_id' => $product->id,
            'sku' => 'P-TEE-M',
            'option_signature' => 'size:M',
            'price' => 500000,
            'is_active' => true,
        ]);
        Inventory::create(['product_variant_id' => $var1->id, 'on_hand_quantity' => 10]);

        // Biến thể 2: Thường 600.000, Sale 400.000
        $var2 = ProductVariant::create([
            'product_id' => $product->id,
            'sku' => 'P-TEE-L',
            'option_signature' => 'size:L',
            'price' => 600000,
            'is_active' => true,
        ]);
        Inventory::create(['product_variant_id' => $var2->id, 'on_hand_quantity' => 10]);

        $fs = FlashSale::create([
            'created_by_user_id' => $this->admin->id,
            'name' => 'Flash Sale Quần Áo',
            'slug' => 'fs-quan-ao',
            'start_at' => Carbon::parse('2026-11-29 20:00:00'),
            'end_at' => Carbon::parse('2026-11-29 22:00:00'),
            'status' => 'active',
        ]);

        FlashSaleItem::create([
            'flash_sale_id' => $fs->id,
            'product_variant_id' => $var1->id,
            'sale_price' => 350000,
            'quantity_limit' => 5,
        ]);

        FlashSaleItem::create([
            'flash_sale_id' => $fs->id,
            'product_variant_id' => $var2->id,
            'sale_price' => 400000,
            'quantity_limit' => 5,
        ]);

        $res = $this->getJson("/api/products/{$product->id}");
        $res->assertOk();
        $data = $res->json('data');

        // Giá nhỏ nhất của sản phẩm phải là 350.000 (biến thể M)
        $this->assertEquals(350000, $data['min_price']);
        $this->assertEquals(350000, $data['variants'][0]['flash_sale_price']);
        $this->assertEquals(400000, $data['variants'][1]['flash_sale_price']);

        Carbon::setTestNow();
    }

    /**
     * TC-10.04 & TC-10.08: Quota Flash Sale còn 1; khách 1 mua thành công 201; khách 2 bị 409 PRICE_CHANGED (FLASH_SALE_SOLD_OUT).
     */
    public function test_tc_10_04_and_10_08_quota_exhaustion_returns_price_changed_conflict(): void
    {
        Carbon::setTestNow(Carbon::parse('2026-11-29 20:30:00'));

        [$product, $variant] = $this->createProductWithVariant('iPhone 15 Pro', 'IP15P-128', 500000, 10);

        $fs = FlashSale::create([
            'created_by_user_id' => $this->admin->id,
            'name' => 'Flash Sale 1 Suất',
            'slug' => 'fs-1-suat',
            'start_at' => Carbon::parse('2026-11-29 20:00:00'),
            'end_at' => Carbon::parse('2026-11-29 22:00:00'),
            'status' => 'active',
        ]);

        $fsItem = FlashSaleItem::create([
            'flash_sale_id' => $fs->id,
            'product_variant_id' => $variant->id,
            'sale_price' => 350000,
            'quantity_limit' => 1, // Chỉ 1 suất duy nhất!
            'quantity_reserved' => 0,
            'quantity_sold' => 0,
        ]);

        // Cả 2 khách đều thêm vào giỏ
        $this->actingAs($this->customer1, 'sanctum')->postJson('/api/cart/items', [
            'product_variant_id' => $variant->id,
            'quantity' => 1,
        ])->assertOk();

        $this->actingAs($this->customer2, 'sanctum')->postJson('/api/cart/items', [
            'product_variant_id' => $variant->id,
            'quantity' => 1,
        ])->assertOk();

        $checkoutPayload = [
            'shipping_name' => 'Khach Hang',
            'shipping_phone' => '0912345678',
            'shipping_address' => '123 Pho Hue, Hai Ba Trung, Ha Noi',
            'shipping_method_id' => $this->shippingMethod->id,
            'payment_method' => 'cod',
            'expected_total' => 350000 + 30000, // Giá sale 350k + ship 30k = 380k
        ];

        // Khách 1 checkout trước -> Thành công 201 với giá sale!
        $res1 = $this->actingAs($this->customer1, 'sanctum')->postJson('/api/orders', $checkoutPayload);
        $res1->assertStatus(201);
        $order1 = $res1->json('data');
        $this->assertEquals(380000, $order1['total_amount']);

        // Khách 2 checkout với expected_total cũ 380.000 -> Bị 409 PRICE_CHANGED vì hết quota!
        $res2 = $this->actingAs($this->customer2, 'sanctum')->postJson('/api/orders', $checkoutPayload);
        $res2->assertStatus(409);
        $res2->assertJson([
            'code' => 'PRICE_CHANGED',
            'reason' => 'FLASH_SALE_SOLD_OUT',
            'old_total' => 380000,
            'new_total' => 530000, // Giá thường 500k + ship 30k = 530k
        ]);

        // Kiểm tra quota DB không bị bán vượt (I-01, I-02, I-07)
        $fsItem->refresh();
        $this->assertEquals(1, $fsItem->quantity_reserved);

        // Khách 2 checkout lại với expected_total mới (530.000) -> Thành công 201 giá thường!
        $checkoutPayload['expected_total'] = 530000;
        $res2Retry = $this->actingAs($this->customer2, 'sanctum')->postJson('/api/orders', $checkoutPayload);
        $res2Retry->assertStatus(201);
        $this->assertEquals(530000, $res2Retry->json('data.total_amount'));

        Carbon::setTestNow();
    }

    /**
     * TC-10.05: Tạm dừng hoặc kết thúc chương trình và làm mới cache ngay lập tức (D-06, D-16).
     */
    public function test_tc_10_05_pause_and_end_instantly_invalidates_cache_and_reverts_price(): void
    {
        Carbon::setTestNow(Carbon::parse('2026-11-29 20:30:00'));

        [$product, $variant] = $this->createProductWithVariant('iPad Pro M4', 'IPAD-M4', 1000000, 10);

        $fs = FlashSale::create([
            'created_by_user_id' => $this->admin->id,
            'name' => 'Flash Sale iPad',
            'slug' => 'fs-ipad',
            'start_at' => Carbon::parse('2026-11-29 20:00:00'),
            'end_at' => Carbon::parse('2026-11-29 22:00:00'),
            'status' => 'active',
        ]);

        FlashSaleItem::create([
            'flash_sale_id' => $fs->id,
            'product_variant_id' => $variant->id,
            'sale_price' => 700000,
            'quantity_limit' => 5,
        ]);

        // Xem giá khi đang chạy -> 700.000
        $resRunning = $this->getJson("/api/products/{$product->id}");
        $resRunning->assertOk();
        $this->assertEquals(700000, $resRunning->json('data.variants.0.flash_sale_price'));

        // Admin tạm dừng chiến dịch
        $resPause = $this->actingAs($this->admin, 'sanctum')->patchJson("/api/admin/flash-sales/{$fs->id}/pause");
        $resPause->assertOk();

        // Gọi ngay lập tức -> Phải trở về giá thường 1.000.000 do cache đã được làm mới tức thì!
        $resAfterPause = $this->getJson("/api/products/{$product->id}");
        $resAfterPause->assertOk();
        $this->assertEquals(1000000, $resAfterPause->json('data.min_price'));
        $this->assertNull($resAfterPause->json('data.variants.0.flash_sale_price'));

        // Admin kết thúc chiến dịch
        $resEnd = $this->actingAs($this->admin, 'sanctum')->patchJson("/api/admin/flash-sales/{$fs->id}/end");
        $resEnd->assertOk();

        $resAfterEnd = $this->getJson("/api/products/{$product->id}");
        $resAfterEnd->assertOk();
        $this->assertEquals(1000000, $resAfterEnd->json('data.min_price'));

        Carbon::setTestNow();
    }

    /**
     * TC-10.06: Giá đổi sau khi thêm vào giỏ, trước khi checkout; và hết tồn kho thường (D-06).
     */
    public function test_tc_10_06_price_change_and_out_of_stock_during_checkout(): void
    {
        Carbon::setTestNow(Carbon::parse('2026-11-29 20:30:00'));

        [$product, $variant, $inv] = $this->createProductWithVariant('MacBook Air M2', 'MBA-M2', 2000000, 2);

        $fs = FlashSale::create([
            'created_by_user_id' => $this->admin->id,
            'name' => 'Flash Sale MacBook',
            'slug' => 'fs-macbook',
            'start_at' => Carbon::parse('2026-11-29 20:00:00'),
            'end_at' => Carbon::parse('2026-11-29 22:00:00'),
            'status' => 'active',
        ]);

        FlashSaleItem::create([
            'flash_sale_id' => $fs->id,
            'product_variant_id' => $variant->id,
            'sale_price' => 1500000,
            'quantity_limit' => 2,
        ]);

        // Khách thêm vào giỏ khi đang sale
        $this->actingAs($this->customer1, 'sanctum')->postJson('/api/cart/items', [
            'product_variant_id' => $variant->id,
            'quantity' => 1,
        ])->assertOk();

        // 1. Flash sale kết thúc (thời gian chuyển sang 22:05)
        Carbon::setTestNow(Carbon::parse('2026-11-29 22:05:00'));
        $resCheckoutOld = $this->actingAs($this->customer1, 'sanctum')->postJson('/api/orders', [
            'shipping_name' => 'Khach Hang',
            'shipping_phone' => '0912345678',
            'shipping_address' => '123 Pho Hue, Ha Noi',
            'shipping_method_id' => $this->shippingMethod->id,
            'payment_method' => 'cod',
            'expected_total' => 1500000 + 30000, // 1.530.000
        ]);

        $resCheckoutOld->assertStatus(409);
        $resCheckoutOld->assertJson([
            'code' => 'PRICE_CHANGED',
            'old_total' => 1530000,
            'new_total' => 2030000,
        ]);

        // 2. Thử trường hợp hàng thường cũng hết kho (tồn khả dụng = 0)
        $inv->update(['on_hand_quantity' => 0]);
        $resOutOfStock = $this->actingAs($this->customer1, 'sanctum')->postJson('/api/orders', [
            'shipping_name' => 'Khach Hang',
            'shipping_phone' => '0912345678',
            'shipping_address' => '123 Pho Hue, Ha Noi',
            'shipping_method_id' => $this->shippingMethod->id,
            'payment_method' => 'cod',
            'expected_total' => 2030000,
        ]);

        $resOutOfStock->assertStatus(409);
        $resOutOfStock->assertJson([
            'code' => 'OUT_OF_STOCK',
            'sku' => $variant->sku,
        ]);

        Carbon::setTestNow();
    }

    /**
     * TC-10.07: Đơn đã xác nhận giữ nguyên snapshot giá Flash Sale khi chương trình kết thúc/bị xóa (D-06).
     */
    public function test_tc_10_07_confirmed_orders_preserve_flash_sale_snapshot(): void
    {
        Carbon::setTestNow(Carbon::parse('2026-11-29 20:30:00'));

        [$product, $variant] = $this->createProductWithVariant('AirPods Pro 2', 'APP-2', 500000, 10);

        $fs = FlashSale::create([
            'created_by_user_id' => $this->admin->id,
            'name' => 'Flash Sale Tai Nghe',
            'slug' => 'fs-tai-nghe',
            'start_at' => Carbon::parse('2026-11-29 20:00:00'),
            'end_at' => Carbon::parse('2026-11-29 22:00:00'),
            'status' => 'active',
        ]);

        FlashSaleItem::create([
            'flash_sale_id' => $fs->id,
            'product_variant_id' => $variant->id,
            'sale_price' => 350000,
            'quantity_limit' => 5,
        ]);

        $this->actingAs($this->customer1, 'sanctum')->postJson('/api/cart/items', [
            'product_variant_id' => $variant->id,
            'quantity' => 1,
        ])->assertOk();

        $resOrder = $this->actingAs($this->customer1, 'sanctum')->postJson('/api/orders', [
            'shipping_name' => 'Khach Hang',
            'shipping_phone' => '0912345678',
            'shipping_address' => '123 Pho Hue, Ha Noi',
            'shipping_method_id' => $this->shippingMethod->id,
            'payment_method' => 'cod',
            'expected_total' => 380000,
        ]);
        $resOrder->assertStatus(201);
        $orderId = $resOrder->json('data.id');

        // Kết thúc Flash Sale và tăng giá thường của sản phẩm lên 600.000
        $fs->update(['status' => 'ended', 'end_at' => now()]);
        $variant->update(['price' => 600000]);

        // Đơn hàng cũ vẫn bảo toàn snapshot giá sale 350.000 và tổng tiền 380.000
        $resGetOrder = $this->actingAs($this->customer1, 'sanctum')->getJson("/api/orders/{$orderId}");
        $resGetOrder->assertOk();
        $this->assertEquals(380000, $resGetOrder->json('data.total_amount'));
        $this->assertEquals(350000, $resGetOrder->json('data.items.0.price'));

        Carbon::setTestNow();
    }

    /**
     * TC-10.09: Đồng hồ máy khách lệch không ảnh hưởng giá do backend quyết định (D-16).
     */
    public function test_tc_10_09_client_clock_skew_does_not_affect_pricing(): void
    {
        // Server giờ thực tế là 20:30 (đang trong giờ sale [20:00, 22:00))
        Carbon::setTestNow(Carbon::parse('2026-11-29 20:30:00'));

        [$product, $variant] = $this->createProductWithVariant('Galaxy S24', 'S24-128', 800000, 10);

        $fs = FlashSale::create([
            'created_by_user_id' => $this->admin->id,
            'name' => 'Flash Sale Samsung',
            'slug' => 'fs-samsung',
            'start_at' => Carbon::parse('2026-11-29 20:00:00'),
            'end_at' => Carbon::parse('2026-11-29 22:00:00'),
            'status' => 'active',
        ]);

        FlashSaleItem::create([
            'flash_sale_id' => $fs->id,
            'product_variant_id' => $variant->id,
            'sale_price' => 600000,
            'quantity_limit' => 5,
        ]);

        // Client có thể gửi bất kỳ header thời gian nào, nhưng server quyết định theo now()
        $res = $this->withHeader('X-Client-Time', '2026-11-29 23:30:00')
            ->getJson("/api/products/{$product->id}");
        $res->assertOk();
        $this->assertEquals(600000, $res->json('data.variants.0.flash_sale_price'));
        $this->assertEquals('2026-11-29T20:30:00+00:00', Carbon::parse($res->json('server_time'))->toIso8601String());

        Carbon::setTestNow();
    }

    /**
     * TC-10.10: Hai chương trình Flash Sale liền kề trên cùng biến thể (D-16).
     * FS-A [20:00, 22:00) giá 350.000đ
     * FS-B [22:00, 23:00) giá 400.000đ
     * 21:59:59 -> Giá 350.000đ (FS-A)
     * 22:00:00 -> Giá 400.000đ (FS-B) liền mạch, không hở giá thường
     * 23:00:00 -> Giá thường 500.000đ
     */
    public function test_tc_10_10_contiguous_flash_sales_on_same_variant(): void
    {
        [$product, $variant] = $this->createProductWithVariant('Apple Watch', 'AW-S9', 500000, 20);

        $fsA = FlashSale::create([
            'created_by_user_id' => $this->admin->id,
            'name' => 'Flash Sale Ca 1',
            'slug' => 'fs-ca-1',
            'start_at' => Carbon::parse('2026-11-29 20:00:00'),
            'end_at' => Carbon::parse('2026-11-29 22:00:00'),
            'status' => 'active',
        ]);

        FlashSaleItem::create([
            'flash_sale_id' => $fsA->id,
            'product_variant_id' => $variant->id,
            'sale_price' => 350000,
            'quantity_limit' => 5,
        ]);

        $fsB = FlashSale::create([
            'created_by_user_id' => $this->admin->id,
            'name' => 'Flash Sale Ca 2',
            'slug' => 'fs-ca-2',
            'start_at' => Carbon::parse('2026-11-29 22:00:00'),
            'end_at' => Carbon::parse('2026-11-29 23:00:00'),
            'status' => 'active',
        ]);

        FlashSaleItem::create([
            'flash_sale_id' => $fsB->id,
            'product_variant_id' => $variant->id,
            'sale_price' => 400000,
            'quantity_limit' => 5,
        ]);

        // Mốc 1: 21:59:59 -> FS-A (350.000)
        Carbon::setTestNow(Carbon::parse('2026-11-29 21:59:59'));
        Cache::flush();
        $resA = $this->getJson("/api/products/{$product->id}");
        $resA->assertOk();
        $this->assertEquals(350000, $resA->json('data.variants.0.flash_sale_price'));

        // Mốc 2: 22:00:00 -> FS-B (400.000) - Chuyển ca liền mạch!
        Carbon::setTestNow(Carbon::parse('2026-11-29 22:00:00'));
        Cache::flush();
        $resB = $this->getJson("/api/products/{$product->id}");
        $resB->assertOk();
        $this->assertEquals(400000, $resB->json('data.variants.0.flash_sale_price'));

        // Mốc 3: 23:00:00 -> Kết thúc cả 2 ca, về giá thường 500.000
        Carbon::setTestNow(Carbon::parse('2026-11-29 23:00:00'));
        Cache::flush();
        $resEnd = $this->getJson("/api/products/{$product->id}");
        $resEnd->assertOk();
        $this->assertEquals(500000, $resEnd->json('data.min_price'));
        $this->assertNull($resEnd->json('data.variants.0.flash_sale_price'));

        Carbon::setTestNow();
    }
}
