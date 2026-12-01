<?php

namespace App\Http\Controllers\Catalog;

use App\Http\Controllers\Controller;
use App\Models\Inventory;
use App\Models\InventoryTransaction;
use App\Models\OrderItem;
use App\Models\Product;
use Carbon\Carbon;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class InventoryController extends Controller
{
    /**
     * List all inventories with variant details.
     */
    public function index(): JsonResponse
    {
        $inventories = Inventory::with(['variant' => function ($query) {
            $query->select('id', 'product_id', 'sku', 'price', 'cost_price', 'is_active');
        }])->get();

        $data = $inventories->map(function ($inv) {
            $variant = $inv->variant;
            return [
                'id' => $inv->id,
                'product_variant_id' => $inv->product_variant_id,
                'on_hand_quantity' => $inv->on_hand_quantity,
                'reserved_quantity' => $inv->reserved_quantity,
                'available_quantity' => $inv->available_quantity,
                'min_stock' => $inv->min_stock,
                'variant' => $variant ? [
                    'id' => $variant->id,
                    'sku' => $variant->sku,
                    'cost_price' => $variant->cost_price !== null ? number_format((float) $variant->cost_price, 2, '.', '') : null,
                    'price' => $variant->price,
                    'is_active' => $variant->is_active,
                ] : null,
            ];
        });

        return response()->json(['data' => $data]);
    }

    /**
     * Get slow moving inventory products for admin.
     */
    public function slowMoving(Request $request): JsonResponse
    {
        $days = (int) $request->input('days', 30);
        $minStock = (int) $request->input('min_stock', 10);
        $sinceDate = now()->subDays($days);
        $thresholdCreationDate = now()->subDays(14);

        // Active products created at least 14 days ago
        $products = Product::where('status', 'active')
            ->where('created_at', '<=', $thresholdCreationDate)
            ->with(['variants' => function ($query) {
                $query->where('is_active', true)
                    ->with('inventory');
            }])
            ->get();

        $slowMovingList = [];

        foreach ($products as $product) {
            $activeVariants = $product->variants;
            if ($activeVariants->isEmpty()) {
                continue;
            }

            // Must have valid active stock
            $totalStock = 0;
            $hasSufficientStock = false;
            $variantIds = [];

            foreach ($activeVariants as $variant) {
                $inv = $variant->inventory;
                $stock = $inv ? (int) $inv->on_hand_quantity : 0;
                $totalStock += $stock;
                $variantIds[] = $variant->id;

                if ($stock >= $minStock) {
                    $hasSufficientStock = true;
                }
            }

            if (! $hasSufficientStock || $totalStock <= 0) {
                continue;
            }

            // Check sales in the past $days
            $salesCount = OrderItem::whereIn('product_variant_id', $variantIds)
                ->whereHas('order', function ($query) use ($sinceDate) {
                    $query->where('created_at', '>=', $sinceDate)
                        ->whereNotIn('status', ['cancelled']);
                })
                ->sum('quantity');

            if ($salesCount > 0) {
                // Not slow moving, had sales
                continue;
            }

            // Calculate stock age from earliest or latest import transaction
            $latestImport = InventoryTransaction::whereIn('product_variant_id', $variantIds)
                ->where('type', 'import')
                ->latest('created_at')
                ->first();

            $stockAgeDays = null;
            $isLongInventory = false;

            if ($latestImport && $latestImport->created_at) {
                $stockAgeDays = (int) Carbon::parse($latestImport->created_at)->diffInDays(now());
                $isLongInventory = $stockAgeDays >= 30;
            }

            $slowMovingList[] = [
                'id' => $product->id,
                'name' => $product->name,
                'sku' => $product->sku ?? ($activeVariants->first()->sku ?? ''),
                'total_stock' => $totalStock,
                'is_slow_moving' => true,
                'stock_age_days' => $stockAgeDays,
                'is_long_inventory' => $isLongInventory,
                'created_at' => $product->created_at?->toISOString(),
            ];
        }

        return response()->json(['data' => $slowMovingList]);
    }
}
