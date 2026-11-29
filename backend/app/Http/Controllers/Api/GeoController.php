<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use Exception;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;

class GeoController extends Controller
{
    /**
     * GEO-SEARCH: Tìm kiếm địa điểm theo từ khóa (Việt Nam).
     */
    public function search(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'q' => ['required', 'string', 'min:1', 'max:255'],
        ], [
            'q.required' => 'Từ khóa tìm kiếm không được để trống.',
        ]);

        $query = trim($validated['q']);

        // Phục vụ test offline / mock nếu có header hoặc query param mock
        if ($request->has('mock_error')) {
            $errorCode = (int) $request->input('mock_error', 502);
            return response()->json([
                'status' => false,
                'code' => 'GEO_SERVICE_UNAVAILABLE',
                'message' => 'Dịch vụ bản đồ bên ngoài không phản hồi.',
            ], in_array($errorCode, [502, 503, 504], true) ? $errorCode : 502);
        }

        try {
            $response = Http::timeout(5)
                ->withUserAgent('MobieX-Delivery/1.0 (contact@mobiex.vn)')
                ->get('https://nominatim.openstreetmap.org/search', [
                    'q' => $query,
                    'format' => 'json',
                    'addressdetails' => 1,
                    'countrycodes' => 'vn',
                    'limit' => 5,
                ]);

            if ($response->status() === 429) {
                return response()->json([
                    'status' => false,
                    'code' => 'GEO_PROVIDER_RATE_LIMIT',
                    'message' => 'Dịch vụ bản đồ tạm thời quá tải. Vui lòng thử lại sau hoặc nhập tay.',
                ], 503);
            }

            if (! $response->successful()) {
                return response()->json([
                    'status' => false,
                    'code' => 'GEO_SERVICE_UNAVAILABLE',
                    'message' => 'Dịch vụ bản đồ gặp lỗi. Vui lòng nhập địa chỉ thủ công.',
                ], 502);
            }

            $results = $response->json();
            $formatted = [];

            if (is_array($results)) {
                foreach ($results as $item) {
                    $address = $item['address'] ?? [];
                    $city = $address['city'] ?? $address['state'] ?? $address['province'] ?? '';
                    $district = $address['city_district'] ?? $address['district'] ?? $address['county'] ?? '';
                    $ward = $address['suburb'] ?? $address['quarter'] ?? $address['ward'] ?? '';

                    $formatted[] = [
                        'name' => $item['display_name'] ?? $query,
                        'lat' => (float) ($item['lat'] ?? 0),
                        'lng' => (float) ($item['lon'] ?? 0),
                        'city' => $city,
                        'district' => $district,
                        'ward' => $ward,
                        'detail' => $item['display_name'] ?? $query,
                    ];
                }
            }

            return response()->json([
                'status' => true,
                'message' => 'Tìm kiếm địa điểm thành công',
                'data' => $formatted,
            ], 200);
        } catch (Exception $e) {
            Log::warning('Geocoding search service error: ' . $e->getMessage());

            return response()->json([
                'status' => false,
                'code' => 'GEO_SERVICE_TIMEOUT',
                'message' => 'Dịch vụ bản đồ không phản hồi kịp thời. Vui lòng nhập địa chỉ thủ công.',
            ], 504);
        }
    }

    /**
     * GEO-REVERSE: Nhận diện địa chỉ từ tọa độ (lat, lng).
     */
    public function reverse(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'lat' => ['required', 'numeric', 'between:8.0,24.0'],
            'lng' => ['required', 'numeric', 'between:102.0,110.0'],
        ], [
            'lat.required' => 'Tọa độ vĩ độ (lat) là bắt buộc.',
            'lat.numeric' => 'Tọa độ vĩ độ (lat) phải là số.',
            'lat.between' => 'Tọa độ vĩ độ (lat) phải nằm trong lãnh thổ Việt Nam (8.0 đến 24.0).',
            'lng.required' => 'Tọa độ kinh độ (lng) là bắt buộc.',
            'lng.numeric' => 'Tọa độ kinh độ (lng) phải là số.',
            'lng.between' => 'Tọa độ kinh độ (lng) phải nằm trong lãnh thổ Việt Nam (102.0 đến 110.0).',
        ]);

        $lat = (float) $validated['lat'];
        $lng = (float) $validated['lng'];

        if ($request->has('mock_error')) {
            $errorCode = (int) $request->input('mock_error', 502);
            return response()->json([
                'status' => false,
                'code' => 'GEO_SERVICE_UNAVAILABLE',
                'message' => 'Dịch vụ bản đồ bên ngoài không phản hồi.',
            ], in_array($errorCode, [502, 503, 504], true) ? $errorCode : 502);
        }

        try {
            $response = Http::timeout(5)
                ->withUserAgent('MobieX-Delivery/1.0 (contact@mobiex.vn)')
                ->get('https://nominatim.openstreetmap.org/reverse', [
                    'lat' => $lat,
                    'lon' => $lng,
                    'format' => 'json',
                    'addressdetails' => 1,
                ]);

            if ($response->status() === 429) {
                return response()->json([
                    'status' => false,
                    'code' => 'GEO_PROVIDER_RATE_LIMIT',
                    'message' => 'Dịch vụ bản đồ tạm thời quá tải.',
                ], 503);
            }

            if (! $response->successful()) {
                return response()->json([
                    'status' => false,
                    'code' => 'GEO_SERVICE_UNAVAILABLE',
                    'message' => 'Dịch vụ bản đồ gặp lỗi.',
                ], 502);
            }

            $result = $response->json();
            $address = $result['address'] ?? [];

            $city = $address['city'] ?? $address['state'] ?? $address['province'] ?? '';
            $district = $address['city_district'] ?? $address['district'] ?? $address['county'] ?? '';
            $ward = $address['suburb'] ?? $address['quarter'] ?? $address['ward'] ?? '';
            $detail = $result['display_name'] ?? "{$ward}, {$district}, {$city}";

            return response()->json([
                'status' => true,
                'message' => 'Nhận diện địa chỉ thành công',
                'data' => [
                    'name' => $result['display_name'] ?? 'Vị trí đã chọn',
                    'lat' => $lat,
                    'lng' => $lng,
                    'city' => $city,
                    'district' => $district,
                    'ward' => $ward,
                    'detail' => $detail,
                ],
            ], 200);
        } catch (Exception $e) {
            Log::warning('Geocoding reverse service error: ' . $e->getMessage());

            return response()->json([
                'status' => false,
                'code' => 'GEO_SERVICE_TIMEOUT',
                'message' => 'Dịch vụ bản đồ không phản hồi kịp thời.',
            ], 504);
        }
    }
}
