<?php

namespace Tests\Feature\Catalog;

use App\Models\Attribute;
use App\Models\AttributeValue;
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
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class ProductVariantCombinationTest extends TestCase
{
    use RefreshDatabase;

    private User $admin;

    private Category $category;

    private Brand $brand;

    private Product $product;

    private Attribute $colorAttr;

    private Attribute $sizeAttr;

    private ShippingMethod $shippingMethod;

    private array $colorValues = [];

    private array $sizeValues = [];

    protected function setUp(): void
    {
        parent::setUp();

        $this->shippingMethod = ShippingMethod::create([
            'name' => 'Giao hàng tiêu chuẩn',
            'code' => 'standard',
            'cost' => 30000,
            'is_active' => true,
        ]);

        $prodPermission = Permission::firstOrCreate(
            ['slug' => 'products.manage'],
            ['name' => 'Manage products']
        );
        $attrPermission = Permission::firstOrCreate(
            ['slug' => 'attributes.manage'],
            ['name' => 'Manage attributes']
        );

        $role = Role::create([
            'name' => 'Admin Role',
            'slug' => 'admin-test-role',
            'is_system' => true,
        ]);
        $role->permissions()->attach([$prodPermission->id, $attrPermission->id]);

        $this->admin = User::factory()->create(['is_active' => true]);
        $this->admin->roles()->attach($role->id);

        $this->category = Category::create([
            'name' => 'Apparel',
            'slug' => 'apparel',
            'is_active' => true,
        ]);

        $this->brand = Brand::create([
            'name' => 'Brand A',
            'slug' => 'brand-a',
            'is_active' => true,
        ]);

        $this->product = Product::create([
            'category_id' => $this->category->id,
            'brand_id' => $this->brand->id,
            'product_type' => 'phone',
            'name' => 'P-TEE',
            'slug' => 'p-tee',
            'price' => 200000,
            'status' => 'active',
        ]);

        $this->colorAttr = Attribute::create([
            'name' => 'Màu sắc',
            'code' => 'color',
            'type' => 'color',
            'status' => true,
        ]);

        $this->sizeAttr = Attribute::create([
            'name' => 'Kích thước',
            'code' => 'size',
            'type' => 'text',
            'status' => true,
        ]);

        foreach (['Đen', 'Trắng', 'Xanh'] as $color) {
            $this->colorValues[$color] = AttributeValue::create([
                'attribute_id' => $this->colorAttr->id,
                'value' => $color,
                'status' => true,
            ]);
        }

        foreach (['S', 'M', 'L'] as $size) {
            $this->sizeValues[$size] = AttributeValue::create([
                'attribute_id' => $this->sizeAttr->id,
                'value' => $size,
                'status' => true,
            ]);
        }
    }

    private function createTestOrder(array $attributes = []): Order
    {
        return Order::create(array_merge([
            'user_id' => $this->admin->id,
            'order_code' => 'MX-ORD-'.uniqid(),
            'shipping_method_id' => $this->shippingMethod->id,
            'shipping_method_code' => $this->shippingMethod->code,
            'shipping_method_name' => $this->shippingMethod->name,
            'subtotal' => 200000,
            'discount_amount' => 0,
            'shipping_fee' => 30000,
            'total_amount' => 230000,
            'currency_code' => 'VND',
            'shipping_name' => 'Nguyen Van A',
            'shipping_phone' => '0987654321',
            'shipping_province_code' => 'VN-HN',
            'shipping_province_name' => 'Ha Noi',
            'shipping_ward_code' => '001',
            'shipping_ward_name' => 'Dich Vong',
            'shipping_address_line' => '123 Cau Giay',
            'shipping_address' => '123 Cau Giay',
            'payment_method' => 'cod',
            'payment_status' => 'paid',
            'status' => 'delivered',
        ], $attributes));
    }

    /**
     * TC-01.01: Sinh đủ tổ hợp và khớp bản xem trước
     */
    public function test_tc_01_01_preview_and_sync_combinations(): void
    {
        // 1. PRD-VARIANT-PREVIEW với 3 màu, 3 size
        $previewResponse = $this->actingAs($this->admin, 'sanctum')
            ->postJson("/api/admin/products/{$this->product->id}/variants/preview", [
                'attributes' => [
                    [
                        'attribute_id' => $this->colorAttr->id,
                        'value_ids' => collect($this->colorValues)->pluck('id')->all(),
                    ],
                    [
                        'attribute_id' => $this->sizeAttr->id,
                        'value_ids' => collect($this->sizeValues)->pluck('id')->all(),
                    ],
                ],
            ]);

        $previewResponse->assertOk();
        $combinations = $previewResponse->json('data.combinations');
        $this->assertCount(9, $combinations);
        // Không ghi DB
        $this->assertSame(0, ProductVariant::where('product_id', $this->product->id)->count());

        // 2. PRD-VARIANT-SYNC với đúng danh sách bản xem trước
        $variantsPayload = array_map(function ($combo) {
            return [
                'attribute_value_ids' => $combo['attribute_value_ids'],
                'sku' => $combo['sku'],
                'price' => 200000,
                'stock' => 10,
                'is_active' => true,
            ];
        }, $combinations);

        $syncResponse = $this->actingAs($this->admin, 'sanctum')
            ->putJson("/api/admin/products/{$this->product->id}/variants", [
                'variants' => $variantsPayload,
            ]);

        $syncResponse->assertStatus(201);
        $this->assertSame(9, ProductVariant::where('product_id', $this->product->id)->count());
        $this->assertSame(9, ProductVariant::where('product_id', $this->product->id)->where('price', 200000)->count());
    }

    /**
     * TC-01.02: Loại tổ hợp không kinh doanh trước khi lưu
     */
    public function test_tc_01_02_filter_out_unwanted_combinations(): void
    {
        $previewResponse = $this->actingAs($this->admin, 'sanctum')
            ->postJson("/api/admin/products/{$this->product->id}/variants/preview", [
                'attribute_value_ids' => array_merge(
                    collect($this->colorValues)->pluck('id')->all(),
                    collect($this->sizeValues)->pluck('id')->all()
                ),
            ]);

        $previewResponse->assertOk();
        $combinations = $previewResponse->json('data.combinations');
        $this->assertCount(9, $combinations);

        // Bỏ 3 tổ hợp màu Xanh
        $xanhId = $this->colorValues['Xanh']->id;
        $filtered = array_values(array_filter($combinations, function ($c) use ($xanhId) {
            return ! in_array($xanhId, $c['attribute_value_ids'], true);
        }));
        $this->assertCount(6, $filtered);

        // Sync 6 tổ hợp
        $variantsPayload = array_map(fn ($c) => [
            'attribute_value_ids' => $c['attribute_value_ids'],
            'price' => 250000,
            'stock' => 5,
        ], $filtered);

        $syncResponse = $this->actingAs($this->admin, 'sanctum')
            ->putJson("/api/admin/products/{$this->product->id}/variants", [
                'variants' => $variantsPayload,
            ]);

        $syncResponse->assertStatus(201);
        $this->assertSame(6, ProductVariant::where('product_id', $this->product->id)->count());

        // Thử sync với attribute_value_id không tồn tại (hoặc màu Đỏ chưa khai báo)
        $invalidSync = $this->actingAs($this->admin, 'sanctum')
            ->putJson("/api/admin/products/{$this->product->id}/variants", [
                'variants' => [
                    [
                        'attribute_value_ids' => [999999, $this->sizeValues['S']->id],
                        'price' => 200000,
                        'stock' => 10,
                    ],
                ],
            ]);

        $invalidSync->assertStatus(422);
        $this->assertSame(6, ProductVariant::where('product_id', $this->product->id)->count());
    }

    /**
     * TC-01.03: Gửi lặp hoặc song song cùng bộ thuộc tính
     */
    public function test_tc_01_03_duplicate_sync_does_not_create_duplicates(): void
    {
        $payload = [
            'variants' => [
                [
                    'attribute_value_ids' => [$this->colorValues['Đen']->id, $this->sizeValues['S']->id],
                    'sku' => 'PTEE-BLK-S',
                    'price' => 200000,
                    'stock' => 15,
                ],
                [
                    'attribute_value_ids' => [$this->colorValues['Trắng']->id, $this->sizeValues['S']->id],
                    'sku' => 'PTEE-WHT-S',
                    'price' => 200000,
                    'stock' => 15,
                ],
            ],
        ];

        // Lần 1
        $res1 = $this->actingAs($this->admin, 'sanctum')
            ->putJson("/api/admin/products/{$this->product->id}/variants", $payload);
        $res1->assertStatus(201);
        $this->assertSame(2, ProductVariant::where('product_id', $this->product->id)->count());

        // Lần 2 với cùng payload
        $res2 = $this->actingAs($this->admin, 'sanctum')
            ->putJson("/api/admin/products/{$this->product->id}/variants", $payload);
        $res2->assertStatus(201);
        $this->assertSame(2, ProductVariant::where('product_id', $this->product->id)->count());
        $this->assertDatabaseHas('product_variants', ['sku' => 'PTEE-BLK-S']);
        $this->assertDatabaseHas('product_variants', ['sku' => 'PTEE-WHT-S']);
    }

    /**
     * TC-01.04: Thêm giá trị thuộc tính mới nhưng giữ biến thể cũ
     */
    public function test_tc_01_04_adding_new_attribute_value_preserves_old_variants(): void
    {
        // Tạo sẵn 2 biến thể cũ với giá/SKU riêng, 1 biến thể inactive
        $vOldActive = ProductVariant::create([
            'product_id' => $this->product->id,
            'sku' => 'CUSTOM-OLD-BLK-S',
            'option_signature' => 'color: Đen | size: S',
            'price' => 350000,
            'is_active' => true,
            'combination_hash' => hash('sha256', "{$this->colorValues['Đen']->id},{$this->sizeValues['S']->id}"),
        ]);
        $vOldActive->attributeValues()->sync([
            $this->colorValues['Đen']->id => ['attribute_id' => $this->colorAttr->id],
            $this->sizeValues['S']->id => ['attribute_id' => $this->sizeAttr->id],
        ]);
        $vOldActive->inventory()->create(['on_hand_quantity' => 42, 'reserved_quantity' => 0, 'min_stock' => 5]);

        $vOldInactive = ProductVariant::create([
            'product_id' => $this->product->id,
            'sku' => 'CUSTOM-OLD-WHT-S',
            'option_signature' => 'color: Trắng | size: S',
            'price' => 450000,
            'is_active' => false,
            'status' => 'inactive',
            'combination_hash' => hash('sha256', "{$this->colorValues['Trắng']->id},{$this->sizeValues['S']->id}"),
        ]);
        $vOldInactive->attributeValues()->sync([
            $this->colorValues['Trắng']->id => ['attribute_id' => $this->colorAttr->id],
            $this->sizeValues['S']->id => ['attribute_id' => $this->sizeAttr->id],
        ]);
        $vOldInactive->inventory()->create(['on_hand_quantity' => 99, 'reserved_quantity' => 0, 'min_stock' => 5]);

        // Thêm size mới XL
        $sizeXL = AttributeValue::create([
            'attribute_id' => $this->sizeAttr->id,
            'value' => 'XL',
            'status' => true,
        ]);

        // Sync gồm 2 biến thể cũ và 1 biến thể mới (Đen - XL)
        $syncPayload = [
            'variants' => [
                [
                    'id' => $vOldActive->id,
                    'attribute_value_ids' => [$this->colorValues['Đen']->id, $this->sizeValues['S']->id],
                    'sku' => 'CUSTOM-OLD-BLK-S',
                    'price' => 350000,
                    'stock' => 42,
                    'is_active' => true,
                ],
                [
                    'id' => $vOldInactive->id,
                    'attribute_value_ids' => [$this->colorValues['Trắng']->id, $this->sizeValues['S']->id],
                    'sku' => 'CUSTOM-OLD-WHT-S',
                    'price' => 450000,
                    'stock' => 99,
                    'is_active' => false,
                ],
                [
                    'attribute_value_ids' => [$this->colorValues['Đen']->id, $sizeXL->id],
                    'sku' => 'NEW-BLK-XL',
                    'price' => 200000,
                    'stock' => 10,
                    'is_active' => true,
                ],
            ],
        ];

        $syncRes = $this->actingAs($this->admin, 'sanctum')
            ->putJson("/api/admin/products/{$this->product->id}/variants", $syncPayload);

        $syncRes->assertStatus(201);

        // Biến thể cũ giữ nguyên ID, SKU, giá, tồn, và trạng thái inactive
        $vOldActive->refresh();
        $this->assertSame('CUSTOM-OLD-BLK-S', $vOldActive->sku);
        $this->assertEquals(350000, $vOldActive->price);
        $this->assertTrue((bool) $vOldActive->is_active);

        $vOldInactive->refresh();
        $this->assertSame('CUSTOM-OLD-WHT-S', $vOldInactive->sku);
        $this->assertEquals(450000, $vOldInactive->price);
        $this->assertFalse((bool) $vOldInactive->is_active);

        // Biến thể mới được thêm
        $this->assertSame(3, ProductVariant::where('product_id', $this->product->id)->count());
        $this->assertDatabaseHas('product_variants', ['sku' => 'NEW-BLK-XL']);
    }

    /**
     * TC-01.05: Từ chối SKU trùng và chuẩn hóa SKU
     */
    public function test_tc_01_05_reject_duplicate_sku_and_normalize(): void
    {
        // Sản phẩm khác đã có SKU 'SHIRT-01'
        $otherProduct = Product::create([
            'category_id' => $this->category->id,
            'brand_id' => $this->brand->id,
            'product_type' => 'phone',
            'name' => 'Other Shirt',
            'slug' => 'other-shirt',
            'status' => 'active',
        ]);
        ProductVariant::create([
            'product_id' => $otherProduct->id,
            'sku' => 'SHIRT-01',
            'price' => 300000,
            'status' => 'active',
        ]);

        // Biến thể V-A của sản phẩm này có SKU 'TEE-BLK-M'
        ProductVariant::create([
            'product_id' => $this->product->id,
            'sku' => 'TEE-BLK-M',
            'price' => 200000,
            'status' => 'active',
        ]);

        // 1. Tạo biến thể với SKU TEE-BLK-M đã tồn tại
        $resDup = $this->actingAs($this->admin, 'sanctum')
            ->postJson('/api/product-variants', [
                'product_id' => $this->product->id,
                'sku' => 'TEE-BLK-M',
                'price' => 200000,
            ]);
        $resDup->assertStatus(422);
        $resDup->assertJsonValidationErrors(['sku']);

        // 2. Thử với tee-blk-m (thường, khoảng trắng)
        $resCase = $this->actingAs($this->admin, 'sanctum')
            ->postJson('/api/product-variants', [
                'product_id' => $this->product->id,
                'sku' => '  tee-blk-m  ',
                'price' => 200000,
            ]);
        $resCase->assertStatus(422);
        $resCase->assertJsonValidationErrors(['sku']);

        // Trùng với sản phẩm khác 'SHIRT-01'
        $resOther = $this->actingAs($this->admin, 'sanctum')
            ->postJson('/api/product-variants', [
                'product_id' => $this->product->id,
                'sku' => 'shirt-01',
                'price' => 200000,
            ]);
        $resOther->assertStatus(422);
        $resOther->assertJsonValidationErrors(['sku']);

        // 3. SKU rỗng, > 100 ký tự, chứa ký tự đặc biệt
        $resEmpty = $this->actingAs($this->admin, 'sanctum')
            ->postJson('/api/product-variants', [
                'product_id' => $this->product->id,
                'sku' => '   ',
                'price' => 200000,
            ]);
        $resEmpty->assertStatus(422);

        $resLong = $this->actingAs($this->admin, 'sanctum')
            ->postJson('/api/product-variants', [
                'product_id' => $this->product->id,
                'sku' => str_repeat('A', 150),
                'price' => 200000,
            ]);
        $resLong->assertStatus(422);

        $resInvalidChar = $this->actingAs($this->admin, 'sanctum')
            ->postJson('/api/product-variants', [
                'product_id' => $this->product->id,
                'sku' => 'SKU<>\'\"',
                'price' => 200000,
            ]);
        $resInvalidChar->assertStatus(422);
    }

    /**
     * TC-01.06: Ngừng bán biến thể đã có đơn và thêm lại tổ hợp
     */
    public function test_tc_01_06_deactivate_variant_with_order_and_reactivate(): void
    {
        $variant = ProductVariant::create([
            'product_id' => $this->product->id,
            'sku' => 'TEE-BLK-M-ORD',
            'price' => 200000,
            'is_active' => true,
            'combination_hash' => hash('sha256', "{$this->colorValues['Đen']->id},{$this->sizeValues['M']->id}"),
        ]);
        $variant->attributeValues()->sync([
            $this->colorValues['Đen']->id => ['attribute_id' => $this->colorAttr->id],
            $this->sizeValues['M']->id => ['attribute_id' => $this->sizeAttr->id],
        ]);
        $variant->inventory()->create(['on_hand_quantity' => 10, 'reserved_quantity' => 0, 'min_stock' => 0]);

        // Tạo đơn cũ có chứa biến thể này
        $order = $this->createTestOrder(['order_code' => 'ORD-TEST-01']);
        OrderItem::create([
            'order_id' => $order->id,
            'product_id' => $this->product->id,
            'product_variant_id' => $variant->id,
            'product_name' => 'P-TEE',
            'variant_name' => 'Đen • M',
            'sku' => 'TEE-BLK-M-ORD',
            'quantity' => 1,
            'price' => 200000,
        ]);

        // 1. Ngừng bán biến thể
        $deactivateRes = $this->actingAs($this->admin, 'sanctum')
            ->patchJson("/api/admin/variants/{$variant->id}/deactivate");
        $deactivateRes->assertOk();

        $variant->refresh();
        $this->assertFalse((bool) $variant->is_active);

        // 2. Đơn cũ vẫn giữ snapshot
        $this->assertDatabaseHas('order_items', [
            'order_id' => $order->id,
            'product_variant_id' => $variant->id,
            'sku' => 'TEE-BLK-M-ORD',
            'price' => 200000,
        ]);

        // 3. CART-ADD biến thể ngừng bán trả về 422
        $cartAddRes = $this->actingAs($this->admin, 'sanctum')
            ->postJson('/api/cart/items', [
                'variant_id' => $variant->id,
                'quantity' => 1,
            ]);
        $cartAddRes->assertStatus(422);

        // 4. Thêm lại tổ hợp Đen-M qua sync: kích hoạt lại đúng bản ghi cũ
        $reactivateSync = $this->actingAs($this->admin, 'sanctum')
            ->putJson("/api/admin/products/{$this->product->id}/variants", [
                'variants' => [
                    [
                        'attribute_value_ids' => [$this->colorValues['Đen']->id, $this->sizeValues['M']->id],
                        'price' => 220000,
                        'stock' => 15,
                        'is_active' => true,
                    ],
                ],
            ]);

        $reactivateSync->assertStatus(201);
        $variant->refresh();
        $this->assertTrue((bool) $variant->is_active);
        $this->assertEquals(220000, $variant->price);
        // Không tạo bản ghi trùng
        $this->assertSame(1, ProductVariant::where('product_id', $this->product->id)->count());
    }

    /**
     * TC-01.07: Dữ liệu thiếu và giá trị biên khi tạo biến thể
     */
    public function test_tc_01_07_validation_boundary_conditions(): void
    {
        // 1. Giá không hợp lệ (0, -1, 'abc')
        $resZeroPrice = $this->actingAs($this->admin, 'sanctum')
            ->putJson("/api/admin/products/{$this->product->id}/variants", [
                'variants' => [
                    [
                        'attribute_value_ids' => [$this->colorValues['Đen']->id, $this->sizeValues['S']->id],
                        'price' => 0,
                    ],
                ],
            ]);
        $resZeroPrice->assertStatus(422);

        $resNegPrice = $this->actingAs($this->admin, 'sanctum')
            ->putJson("/api/admin/products/{$this->product->id}/variants", [
                'variants' => [
                    [
                        'attribute_value_ids' => [$this->colorValues['Đen']->id, $this->sizeValues['S']->id],
                        'price' => -50000,
                    ],
                ],
            ]);
        $resNegPrice->assertStatus(422);

        // Tồn âm
        $resNegStock = $this->actingAs($this->admin, 'sanctum')
            ->putJson("/api/admin/products/{$this->product->id}/variants", [
                'variants' => [
                    [
                        'attribute_value_ids' => [$this->colorValues['Đen']->id, $this->sizeValues['S']->id],
                        'price' => 100000,
                        'stock' => -5,
                    ],
                ],
            ]);
        $resNegStock->assertStatus(422);

        // Sinh quá 100 tổ hợp (> 100 bị 422)
        $manyAttrs = [];
        for ($i = 0; $i < 101; $i++) {
            $manyAttrs[] = [
                'attribute_value_ids' => [$this->colorValues['Đen']->id, $this->sizeValues['S']->id],
                'price' => 100000,
                'stock' => 1,
            ];
        }
        $resOver100 = $this->actingAs($this->admin, 'sanctum')
            ->putJson("/api/admin/products/{$this->product->id}/variants", [
                'variants' => $manyAttrs,
            ]);
        $resOver100->assertStatus(422);
    }

    /**
     * TC-01.08: Lưu đồng bộ là "tất cả hoặc không gì" (All-or-nothing rollback)
     */
    public function test_tc_01_08_all_or_nothing_transaction(): void
    {
        // Có 1 SKU đã tồn tại ở sản phẩm khác
        $otherProduct = Product::create([
            'category_id' => $this->category->id,
            'brand_id' => $this->brand->id,
            'product_type' => 'phone',
            'name' => 'Existing P',
            'slug' => 'existing-p',
            'status' => 'active',
        ]);
        ProductVariant::create([
            'product_id' => $otherProduct->id,
            'sku' => 'CONFLICT-SKU',
            'price' => 100000,
            'status' => 'active',
        ]);

        $payload = [
            'variants' => [
                [
                    'attribute_value_ids' => [$this->colorValues['Đen']->id, $this->sizeValues['S']->id],
                    'sku' => 'VALID-SKU-1',
                    'price' => 150000,
                    'stock' => 5,
                ],
                [
                    'attribute_value_ids' => [$this->colorValues['Trắng']->id, $this->sizeValues['S']->id],
                    'sku' => 'CONFLICT-SKU', // Lỗi trùng SKU!
                    'price' => 150000,
                    'stock' => 5,
                ],
            ],
        ];

        $res = $this->actingAs($this->admin, 'sanctum')
            ->putJson("/api/admin/products/{$this->product->id}/variants", $payload);

        $res->assertStatus(422);

        // Rollback toàn bộ: không có biến thể nào được tạo cho product này
        $this->assertSame(0, ProductVariant::where('product_id', $this->product->id)->count());
        $this->assertDatabaseMissing('product_variants', ['sku' => 'VALID-SKU-1']);
    }

    /**
     * TC-01.09: Đổi tên hoặc xóa giá trị thuộc tính đã gắn với biến thể
     */
    public function test_tc_01_09_rename_and_delete_attribute_value(): void
    {
        $doVal = AttributeValue::create([
            'attribute_id' => $this->colorAttr->id,
            'value' => 'Đỏ',
            'status' => true,
        ]);

        $vRed = ProductVariant::create([
            'product_id' => $this->product->id,
            'sku' => 'TEE-RED-M',
            'price' => 200000,
            'is_active' => true,
            'combination_hash' => hash('sha256', "{$doVal->id},{$this->sizeValues['M']->id}"),
        ]);
        $vRed->attributeValues()->sync([
            $doVal->id => ['attribute_id' => $this->colorAttr->id],
            $this->sizeValues['M']->id => ['attribute_id' => $this->sizeAttr->id],
        ]);

        // Đơn hàng cũ có Đỏ
        $order = $this->createTestOrder(['order_code' => 'ORD-RED-01']);
        OrderItem::create([
            'order_id' => $order->id,
            'product_id' => $this->product->id,
            'product_variant_id' => $vRed->id,
            'product_name' => 'P-TEE',
            'variant_name' => 'Đỏ • M',
            'sku' => 'TEE-RED-M',
            'quantity' => 1,
            'price' => 200000,
        ]);

        // 1. ADM-ATTR-UPDATE đổi tên giá trị Đỏ thành Đỏ đô
        $renameRes = $this->actingAs($this->admin, 'sanctum')
            ->putJson("/api/admin/attribute-values/{$doVal->id}", [
                'value' => 'Đỏ đô',
            ]);
        $renameRes->assertOk();
        $this->assertDatabaseHas('attribute_values', ['id' => $doVal->id, 'value' => 'Đỏ đô']);
        // Không tạo biến thể mới
        $this->assertSame(1, ProductVariant::where('product_id', $this->product->id)->count());

        // Đơn cũ vẫn giữ snapshot 'Đỏ • M'
        $this->assertDatabaseHas('order_items', [
            'order_id' => $order->id,
            'variant_name' => 'Đỏ • M',
        ]);

        // 2. ADM-ATTR-DELETE khi biến thể còn active -> 409 ATTRIBUTE_VALUE_IN_USE
        $delConflictRes = $this->actingAs($this->admin, 'sanctum')
            ->deleteJson("/api/admin/attribute-values/{$doVal->id}");
        $delConflictRes->assertStatus(409);
        $this->assertSame('ATTRIBUTE_VALUE_IN_USE', $delConflictRes->json('code'));

        // 3. Ngừng bán biến thể Đỏ (PRD-VARIANT-OFF)
        $this->actingAs($this->admin, 'sanctum')
            ->patchJson("/api/admin/variants/{$vRed->id}/deactivate");

        // Xóa lại giá trị Đỏ đô: sau khi ngừng bán hết biến thể, giá trị được ẩn/deactivate
        $delSuccessRes = $this->actingAs($this->admin, 'sanctum')
            ->deleteJson("/api/admin/attribute-values/{$doVal->id}");
        $delSuccessRes->assertOk();

        // Biến thể và đơn cũ không bị xóa cứng
        $this->assertDatabaseHas('product_variants', ['id' => $vRed->id]);
        $this->assertDatabaseHas('order_items', ['order_id' => $order->id]);
    }
}
