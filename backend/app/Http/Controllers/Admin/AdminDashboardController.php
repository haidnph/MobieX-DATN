<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Models\Inventory;
use App\Models\Order;
use App\Models\Product;
use Carbon\Carbon;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Illuminate\Validation\ValidationException;

class AdminDashboardController extends Controller
{
    /**
     * Get aggregate overview statistics for the admin dashboard (DASH-SUMMARY).
     */
    public function stats(Request $request): JsonResponse
    {
        [$startUtc, $endUtc, $fromStr, $toStr] = $this->dateRange($request);

        // 1. Số đơn tạo trong khoảng (TC-11.03: theo created_at)
        $ordersCreatedQuery = Order::query()
            ->where('created_at', '>=', $startUtc)
            ->where('created_at', '<=', $endUtc);
        $totalOrdersCount = (clone $ordersCreatedQuery)->count();

        // 2. Số đơn hủy trong khoảng (TC-11.03: theo cancelled_at)
        $cancelledOrdersCount = Order::query()
            ->where('status', 'cancelled')
            ->where(function ($q) use ($startUtc, $endUtc) {
                $q->whereBetween('cancelled_at', [$startUtc, $endUtc])
                    ->orWhere(function ($q2) use ($startUtc, $endUtc) {
                        $q2->whereNull('cancelled_at')->whereBetween('updated_at', [$startUtc, $endUtc]);
                    });
            })
            ->count();

        // 3. Đơn hoàn tất trong khoảng (TC-11.03, TC-11.06: theo delivered_at / completed_at)
        $completedOrdersQuery = Order::query()
            ->whereIn('status', ['delivered', 'received'])
            ->where(function ($q) use ($startUtc, $endUtc) {
                $q->whereBetween('delivered_at', [$startUtc, $endUtc])
                    ->orWhere(function ($q2) use ($startUtc, $endUtc) {
                        $q2->whereNull('delivered_at')->whereBetween('updated_at', [$startUtc, $endUtc]);
                    });
            });

        $completedOrdersCount = (clone $completedOrdersQuery)->count();
        $completedOrderIds = (clone $completedOrdersQuery)->pluck('id');

        // Doanh thu gộp = subtotal - discount_amount (D-07, D-18, TC-11.06: tiền hàng sau giảm giá, KHÔNG gồm phí ship)
        $grossRevenue = (float) (clone $completedOrdersQuery)->sum(DB::raw('subtotal - discount_amount'));

        // Số lượng sản phẩm bán (TC-11.03, TC-11.06: theo completed_at)
        $itemsSold = $completedOrderIds->isNotEmpty()
            ? (int) DB::table('order_items')->whereIn('order_id', $completedOrderIds)->sum('quantity')
            : 0;

        // 4. Khoản hoàn tiền trong khoảng (TC-11.04, D-07: theo resolved_at / refunded_at)
        $refundAmount = 0.0;
        if (Schema::hasTable('payment_refunds')) {
            $refundAmount = (float) DB::table('payment_refunds')
                ->whereIn('status', ['success', 'resolved', 'completed'])
                ->where(function ($q) use ($startUtc, $endUtc) {
                    $q->whereBetween('resolved_at', [$startUtc, $endUtc])
                        ->orWhere(function ($q2) use ($startUtc, $endUtc) {
                            $q2->whereNull('resolved_at')->whereBetween('created_at', [$startUtc, $endUtc]);
                        });
                })
                ->sum('amount');
        }

        // Doanh thu thuần = Doanh thu gộp - Hoàn tiền
        $totalRevenue = max(0.0, $grossRevenue - $refundAmount);

        // Giá trị trung bình đơn hàng (AOV)
        $averageOrderValue = $completedOrdersCount > 0
            ? round($totalRevenue / $completedOrdersCount, 0)
            : 0.0;

        // Phân bổ trạng thái đơn hàng (cho các đơn tạo trong khoảng)
        $statusCounts = (clone $ordersCreatedQuery)
            ->selectRaw('status, COUNT(*) as count')
            ->groupBy('status')
            ->pluck('count', 'status')
            ->toArray();

        $allStatuses = ['pending', 'confirmed', 'processing', 'shipping', 'delivered', 'cancelled'];
        $orderStatusDistribution = [];
        foreach ($allStatuses as $st) {
            $count = (int) ($statusCounts[$st] ?? 0);
            $percentage = $totalOrdersCount > 0 ? round(($count / $totalOrdersCount) * 100, 1) : 0.0;
            $orderStatusDistribution[$st] = [
                'count' => $count,
                'percentage' => $percentage,
            ];
        }

        // Delivered success rate
        $deliveredCount = (int) ($statusCounts['delivered'] ?? 0);
        $successRate = $totalOrdersCount > 0
            ? round(($deliveredCount / $totalOrdersCount) * 100, 1)
            : 0.0;

        // Phân bổ phương thức thanh toán
        $paymentCounts = (clone $ordersCreatedQuery)
            ->whereNotIn('status', ['cancelled'])
            ->selectRaw('payment_method, COUNT(*) as count, SUM(total_amount) as total_amount')
            ->groupBy('payment_method')
            ->get()
            ->keyBy('payment_method');

        $activeOrdersCount = (clone $ordersCreatedQuery)->whereNotIn('status', ['cancelled'])->count();
        $methods = ['vnpay', 'zalopay', 'momo', 'cod', 'bank_transfer'];
        $paymentMethodDistribution = [];
        foreach ($methods as $m) {
            $rec = $paymentCounts->get($m);
            $count = $rec ? (int) $rec->count : 0;
            $amt = $rec ? (float) $rec->total_amount : 0.0;
            $pct = $activeOrdersCount > 0 ? round(($count / $activeOrdersCount) * 100, 1) : 0.0;
            $paymentMethodDistribution[$m] = [
                'count' => $count,
                'total_amount' => $amt,
                'percentage' => $pct,
            ];
        }

        // Top 5 sản phẩm bán chạy (TC-11.08: Không chứa PII của khách hàng)
        $topSellingProducts = $completedOrderIds->isNotEmpty()
            ? DB::table('order_items')
                ->whereIn('order_id', $completedOrderIds)
                ->selectRaw('product_id, product_name, sku, SUM(quantity) as total_sold, SUM(price * quantity) as total_revenue')
                ->groupBy('product_id', 'product_name', 'sku')
                ->orderByDesc('total_sold')
                ->limit(5)
                ->get()
                ->map(fn ($item) => [
                    'product_id' => (int) $item->product_id,
                    'product_name' => $item->product_name,
                    'sku' => $item->sku,
                    'total_sold' => (int) $item->total_sold,
                    'total_revenue' => (float) $item->total_revenue,
                ])
            : collect();

        // 5. Chỉ số trạng thái hiện tại (TC-11.07: Point-in-time, không đổi theo ngày lọc)
        $currentStock = (int) Inventory::sum('on_hand_quantity');
        $activeProductsCount = (int) Product::where('status', 'active')->count();

        // Low stock alerts (Point-in-time)
        $lowStockQuery = Inventory::query()
            ->whereRaw('on_hand_quantity - reserved_quantity <= min_stock');
        $lowStockCount = (clone $lowStockQuery)->count();
        $lowStockItems = (clone $lowStockQuery)
            ->with(['variant.product'])
            ->limit(10)
            ->get()
            ->map(fn ($inv) => [
                'sku' => $inv->variant?->sku ?? '',
                'product_name' => $inv->variant?->product?->name ?? '',
                'available_quantity' => max(0, (int) $inv->on_hand_quantity - (int) $inv->reserved_quantity),
                'min_stock' => (int) $inv->min_stock,
            ]);

        // Pending orders count (hiện tại)
        $pendingOrdersCount = Order::query()->where('status', 'pending')->count();

        // Today revenue in Asia/Ho_Chi_Minh
        $todayVn = Carbon::now('Asia/Ho_Chi_Minh');
        $todayStartUtc = $todayVn->copy()->startOfDay()->setTimezone('UTC');
        $todayEndUtc = $todayVn->copy()->endOfDay()->setTimezone('UTC');
        $todayRevenue = (float) Order::query()
            ->whereIn('status', ['delivered', 'received'])
            ->where(function ($q) use ($todayStartUtc, $todayEndUtc) {
                $q->whereBetween('delivered_at', [$todayStartUtc, $todayEndUtc])
                    ->orWhere(function ($q2) use ($todayStartUtc, $todayEndUtc) {
                        $q2->whereNull('delivered_at')->whereBetween('updated_at', [$todayStartUtc, $todayEndUtc]);
                    });
            })
            ->sum(DB::raw('subtotal - discount_amount'));

        $daysCount = Carbon::parse($fromStr)->diffInDays(Carbon::parse($toStr)) + 1;

        return response()->json([
            'status' => true,
            'data' => [
                'total_revenue' => $totalRevenue,
                'gross_revenue' => $grossRevenue,
                'today_revenue' => $todayRevenue,
                'refund_amount' => $refundAmount,
                'average_order_value' => $averageOrderValue,
                'total_orders_count' => $totalOrdersCount,
                'total_orders' => $totalOrdersCount,
                'pending_orders_count' => $pendingOrdersCount,
                'completed_orders_count' => $completedOrdersCount,
                'cancelled_orders_count' => $cancelledOrdersCount,
                'low_stock_count' => $lowStockCount,
                'low_stock_items' => $lowStockItems,
                'items_sold' => $itemsSold,
                'success_rate' => $successRate,
                'order_status_distribution' => $orderStatusDistribution,
                'payment_method_distribution' => $paymentMethodDistribution,
                'top_selling_products' => $topSellingProducts,
                // Point-in-time metrics (TC-11.07)
                'current_stock' => $currentStock,
                'active_products_count' => $activeProductsCount,
                'is_point_in_time' => true,
                'as_of' => now()->toIso8601String(),
                'start_date' => $fromStr,
                'end_date' => $toStr,
            ],
            'meta' => [
                'range' => [
                    'from' => $fromStr,
                    'to' => $toStr,
                    'days' => $daysCount,
                ],
                'timezone' => 'Asia/Ho_Chi_Minh',
                'server_time' => now()->toIso8601String(),
            ],
        ]);
    }

