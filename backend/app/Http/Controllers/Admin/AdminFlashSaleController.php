<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Models\FlashSale;
use App\Models\FlashSaleHistory;
use App\Models\FlashSaleItem;
use App\Models\ProductVariant;
use App\Services\HomepageService;
use Illuminate\Http\Exceptions\HttpResponseException;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

class AdminFlashSaleController extends Controller
{
    public function index(): JsonResponse
    {
        $sales = FlashSale::query()
            ->with(['items.variant.product', 'creator:id,name', 'histories.actor:id,name'])
            ->withCount('items')
            ->latest()
            ->paginate(20);

        return response()->json($sales);
    }

    public function show(int|string $id): JsonResponse
    {
        $sale = FlashSale::query()
            ->with(['items.variant.product', 'creator:id,name', 'histories.actor:id,name'])
            ->findOrFail($id);

        return response()->json(['data' => $sale]);
    }

    public function variantOptions(Request $request): JsonResponse
    {
        $query = ProductVariant::query()
            ->select(['id', 'product_id', 'sku', 'option_signature', 'price'])
            ->where('is_active', true)
            ->whereHas('product', function ($productQuery): void {
                $productQuery->where('status', 'active')
                    ->whereHas('brand', fn ($b) => $b->where('is_active', true))
                    ->whereHas('category', fn ($c) => $c->where('is_active', true));
            })
            ->with([
                'product:id,name',
                'inventory:id,product_variant_id,on_hand_quantity,reserved_quantity',
            ])
            ->orderBy('product_id')
            ->orderBy('id');

        if ($request->filled('search')) {
            $search = trim((string) $request->query('search'));
            $query->where(function ($variantQuery) use ($search): void {
                $variantQuery->where('sku', 'like', "%{$search}%")
                    ->orWhereHas('product', fn ($productQuery) => $productQuery->where('name', 'like', "%{$search}%"));
            });
        }

        return response()->json($query->paginate(min(max((int) $request->query('per_page', 50), 1), 100)));
    }

    public function store(Request $request): JsonResponse
    {
        $validated = $this->validateSale($request);
        $items = $validated['items'];
        unset($validated['items']);

        $sale = DB::transaction(function () use ($request, $validated, $items): FlashSale {
            $this->assertSaleConfiguration($items, $validated['start_at'], $validated['end_at']);
            $sale = FlashSale::query()->create([
                ...$validated,
                'created_by_user_id' => $request->user()->id,
            ]);
            $sale->items()->createMany(array_map(fn ($item) => $item + ['max_per_customer' => null], $items));

            FlashSaleHistory::create([
                'flash_sale_id' => $sale->id,
                'actor_id' => $request->user()->id,
                'action' => 'created',
                'summary' => "Khởi tạo chiến dịch {$sale->name} ({$sale->status})",
                'changes' => [
                    'campaign_type' => $sale->campaign_type ?? 'flash_sale',
                    'golden_hour_slot' => $sale->golden_hour_slot,
                    'items_count' => count($items),
                ],
                'created_at' => now(),
            ]);

            return $sale->load(['items.variant.product', 'creator:id,name', 'histories.actor:id,name']);
        });

        $this->invalidateFlashSaleCache();

        return response()->json([
            'message' => 'Tạo chiến dịch Flash Sale thành công.',
            'data' => $sale,
        ], 201);
    }

