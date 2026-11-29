<?php

namespace Tests\Feature\Addresses;

use App\Models\Order;
use App\Models\ShippingMethod;
use App\Models\User;
use App\Models\UserAddress;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Http;
use Tests\TestCase;

class AddressMapLocationTest extends TestCase
{
    use RefreshDatabase;

    private function validAddressPayload(array $overrides = []): array
    {
        return array_merge([
            'label' => 'Nhà riêng',
            'full_name' => 'Nguyễn Văn A',
            'phone' => '0987654321',
            'city' => 'Hà Nội',
            'district' => 'Cầu Giấy',
            'ward' => 'Dịch Vọng Hậu',
            'address_line' => 'Số 10 Phạm Hùng',
            'latitude' => 21.028511,
            'longitude' => 105.782302,
        ], $overrides);
    }

    /**
     * TC-02.01: Tìm kiếm địa điểm, chọn kết quả và lưu địa chỉ hợp lệ.
     */
    public function test_tc_02_01_geo_search_and_create_address(): void
    {
        Http::fake([
            'https://nominatim.openstreetmap.org/search*' => Http::response([
                [
                    'display_name' => 'Dịch Vọng Hậu, Cầu Giấy, Hà Nội, Việt Nam',
                    'lat' => '21.0333',
                    'lon' => '105.7890',
                    'address' => [
                        'city' => 'Hà Nội',
                        'district' => 'Cầu Giấy',
                        'suburb' => 'Dịch Vọng Hậu',
                    ],
                ],
            ], 200),
        ]);

        $user = User::factory()->create();
        $token = $user->createToken('test')->plainTextToken;

        // 1. GEO-SEARCH
        $searchRes = $this->withToken($token)->getJson('/api/geo/search?q=Dich+Vong+Hau');
        $searchRes->assertOk()
            ->assertJsonPath('status', true)
            ->assertJsonPath('data.0.lat', 21.0333)
            ->assertJsonPath('data.0.lng', 105.7890);

        // Đảm bảo không lộ API key hay URL bí mật của nhà cung cấp
        $searchRes->assertJsonMissing(['api_key', 'apikey', 'secret']);

        // 2. ADDR-CREATE với dữ liệu đã lấy
        $createRes = $this->withToken($token)->postJson('/api/addresses', [
            'name' => 'Nguyễn Văn A',
            'phone' => '0987654321',
            'city' => 'Hà Nội',
            'district' => 'Cầu Giấy',
            'ward' => 'Dịch Vọng Hậu',
            'detail' => 'Số 10 Phạm Hùng',
            'lat' => 21.0333,
            'lng' => 105.7890,
        ]);
        $createRes->assertCreated();

        // 3. Đọc lại bằng ADDR-LIST
        $listRes = $this->withToken($token)->getJson('/api/addresses');
        $listRes->assertOk()
            ->assertJsonPath('data.0.city', 'Hà Nội')
            ->assertJsonPath('data.0.district', 'Cầu Giấy')
            ->assertJsonPath('data.0.ward', 'Dịch Vọng Hậu')
            ->assertJsonPath('data.0.latitude', 21.0333)
            ->assertJsonPath('data.0.longitude', 105.789);
    }

    /**
     * TC-02.02: Kéo ghim sang phường/xã khác và cập nhật địa chỉ.
     */
    public function test_tc_02_02_geo_reverse_and_update_address(): void
    {
        Http::fake([
            'https://nominatim.openstreetmap.org/reverse*' => Http::response([
                'display_name' => 'Điện Biên, Ba Đình, Hà Nội, Việt Nam',
                'address' => [
                    'city' => 'Hà Nội',
                    'district' => 'Ba Đình',
                    'suburb' => 'Điện Biên',
                ],
            ], 200),
        ]);

        $user = User::factory()->create();
        $token = $user->createToken('test')->plainTextToken;

        $addr = UserAddress::factory()->for($user)->create([
            'city' => 'Hà Nội',
            'district' => 'Cầu Giấy',
            'ward' => 'Dịch Vọng',
            'latitude' => 21.0285,
            'longitude' => 105.7823,
        ]);

        // 1. GEO-REVERSE cho vị trí B (Ba Đình)
        $revRes = $this->withToken($token)->getJson('/api/geo/reverse?lat=21.0325&lng=105.8361');
        $revRes->assertOk()
            ->assertJsonPath('data.district', 'Ba Đình')
            ->assertJsonPath('data.ward', 'Điện Biên');

        // 2. ADDR-UPDATE với kết quả mới
        $updateRes = $this->withToken($token)->patchJson("/api/addresses/{$addr->id}", [
            'city' => 'Hà Nội',
            'district' => 'Ba Đình',
            'ward' => 'Điện Biên',
            'address_line' => '28 Điện Biên Phủ',
            'lat' => 21.0325,
            'lng' => 105.8361,
        ]);
        $updateRes->assertOk()
            ->assertJsonPath('data.address.district', 'Ba Đình')
            ->assertJsonPath('data.address.ward', 'Điện Biên')
            ->assertJsonPath('data.address.latitude', 21.0325)
            ->assertJsonPath('data.address.longitude', 105.8361);

        $this->assertDatabaseHas('user_addresses', [
            'id' => $addr->id,
            'district' => 'Ba Đình',
            'ward' => 'Điện Biên',
        ]);
        $this->assertDatabaseMissing('user_addresses', [
            'id' => $addr->id,
            'ward' => 'Dịch Vọng',
        ]);
    }