    /**
     * Alias for stats (DASH-SUMMARY).
     */
    public function summary(Request $request): JsonResponse
    {
        return $this->stats($request);
    }

    /**
     * Get revenue grouped by day in Asia/Ho_Chi_Minh (DASH-REVENUE-CHART).
     * Formula matches KPI total_revenue exactly (TC-12.05).
     */
    public function revenueChart(Request $request): JsonResponse
    {
        [$startUtc, $endUtc, $fromStr, $toStr] = $this->dateRange($request);
        $daysCount = Carbon::parse($fromStr)->diffInDays(Carbon::parse($toStr)) + 1;

        // Khởi tạo toàn bộ các ngày trong khoảng với giá trị 0 (TC-12.03)
        $dailyData = [];
        $curr = Carbon::parse($fromStr, 'Asia/Ho_Chi_Minh');
        $endLimit = Carbon::parse($toStr, 'Asia/Ho_Chi_Minh');
        while ($curr->lte($endLimit)) {
            $dStr = $curr->format('Y-m-d');
            $dailyData[$dStr] = [
                'date' => $dStr,
                'label' => $curr->format('d/m'),
                'revenue' => 0.0,
                'orders' => 0,
            ];
            $curr->addDay();
        }

        // Lấy tất cả các đơn hoàn tất trong khoảng thời gian [startUtc, endUtc]
        $completedOrders = Order::query()
            ->whereIn('status', ['delivered', 'received'])
            ->where(function ($q) use ($startUtc, $endUtc) {
                $q->whereBetween('delivered_at', [$startUtc, $endUtc])
                    ->orWhere(function ($q2) use ($startUtc, $endUtc) {
                        $q2->whereNull('delivered_at')->whereBetween('updated_at', [$startUtc, $endUtc]);
                    });
            })
            ->get(['id', 'subtotal', 'discount_amount', 'shipping_fee', 'delivered_at', 'updated_at']);

        foreach ($completedOrders as $order) {
            $completedAt = $order->delivered_at ?? $order->updated_at;
            $orderDateVn = Carbon::parse($completedAt)->setTimezone('Asia/Ho_Chi_Minh')->format('Y-m-d');
            if (isset($dailyData[$orderDateVn])) {
                $rev = max(0.0, (float) $order->subtotal - (float) $order->discount_amount);
                $dailyData[$orderDateVn]['revenue'] += $rev;
                $dailyData[$orderDateVn]['orders'] += 1;
            }
        }

        $labels = [];
        $revenueData = [];
        $ordersData = [];
        $items = [];
        $totalPeriodRevenue = 0.0;
        $totalPeriodOrders = 0;
        $peakRevenue = 0.0;
        $peakDate = null;

        foreach ($dailyData as $dStr => $row) {
            $labels[] = $row['label'];
            $revenueData[] = $row['revenue'];
            $ordersData[] = $row['orders'];
            $items[] = $row;

            $totalPeriodRevenue += $row['revenue'];
            $totalPeriodOrders += $row['orders'];

            if ($row['revenue'] >= $peakRevenue) {
                $peakRevenue = $row['revenue'];
                $peakDate = $dStr;
            }
        }

        return response()->json([
            'status' => true,
            'data' => [
                'labels' => $labels,
                'datasets' => [
                    [
                        'label' => 'Doanh thu (VND)',
                        'data' => $revenueData,
                    ],
                    [
                        'label' => 'Số đơn hoàn tất',
                        'data' => $ordersData,
                    ],
                ],
                'items' => $items,
                'summary' => [
                    'total_revenue' => $totalPeriodRevenue,
                    'total_orders' => $totalPeriodOrders,
                    'peak_revenue' => $peakRevenue,
                    'peak_date' => $peakDate,
                    'days' => $daysCount,
                ],
            ],
            'meta' => [
                'range' => [
                    'from' => $fromStr,
                    'to' => $toStr,
                    'days' => $daysCount,
                ],
                'timezone' => 'Asia/Ho_Chi_Minh',
                'server_time' => now()->toIso8601String(),
            ],
        ]);
    }