    public function update(Request $request, int|string $id): JsonResponse
    {
        $sale = FlashSale::query()->findOrFail($id);
        $validated = $this->validateSale($request, $sale->id, $sale);
        $items = $validated['items'] ?? null;
        unset($validated['items']);

        $sale = DB::transaction(function () use ($sale, $validated, $items): FlashSale {
            $variantIds = FlashSaleItem::query()
                ->where('flash_sale_id', $sale->id)
                ->pluck('product_variant_id')
                ->merge(collect($items ?? [])->pluck('product_variant_id'))
                ->map(static fn ($id): int => (int) $id)
                ->unique()
                ->sort()
                ->values();

            ProductVariant::query()
                ->whereIn('id', $variantIds)
                ->orderBy('id')
                ->lockForUpdate()
                ->get();

            $lockedSale = FlashSale::query()->whereKey($sale->id)->lockForUpdate()->firstOrFail();

            $campaignAlreadyEnded = in_array($lockedSale->status, ['ended', 'cancelled'], true)
                || Carbon::parse($lockedSale->end_at)->lte(now());
            $requestedOperationalStatus = isset($validated['status'])
                && in_array($validated['status'], ['scheduled', 'active'], true);
            $timeWindowChanged = array_key_exists('start_at', $validated) || array_key_exists('end_at', $validated);

            if ($campaignAlreadyEnded && ($requestedOperationalStatus || $timeWindowChanged)) {
                throw ValidationException::withMessages([
                    'status' => 'Chiến dịch đã kết thúc hoặc bị hủy không thể mở lại.',
                ]);
            }

            $hasOrderHistory = DB::table('order_items')->where('flash_sale_id', $lockedSale->id)->exists();
            if ($hasOrderHistory && $timeWindowChanged) {
                throw ValidationException::withMessages([
                    'start_at' => 'Không thể thay đổi thời gian chiến dịch sau khi đã phát sinh đơn hàng.',
                ]);
            }

            $configurationChanged = $items !== null
                || array_key_exists('start_at', $validated)
                || array_key_exists('end_at', $validated)
                || in_array($validated['status'] ?? null, ['scheduled', 'active'], true);

            if ($configurationChanged) {
                $configurationItems = $items ?? $lockedSale->items()
                    ->get(['product_variant_id', 'sale_price', 'quantity_limit', 'max_per_customer'])
                    ->map(static fn ($item): array => [
                        'product_variant_id' => $item->product_variant_id,
                        'sale_price' => $item->sale_price,
                        'quantity_limit' => $item->quantity_limit,
                        'max_per_customer' => $item->max_per_customer,
                    ])->all();
                $this->assertSaleConfiguration(
                    $configurationItems,
                    $validated['start_at'] ?? $lockedSale->start_at,
                    $validated['end_at'] ?? $lockedSale->end_at,
                    (int) $lockedSale->id,
                );
            }

            if ($items !== null) {
                $hasReservedOrSoldItems = $lockedSale->items()
                    ->where(function ($query): void {
                        $query->where('quantity_reserved', '>', 0)
                            ->orWhere('quantity_sold', '>', 0);
                    })->exists();
                $hasOrderHistory = DB::table('order_items')->where('flash_sale_id', $lockedSale->id)->exists();

                $isRunning = in_array($lockedSale->status, ['active'], true)
                    || ($lockedSale->start_at && $lockedSale->end_at
                        && Carbon::parse($lockedSale->start_at)->lte(now())
                        && Carbon::parse($lockedSale->end_at)->gt(now())
                        && in_array($lockedSale->status, ['scheduled', 'active'], true));

                if ($isRunning || $hasReservedOrSoldItems || $hasOrderHistory) {
                    $existingItems = $lockedSale->items->keyBy('product_variant_id');
                    foreach ($items as $itm) {
                        $vid = (int) $itm['product_variant_id'];
                        if (! $existingItems->has($vid)) {
                            throw new HttpResponseException(response()->json([
                                'message' => 'Không thể thêm hoặc đổi biến thể mới khi chiến dịch đã có đơn hoặc đang chạy.',
                                'code' => 'FS_RUNNING_LOCKED',
                                'errors' => ['items' => ['FS_RUNNING_LOCKED: Không thể thêm biến thể mới khi chiến dịch đang chạy.']],
                            ], 422));
                        }

                        $exist = $existingItems->get($vid);

                        // 1. Đổi giá sale bị chặn 422 FS_RUNNING_LOCKED
                        if (isset($itm['sale_price']) && (float) $itm['sale_price'] !== (float) $exist->sale_price) {
                            throw new HttpResponseException(response()->json([
                                'message' => 'Không thể đổi giá Flash Sale khi chiến dịch đang chạy (TC-09.07).',
                                'code' => 'FS_RUNNING_LOCKED',
                                'errors' => ['sale_price' => ['FS_RUNNING_LOCKED: Không thể đổi giá Flash Sale khi chiến dịch đang chạy.']],
                            ], 422));
                        }

                        // 2. Giảm số lượng xuống 0 hoặc dưới sold_qty / old qty bị chặn 422 FS_RUNNING_LOCKED
                        if (isset($itm['quantity_limit'])) {
                            $newLimit = (int) $itm['quantity_limit'];
                            $soldQty = (int) $exist->quantity_sold;
                            $oldLimit = (int) $exist->quantity_limit;
                            if ($newLimit < $soldQty || $newLimit < $oldLimit || $newLimit <= 0) {
                                throw new HttpResponseException(response()->json([
                                    'message' => 'Không thể giảm số lượng Flash Sale khi chiến dịch đang chạy (TC-09.07).',
                                    'code' => 'FS_RUNNING_LOCKED',
                                    'errors' => ['quantity_limit' => ['FS_RUNNING_LOCKED: Không thể giảm số lượng Flash Sale khi chiến dịch đang chạy.']],
                                ], 422));
                            }

                            // Cập nhật tăng số lượng hợp lệ (D-10)
                            $exist->quantity_limit = $newLimit;
                            $exist->save();
                        }
                    }
                } else {
                    $lockedSale->items()->delete();
                    $lockedSale->items()->createMany(array_map(fn ($item) => $item + ['max_per_customer' => null], $items));
                }
            }

            $lockedSale->update($validated);

            FlashSaleHistory::create([
                'flash_sale_id' => $lockedSale->id,
                'actor_id' => request()->user()?->id,
                'action' => 'updated',
                'summary' => "Cập nhật chiến dịch {$lockedSale->name} ({$lockedSale->status})",
                'changes' => array_keys($validated),
                'created_at' => now(),
            ]);

            return $lockedSale->fresh(['items.variant.product', 'creator:id,name', 'histories.actor:id,name']);
        });

        $this->invalidateFlashSaleCache();

        return response()->json([
            'message' => 'Cập nhật chiến dịch Flash Sale thành công.',
            'data' => $sale,
        ]);
    }