    /**
     * TC-02.04: Dịch vụ bản đồ lỗi (502, 503, 504) và cho phép lưu thủ công.
     */
    public function test_tc_02_04_map_service_error_handling_and_manual_entry(): void
    {
        $user = User::factory()->create();
        $token = $user->createToken('test')->plainTextToken;

        // 1. Mô phỏng 502/503/504
        $this->withToken($token)->getJson('/api/geo/search?q=CauGiay&mock_error=502')
            ->assertStatus(502)
            ->assertJsonPath('code', 'GEO_SERVICE_UNAVAILABLE')
            ->assertJsonMissing(['nominatim', 'openstreetmap', 'curl']);

        $this->withToken($token)->getJson('/api/geo/reverse?lat=21.0285&lng=105.7823&mock_error=504')
            ->assertStatus(504)
            ->assertJsonPath('code', 'GEO_SERVICE_UNAVAILABLE')
            ->assertJsonMissing(['nominatim', 'openstreetmap', 'curl']);

        // 2. Người dùng nhập tay toàn bộ trường hợp lệ và lưu thành công
        $createRes = $this->withToken($token)->postJson('/api/addresses', $this->validAddressPayload([
            'address_line' => 'Nhập thủ công khi bản đồ offline',
        ]));

        $createRes->assertCreated()
            ->assertJsonPath('data.address.address_line', 'Nhập thủ công khi bản đồ offline');
    }

    /**
     * TC-02.05 (P0): Địa chỉ trên đơn cũ là SNAPSHOT, không đổi khi sửa hoặc xóa địa chỉ hồ sơ.
     */
    public function test_tc_02_05_snapshot_integrity_when_address_updated_or_deleted(): void
    {
        $user = User::factory()->create();
        $token = $user->createToken('test')->plainTextToken;

        $shippingMethod = ShippingMethod::create([
            'code' => 'standard',
            'name' => 'Tiêu chuẩn',
            'cost' => 30000,
            'is_active' => true,
        ]);

        $addrA = UserAddress::factory()->for($user)->create([
            'full_name' => 'Địa chỉ Cũ A',
            'phone' => '0911222333',
            'city' => 'Hà Nội',
            'district' => 'Cầu Giấy',
            'ward' => 'Dịch Vọng',
            'address_line' => '10 Cầu Giấy',
            'latitude' => 21.0285,
            'longitude' => 105.7823,
            'is_default' => true,
        ]);

        // Tạo đơn hàng Đ1 giao đến địa chỉ A (snapshot được ghi trực tiếp vào bảng orders)
        $order = Order::create([
            'order_code' => 'ORD-SNAP-01',
            'user_id' => $user->id,
            'shipping_method_id' => $shippingMethod->id,
            'shipping_method_code' => $shippingMethod->code,
            'shipping_method_name' => $shippingMethod->name,
            'subtotal' => 500000,
            'discount_amount' => 0,
            'shipping_fee' => 30000,
            'total_amount' => 530000,
            'currency_code' => 'VND',
            'shipping_name' => $addrA->full_name,
            'shipping_phone' => $addrA->phone,
            'shipping_province_code' => 'HN',
            'shipping_province_name' => $addrA->city,
            'shipping_ward_code' => 'CG-DV',
            'shipping_ward_name' => $addrA->ward,
            'shipping_address_line' => $addrA->address_line,
            'shipping_latitude' => $addrA->latitude,
            'shipping_longitude' => $addrA->longitude,
            'payment_method' => 'cod',
            'payment_status' => 'pending',
            'status' => 'pending',
        ]);

        // 1. ADDR-UPDATE sửa A thành B
        $this->withToken($token)->patchJson("/api/addresses/{$addrA->id}", [
            'full_name' => 'Địa chỉ Mới B',
            'address_line' => '99 Hoàng Quốc Việt',
            'latitude' => 21.0450,
            'longitude' => 105.7950,
        ])->assertOk();

        // 2. ADDR-DELETE xóa địa chỉ A
        $this->withToken($token)->deleteJson("/api/addresses/{$addrA->id}")
            ->assertOk();

        // Địa chỉ trong bảng user_addresses đã bị xóa
        $this->assertDatabaseMissing('user_addresses', ['id' => $addrA->id]);

        // 3. Đơn Đ1 vẫn giữ nguyên 100% snapshot ban đầu của A
        $order->refresh();
        $this->assertSame('Địa chỉ Cũ A', $order->shipping_name);
        $this->assertSame('10 Cầu Giấy', $order->shipping_address_line);
        $this->assertSame('Dịch Vọng', $order->shipping_ward_name);
        $this->assertEqualsWithDelta(21.0285, (float) $order->shipping_latitude, 0.0001);
        $this->assertEqualsWithDelta(105.7823, (float) $order->shipping_longitude, 0.0001);
    }