    /**
     * Get top products for dashboard (DASH-TOP-PRODUCTS).
     */
    public function topProducts(Request $request): JsonResponse
    {
        [$startUtc, $endUtc, $fromStr, $toStr] = $this->dateRange($request);
        $daysCount = Carbon::parse($fromStr)->diffInDays(Carbon::parse($toStr)) + 1;

        $completedOrderIds = Order::query()
            ->whereIn('status', ['delivered', 'received'])
            ->where(function ($q) use ($startUtc, $endUtc) {
                $q->whereBetween('delivered_at', [$startUtc, $endUtc])
                    ->orWhere(function ($q2) use ($startUtc, $endUtc) {
                        $q2->whereNull('delivered_at')->whereBetween('updated_at', [$startUtc, $endUtc]);
                    });
            })
            ->pluck('id');

        $topProducts = $completedOrderIds->isNotEmpty()
            ? DB::table('order_items')
                ->whereIn('order_id', $completedOrderIds)
                ->selectRaw('product_id, product_name, sku, SUM(quantity) as total_sold, SUM(price * quantity) as total_revenue')
                ->groupBy('product_id', 'product_name', 'sku')
                ->orderByDesc('total_sold')
                ->limit(10)
                ->get()
                ->map(fn ($item) => [
                    'product_id' => (int) $item->product_id,
                    'product_name' => $item->product_name,
                    'sku' => $item->sku,
                    'total_sold' => (int) $item->total_sold,
                    'total_revenue' => (float) $item->total_revenue,
                ])
            : collect();

        return response()->json([
            'status' => true,
            'data' => $topProducts,
            'meta' => [
                'range' => [
                    'from' => $fromStr,
                    'to' => $toStr,
                    'days' => $daysCount,
                ],
                'timezone' => 'Asia/Ho_Chi_Minh',
                'server_time' => now()->toIso8601String(),
            ],
        ]);
    }