    public function destroy(int|string $id): JsonResponse
    {
        return DB::transaction(function () use ($id): JsonResponse {
            $variantIds = FlashSaleItem::query()
                ->where('flash_sale_id', $id)
                ->pluck('product_variant_id');
            ProductVariant::query()
                ->whereIn('id', $variantIds)
                ->orderBy('id')
                ->lockForUpdate()
                ->get();

            $sale = FlashSale::query()->whereKey($id)->lockForUpdate()->firstOrFail();
            $hasOrderHistory = DB::table('order_items')->where('flash_sale_id', $sale->id)->exists();
            $hasReservedOrSoldItems = $sale->items()
                ->where(function ($query): void {
                    $query->where('quantity_reserved', '>', 0)
                        ->orWhere('quantity_sold', '>', 0);
                })->exists();

            if ($hasOrderHistory || $hasReservedOrSoldItems) {
                return response()->json([
                    'message' => 'Chiến dịch Flash Sale đã có đơn hàng không thể xóa (TC-09.07).',
                    'code' => 'CANNOT_DELETE_FLASH_SALE_WITH_ORDERS',
                ], 409);
            }

            $sale->items()->delete();
            $sale->delete();

            $this->invalidateFlashSaleCache();

            return response()->json(['message' => 'Đã xóa chiến dịch Flash Sale thành công.']);
        });
    }

    public function pause(Request $request, int|string $id): JsonResponse
    {
        $sale = FlashSale::query()->findOrFail($id);
        $sale->update(['status' => 'paused']);

        FlashSaleHistory::create([
            'flash_sale_id' => $sale->id,
            'actor_id' => $request->user()?->id,
            'action' => 'paused',
            'summary' => "Tạm dừng chiến dịch {$sale->name}",
            'created_at' => now(),
        ]);

        $this->invalidateFlashSaleCache();

        return response()->json([
            'message' => 'Đã tạm dừng chiến dịch Flash Sale thành công.',
            'data' => $sale->fresh(['items.variant.product', 'histories.actor:id,name']),
        ]);
    }

