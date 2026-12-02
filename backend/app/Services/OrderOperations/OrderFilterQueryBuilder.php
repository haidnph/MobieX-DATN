<?php

namespace App\Services\OrderOperations;

use App\Models\Order;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Facades\DB;

class OrderFilterQueryBuilder
{
    /**
     * Builds an Order Eloquent query from standardized admin filter inputs
     * (`q`/`search`, `status`, `payment_status`, `payment_method`, `shipper`,
     * `from_date`/`from`, `to_date`/`to`, `attention_flag`, `exclude_ids`).
     */
    public function apply(Builder $query, array $filters): Builder
    {
        $searchTerm = $filters['q'] ?? $filters['search'] ?? null;
        if ($searchTerm !== null && trim((string) $searchTerm) !== '') {
            $rawSearch = trim((string) $searchTerm);
            $escaped = str_replace(['\\', '%', '_'], ['\\\\', '\\%', '\\_'], $rawSearch);
            $isSqlite = DB::connection()->getDriverName() === 'sqlite';

            $query->where(function (Builder $q) use ($escaped, $isSqlite): void {
                $pattern = "%{$escaped}%";
                if ($isSqlite) {
                    $q->whereRaw("order_code LIKE ? ESCAPE '\\'", [$pattern])
                        ->orWhereRaw("shipping_phone LIKE ? ESCAPE '\\'", [$pattern])
                        ->orWhereRaw("shipping_name LIKE ? ESCAPE '\\'", [$pattern])
                        ->orWhereRaw("recipient_phone LIKE ? ESCAPE '\\'", [$pattern])
                        ->orWhereRaw("recipient_name LIKE ? ESCAPE '\\'", [$pattern])
                        ->orWhereHas('user', function (Builder $uq) use ($pattern): void {
                            $uq->whereRaw("name LIKE ? ESCAPE '\\'", [$pattern])
                                ->orWhereRaw("email LIKE ? ESCAPE '\\'", [$pattern])
                                ->orWhereRaw("phone LIKE ? ESCAPE '\\'", [$pattern]);
                        });
                } else {
                    $q->where('order_code', 'like', $pattern)
                        ->orWhere('shipping_phone', 'like', $pattern)
                        ->orWhere('shipping_name', 'like', $pattern)
                        ->orWhere('recipient_phone', 'like', $pattern)
                        ->orWhere('recipient_name', 'like', $pattern)
                        ->orWhereHas('user', function (Builder $uq) use ($pattern): void {
                            $uq->where('name', 'like', $pattern)
                                ->orWhere('email', 'like', $pattern)
                                ->orWhere('phone', 'like', $pattern);
                        });
                }
            });
        }

        if (! empty($filters['status'])) {
            $query->where('status', strtolower((string) $filters['status']));
        }

        if (! empty($filters['payment_status'])) {
            $payFilter = strtolower((string) $filters['payment_status']);
            if ($payFilter === 'awaiting_bank_confirmation') {
                $query->where('payment_method', 'bank_transfer')
                    ->where('payment_status', 'pending')
                    ->whereNotIn('status', ['cancelled', 'delivered']);
            } else {
                $query->where('payment_status', $payFilter);
            }
        }

        if (! empty($filters['payment_method'])) {
            $query->where('payment_method', strtolower((string) $filters['payment_method']));
        }

        $shipper = $filters['shipper'] ?? null;
        if ($shipper === 'unassigned') {
            $query->whereNull('shipper_id');
        } elseif ($shipper !== null && $shipper !== '') {
            $query->where('shipper_id', (int) $shipper);
        }

        $fromDate = $filters['from_date'] ?? $filters['from'] ?? null;
        if (! empty($fromDate)) {
            $query->whereDate('created_at', '>=', $fromDate);
        }

        $toDate = $filters['to_date'] ?? $filters['to'] ?? null;
        if (! empty($toDate)) {
            $query->whereDate('created_at', '<=', $toDate);
        }

        if (! empty($filters['attention_flag'])) {
            if ($filters['attention_flag'] === 'any') {
                $query->whereNotNull('attention_flag');
            } else {
                $query->where('attention_flag', (string) $filters['attention_flag']);
            }
        }

        if (! empty($filters['exclude_ids']) && is_array($filters['exclude_ids'])) {
            $excluded = array_values(array_unique(array_filter(array_map('intval', $filters['exclude_ids']), fn ($id) => $id > 0)));
            if (! empty($excluded)) {
                $query->whereNotIn('id', $excluded);
            }
        }

        return $query;
    }

    /**
     * Resolves matching order IDs directly in backend via query without loading full models into memory.
     *
     * @return list<int>
     */
    public function resolveMatchingIds(array $filters, int $limit = 5000): array
    {
        $query = Order::query()->orderBy('id');
        $this->apply($query, $filters);

        return $query->limit($limit)->pluck('id')->map(fn ($id) => (int) $id)->all();
    }
}
