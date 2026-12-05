<?php

namespace App\Services;

use App\Models\FlashSaleItem;
use App\Models\OrderItem;
use Illuminate\Support\Collection;

class FlashSalePricing
{
    /**
     * @param  array<int, int>  $variantIds
     * @return Collection<int, FlashSaleItem>
     */
    public function activeItemsForVariants(array $variantIds, ?int $userId = null): Collection
    {
        if ($variantIds === []) {
            return collect();
        }

        return FlashSaleItem::query()
            ->whereIn('product_variant_id', $variantIds)
            ->whereHas('flashSale', function ($query): void {
                $query->whereIn('status', ['scheduled', 'active'])
                    ->where('start_at', '<=', now())
                    ->where('end_at', '>', now());
            })
            ->with(['flashSale', 'variant.inventory', 'variant.product.brand', 'variant.product.category'])
            ->orderBy('flash_sale_id')
            ->get()
            ->filter(function (FlashSaleItem $item) use ($userId): bool {
                $variant = $item->variant;
                $inventory = $variant?->inventory;
                $product = $variant?->product;

                return $variant
                    && $variant->is_active
                    && $product?->status === 'active'
                    && ($product->brand === null || $product->brand->is_active)
                    && ($product->category === null || $product->category->is_active)
                    && $inventory
                    && (float) $item->sale_price < (float) $variant->price
                    && $this->remainingQuantity($item, $userId) > 0;
            })
            ->unique('product_variant_id')
            ->keyBy('product_variant_id');
    }

    public function customerRemaining(
        FlashSaleItem $item,
        ?int $userId,
        ?string $guestPhone = null,
        ?string $guestEmail = null,
    ): int {
        if ($item->max_per_customer === null) {
            return PHP_INT_MAX;
        }

        if ($userId === null) {
            $normalizedPhone = $guestPhone ? preg_replace('/^\+84/', '0', preg_replace('/\s+/', '', trim($guestPhone))) : null;
            $normalizedEmail = $guestEmail ? strtolower(trim($guestEmail)) : null;

            if (! $normalizedPhone && ! $normalizedEmail) {
                return (int) $item->max_per_customer;
            }

            $used = OrderItem::query()
                ->select('order_items.quantity')
                ->join('orders', 'orders.id', '=', 'order_items.order_id')
                ->where('flash_sale_id', $item->flash_sale_id)
                ->where('order_items.product_variant_id', $item->product_variant_id)
                ->where(function ($query) use ($normalizedPhone, $normalizedEmail): void {
                    if ($normalizedPhone) {
                        $query->where('orders.shipping_phone', $normalizedPhone)
                            ->orWhere('orders.recipient_phone', $normalizedPhone);
                    }
                    if ($normalizedEmail) {
                        if ($normalizedPhone) {
                            $query->orWhereRaw('LOWER(orders.customer_email) = ?', [$normalizedEmail]);
                        } else {
                            $query->whereRaw('LOWER(orders.customer_email) = ?', [$normalizedEmail]);
                        }
                    }
                })
                ->where(function ($query): void {
                    $query->whereIn('orders.flash_sale_reservation_status', ['reserved', 'consumed'])
                        ->orWhere(function ($legacyQuery): void {
                            $legacyQuery->whereNull('orders.flash_sale_reservation_status')
                                ->where('orders.status', '!=', 'cancelled');
                        });
                })
                ->orderBy('order_items.id')
                ->lockForUpdate()
                ->get()
                ->sum('quantity');

            return max(0, (int) $item->max_per_customer - (int) $used);
        }

        $used = OrderItem::query()
            ->select('order_items.quantity')
            ->join('orders', 'orders.id', '=', 'order_items.order_id')
            ->where('flash_sale_id', $item->flash_sale_id)
            ->where('order_items.product_variant_id', $item->product_variant_id)
            ->where('orders.user_id', $userId)
            ->where(function ($query): void {
                $query->whereIn('orders.flash_sale_reservation_status', ['reserved', 'consumed'])
                    ->orWhere(function ($legacyQuery): void {
                        $legacyQuery->whereNull('orders.flash_sale_reservation_status')
                            ->where('orders.status', '!=', 'cancelled');
                    });
            })
            ->orderBy('order_items.id')
            ->lockForUpdate()
            ->get()
            ->sum('quantity');

        return max(0, (int) $item->max_per_customer - (int) $used);
    }

    public function remainingQuantity(FlashSaleItem $item, ?int $userId = null): int
    {
        $stockAvailable = (int) ($item->variant?->inventory?->available_quantity ?? 0);
        $saleAvailable = $item->quantity_limit === null
            ? $stockAvailable
            : (int) $item->quantity_limit - (int) $item->quantity_reserved - (int) $item->quantity_sold;

        return max(0, min($stockAvailable, $saleAvailable, $this->customerRemaining($item, $userId)));
    }
}
