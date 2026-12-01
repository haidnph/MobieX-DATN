<?php

namespace App\Http\Controllers\Api;

use App\Events\Orders\OrderStatusChanged;
use App\Http\Controllers\Controller;
use App\Models\Order;
use App\Models\OrderStatusHistory;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

class ShipperOrderController extends Controller
{
    /**
     * SHP-ORD-LIST: Danh sách các đơn hàng được phân công cho shipper đang đăng nhập (TC-03.05 & TC-03.07).
     */
    public function index(Request $request): JsonResponse
    {
        $user = $request->user();

        if (! $user->hasRole('shipper') && ! $user->hasPermission('shipper.orders')) {
            return response()->json([
                'message' => 'Bạn không có quyền truy cập dành cho nhân viên giao hàng.',
            ], 403);
        }

        $query = Order::query()
            ->where('shipper_id', $user->id)
            ->with(['items.variant.product'])
            ->latest('id');

        if ($request->filled('status')) {
            $query->where('status', strtolower((string) $request->query('status')));
        }

        $perPage = min(max((int) $request->query('per_page', 15), 1), 50);
        $orders = $query->paginate($perPage);

        // Map to least-privilege projection (TC-03.07)
        $orders->getCollection()->transform(function (Order $order) {
            return [
                'id' => $order->id,
                'order_code' => $order->order_code,
                'status' => $order->status,
                'payment_method' => $order->payment_method,
                'payment_status' => $order->payment_status,
                'cod_amount_to_collect' => ($order->payment_method === 'cod' && $order->payment_status !== 'paid')
                    ? (float) $order->total_amount
                    : 0.0,
                'total_amount' => (float) $order->total_amount,
                'recipient' => [
                    'name' => $order->recipient_name ?: $order->shipping_name,
                    'phone' => $order->recipient_phone ?: $order->shipping_phone,
                    'address' => $order->shipping_address_line,
                    'ward' => $order->shipping_ward_name,
                    'province' => $order->shipping_province_name,
                    'latitude' => $order->shipping_latitude !== null ? (float) $order->shipping_latitude : null,
                    'longitude' => $order->shipping_longitude !== null ? (float) $order->shipping_longitude : null,
                ],
                'items_count' => $order->items->sum('quantity'),
                'created_at' => $order->created_at,
            ];
        });

        return response()->json($orders);
    }

    /**
     * SHP-ORD-DETAIL: Chi tiết đơn hàng cho shipper (chỉ thông tin tối thiểu phục vụ giao hàng, TC-03.07).
     */
    public function show(Request $request, int|string $id): JsonResponse
    {
        $user = $request->user();

        if (! $user->hasRole('shipper') && ! $user->hasPermission('shipper.orders')) {
            return response()->json([
                'message' => 'Bạn không có quyền truy cập dành cho nhân viên giao hàng.',
            ], 403);
        }

        $order = Order::with(['items.variant.product'])->findOrFail($id);

        // Shipper chỉ được xem đơn hàng được phân công cho mình (TC-03.07)
        if ((int) $order->shipper_id !== (int) $user->id) {
            return response()->json([
                'message' => 'Bạn không có quyền truy cập đơn hàng này.',
            ], 403);
        }

        // Project minimal fields only (NO buyer email, NO voucher, NO financial profit, NO account secrets)
        $data = [
            'id' => $order->id,
            'order_code' => $order->order_code,
            'status' => $order->status,
            'payment_method' => $order->payment_method,
            'payment_status' => $order->payment_status,
            'cod_amount_to_collect' => ($order->payment_method === 'cod' && $order->payment_status !== 'paid')
                ? (float) $order->total_amount
                : 0.0,
            'total_amount' => (float) $order->total_amount,
            'recipient' => [
                'name' => $order->recipient_name ?: $order->shipping_name,
                'phone' => $order->recipient_phone ?: $order->shipping_phone,
                'address' => $order->shipping_address_line,
                'ward' => $order->shipping_ward_name,
                'province' => $order->shipping_province_name,
                'latitude' => $order->shipping_latitude !== null ? (float) $order->shipping_latitude : null,
                'longitude' => $order->shipping_longitude !== null ? (float) $order->shipping_longitude : null,
            ],
            'items' => $order->items->map(fn ($item) => [
                'id' => $item->id,
                'product_name' => $item->product_name_snapshot,
                'variant_name' => $item->variant_name_snapshot,
                'sku' => $item->sku_snapshot,
                'quantity' => $item->quantity,
                'price' => (float) $item->price,
            ]),
            'customer_note' => $order->customer_note,
            'created_at' => $order->created_at,
        ];

        return response()->json([
            'data' => $data,
        ]);
    }

    /**
     * SHP-ORD-STATUS: Cập nhật trạng thái giao hàng từ nhân viên vận chuyển.
     */
    public function updateStatus(Request $request, int|string $id): JsonResponse
    {
        $user = $request->user();

        if (! $user->hasRole('shipper') && ! $user->hasPermission('shipper.orders')) {
            return response()->json([
                'message' => 'Bạn không có quyền truy cập dành cho nhân viên giao hàng.',
            ], 403);
        }

        $order = Order::findOrFail($id);

        if ((int) $order->shipper_id !== (int) $user->id) {
            return response()->json([
                'message' => 'Bạn không có quyền cập nhật trạng thái đơn hàng của người khác.',
            ], 403);
        }

        $validated = $request->validate([
            'status' => ['required', 'string', Rule::in(['shipping', 'delivered', 'cancelled'])],
            'note' => ['nullable', 'string', 'max:255'],
        ]);

        $oldStatus = $order->status;
        $newStatus = $validated['status'];

        $order->status = $newStatus;
        if ($newStatus === 'delivered') {
            $order->delivered_at = now();
            if ($order->payment_method === 'cod') {
                $order->payment_status = 'paid';
            }
        }
        $order->save();

        OrderStatusHistory::create([
            'order_id' => $order->id,
            'user_id' => $user->id,
            'from_status' => $oldStatus,
            'status' => $newStatus,
            'note' => $validated['note'] ?? "Cập nhật bởi nhân viên giao hàng {$user->name}",
            'created_at' => now(),
        ]);

        event(new OrderStatusChanged(
            order: $order->fresh(),
            fromStatus: $oldStatus,
            toStatus: $newStatus,
            actorType: 'shipper',
            actorId: $user->id,
        ));

        return response()->json([
            'message' => 'Cập nhật trạng thái giao hàng thành công.',
            'data' => [
                'id' => $order->id,
                'order_code' => $order->order_code,
                'status' => $order->status,
                'payment_status' => $order->payment_status,
            ],
        ]);
    }
}