    public function resume(Request $request, int|string $id): JsonResponse
    {
        $sale = FlashSale::query()->with('items')->findOrFail($id);
        if ($sale->status !== 'paused') {
            throw ValidationException::withMessages([
                'status' => 'Chỉ chiến dịch đang tạm dừng mới có thể kích hoạt lại.',
            ]);
        }

        if ($sale->end_at && $sale->end_at->lte(now())) {
            throw ValidationException::withMessages([
                'end_at' => 'Chiến dịch đã quá thời gian kết thúc, hãy cập nhật lại lịch trước khi bật lại.',
            ]);
        }

        $items = $sale->items->map(fn ($item) => [
            'product_variant_id' => $item->product_variant_id,
            'sale_price' => $item->sale_price,
            'quantity_limit' => $item->quantity_limit,
        ])->all();

        $this->assertSaleConfiguration($items, $sale->start_at, $sale->end_at, $sale->id);

        $nextStatus = ($sale->start_at && $sale->start_at->gt(now())) ? 'scheduled' : 'active';
        $sale->update(['status' => $nextStatus]);

        FlashSaleHistory::create([
            'flash_sale_id' => $sale->id,
            'actor_id' => $request->user()?->id,
            'action' => 'resumed',
            'summary' => "Kích hoạt lại chiến dịch {$sale->name} sang {$nextStatus}",
            'created_at' => now(),
        ]);

        $this->invalidateFlashSaleCache();

        return response()->json([
            'message' => 'Đã kích hoạt lại chiến dịch Flash Sale thành công.',
            'data' => $sale->fresh(['items.variant.product', 'histories.actor:id,name']),
        ]);
    }

    public function end(Request $request, int|string $id): JsonResponse
    {
        $sale = FlashSale::query()->findOrFail($id);
        $sale->update([
            'status' => 'ended',
            'end_at' => now(),
        ]);

        FlashSaleHistory::create([
            'flash_sale_id' => $sale->id,
            'actor_id' => $request->user()?->id,
            'action' => 'ended',
            'summary' => "Kết thúc chiến dịch {$sale->name}",
            'created_at' => now(),
        ]);

        $this->invalidateFlashSaleCache();

        return response()->json([
            'message' => 'Đã kết thúc chiến dịch Flash Sale thành công.',
            'data' => $sale->fresh(['items.variant.product', 'histories.actor:id,name']),
        ]);
    }

    private function invalidateFlashSaleCache(): void
    {
        Cache::forever('product_cache_version', uniqid('v', true));
        app(HomepageService::class)->clearCache();
    }

    private function validateSale(Request $request, ?int $ignoreId = null, ?FlashSale $existing = null): array
    {
        if ($request->filled('slug')) {
            $slug = Str::slug((string) $request->input('slug'));
            if ($slug === '') {
                throw ValidationException::withMessages([
                    'slug' => 'Slug phải chứa ký tự chữ hoặc số.',
                ]);
            }

            $request->merge(['slug' => $slug]);
        }

        $validated = $request->validate([
            'name' => [$ignoreId === null ? 'required' : 'sometimes', 'string', 'max:255'],
            'slug' => [
                $ignoreId === null ? 'required' : 'sometimes',
                'string',
                'max:255',
                Rule::unique('flash_sales', 'slug')->ignore($ignoreId),
            ],
            'campaign_type' => ['sometimes', Rule::in(['flash_sale', 'golden_hour'])],
            'golden_hour_slot' => ['sometimes', 'nullable', 'string', 'max:40'],
            'description' => ['sometimes', 'nullable', 'string', 'max:5000'],
            'start_at' => [$ignoreId === null ? 'required' : 'sometimes', 'date'],
            'end_at' => [$ignoreId === null ? 'required' : 'sometimes', 'date'],
            'status' => ['sometimes', Rule::in(['draft', 'scheduled', 'active', 'paused', 'ended', 'cancelled'])],
            'items' => [$ignoreId === null ? 'required' : 'sometimes', 'array', 'min:1'],
            'items.*.product_variant_id' => ['required_with:items', 'integer', 'distinct', 'exists:product_variants,id'],
            'items.*.sale_price' => ['required_with:items', 'numeric', 'gt:0'],
            'items.*.quantity_limit' => ['nullable', 'integer', 'min:1'],
            'items.*.max_per_customer' => ['nullable', 'integer', 'min:1'],
        ]);

        $startAt = $validated['start_at'] ?? $existing?->start_at;
        $endAt = $validated['end_at'] ?? $existing?->end_at;
        $now = now();

        if ($ignoreId === null && $startAt && Carbon::parse($startAt)->lt($now->copy()->subMinutes(1))) {
            throw ValidationException::withMessages([
                'start_at' => 'Thời điểm bắt đầu không được trong quá khứ.',
            ]);
        }

        if ($startAt && $endAt && ! Carbon::parse($endAt)->gt(Carbon::parse($startAt))) {
            throw ValidationException::withMessages([
                'end_at' => 'Thời điểm kết thúc phải sau thời điểm bắt đầu.',
            ]);
        }

        return $validated;
    }