    /**
     * TC-02.07: Tọa độ ngoài lãnh thổ Việt Nam và phân cấp hành chính sai bị từ chối 422.
     */
    public function test_tc_02_07_invalid_coordinates_and_administrative_hierarchy(): void
    {
        $user = User::factory()->create();
        $token = $user->createToken('test')->plainTextToken;

        // 1. Tọa độ ngoài biên giới Việt Nam (Tokyo: 35.6895, 139.6917)
        $resForeign = $this->withToken($token)->postJson('/api/addresses', $this->validAddressPayload([
            'latitude' => 35.6895,
            'longitude' => 139.6917,
        ]));
        $resForeign->assertUnprocessable()
            ->assertJsonValidationErrors(['latitude', 'longitude']);

        // 2. lat=91, lng=181
        $resOverflow = $this->withToken($token)->postJson('/api/addresses', $this->validAddressPayload([
            'latitude' => 91,
            'longitude' => 181,
        ]));
        $resOverflow->assertUnprocessable()
            ->assertJsonValidationErrors(['latitude', 'longitude']);

        // 3. District không thuộc City (Quận 1 thuộc TP.HCM nhưng chọn Hà Nội)
        $resWrongDistrict = $this->withToken($token)->postJson('/api/addresses', $this->validAddressPayload([
            'city' => 'Hà Nội',
            'district' => 'Quận 1',
            'ward' => 'Bến Nghé',
        ]));
        $resWrongDistrict->assertUnprocessable()
            ->assertJsonValidationErrors(['district']);

        // 4. Ward không thuộc District (Bến Nghé thuộc Quận 1 nhưng chọn Cầu Giấy)
        $resWrongWard = $this->withToken($token)->postJson('/api/addresses', $this->validAddressPayload([
            'city' => 'Hà Nội',
            'district' => 'Cầu Giấy',
            'ward' => 'Bến Nghé',
        ]));
        $resWrongWard->assertUnprocessable()
            ->assertJsonValidationErrors(['ward']);

        // 5. City nước ngoài không thuộc Việt Nam
        $resForeignCity = $this->withToken($token)->postJson('/api/addresses', $this->validAddressPayload([
            'city' => 'Tokyo',
            'district' => 'Shinjuku',
            'ward' => 'Kabukicho',
        ]));
        $resForeignCity->assertUnprocessable()
            ->assertJsonValidationErrors(['city']);
    }