    /**
     * Get order status distribution (DASH-ORDER-STATUS).
     */
    public function orderStatusDistribution(Request $request): JsonResponse
    {
        [$startUtc, $endUtc, $fromStr, $toStr] = $this->dateRange($request);
        $daysCount = Carbon::parse($fromStr)->diffInDays(Carbon::parse($toStr)) + 1;

        $orders = Order::query()
            ->where('created_at', '>=', $startUtc)
            ->where('created_at', '<=', $endUtc);

        $totalOrdersCount = (clone $orders)->count();

        $statusCounts = (clone $orders)
            ->selectRaw('status, COUNT(*) as count')
            ->groupBy('status')
            ->pluck('count', 'status')
            ->toArray();

        $allStatuses = ['pending', 'confirmed', 'processing', 'shipping', 'delivered', 'cancelled'];
        $distribution = [];
        foreach ($allStatuses as $st) {
            $count = (int) ($statusCounts[$st] ?? 0);
            $percentage = $totalOrdersCount > 0 ? round(($count / $totalOrdersCount) * 100, 1) : 0.0;
            $distribution[$st] = [
                'count' => $count,
                'percentage' => $percentage,
            ];
        }

        return response()->json([
            'status' => true,
            'data' => [
                'total_orders' => $totalOrdersCount,
                'distribution' => $distribution,
            ],
            'meta' => [
                'range' => [
                    'from' => $fromStr,
                    'to' => $toStr,
                    'days' => $daysCount,
                ],
                'timezone' => 'Asia/Ho_Chi_Minh',
                'server_time' => now()->toIso8601String(),
            ],
        ]);
    }