    private function assertSaleConfiguration(array $items, mixed $startAt, mixed $endAt, ?int $ignoreSaleId = null): void
    {
        $variantIds = collect($items)
            ->pluck('product_variant_id')
            ->map(static fn ($id): int => (int) $id)
            ->unique()
            ->sort()
            ->values();
        $variants = ProductVariant::query()
            ->whereIn('id', $variantIds)
            ->orderBy('id')
            ->lockForUpdate()
            ->with(['product.brand', 'product.category', 'inventory'])
            ->get()
            ->keyBy('id');
        $start = Carbon::parse($startAt);
        $end = Carbon::parse($endAt);

        foreach ($items as $index => $item) {
            $variant = $variants->get((int) $item['product_variant_id']);
            $product = $variant?->product;

            if (
                ! $variant
                || ! $variant->is_active
                || $product?->status !== 'active'
                || ($product->brand !== null && ! $product->brand->is_active)
                || ($product->category !== null && ! $product->category->is_active)
            ) {
                throw new HttpResponseException(response()->json([
                    'message' => 'Sản phẩm, thương hiệu hoặc biến thể này không còn kinh doanh (TC-09.03).',
                    'code' => 'INACTIVE_PRODUCT',
                    'errors' => ["items.{$index}.product_variant_id" => ['INACTIVE_PRODUCT: Sản phẩm hoặc biến thể này không còn kinh doanh.']],
                ], 422));
            }

            $inventory = $variant->inventory;
            $availableStock = (int) ($inventory?->available_quantity ?? 0);
            if ($availableStock <= 0) {
                throw new HttpResponseException(response()->json([
                    'message' => 'Sản phẩm này đã hết hàng trong kho (TC-09.03).',
                    'code' => 'OUT_OF_STOCK',
                    'errors' => ["items.{$index}.product_variant_id" => ['OUT_OF_STOCK: Sản phẩm này đã hết hàng trong kho.']],
                ], 422));
            }

            $salePrice = (float) $item['sale_price'];
            if ($salePrice <= 0 || floor($salePrice) != $salePrice) {
                throw ValidationException::withMessages([
                    "items.{$index}.sale_price" => 'Giá Flash Sale phải là số nguyên dương VND.',
                ]);
            }

            if ($salePrice >= (float) $variant->price) {
                throw ValidationException::withMessages([
                    "items.{$index}.sale_price" => 'Giá Flash Sale phải thấp hơn giá bán hiện tại.',
                ]);
            }

            if (isset($item['quantity_limit'])) {
                $qtyLimit = (int) $item['quantity_limit'];
                if ($qtyLimit <= 0) {
                    throw ValidationException::withMessages([
                        "items.{$index}.quantity_limit" => 'Số lượng Flash Sale phải lớn hơn 0.',
                    ]);
                }
                if ($qtyLimit > $availableStock) {
                    throw ValidationException::withMessages([
                        "items.{$index}.quantity_limit" => "Số lượng Flash Sale không được vượt quá tồn khả dụng ({$availableStock}).",
                    ]);
                }
            }

            if (isset($item['quantity_limit'], $item['max_per_customer']) && $item['max_per_customer'] > $item['quantity_limit']) {
                throw ValidationException::withMessages([
                    "items.{$index}.max_per_customer" => 'Giới hạn mỗi khách không được vượt tổng suất.',
                ]);
            }

            $overlappingCampaign = DB::table('flash_sale_items')
                ->join('flash_sales', 'flash_sales.id', '=', 'flash_sale_items.flash_sale_id')
                ->where('flash_sale_items.product_variant_id', $variant->id)
                ->whereIn('flash_sales.status', ['draft', 'scheduled', 'active', 'paused'])
                ->where('flash_sales.start_at', '<', $end)
                ->where('flash_sales.end_at', '>', $start)
                ->when($ignoreSaleId !== null, fn ($query) => $query->where('flash_sales.id', '!=', $ignoreSaleId))
                ->exists();

            if ($overlappingCampaign) {
                throw new HttpResponseException(response()->json([
                    'message' => 'Phiên bản này đã thuộc một chiến dịch Flash Sale có thời gian giao nhau (TC-09.05).',
                    'code' => 'FS_OVERLAP',
                    'errors' => ["items.{$index}.product_variant_id" => ['FS_OVERLAP: Phiên bản này đã thuộc một chiến dịch Flash Sale có thời gian giao nhau.']],
                ], 409));
            }
        }
    }
}