    /**
     * TC-02.08 (P0): IDOR protection, tối đa 10 địa chỉ (D-09) và duy nhất 1 địa chỉ mặc định.
     */
    public function test_tc_02_08_idor_single_default_and_max_ten_limit(): void
    {
        $u1 = User::factory()->create();
        $u2 = User::factory()->create();

        $token1 = $u1->createToken('u1')->plainTextToken;

        $u2Addr = UserAddress::factory()->for($u2)->create([
            'full_name' => 'Địa chỉ của U2',
            'is_default' => true,
        ]);

        // 1. U1 cố gắng sửa, xóa, đặt mặc định địa chỉ của U2 -> 404 (IDOR bảo vệ tuyệt đối)
        $this->withToken($token1)->patchJson("/api/addresses/{$u2Addr->id}", [
            'full_name' => 'Hacked by U1',
        ])->assertNotFound();

        $this->withToken($token1)->deleteJson("/api/addresses/{$u2Addr->id}")
            ->assertNotFound();

        $this->withToken($token1)->patchJson("/api/addresses/{$u2Addr->id}/default")
            ->assertNotFound();

        // Dữ liệu U2 trong DB không đổi
        $this->assertDatabaseHas('user_addresses', [
            'id' => $u2Addr->id,
            'full_name' => 'Địa chỉ của U2',
            'user_id' => $u2->id,
        ]);

        // 2. Kiểm tra đúng 1 địa chỉ mặc định cho U1
        $u1Addr1 = UserAddress::factory()->for($u1)->create(['is_default' => true]);
        $u1Addr2 = UserAddress::factory()->for($u1)->create(['is_default' => false]);

        $this->withToken($token1)->patchJson("/api/addresses/{$u1Addr2->id}/default")
            ->assertOk();

        $this->assertSame(1, $u1->addresses()->where('is_default', true)->count());
        $this->assertTrue($u1Addr2->fresh()->is_default);
        $this->assertFalse($u1Addr1->fresh()->is_default);

        // 3. Giới hạn tối đa 10 địa chỉ mỗi user (D-09)
        // Hiện U1 đang có 2 địa chỉ, tạo thêm 8 địa chỉ nữa để đạt 10
        for ($i = 3; $i <= 10; $i++) {
            UserAddress::factory()->for($u1)->create();
        }
        $this->assertSame(10, $u1->addresses()->count());

        // Cố gắng tạo địa chỉ thứ 11 -> 422
        $resEleventh = $this->withToken($token1)->postJson('/api/addresses', $this->validAddressPayload());
        $resEleventh->assertUnprocessable()
            ->assertJsonValidationErrors(['address']);

        $this->assertSame(10, $u1->addresses()->count());
    }

    /**
     * TC-02.09: Từ chối địa chỉ thiếu trường bắt buộc, quá dài, ký tự lạ hoặc điều khiển.
     */
    public function test_tc_02_09_mandatory_fields_boundary_and_sanitization(): void
    {
        $user = User::factory()->create();
        $token = $user->createToken('test')->plainTextToken;

        // 1. Thiếu lần lượt từng trường bắt buộc
        $requiredFields = ['full_name', 'phone', 'city', 'district', 'ward', 'address_line', 'latitude', 'longitude'];
        foreach ($requiredFields as $field) {
            $payload = $this->validAddressPayload();
            unset($payload[$field]);
            $res = $this->withToken($token)->postJson('/api/addresses', $payload);
            $res->assertUnprocessable()->assertJsonValidationErrors([$field]);
        }

        // 2. Ký tự điều khiển trong họ tên và địa chỉ chi tiết
        $resControlName = $this->withToken($token)->postJson('/api/addresses', $this->validAddressPayload([
            'full_name' => "Nguyen Van A\x00\x08",
        ]));
        $resControlName->assertUnprocessable()->assertJsonValidationErrors(['full_name']);

        $resControlAddr = $this->withToken($token)->postJson('/api/addresses', $this->validAddressPayload([
            'address_line' => "123 Street\x07\x0B",
        ]));
        $resControlAddr->assertUnprocessable()->assertJsonValidationErrors(['address_line']);

        // 3. Quá độ dài (detail > 255 ký tự, tên > 150 ký tự)
        $resOverDetail = $this->withToken($token)->postJson('/api/addresses', $this->validAddressPayload([
            'address_line' => str_repeat('A', 300),
        ]));
        $resOverDetail->assertUnprocessable()->assertJsonValidationErrors(['address_line']);

        $resOverName = $this->withToken($token)->postJson('/api/addresses', $this->validAddressPayload([
            'full_name' => str_repeat('A', 160),
        ]));
        $resOverName->assertUnprocessable()->assertJsonValidationErrors(['full_name']);

        // 4. Chuỗi <script> được lưu an toàn như văn bản thuần
        $resXss = $this->withToken($token)->postJson('/api/addresses', $this->validAddressPayload([
            'full_name' => "<script>alert('xss')</script>",
            'address_line' => '<b>123 Street</b>',
        ]));
        $resXss->assertCreated()
            ->assertJsonPath('data.address.full_name', "<script>alert('xss')</script>")
            ->assertJsonPath('data.address.address_line', '<b>123 Street</b>');
    }
}