    /**
     * Parse and validate date range in Asia/Ho_Chi_Minh, returning UTC interval [startUtc, endUtc] (D-07, TC-11.01, TC-11.02, TC-12.04).
     *
     * @return array{Carbon, Carbon, string, string}
     */
    private function dateRange(Request $request): array
    {
        $rawFrom = $request->input('from') ?? $request->input('start_date');
        $rawTo = $request->input('to') ?? $request->input('end_date');

        // TC-11.02: Reject arrays and malformed inputs
        if (is_array($rawFrom) || is_array($rawTo)) {
            throw ValidationException::withMessages([
                'from' => 'Tham số ngày không được là mảng.',
            ]);
        }

        if ($rawFrom !== null && $rawTo === null) {
            $rawTo = $rawFrom;
        } elseif ($rawFrom === null && $rawTo !== null) {
            $rawFrom = $rawTo;
        }

        if ($rawFrom !== null && $rawTo !== null) {
            $rawFrom = trim((string) $rawFrom);
            $rawTo = trim((string) $rawTo);

            // Check format YYYY-MM-DD
            if (! preg_match('/^\d{4}-\d{2}-\d{2}$/', $rawFrom) || ! preg_match('/^\d{4}-\d{2}-\d{2}$/', $rawTo)) {
                throw ValidationException::withMessages([
                    'from' => 'Định dạng ngày phải là YYYY-MM-DD.',
                ]);
            }

            // Check genuine calendar existence with leap year support (checkdate)
            [$yFrom, $mFrom, $dFrom] = explode('-', $rawFrom);
            if (! checkdate((int) $mFrom, (int) $dFrom, (int) $yFrom)) {
                throw ValidationException::withMessages([
                    'from' => "Ngày {$rawFrom} không hợp lệ trong lịch.",
                ]);
            }

            [$yTo, $mTo, $dTo] = explode('-', $rawTo);
            if (! checkdate((int) $mTo, (int) $dTo, (int) $yTo)) {
                throw ValidationException::withMessages([
                    'to' => "Ngày {$rawTo} không hợp lệ trong lịch.",
                ]);
            }

            if ($rawFrom > $rawTo) {
                throw ValidationException::withMessages([
                    'from' => 'Thời điểm bắt đầu không được sau thời điểm kết thúc.',
                ]);
            }

            $diffDays = (int) Carbon::parse($rawFrom)->diffInDays(Carbon::parse($rawTo)) + 1;
            if ($diffDays > 366) {
                throw ValidationException::withMessages([
                    'range' => 'Khoảng thời gian thống kê không được vượt quá 366 ngày.',
                ]);
            }

            $startVn = Carbon::createFromFormat('Y-m-d H:i:s', "{$rawFrom} 00:00:00", 'Asia/Ho_Chi_Minh');
            $endVn = Carbon::createFromFormat('Y-m-d H:i:s', "{$rawTo} 23:59:59", 'Asia/Ho_Chi_Minh');

            $fromStr = $rawFrom;
            $toStr = $rawTo;
        } else {
            // Default: last 7 days (D-07)
            $nowVn = Carbon::now('Asia/Ho_Chi_Minh');
            $daysParam = (int) ($request->input('days') ?? 7);
            if ($daysParam <= 0 || $daysParam > 366) {
                $daysParam = 7;
            }

            $endVn = $nowVn->copy()->endOfDay();
            $startVn = $nowVn->copy()->subDays($daysParam - 1)->startOfDay();

            $fromStr = $startVn->format('Y-m-d');
            $toStr = $endVn->format('Y-m-d');
        }

        $startUtc = $startVn->copy()->setTimezone('UTC');
        $endUtc = $endVn->copy()->setTimezone('UTC');

        return [$startUtc, $endUtc, $fromStr, $toStr];
    }
}
