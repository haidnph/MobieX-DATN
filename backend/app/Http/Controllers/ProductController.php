<?php

namespace App\Http\Controllers;

use App\Models\Attribute;
use App\Models\AttributeValue;
use App\Models\Brand;
use App\Models\Category;
use App\Models\FlashSaleItem;
use App\Models\HomepageSection;
use App\Models\InventoryTransaction;
use App\Models\Product;
use App\Models\ProductSpecification;
use App\Models\ProductSpecificationDefinition;
use App\Models\ProductStatusHistory;
use App\Models\ProductVariant;
use App\Services\HomepageService;
use App\Services\MediaStorageService;
use App\Services\ProductComparisonService;
use App\Services\Search\SearchIntentParser;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

class ProductController extends Controller
{
    /**
     * Tạo SKU duy nhất cho biến thể.
     */
    private function generateVariantSku(Product $product, ?string $requestedSku = null): string
    {
        if (! empty($requestedSku)) {
            $sku = strtoupper(trim($requestedSku));

            if (ProductVariant::where('sku', $sku)->exists()) {
                throw ValidationException::withMessages([
                    'sku' => ['SKU này đã tồn tại. Vui lòng sử dụng SKU khác.'],
                ]);
            }

            return $sku;
        }

        $source = Str::ascii($product->slug ?: $product->name);
        $cleanCode = strtoupper(substr(
            preg_replace('/[^A-Za-z0-9]/', '', $source) ?: 'PRODUCT',
            0,
            8
        ));

        $baseSku = "MBX-{$cleanCode}-STD-{$product->id}";
        $sku = $baseSku;
        $suffix = 1;

        while (ProductVariant::where('sku', $sku)->exists()) {
            $sku = $baseSku.'-'.$suffix;
            $suffix++;
        }

        return $sku;
    }

    /**
     * Tạo SKU tự động dựa trên các giá trị thuộc tính của biến thể.
     */
    private function generateVariantSkuFromAttributes(Product $product, $attributeValues): string
    {
        $productCode = strtoupper(substr(
            preg_replace('/[^A-Za-z0-9]/', '', Str::ascii($product->slug ?: $product->name)) ?: 'PRODUCT',
            0,
            8
        ));

        $attributeCodes = $attributeValues->map(function ($item) {
            $source = $item->code ?: $item->value;

            return strtoupper(
                preg_replace('/[^A-Za-z0-9]/', '', Str::ascii($source)) ?: 'VALUE'
            );
        })->implode('-');

        $baseSku = "MBX-{$productCode}-{$attributeCodes}";
        $baseSku = substr($baseSku, 0, 45);

        $sku = $baseSku;
        $suffix = 1;

        while (ProductVariant::where('sku', $sku)->exists()) {
            $ending = '-'.$suffix;
            $sku = substr($baseSku, 0, 50 - strlen($ending)).$ending;
            $suffix++;
        }

        return $sku;
    }

    /**
     * Resolve attribute values from either attribute_value_ids or dynamic { name, value } pairs.
     */
    private function resolveVariantAttributeValues(array $variantData, string $errorPrefix): \Illuminate\Support\Collection
    {
        if (! empty($variantData['attribute_value_ids'])) {
            $attributeValueIds = array_map('intval', $variantData['attribute_value_ids']);
            if (count($attributeValueIds) !== count(array_unique($attributeValueIds))) {
                throw ValidationException::withMessages([
                    "{$errorPrefix}.attribute_value_ids" => [
                        'Không được chọn trùng giá trị thuộc tính trong cùng một biến thể.',
                    ],
                ]);
            }

            $attributeValues = AttributeValue::with('attribute')
                ->whereIn('id', $attributeValueIds)
                ->get();

            if ($attributeValues->count() !== count($attributeValueIds)) {
                throw ValidationException::withMessages([
                    "{$errorPrefix}.attribute_value_ids" => [
                        'Có giá trị thuộc tính không tồn tại.',
                    ],
                ]);
            }

            if ($attributeValues->contains(fn ($value) => ! $value->is_active)) {
                throw ValidationException::withMessages([
                    "{$errorPrefix}.attribute_value_ids" => [
                        'Không thể sử dụng giá trị thuộc tính đã bị vô hiệu hóa.',
                    ],
                ]);
            }

            return $attributeValues;
        }

        $dynamicAttributes = $variantData['attributes'] ?? [];
        if (empty($dynamicAttributes)) {
            throw ValidationException::withMessages([
                "{$errorPrefix}.attributes" => ['Biến thể phải có ít nhất một thuộc tính.'],
            ]);
        }

        $resolved = collect();
        $seenAttrNames = [];

        foreach ($dynamicAttributes as $entry) {
            $attrName = trim((string) ($entry['name'] ?? ''));
            $attrValue = trim((string) ($entry['value'] ?? ''));

            if ($attrName === '' || $attrValue === '') {
                throw ValidationException::withMessages([
                    "{$errorPrefix}.attributes" => ['Tên và giá trị thuộc tính không được để trống.'],
                ]);
            }

            $normalizedAttrName = mb_strtolower($attrName);
            if (isset($seenAttrNames[$normalizedAttrName])) {
                throw ValidationException::withMessages([
                    "{$errorPrefix}.attributes" => ["Thuộc tính \"{$attrName}\" bị lặp lại trong cùng biến thể."],
                ]);
            }
            $seenAttrNames[$normalizedAttrName] = true;

            $attrCode = Str::slug($attrName, '_') ?: 'attr_'.substr(md5($attrName), 0, 8);
            $attribute = Attribute::query()
                ->whereRaw('LOWER(name) = ?', [$normalizedAttrName])
                ->orWhere('code', $attrCode)
                ->first();

            if (! $attribute) {
                $isColor = str_contains($normalizedAttrName, 'màu') || str_contains($normalizedAttrName, 'color');
                $attribute = Attribute::create([
                    'name' => $attrName,
                    'code' => $attrCode,
                    'type' => $isColor ? 'color' : 'select',
                    'display_type' => $isColor ? 'color' : 'button',
                    'sort_order' => 0,
                    'is_active' => true,
                    'status' => true,
                ]);
            } elseif (! $attribute->is_active || ! $attribute->status) {
                $attribute->update(['is_active' => true, 'status' => true]);
            }

            $normalizedVal = mb_strtolower($attrValue);
            $valCode = Str::slug($attrValue, '_') ?: 'val_'.substr(md5($attrValue), 0, 8);
            $valueRecord = AttributeValue::query()
                ->where('attribute_id', $attribute->id)
                ->where(function ($q) use ($normalizedVal, $valCode): void {
                    $q->whereRaw('LOWER(value) = ?', [$normalizedVal])
                        ->orWhere('code', $valCode);
                })
                ->first();

            if (! $valueRecord) {
                $uniqueValCode = $valCode;
                $suffix = 1;
                while (AttributeValue::where('attribute_id', $attribute->id)->where('code', $uniqueValCode)->exists()) {
                    $uniqueValCode = $valCode.'_'.$suffix;
                    $suffix++;
                }

                $valueRecord = AttributeValue::create([
                    'attribute_id' => $attribute->id,
                    'code' => $uniqueValCode,
                    'value' => $attrValue,
                    'sort_order' => 0,
                    'is_active' => true,
                    'status' => true,
                ]);
            } elseif (! $valueRecord->is_active || ! $valueRecord->status) {
                $valueRecord->update(['is_active' => true, 'status' => true]);
            }

            $valueRecord->setRelation('attribute', $attribute);
            $resolved->push($valueRecord);
        }

        return $resolved;
    }

    /**
     * Validate combination uniqueness and create a ProductVariant + Inventory.
     */
    private function createVariantForProduct(
        Product $product,
        array $variantData,
        string $errorPrefix,
        array &$seenCombinations
    ): ProductVariant {
        $this->assertValidComparePrice(
            (float) $variantData['price'],
            isset($variantData['compare_price']) ? (float) $variantData['compare_price'] : null,
            "{$errorPrefix}.compare_price"
        );

        $attributeValues = $this->resolveVariantAttributeValues($variantData, $errorPrefix);

        $attributeIds = $attributeValues->pluck('attribute_id');
        if ($attributeIds->unique()->count() !== $attributeIds->count()) {
            throw ValidationException::withMessages([
                "{$errorPrefix}.attribute_value_ids" => [
                    'Một biến thể không được chọn nhiều giá trị của cùng một thuộc tính.',
                ],
            ]);
        }

        $combinationKey = $attributeValues->pluck('id')->sort()->implode('-');
        if (isset($seenCombinations[$combinationKey])) {
            throw ValidationException::withMessages([
                "{$errorPrefix}.attribute_value_ids" => [
                    'Tổ hợp thuộc tính này đã được khai báo ở biến thể khác.',
                ],
            ]);
        }
        $seenCombinations[$combinationKey] = true;

        if (! empty($variantData['sku'])) {
            $sku = strtoupper(trim((string) $variantData['sku']));
            if (ProductVariant::where('sku', $sku)->exists()) {
                throw ValidationException::withMessages([
                    "{$errorPrefix}.sku" => ["SKU \"{$sku}\" đã tồn tại trong hệ thống."],
                ]);
            }
        } else {
            $sku = $this->generateVariantSkuFromAttributes($product, $attributeValues);
        }

        $optionSignature = $attributeValues
            ->sortBy('attribute_id')
            ->map(fn ($value) => $value->attribute->name.': '.$value->value)
            ->implode(' | ');

        $sortedIds = $attributeValues->pluck('id')->map('intval')->sort()->values()->all();
        $comboHash = ! empty($sortedIds) ? hash('sha256', implode(',', $sortedIds)) : null;
        $isActive = array_key_exists('is_active', $variantData) ? (bool) $variantData['is_active'] : true;

        $variant = $product->variants()->create([
            'sku' => $sku,
            'option_signature' => $optionSignature,
            'combination_hash' => $comboHash,
            'price' => $variantData['price'],
            'compare_price' => $variantData['compare_price'] ?? null,
            'cost_price' => $variantData['cost_price'] ?? null,
            'is_active' => $isActive,
            'status' => $isActive ? 'active' : 'inactive',
        ]);

        $syncData = [];
        foreach ($attributeValues as $attributeValue) {
            $syncData[$attributeValue->id] = ['attribute_id' => $attributeValue->attribute_id];
        }
        $variant->attributeValues()->sync($syncData);

        $quantity = (int) ($variantData['quantity'] ?? 0);
        $minStock = (int) ($variantData['min_stock'] ?? 5);

        $variant->inventory()->create([
            'on_hand_quantity' => $quantity,
            'reserved_quantity' => 0,
            'min_stock' => $minStock,
        ]);

        if ($quantity > 0) {
            $this->createInventoryTransaction(
                $variant,
                $quantity,
                'import',
                $product->id,
                'Nhập tồn kho ban đầu khi tạo biến thể sản phẩm'
            );
        }

        return $variant;
    }

    /**
     * Xác định sản phẩm có thuộc nhóm phụ kiện hay không.
     */
    private function isAccessoryCategory(?int $categoryId): bool
    {
        if (! $categoryId) {
            return false;
        }

        $accessoryCategory = Category::where('name', 'Phụ kiện')
            ->whereNull('parent_id')
            ->first();

        if (! $accessoryCategory) {
            return false;
        }

        $selectedCategory = Category::find($categoryId);

        if (! $selectedCategory) {
            return false;
        }

        return (int) $selectedCategory->id === (int) $accessoryCategory->id
            || (int) $selectedCategory->parent_id === (int) $accessoryCategory->id;
    }

    /**
     * Lấy danh sách ID danh mục bao gồm danh mục hiện tại và tất cả các danh mục con cháu.
     */
    private function getAllCategoryIdsRecursively(int $categoryId, bool $onlyActive = true, array $visited = []): array
    {
        if (in_array($categoryId, $visited, true)) {
            return [];
        }

        if ($onlyActive) {
            $isActive = Category::where('id', $categoryId)->where('status', true)->exists();
            if (! $isActive) {
                return [];
            }
        }

        $visited[] = $categoryId;
        $ids = [$categoryId];

        $childQuery = Category::where('parent_id', $categoryId);
        if ($onlyActive) {
            $childQuery->where('status', true);
        }

        foreach ($childQuery->pluck('id')->toArray() as $childId) {
            $ids = array_merge($ids, $this->getAllCategoryIdsRecursively((int) $childId, $onlyActive, $visited));
        }

        return array_values(array_unique($ids));
    }

    /**
     * Ghi lịch sử điều chỉnh tồn kho.
     */
    private function createInventoryTransaction(
        ProductVariant $variant,
        int $quantity,
        string $type,
        int $productId,
        string $note
    ): void {
        if ($quantity <= 0) {
            return;
        }

        InventoryTransaction::create([
            'product_variant_id' => $variant->id,
            'user_id' => Auth::id(),
            'type' => $type,
            'quantity_delta' => in_array($type, ['export', 'dispatch'], true) ? -$quantity : $quantity,
            'unit_cost' => $variant->cost_price,
            'reference_type' => 'product_update',
            'reference_id' => $productId,
            'idempotency_key' => 'tx_'.(string) Str::uuid(),
            'note' => $note,
        ]);
    }

    /**
     * Replace a product's ad-hoc technical specifications from its product form.
     *
     * Specification definitions remain an internal data normalization detail so
     * existing catalog detail and comparison reads continue to work. They are
     * created from the entered name rather than managed in a separate module.
     *
     * @param  array<int, array{name: string, value: string, sort_order?: int}>  $specifications
     */
    private function replaceProductSpecifications(Product $product, array $specifications): void
    {
        $product->specifications()->delete();

        foreach ($specifications as $index => $specification) {
            $name = trim($specification['name']);
            $code = Str::slug($name);

            $definition = ProductSpecificationDefinition::firstOrCreate(
                ['code' => $code !== '' ? $code : 'spec_'.Str::random(12)],
                [
                    'name' => $name,
                    'value_type' => 'text',
                    'applies_to' => 'all',
                    'is_comparable' => true,
                    'is_active' => true,
                ],
            );

            $product->specifications()->create([
                'specification_definition_id' => $definition->id,
                'value_text' => trim($specification['value']),
                'sort_order' => $specification['sort_order'] ?? $index,
            ]);
        }
    }

    private function applyWordPrefixWhere($query, string $column, string $term): void
    {
        $lower = mb_strtolower(trim($term), 'UTF-8');
        if ($lower === '') {
            return;
        }

        $query->where(function ($wq) use ($column, $lower) {
            $wq->whereRaw("LOWER({$column}) LIKE ?", ["{$lower}%"])
                ->orWhereRaw("LOWER({$column}) LIKE ?", ["% {$lower}%"])
                ->orWhereRaw("LOWER({$column}) LIKE ?", ["%-{$lower}%"])
                ->orWhereRaw("LOWER({$column}) LIKE ?", ["%/{$lower}%"])
                ->orWhereRaw("LOWER({$column}) LIKE ?", ["%({$lower}%"]);
        });
    }

    private function applySearchTermMatch($query, string $term, ?string $rawFallback = null): void
    {
        $clean = trim($term);
        if ($clean === '') {
            return;
        }

        $ascii = \App\Services\Search\SearchSynonyms::stripAccents($clean);
        $slugTerm = Str::slug($ascii);
        $isShort = mb_strlen($clean, 'UTF-8') <= 3;

        $query->where(function ($mq) use ($clean, $ascii, $slugTerm, $rawFallback, $isShort) {
            if ($isShort) {
                $this->applyWordPrefixWhere($mq, 'products.name', $clean);
                if ($ascii !== '' && $ascii !== $clean) {
                    $mq->orWhere(fn ($aq) => $this->applyWordPrefixWhere($aq, 'products.name', $ascii));
                }
                if ($slugTerm !== '') {
                    $mq->orWhere(fn ($sq) => $this->applyWordPrefixWhere($sq, 'products.slug', $slugTerm));
                }
                $mq->orWhereHas('brand', fn ($b) => $b->where('status', true)->where(function ($bq) use ($clean, $slugTerm) {
                    $this->applyWordPrefixWhere($bq, 'brands.name', $clean);
                    if ($slugTerm !== '') {
                        $bq->orWhere(fn ($bs) => $this->applyWordPrefixWhere($bs, 'brands.slug', $slugTerm));
                    }
                }));
                $mq->orWhereHas('category', fn ($c) => $c->where('status', true)->where(function ($cq) use ($clean, $slugTerm) {
                    $this->applyWordPrefixWhere($cq, 'categories.name', $clean);
                    if ($slugTerm !== '') {
                        $cq->orWhere(fn ($cs) => $this->applyWordPrefixWhere($cs, 'categories.slug', $slugTerm));
                    }
                }));
                $mq->orWhereHas('variants', fn ($v) => $v->where('is_active', true)->where(
                    fn ($vq) => $this->applyWordPrefixWhere($vq, 'product_variants.sku', $clean)
                ));
            } else {
                $mq->where('products.name', 'like', "%{$clean}%")
                    ->orWhere('products.slug', 'like', "%{$clean}%")
                    ->orWhere('products.description', 'like', "%{$clean}%")
                    ->orWhereHas('brand', fn ($b) => $b->where('status', true)->where(function ($bq) use ($clean, $slugTerm) {
                        $bq->where('name', 'like', "%{$clean}%")
                            ->orWhere('slug', 'like', "%{$slugTerm}%");
                    }))
                    ->orWhereHas('category', fn ($c) => $c->where('status', true)->where(function ($cq) use ($clean, $slugTerm) {
                        $cq->where('name', 'like', "%{$clean}%")
                            ->orWhere('slug', 'like', "%{$slugTerm}%");
                    }))
                    ->orWhereHas('variants', fn ($v) => $v->where('is_active', true)->where('sku', 'like', "%{$clean}%"));

                if ($rawFallback && $rawFallback !== $clean) {
                    $mq->orWhere('products.name', 'like', "%{$rawFallback}%");
                }
                if ($ascii !== '' && $ascii !== $clean) {
                    $mq->orWhere('products.name', 'like', "%{$ascii}%");
                }
                if ($slugTerm !== '' && $slugTerm !== $clean) {
                    $mq->orWhere('products.slug', 'like', "%{$slugTerm}%");
                }
            }
        });
    }

    /**
     * Trả về gợi ý đa tầng (sản phẩm, thương hiệu, danh mục, bí danh, sửa lỗi) cho autocomplete.
     */
    private function searchSuggestions(string $rawKeyword)
    {
        $keyword = trim($rawKeyword);
        $parser = new SearchIntentParser;
        $intent = $parser->parse($keyword);

        $effectiveTerm = $intent->modelAlias ?: ($intent->normalizedQuery ?: $keyword);
        $cleanLower = mb_strtolower($effectiveTerm, 'UTF-8');
        $slugKeyword = Str::slug(\App\Services\Search\SearchSynonyms::stripAccents($effectiveTerm));
        $tokens = ! empty($intent->searchTokens) ? $intent->searchTokens : array_filter(preg_split('/\s+/', $effectiveTerm), fn ($t) => mb_strlen($t) > 0);
        $isShortKeyword = mb_strlen($keyword, 'UTF-8') <= 3;

        // 1. Gợi ý thương hiệu trùng khớp (kể cả brand từ intent)
        $brandQuery = Brand::query()->where('status', true)->where('is_active', true);
        if ($intent->brandId) {
            $brandQuery->where(function ($bq) use ($intent, $keyword, $slugKeyword, $isShortKeyword) {
                $bq->where('id', $intent->brandId);
                if ($isShortKeyword) {
                    $bq->orWhere(fn ($q) => $this->applyWordPrefixWhere($q, 'brands.name', $keyword));
                } else {
                    $bq->orWhere('name', 'like', "%{$keyword}%")
                        ->orWhere('slug', 'like', "%{$slugKeyword}%");
                }
            });
        } else {
            $brandQuery->where(function ($bq) use ($keyword, $slugKeyword, $isShortKeyword) {
                if ($isShortKeyword) {
                    $this->applyWordPrefixWhere($bq, 'brands.name', $keyword);
                    if ($slugKeyword !== '') {
                        $bq->orWhere(fn ($q) => $this->applyWordPrefixWhere($q, 'brands.slug', $slugKeyword));
                    }
                } else {
                    $bq->where('name', 'like', "%{$keyword}%")
                        ->orWhere('slug', 'like', "%{$slugKeyword}%");
                }
            });
        }
        $brands = $brandQuery
            ->withCount(['products' => fn ($pq) => $pq->whereIn('status', ['active', 'out_of_stock'])])
            ->limit(3)
            ->get(['id', 'name', 'slug', 'logo_path']);

        // 2. Gợi ý danh mục trùng khớp (kể cả category từ intent)
        $categoryQuery = Category::query()->where('status', true)->where('is_active', true);
        if ($intent->categoryId) {
            $categoryQuery->where(function ($cq) use ($intent, $keyword, $slugKeyword, $isShortKeyword) {
                $cq->where('id', $intent->categoryId);
                if ($isShortKeyword) {
                    $cq->orWhere(fn ($q) => $this->applyWordPrefixWhere($q, 'categories.name', $keyword));
                } else {
                    $cq->orWhere('name', 'like', "%{$keyword}%")
                        ->orWhere('slug', 'like', "%{$slugKeyword}%");
                }
            });
        } else {
            $categoryQuery->where(function ($cq) use ($keyword, $slugKeyword, $isShortKeyword) {
                if ($isShortKeyword) {
                    $this->applyWordPrefixWhere($cq, 'categories.name', $keyword);
                    if ($slugKeyword !== '') {
                        $cq->orWhere(fn ($q) => $this->applyWordPrefixWhere($q, 'categories.slug', $slugKeyword));
                    }
                } else {
                    $cq->where('name', 'like', "%{$keyword}%")
                        ->orWhere('slug', 'like', "%{$slugKeyword}%");
                }
            });
        }
        $categories = $categoryQuery
            ->withCount(['products' => fn ($pq) => $pq->whereIn('status', ['active', 'out_of_stock'])])
            ->limit(3)
            ->get(['id', 'name', 'slug', 'parent_id']);

        // 3. Gợi ý sản phẩm phù hợp nhất (chỉ lấy sản phẩm đang kinh doanh)
        $productQuery = Product::query()
            ->where('status', 'active')
            ->where(function ($q) {
                $q->whereNull('brand_id')
                    ->orWhereHas('brand', fn ($bq) => $bq->where('status', true));
            })
            ->where(function ($q) {
                $q->whereNull('category_id')
                    ->orWhereHas('category', fn ($cq) => $cq->where('status', true));
            });

        // Apply detected brand/category if found
        if ($intent->brandId) {
            $productQuery->where('brand_id', $intent->brandId);
        }
        if ($intent->categoryId) {
            $catIds = $this->getAllCategoryIdsRecursively($intent->categoryId);
            $productQuery->whereIn('category_id', $catIds);
        }

        // Apply search keyword matching (word-prefix for short terms, full match for >= 4 chars)
        if ($effectiveTerm !== '') {
            $productQuery->where(function ($sub) use ($effectiveTerm, $tokens, $keyword) {
                $this->applySearchTermMatch($sub, $effectiveTerm, $keyword);

                if (count($tokens) > 1) {
                    $sub->orWhere(function ($tokenQuery) use ($tokens) {
                        foreach ($tokens as $token) {
                            $this->applySearchTermMatch($tokenQuery, $token);
                        }
                    });
                }
            });
        }

        $totalCount = (clone $productQuery)->count();

        // Relevance ordering
        $aliasLower = $intent->modelAlias ? mb_strtolower($intent->modelAlias, 'UTF-8') : '';
        $products = $productQuery
            ->with([
                'brand:id,name,slug',
                'category:id,name,slug',
                'images' => fn ($iq) => $iq->select('id', 'product_id', 'image_path', 'is_primary')->orderBy('sort_order'),
                'variants' => fn ($vq) => $vq
                    ->where('is_active', true)
                    ->select('id', 'product_id', 'price', 'compare_price', 'is_active'),
            ])
            ->orderByRaw(
                'CASE 
                    WHEN ? != "" AND LOWER(products.name) LIKE ? THEN 150
                    WHEN LOWER(products.name) = ? THEN 100
                    WHEN LOWER(products.name) LIKE ? THEN 80
                    WHEN LOWER(products.name) LIKE ? THEN 60
                    ELSE 10 
                END DESC',
                [
                    $aliasLower,
                    $aliasLower ? "%{$aliasLower}%" : '',
                    $cleanLower,
                    "{$cleanLower}%",
                    "%{$cleanLower}%",
                ]
            )
            ->latest('products.id')
            ->limit(5)
            ->get(['id', 'name', 'slug', 'category_id', 'brand_id', 'status']);

        return response()->json([
            'status' => true,
            'message' => 'Gợi ý tìm kiếm thành công',
            'data' => [
                'keyword' => $keyword,
                'intent' => $intent->toArray(),
                'has_typo' => $intent->hasTypo,
                'suggested_query' => $intent->suggestedQuery,
                'model_alias' => $intent->modelAlias,
                'products' => $products,
                'brands' => $brands,
                'categories' => $categories,
                'total' => $totalCount,
            ],
        ], 200);
    }

    /**
     * API hiển thị danh sách sản phẩm.
     */
    public function index(Request $request, ProductComparisonService $comparison)
    {
        if ($request->filled('q') && ! $request->filled('keyword')) {
            $request->merge(['keyword' => $request->q]);
        } elseif ($request->filled('search') && ! $request->filled('keyword')) {
            $request->merge(['keyword' => $request->search]);
        }

        $validated = $request->validate([
            'keyword' => 'nullable|string|max:255',
            'brand_id' => 'nullable',
            'category_id' => 'nullable|integer|exists:categories,id',
            'min_price' => 'nullable|numeric|min:0',
            'max_price' => 'nullable|numeric|min:0',
            'ram' => 'nullable|string|max:50',
            'storage' => 'nullable|string|max:50',
            'status' => 'nullable|in:draft,active,inactive,out_of_stock',
            'sort_by' => 'nullable|string|in:relevance,price_asc,price_desc,newest,oldest,name_asc,name_desc,popular',
            'per_page' => 'nullable|integer|min:1|max:100',
            'suggest' => 'nullable|boolean',
            'exclude_criteria' => 'nullable|string|max:255',
        ]);

        if ($request->boolean('suggest')) {
            if (empty($validated['keyword'])) {
                return response()->json([
                    'status' => true,
                    'message' => 'Từ khóa tìm kiếm trống',
                    'data' => [
                        'keyword' => '',
                        'products' => [],
                        'brands' => [],
                        'categories' => [],
                        'total' => 0,
                    ],
                ], 200);
            }

            return $this->searchSuggestions($validated['keyword']);
        }

        $query = Product::whereIn('status', ['active', 'out_of_stock'])
            ->where(function ($q) {
                $q->whereNull('brand_id')
                    ->orWhereHas('brand', fn ($bq) => $bq->where('status', true));
            })
            ->where(function ($q) {
                $q->whereNull('category_id')
                    ->orWhereHas('category', fn ($cq) => $cq->where('status', true));
            })
            ->with([
                'brand',
                'category',
                'variants' => fn ($variantQuery) => $variantQuery->where('is_active', true),
                'variants.inventory',
                'variants.attributeValues.attribute',
                'images',
            ])
            ->withCount(['reviews as reviews_count' => fn ($rq) => $rq->where('status', 'approved')])
            ->withAvg(['reviews as reviews_avg_rating' => fn ($rq) => $rq->where('status', 'approved')], 'rating');

        $intent = null;
        $excludeCriteria = ! empty($validated['exclude_criteria'])
            ? array_filter(array_map('trim', explode(',', (string) $validated['exclude_criteria'])))
            : [];

        if (! empty($validated['keyword'])) {
            $rawKeyword = trim($validated['keyword']);
            $parser = new SearchIntentParser;
            $intent = $parser->parse($rawKeyword);

            $effectiveTerm = $intent->modelAlias ?: ($intent->normalizedQuery ?: '');
            $tokens = ! empty($intent->searchTokens) ? $intent->searchTokens : array_filter(preg_split('/\s+/', $effectiveTerm), fn ($t) => mb_strlen($t) > 0);
            $slugKeyword = Str::slug($effectiveTerm);

            if ($effectiveTerm !== '') {
                $query->where(function ($sub) use ($effectiveTerm, $tokens, $rawKeyword) {
                    $this->applySearchTermMatch($sub, $effectiveTerm, $rawKeyword);

                    // Khớp đa từ (multi-token): mỗi từ khóa đều phải xuất hiện trên sản phẩm hoặc thuộc tính liên quan
                    if (count($tokens) > 1) {
                        $sub->orWhere(function ($tokenQuery) use ($tokens) {
                            foreach ($tokens as $token) {
                                $this->applySearchTermMatch($tokenQuery, $token);
                            }
                        });
                    }
                });
            }
        }

        // Lọc theo thương hiệu (hỗ trợ single id, mảng id hoặc chuỗi phân cách bởi dấu phẩy, hoặc từ intent)
        if (! empty($validated['brand_id'])) {
            $rawBrand = $validated['brand_id'];
            if (is_array($rawBrand)) {
                $brandIds = array_filter(array_map('intval', $rawBrand));
            } else {
                $brandIds = array_filter(array_map('intval', explode(',', (string) $rawBrand)));
            }
            if (! empty($brandIds)) {
                $query->whereIn('brand_id', $brandIds);
            }
        } elseif ($intent && $intent->brandId && ! in_array('brand', $excludeCriteria)) {
            $query->where('brand_id', $intent->brandId);
        }

        // Lọc theo danh mục (hỗ trợ phân cấp đệ quy hoặc từ intent)
        if (! empty($validated['category_id'])) {
            $categoryId = (int) $validated['category_id'];
            $categoryIds = $this->getAllCategoryIdsRecursively($categoryId);
            $query->whereIn('category_id', $categoryIds);
        } elseif ($intent && $intent->categoryId && ! in_array('category', $excludeCriteria)) {
            $categoryIds = $this->getAllCategoryIdsRecursively($intent->categoryId);
            $query->whereIn('category_id', $categoryIds);
        }

        // Lọc thông số kỹ thuật (Hardware Specs) từ Search Intent
        if ($intent && ! empty($intent->specs) && ! in_array('spec', $excludeCriteria)) {
            // Dung lượng pin (battery)
            if (! empty($intent->specs['battery_min'])) {
                $minBattery = (int) $intent->specs['battery_min'];
                $query->where(function ($bq) use ($minBattery) {
                    $bq->whereHas('specifications', function ($sq) use ($minBattery) {
                        $sq->whereHas('definition', fn ($dq) => $dq->where('code', 'battery_capacity'))
                            ->where('numeric_value', '>=', $minBattery);
                    })->orWhere('products.description', 'like', '%pin%');
                });
            }

            // Công suất sạc (wattage)
            if (! empty($intent->specs['charging_wattage'])) {
                $watt = (int) $intent->specs['charging_wattage'];
                $query->where(function ($wq) use ($watt) {
                    $wq->whereHas('specifications', function ($sq) use ($watt) {
                        $sq->whereHas('definition', fn ($dq) => $dq->where('code', 'charging_power'))
                            ->where('numeric_value', '>=', $watt);
                    })
                        ->orWhere('products.name', 'like', "%{$watt}W%")
                        ->orWhere('products.name', 'like', "%{$watt} W%")
                        ->orWhere('products.description', 'like', "%{$watt}W%")
                        ->orWhere('products.description', 'like', "%{$watt} W%");
                });
            }

            // Tần số quét (refresh rate)
            if (! empty($intent->specs['refresh_rate'])) {
                $hz = (int) $intent->specs['refresh_rate'];
                $query->where(function ($hq) use ($hz) {
                    $hq->whereHas('specifications', function ($sq) use ($hz) {
                        $sq->whereHas('definition', fn ($dq) => $dq->where('code', 'display_resolution'))
                            ->where('value_text', 'like', "%{$hz}Hz%");
                    })
                        ->orWhere('products.name', 'like', "%{$hz}Hz%")
                        ->orWhere('products.description', 'like', "%{$hz}Hz%");
                });
            }

            // Vi xử lý (chipset)
            if (! empty($intent->specs['chipset'])) {
                $chip = $intent->specs['chipset'];
                $query->where(function ($cq) use ($chip) {
                    $cq->whereHas('specifications', function ($sq) use ($chip) {
                        $sq->whereHas('definition', fn ($dq) => $dq->where('code', 'chipset'))
                            ->where('value_text', 'like', "%{$chip}%");
                    })
                        ->orWhere('products.name', 'like', "%{$chip}%")
                        ->orWhere('products.description', 'like', "%{$chip}%");
                });
            }

            // Cổng kết nối (connector_type)
            if (! empty($intent->specs['connector_type'])) {
                $conn = $intent->specs['connector_type'];
                $query->where(function ($cq) use ($conn) {
                    $cq->whereHas('specifications', function ($sq) use ($conn) {
                        $sq->whereHas('definition', fn ($dq) => $dq->where('code', 'connector_type'))
                            ->where('value_text', 'like', "%{$conn}%");
                    })
                        ->orWhere('products.name', 'like', "%{$conn}%")
                        ->orWhere('products.description', 'like', "%{$conn}%");
                });
            }

            // Chiều dài cáp (cable_length)
            if (! empty($intent->specs['cable_length'])) {
                $len = $intent->specs['cable_length'];
                $query->where(function ($lq) use ($len) {
                    $lq->whereHas('specifications', function ($sq) use ($len) {
                        $sq->whereHas('definition', fn ($dq) => $dq->where('code', 'cable_length'))
                            ->where('numeric_value', '>=', $len);
                    })
                        ->orWhere('products.name', 'like', "%{$len}m%")
                        ->orWhere('products.name', 'like', "%{$len} m%")
                        ->orWhere('products.description', 'like', "%{$len}m%");
                });
            }
        }

        // Lọc nhu cầu sử dụng (Needs / Use Cases)
        if ($intent && ! empty($intent->intents) && ! in_array('need', $excludeCriteria)) {
            if (in_array('gaming', $intent->intents)) {
                $query->where(function ($gq) {
                    $gq->where('products.name', 'like', '%gaming%')
                        ->orWhere('products.description', 'like', '%gaming%')
                        ->orWhere('products.description', 'like', '%chơi game%')
                        ->orWhereHas('specifications', function ($sq) {
                            $sq->where(function ($dq) {
                                $dq->where('value_text', 'like', '%Snapdragon 8%')
                                    ->orWhere('value_text', 'like', '%A18%')
                                    ->orWhere('value_text', 'like', '%A17%')
                                    ->orWhere('value_text', 'like', '%A16%')
                                    ->orWhere('value_text', 'like', '%120Hz%');
                            });
                        });
                });
            }

            if (in_array('photography', $intent->intents)) {
                $query->where(function ($pq) {
                    $pq->where('products.name', 'like', '%camera%')
                        ->orWhere('products.name', 'like', '%pro%')
                        ->orWhere('products.name', 'like', '%ultra%')
                        ->orWhere('products.description', 'like', '%camera%')
                        ->orWhere('products.description', 'like', '%chụp ảnh%')
                        ->orWhereHas('specifications', fn ($sq) => $sq->whereHas('definition', fn ($d) => $d->whereIn('code', ['rear_camera', 'front_camera'])));
                });
            }
        }

        if (! empty($validated['status'])) {
            $query->where('status', $validated['status']);
        } else {
            $user = Auth::guard('sanctum')->user() ?? Auth::user();
            $isAdmin = $user && (
                (method_exists($user, 'hasRole') && $user->hasRole('admin')) ||
                (method_exists($user, 'hasPermission') && ($user->hasPermission('products.manage') || $user->hasPermission('products.view')))
            );

            if (! $isAdmin) {
                $query->where('status', 'active');
            }
        }

        // Biến thể: Giá, RAM, Storage (hợp nhất từ request và search intent)
        $targetMinPrice = $validated['min_price'] ?? (($intent && ! in_array('price', $excludeCriteria)) ? $intent->minPrice : null);
        $targetMaxPrice = $validated['max_price'] ?? (($intent && ! in_array('price', $excludeCriteria)) ? $intent->maxPrice : null);
        $targetRam = $validated['ram'] ?? (($intent && ! in_array('ram', $excludeCriteria)) ? $intent->ram : null);
        $targetStorage = $validated['storage'] ?? (($intent && ! in_array('storage', $excludeCriteria)) ? $intent->storage : null);

        $nowStr = now()->format('Y-m-d H:i:s');
        $effectivePriceExpr = "COALESCE(
            (SELECT fsi.sale_price FROM flash_sale_items fsi
             JOIN flash_sales fs ON fs.id = fsi.flash_sale_id
             WHERE fsi.product_variant_id = product_variants.id
               AND fs.status IN ('scheduled', 'active')
               AND fs.start_at <= '{$nowStr}' AND fs.end_at > '{$nowStr}'
               AND (fsi.quantity_limit IS NULL OR (fsi.quantity_limit - fsi.quantity_reserved - fsi.quantity_sold) > 0)
             LIMIT 1),
            product_variants.price
        )";

        $hasVariantFilters =
            isset($targetMinPrice) ||
            isset($targetMaxPrice) ||
            ! empty($targetRam) ||
            ! empty($targetStorage);

        if ($hasVariantFilters) {
            $query->whereHas('variants', function ($variantQuery) use ($targetMinPrice, $targetMaxPrice, $targetRam, $targetStorage, $effectivePriceExpr) {
                if (isset($targetMinPrice)) {
                    $variantQuery->whereRaw("{$effectivePriceExpr} >= CAST(? AS NUMERIC)", [(float) $targetMinPrice]);
                }

                if (isset($targetMaxPrice)) {
                    $variantQuery->whereRaw("{$effectivePriceExpr} <= CAST(? AS NUMERIC)", [(float) $targetMaxPrice]);
                }

                if (! empty($targetRam)) {
                    $variantQuery->whereHas('attributeValues', function ($valueQuery) use ($targetRam) {
                        $valueQuery->where('value', $targetRam)
                            ->whereHas('attribute', function ($attributeQuery) {
                                $attributeQuery->where('code', 'ram');
                            });
                    });
                }

                if (! empty($targetStorage)) {
                    $variantQuery->whereHas('attributeValues', function ($valueQuery) use ($targetStorage) {
                        $valueQuery->where('value', $targetStorage)
                            ->whereHas('attribute', function ($attributeQuery) {
                                $attributeQuery->where('code', 'storage');
                            });
                    });
                }
            });
        }

        // Sắp xếp
        $sortBy = $validated['sort_by'] ?? (! empty($validated['keyword']) ? 'relevance' : 'newest');
        switch ($sortBy) {
            case 'relevance':
                if (! empty($validated['keyword'])) {
                    $rawKw = trim($validated['keyword']);
                    $modelAlias = $intent->modelAlias ?? '';
                    $aliasLower = $modelAlias ? mb_strtolower($modelAlias, 'UTF-8') : '';
                    $termToRank = $modelAlias ?: ($intent->normalizedQuery ?: $rawKw);
                    $cleanLower = mb_strtolower($termToRank, 'UTF-8');
                    $detectedBrandId = $intent->brandId ?? 0;

                    $query->orderByRaw(
                        'CASE 
                            WHEN ? != "" AND LOWER(products.name) LIKE ? THEN 200
                            WHEN LOWER(products.name) = ? THEN 160
                            WHEN LOWER(products.name) LIKE ? THEN 140
                            WHEN LOWER(products.name) LIKE ? THEN 110
                            WHEN ? != 0 AND products.brand_id = ? THEN 80
                            WHEN LOWER(products.name) LIKE ? THEN 50
                            ELSE 10 
                        END DESC',
                        [
                            $aliasLower,
                            $aliasLower ? "%{$aliasLower}%" : '',
                            $cleanLower,
                            "{$cleanLower}%",
                            "% {$cleanLower}%",
                            $detectedBrandId,
                            $detectedBrandId,
                            "%{$cleanLower}%",
                        ]
                    )->latest('products.id');
                } else {
                    $query->latest();
                }
                break;
            case 'price_asc':
                $query->orderBy(
                    ProductVariant::selectRaw("COALESCE(MIN({$effectivePriceExpr}), 0)")
                        ->whereColumn('product_variants.product_id', 'products.id')
                        ->where('product_variants.is_active', true),
                    'asc'
                );
                break;
            case 'price_desc':
                $query->orderBy(
                    ProductVariant::selectRaw("COALESCE(MAX({$effectivePriceExpr}), 0)")
                        ->whereColumn('product_variants.product_id', 'products.id')
                        ->where('product_variants.is_active', true),
                    'desc'
                );
                break;
            case 'name_asc':
                $query->orderByRaw('LOWER(name) asc');
                break;
            case 'name_desc':
                $query->orderByRaw('LOWER(name) desc');
                break;
            case 'oldest':
                $query->oldest();
                break;
            case 'popular':
                $query->orderByDesc('reviews_count')->latest();
                break;
            case 'newest':
            default:
                $query->latest();
                break;
        }

        // Phân trang
        $perPage = $validated['per_page'] ?? 10;

        $products = $query
            ->paginate($perPage)
            ->withQueryString();

        $comparison->attachGroups($products->getCollection());
        $this->attachFlashSalePricingToCollection($products->getCollection());

        return response()->json([
            'status' => true,
            'message' => 'Lấy danh sách sản phẩm thành công',
            'server_time' => now()->toIso8601String(),
            'data' => $products,
            'intent' => $intent ? $intent->toArray() : null,
        ], 200);
    }

    /**
     * Return hidden products only through the permission-protected admin API.
     */
    public function adminShow(int $id)
    {
        $product = Product::with([
            'brand',
            'category',
            'images',
            'specifications.definition',
            'variants.inventory',
            'variants.images',
            'variants.attributeValues.attribute',
        ])
            ->withCount(['reviews as reviews_count' => fn ($rq) => $rq->where('status', 'approved')])
            ->withAvg(['reviews as reviews_avg_rating' => fn ($rq) => $rq->where('status', 'approved')], 'rating')
            ->find($id);

        if (! $product) {
            return response()->json([
                'status' => false,
                'message' => 'Không tìm thấy sản phẩm',
            ], 404);
        }

        foreach ($product->variants as $variant) {
            $variant->makeVisible('cost_price');
        }

        $this->attachFlashSalePricing($product);

        return response()->json([
            'status' => true,
            'message' => 'Lấy chi tiết sản phẩm thành công',
            'data' => $product,
        ]);
    }

    /**
     * API so sánh sản phẩm.
     */
    public function compare(Request $request, ProductComparisonService $comparison)
    {
        $idsParam = $request->input('ids');

        if (empty($idsParam)) {
            return response()->json([
                'status' => false,
                'message' => 'Vui lòng cung cấp danh sách ID sản phẩm cần so sánh.',
            ], 422);
        }

        if (is_string($idsParam)) {
            $ids = array_filter(array_map('intval', explode(',', $idsParam)));
        } elseif (is_array($idsParam)) {
            $ids = array_filter(array_map('intval', $idsParam));
        } else {
            $ids = [];
        }

        $ids = array_slice(array_unique($ids), 0, 4);

        if (empty($ids)) {
            return response()->json([
                'status' => false,
                'message' => 'Danh sách ID sản phẩm không hợp lệ.',
            ], 422);
        }

        $products = Product::whereIn('status', ['active', 'out_of_stock'])
            ->where(function ($q) {
                $q->whereNull('brand_id')
                    ->orWhereHas('brand', fn ($bq) => $bq->where('status', true));
            })
            ->where(function ($q) {
                $q->whereNull('category_id')
                    ->orWhereHas('category', fn ($cq) => $cq->where('status', true));
            })
            ->with([
                'brand',
                'category',
                'images',
                'specifications.definition',
                'variants' => fn ($variantQuery) => $variantQuery
                    ->where('is_active', true)
                    ->select(['id', 'product_id', 'sku', 'price', 'option_signature', 'is_active']),
                'variants.attributeValues.attribute',
            ])
            ->withCount(['reviews as reviews_count' => fn ($rq) => $rq->where('status', 'approved')])
            ->withAvg(['reviews as reviews_avg_rating' => fn ($rq) => $rq->where('status', 'approved')], 'rating')
            ->whereIn('id', $ids)
            ->get();

        $products->each(function (Product $p): void {
            $minVariantPrice = $p->variants->where('price', '>', 0)->min('price');
            if ($minVariantPrice !== null && (float) $p->base_price <= 0) {
                $p->setAttribute('display_price', (float) $minVariantPrice);
            }
        });

        $groups = $products
            ->map(fn (Product $product) => $comparison->groupForCategory($product->category_id))
            ->unique()
            ->values();

        if ($groups->count() > 1) {
            return response()->json([
                'status' => false,
                'message' => 'Chỉ có thể so sánh các sản phẩm cùng nhóm danh mục. Hãy bỏ sản phẩm khác loại khỏi danh sách.',
            ], 422);
        }

        $comparison->attachGroups($products);

        // Bảo toàn thứ tự ID sản phẩm người dùng chọn
        $products = $products->sortBy(function ($p) use ($ids) {
            $idx = array_search($p->id, $ids);

            return $idx !== false ? $idx : 999;
        })->values();

        // Thu thập các định nghĩa thông số có thể so sánh hoặc đang gắn vào các sản phẩm được chọn
        $defIdsFromProducts = $products->flatMap(function ($p) {
            return $p->specifications->pluck('specification_definition_id');
        })->filter()->unique()->toArray();

        $comparableDefinitions = ProductSpecificationDefinition::query()
            ->where('is_active', true)
            ->where(function ($query) use ($defIdsFromProducts) {
                $query->where('is_comparable', true);
                if (! empty($defIdsFromProducts)) {
                    $query->orWhereIn('id', $defIdsFromProducts);
                }
            })
            ->orderBy('sort_order')
            ->get();

        if ($comparableDefinitions->isEmpty()) {
            $comparableDefinitions = ProductSpecification::query()
                ->select('specification_name')
                ->distinct()
                ->whereNotNull('specification_name')
                ->orderBy('specification_name')
                ->get();
        }

        return response()->json([
            'status' => true,
            'message' => 'Lấy dữ liệu so sánh sản phẩm thành công',
            'data' => [
                'products' => $products,
                'comparable_definitions' => $comparableDefinitions,
            ],
        ], 200);
    }

    /**
     * Lấy danh sách điện thoại đang hoạt động để chọn sản phẩm tương thích.
     */
    public function compatiblePhones(Request $request)
    {
        $validated = $request->validate([
            'keyword' => 'nullable|string|max:255',
            'per_page' => 'nullable|integer|min:1|max:100',
        ]);

        $phoneCategory = Category::where('name', 'Điện thoại')
            ->whereNull('parent_id')
            ->first();

        if (! $phoneCategory) {
            return response()->json([
                'status' => false,
                'message' => 'Không tìm thấy danh mục Điện thoại',
            ], 404);
        }

        $categoryIds = Category::where('parent_id', $phoneCategory->id)
            ->pluck('id')
            ->toArray();

        $categoryIds[] = $phoneCategory->id;

        $query = Product::with(['brand', 'category'])
            ->whereIn('category_id', $categoryIds)
            ->where('status', 'active');

        if (! empty($validated['keyword'])) {
            $keyword = $validated['keyword'];

            $query->where(function ($q) use ($keyword) {
                $q->where('name', 'like', "%{$keyword}%")
                    ->orWhere('slug', 'like', "%{$keyword}%");
            });
        }

        $products = $query
            ->latest()
            ->paginate($validated['per_page'] ?? 10)
            ->withQueryString();

        return response()->json([
            'status' => true,
            'message' => 'Lấy danh sách điện thoại tương thích thành công',
            'data' => $products,
        ], 200);
    }

    /**
     * API lấy chi tiết sản phẩm.
     */
    public function show(string $id, ProductComparisonService $comparison)
    {
        $cacheVersion = Cache::get('product_cache_version', 1);
        $cacheKey = "product_detail_payload_v2_{$cacheVersion}_{$id}";

        $product = Cache::remember($cacheKey, 60, function () use ($id, $comparison) {
            $query = Product::whereIn('status', ['active', 'out_of_stock'])
                ->where(function ($q) {
                    $q->whereNull('brand_id')
                        ->orWhereHas('brand', fn ($bq) => $bq->where('status', true));
                })
                ->where(function ($q) {
                    $q->whereNull('category_id')
                        ->orWhereHas('category', fn ($cq) => $cq->where('status', true));
                })
                ->with([
                    'brand',
                    'category',
                    'images',
                    'specifications.definition',
                    'variants' => fn ($variantQuery) => $variantQuery->where('is_active', true),
                    'variants.inventory',
                    'variants.images',
                    'variants.attributeValues.attribute',
                ])
                ->withCount(['reviews as reviews_count' => fn ($rq) => $rq->where('status', 'approved')])
                ->withAvg(['reviews as reviews_avg_rating' => fn ($rq) => $rq->where('status', 'approved')], 'rating');

            // Chấp nhận cả numeric ID lẫn slug (SEO-friendly URLs)
            if (is_numeric($id)) {
                $p = $query->find((int) $id);
            } else {
                $p = $query->where('slug', $id)->first();
            }

            if (! $p) {
                return null;
            }

            $comparison->attachGroups([$p]);
            $this->attachFlashSalePricing($p);

            return $p->toArray();
        });

        if (! $product) {
            return response()->json([
                'status' => false,
                'message' => 'Không tìm thấy sản phẩm',
            ], 404);
        }

        $authUserId = request()->user('sanctum')?->id;
        if ($authUserId !== null && ! empty($product['variants'])) {
            $saleVariantIds = collect($product['variants'])
                ->filter(fn (array $v): bool => isset($v['flash_sale_price']) && $v['flash_sale_price'] !== null)
                ->pluck('id')
                ->map(fn ($vid): int => (int) $vid)
                ->values()
                ->all();

            if ($saleVariantIds !== []) {
                $eligibleForUser = app(\App\Services\FlashSalePricing::class)
                    ->activeItemsForVariants($saleVariantIds, (int) $authUserId);

                $product['variants'] = collect($product['variants'])
                    ->map(function (array $v) use ($eligibleForUser): array {
                        if (isset($v['flash_sale_price']) && ! $eligibleForUser->has((int) $v['id'])) {
                            unset($v['flash_sale_price'], $v['flash_sale_original_price'], $v['flash_sale_end_at']);
                            $v['final_price'] = (float) ($v['price'] ?? 0);
                        }

                        return $v;
                    })
                    ->all();

                $firstEligible = collect($product['variants'])
                    ->first(fn (array $v): bool => isset($v['flash_sale_price']) && $v['flash_sale_price'] !== null);

                if ($firstEligible) {
                    $saleItem = $eligibleForUser->get((int) $firstEligible['id']);
                    $product['flash_sale'] = [
                        'id' => $saleItem?->flash_sale_id,
                        'name' => $saleItem?->flashSale?->name,
                        'sale_price' => $firstEligible['flash_sale_price'],
                        'original_price' => $firstEligible['flash_sale_original_price'],
                        'end_at' => $firstEligible['flash_sale_end_at'],
                    ];
                } else {
                    unset($product['flash_sale']);
                }

                $effectiveMin = collect($product['variants'])
                    ->where('is_active', true)
                    ->min(fn (array $v): float => (float) ($v['final_price'] ?? $v['price'] ?? 0));
                if ($effectiveMin !== null && (float) $effectiveMin > 0) {
                    $product['min_price'] = (float) $effectiveMin;
                }
            }
        }

        return response()->json([
            'status' => true,
            'message' => 'Lấy chi tiết sản phẩm thành công',
            'server_time' => now()->toIso8601String(),
            'data' => $product,
        ], 200);
    }

    private function attachFlashSalePricing(Product $product): void
    {
        $this->attachFlashSalePricingToCollection(collect([$product]));
    }

    private function attachFlashSalePricingToCollection($products): void
    {
        $allVariantIds = collect($products)->flatMap(fn ($p) => $p->variants->pluck('id'))->all();
        if (empty($allVariantIds)) {
            return;
        }

        $saleItems = FlashSaleItem::query()
            ->whereIn('product_variant_id', $allVariantIds)
            ->whereHas('flashSale', function ($saleQuery): void {
                $saleQuery->whereIn('status', ['scheduled', 'active'])
                    ->where('start_at', '<=', now())
                    ->where('end_at', '>', now());
            })
            ->with(['flashSale', 'variant.inventory'])
            ->orderBy('flash_sale_id')
            ->get()
            ->unique('product_variant_id')
            ->keyBy('product_variant_id');

        foreach ($products as $product) {
            if ($product->status !== 'active') {
                continue;
            }

            foreach ($product->variants as $variant) {
                $saleItem = $saleItems->get($variant->id);
                if (! $saleItem || (float) $saleItem->sale_price >= (float) $variant->price) {
                    $variant->setAttribute('final_price', (float) $variant->price);

                    continue;
                }

                $remainingQuantity = $saleItem->quantity_limit === null
                    ? (int) ($variant->inventory?->available_quantity ?? 0)
                    : (int) $saleItem->quantity_limit - (int) $saleItem->quantity_reserved - (int) $saleItem->quantity_sold;

                if ($remainingQuantity <= 0 || (int) ($variant->inventory?->available_quantity ?? 0) <= 0) {
                    $variant->setAttribute('final_price', (float) $variant->price);

                    continue;
                }

                $variant->setAttribute('flash_sale_price', (float) $saleItem->sale_price);
                $variant->setAttribute('flash_sale_original_price', (float) $variant->price);
                $variant->setAttribute('flash_sale_end_at', $saleItem->flashSale->end_at->toIso8601String());
                $variant->setAttribute('final_price', (float) $saleItem->sale_price);
            }

            $activeSaleVariant = $product->variants->first(fn ($v) => $v->flash_sale_price !== null);
            if ($activeSaleVariant) {
                $saleItem = $saleItems->get($activeSaleVariant->id);
                $product->setAttribute('flash_sale', [
                    'id' => $saleItem?->flash_sale_id,
                    'name' => $saleItem?->flashSale?->name,
                    'sale_price' => $activeSaleVariant->flash_sale_price,
                    'original_price' => $activeSaleVariant->flash_sale_original_price,
                    'end_at' => $activeSaleVariant->flash_sale_end_at,
                ]);
            }

            $effectiveMin = $product->variants->where('is_active', true)->min(fn ($v) => $v->final_price ?? (float) $v->price);
            if ($effectiveMin !== null && (float) $effectiveMin > 0) {
                $product->setAttribute('min_price', (float) $effectiveMin);
            }
        }
    }

    /**
     * API thêm sản phẩm mới.
     */
    public function store(Request $request)
    {
        if ($request->exists('status') && ! $request->user()->hasPermission('products.publish')) {
            return response()->json(['message' => 'You do not have permission to publish products.'], 403);
        }

        $hasVariants = $request->exists('variants');

        $isAccessory = $this->isAccessoryCategory(
            $request->filled('category_id')
                ? (int) $request->input('category_id')
                : null
        );

        $validated = $request->validate([
            'name' => 'required|string|max:255',
            'slug' => 'required|string|max:255|unique:products,slug',
            'product_type' => 'nullable|string|in:phone,accessory,tablet,laptop',
            'description' => 'nullable|string',
            'brand_id' => 'nullable|exists:brands,id',
            'category_id' => 'nullable|exists:categories,id',
            'status' => 'sometimes|in:draft,active,inactive,out_of_stock',

            'price' => ! $hasVariants
                ? 'required|numeric|min:0'
                : 'nullable|numeric|min:0',

            'compare_price' => 'nullable|numeric|min:0',
            'stock_quantity' => 'nullable|integer|min:0',
            'specifications' => 'sometimes|array|max:50',
            'specifications.*.name' => 'required|string|max:255',
            'specifications.*.value' => 'required|string|max:1000',
            'specifications.*.sort_order' => 'nullable|integer|min:0',

            'sku' => [
                'nullable',
                'string',
                'max:50',
                Rule::unique('product_variants', 'sku'),
            ],

            // Danh sách biến thể
            'variants' => 'sometimes|array|min:1',
            'variants.*.attribute_value_ids' => 'required_without:variants.*.attributes|array|min:1',
            'variants.*.attribute_value_ids.*' => [
                'required',
                'integer',
                'exists:attribute_values,id',
            ],
            'variants.*.attributes' => 'required_without:variants.*.attribute_value_ids|array|min:1',
            'variants.*.attributes.*.name' => 'required_with:variants.*.attributes|string|max:100',
            'variants.*.attributes.*.value' => 'required_with:variants.*.attributes|string|max:100',
            'variants.*.sku' => 'nullable|string|max:100',
            'variants.*.price' => 'required|numeric|min:0',
            'variants.*.compare_price' => 'nullable|numeric|min:0',
            'variants.*.cost_price' => 'nullable|numeric|min:0',
            'variants.*.quantity' => 'nullable|integer|min:0',
            'variants.*.min_stock' => 'nullable|integer|min:0',
            'variants.*.is_active' => 'nullable|boolean',

            'image_url' => 'nullable|string|max:1000',
            'images' => 'nullable|array|max:10',
            'images.*' => 'image|mimes:jpg,jpeg,png,webp|max:5120',
            'primary_index' => 'nullable|integer|min:0|max:10',
        ]);

        if (! empty($validated['brand_id'])) {
            $brand = Brand::find($validated['brand_id']);
            if ($brand && ! $brand->status) {
                throw ValidationException::withMessages([
                    'brand_id' => ["Thương hiệu \"{$brand->name}\" hiện đang ngừng hoạt động và không thể gán cho sản phẩm mới."],
                ]);
            }
        }

        if (! empty($validated['category_id'])) {
            $category = Category::find($validated['category_id']);
            if ($category && ! $category->status) {
                throw ValidationException::withMessages([
                    'category_id' => ["Danh mục \"{$category->name}\" hiện đang tạm ẩn và không thể gán cho sản phẩm mới."],
                ]);
            }
        }

        $product = DB::transaction(function () use ($request, $validated, $isAccessory, $hasVariants) {
            $productData = collect($validated)->only([
                'name',
                'slug',
                'product_type',
                'description',
                'brand_id',
                'category_id',
                'status',
            ])->toArray();

            if (empty($productData['product_type'])) {
                $productData['product_type'] = $isAccessory ? 'accessory' : 'phone';
            }

            $product = Product::create($productData);

            $createdVariants = collect();

            if ($hasVariants) {
                $combinations = [];

                foreach ($validated['variants'] as $index => $variantData) {
                    $createdVariants->push(
                        $this->createVariantForProduct(
                            $product,
                            $variantData,
                            "variants.{$index}",
                            $combinations
                        )
                    );
                }
            } else {
                // Tạo một biến thể mặc định từ dữ liệu hợp lệ (không gán giá hay tồn kho giả mặc định).
                $sku = $this->generateVariantSku(
                    $product,
                    $validated['sku'] ?? null
                );

                $price = (float) $validated['price'];
                $comparePrice = isset($validated['compare_price']) ? (float) $validated['compare_price'] : null;
                $this->assertValidComparePrice($price, $comparePrice, 'compare_price');

                $stockQuantity = isset($validated['stock_quantity'])
                    ? (int) $validated['stock_quantity']
                    : 0;

                $variant = $product->variants()->create([
                    'sku' => $sku,
                    'price' => $price,
                    'compare_price' => $comparePrice,
                    'status' => 'active',
                ]);

                $variant->inventory()->create([
                    'on_hand_quantity' => $stockQuantity,
                    'reserved_quantity' => 0,
                    'min_stock' => 5,
                ]);

                if ($stockQuantity > 0) {
                    $this->createInventoryTransaction(
                        $variant,
                        $stockQuantity,
                        'import',
                        $product->id,
                        'Ghi nhận tồn kho ban đầu khi tạo sản phẩm'
                    );
                }

                $createdVariants->push($variant);
            }

            // Biến thể đầu tiên được dùng để gắn ảnh khi tạo sản phẩm.
            $firstVariant = $createdVariants->first();

            if ($request->hasFile('images')) {
                $files = $request->file('images');
                $primaryIdx = $request->has('primary_index')
                    ? (int) $request->input('primary_index')
                    : 0;

                $mediaService = app(MediaStorageService::class);

                foreach ($files as $idx => $file) {
                    $uploadResult = $mediaService->upload($file, 'products');

                    $product->images()->create([
                        'variant_id' => $firstVariant?->id,
                        'image_url' => $uploadResult['url'],
                        'image_path' => $uploadResult['path'],
                        'storage_provider' => $uploadResult['provider'],
                        'public_id' => $uploadResult['public_id'],
                        'alt_text' => $product->name,
                        'is_primary' => ($idx === $primaryIdx),
                        'sort_order' => $idx,
                    ]);
                }
            } elseif (! empty($validated['image_url'])) {
                $product->images()->create([
                    'variant_id' => $firstVariant?->id,
                    'image_url' => $validated['image_url'],
                    'alt_text' => $product->name,
                    'is_primary' => true,
                    'sort_order' => 0,
                ]);
            } elseif (! $isAccessory) {
                $product->images()->create([
                    'variant_id' => $firstVariant?->id,
                    'image_url' => 'https://images.unsplash.com/photo-1592899677977-9c10ca588bbd?w=800&auto=format&fit=crop&q=80',
                    'alt_text' => $product->name,
                    'is_primary' => true,
                    'sort_order' => 0,
                ]);
            }

            if (array_key_exists('specifications', $validated)) {
                $this->replaceProductSpecifications($product, $validated['specifications']);
            }

            return $product;
        });

        $this->invalidateProductCache();

        $product->load([
            'brand',
            'category',
            'images',
            'variants.inventory',
            'variants.attributeValues.attribute',
            'specifications.definition',
        ])
            ->loadCount(['reviews as reviews_count' => fn ($rq) => $rq->where('status', 'approved')])
            ->loadAvg(['reviews as reviews_avg_rating' => fn ($rq) => $rq->where('status', 'approved')], 'rating');

        return response()->json([
            'status' => true,
            'message' => 'Thêm sản phẩm thành công',
            'data' => $product,
        ], 201);
    }

    /**
     * API cập nhật sản phẩm.
     */
    public function update(Request $request, $id)
    {
        if ($request->exists('status') && ! $request->user()->hasPermission('products.publish')) {
            return response()->json(['message' => 'You do not have permission to publish products.'], 403);
        }

        $product = Product::find($id);

        if (! $product) {
            return response()->json([
                'status' => false,
                'message' => 'Không tìm thấy sản phẩm',
            ], 404);
        }

        $validated = $request->validate([
            'name' => 'sometimes|required|string|max:255',
            'slug' => [
                'sometimes',
                'required',
                'string',
                'max:255',
                Rule::unique('products', 'slug')->ignore($product->id),
            ],
            'description' => 'nullable|string',
            'brand_id' => 'nullable|exists:brands,id',
            'category_id' => 'nullable|exists:categories,id',
            'status' => 'sometimes|in:draft,active,inactive,out_of_stock',
            'price' => 'sometimes|nullable|numeric|min:0',
            'compare_price' => 'sometimes|nullable|numeric|min:0',
            'stock_quantity' => 'sometimes|nullable|integer|min:0',
            'variant_inventories' => 'sometimes|array|min:1',
            'variant_inventories.*.id' => 'required|integer|distinct|exists:product_variants,id',
            'variant_inventories.*.quantity' => 'required|integer|min:0',
            'variant_updates' => 'sometimes|array',
            'variant_updates.*.id' => 'required|integer|distinct|exists:product_variants,id',
            'variant_updates.*.sku' => 'nullable|string|max:100',
            'variant_updates.*.price' => 'required|numeric|min:0',
            'variant_updates.*.compare_price' => 'nullable|numeric|min:0',
            'variant_updates.*.cost_price' => 'nullable|numeric|min:0',
            'variant_updates.*.quantity' => 'required|integer|min:0',
            'variant_updates.*.is_active' => 'nullable|boolean',
            'new_variants' => 'sometimes|array',
            'new_variants.*.attribute_value_ids' => 'required_without:new_variants.*.attributes|array|min:1',
            'new_variants.*.attribute_value_ids.*' => 'required|integer|exists:attribute_values,id',
            'new_variants.*.attributes' => 'required_without:new_variants.*.attribute_value_ids|array|min:1',
            'new_variants.*.attributes.*.name' => 'required_with:new_variants.*.attributes|string|max:100',
            'new_variants.*.attributes.*.value' => 'required_with:new_variants.*.attributes|string|max:100',
            'new_variants.*.sku' => 'nullable|string|max:100',
            'new_variants.*.price' => 'required|numeric|min:0',
            'new_variants.*.compare_price' => 'nullable|numeric|min:0',
            'new_variants.*.cost_price' => 'nullable|numeric|min:0',
            'new_variants.*.quantity' => 'nullable|integer|min:0',
            'new_variants.*.min_stock' => 'nullable|integer|min:0',
            'new_variants.*.is_active' => 'nullable|boolean',
            'specifications' => 'sometimes|array|max:50',
            'specifications.*.name' => 'required|string|max:255',
            'specifications.*.value' => 'required|string|max:1000',
            'specifications.*.sort_order' => 'nullable|integer|min:0',
            'image_url' => 'nullable|string|max:1000',
        ]);

        if (
            array_key_exists('brand_id', $validated) &&
            ! empty($validated['brand_id']) &&
            (int) $validated['brand_id'] !== (int) $product->brand_id
        ) {
            $newBrand = Brand::find($validated['brand_id']);
            if ($newBrand && ! $newBrand->status) {
                throw ValidationException::withMessages([
                    'brand_id' => ["Không thể chuyển sản phẩm sang thương hiệu \"{$newBrand->name}\" đang ngừng hoạt động."],
                ]);
            }
        }

        if (
            array_key_exists('category_id', $validated) &&
            ! empty($validated['category_id']) &&
            (int) $validated['category_id'] !== (int) $product->category_id
        ) {
            $newCategory = Category::find($validated['category_id']);
            if ($newCategory && ! $newCategory->status) {
                throw ValidationException::withMessages([
                    'category_id' => ["Không thể chuyển sản phẩm sang danh mục \"{$newCategory->name}\" đang tạm ẩn."],
                ]);
            }
        }

        $oldStatus = $product->status;

        DB::transaction(function () use ($request, $product, $validated, $oldStatus) {
            // Cập nhật thông tin sản phẩm.
            $productData = collect($validated)->only([
                'name',
                'slug',
                'description',
                'brand_id',
                'category_id',
                'status',
            ])->toArray();

            $product->update($productData);

            if (array_key_exists('status', $productData) && $productData['status'] !== $oldStatus) {
                $this->recordProductStatusHistory(
                    $product,
                    $oldStatus,
                    $productData['status'],
                    $request->user()?->id,
                    'status_updated',
                    $request->input('reason')
                );
            }

            $firstVariant = $product->variants()
                ->orderBy('id')
                ->first();

            // Tạo biến thể nếu sản phẩm chưa có biến thể.
            if (
                ! $firstVariant &&
                (
                    isset($validated['price']) ||
                    array_key_exists('compare_price', $validated) ||
                    isset($validated['stock_quantity'])
                )
            ) {
                $firstVariant = $product->variants()->create([
                    'sku' => $this->generateVariantSku($product),
                    'price' => $validated['price'] ?? 0,
                    'compare_price' => $validated['compare_price'] ?? null,
                    'status' => 'active',
                ]);
            }

            if ($firstVariant) {
                $variantData = [];
                $effectivePrice = (array_key_exists('price', $validated) && $validated['price'] !== null)
                    ? (float) $validated['price']
                    : (float) $firstVariant->price;

                if (
                    array_key_exists('price', $validated)
                    && $validated['price'] !== null
                ) {
                    $variantData['price'] = $validated['price'];
                }

                if (array_key_exists('compare_price', $validated)) {
                    $comparePrice = $validated['compare_price'] !== null ? (float) $validated['compare_price'] : null;
                    $this->assertValidComparePrice($effectivePrice, $comparePrice, 'compare_price');
                    $variantData['compare_price'] = $comparePrice;
                } elseif (array_key_exists('price', $validated) && $firstVariant->compare_price !== null) {
                    $this->assertValidComparePrice($effectivePrice, (float) $firstVariant->compare_price, 'price');
                }

                if (! empty($variantData)) {
                    $firstVariant->update($variantData);
                }

                // Chỉ điều chỉnh tồn kho khi request có gửi stock_quantity.
                if (
                    array_key_exists('stock_quantity', $validated) &&
                    $validated['stock_quantity'] !== null
                ) {
                    $inventory = $firstVariant->inventory()
                        ->lockForUpdate()
                        ->first();

                    if (! $inventory) {
                        $inventory = $firstVariant->inventory()->create([
                            'on_hand_quantity' => 0,
                            'reserved_quantity' => 0,
                            'min_stock' => 5,
                        ]);
                    }

                    $oldQuantity = (int) $inventory->on_hand_quantity;
                    $newQuantity = (int) $validated['stock_quantity'];
                    $reservedQuantity = (int) $inventory->reserved_quantity;

                    if ($newQuantity < $reservedQuantity) {
                        throw ValidationException::withMessages([
                            'stock_quantity' => [
                                'Tồn kho không được nhỏ hơn số lượng sản phẩm đang được giữ chỗ.',
                            ],
                        ]);
                    }

                    $difference = $newQuantity - $oldQuantity;

                    if ($difference !== 0) {
                        $inventory->update([
                            'on_hand_quantity' => $newQuantity,
                        ]);

                        $this->createInventoryTransaction(
                            $firstVariant,
                            abs($difference),
                            $difference > 0 ? 'import' : 'export',
                            $product->id,
                            $difference > 0
                                ? 'Điều chỉnh tăng tồn kho khi cập nhật sản phẩm'
                                : 'Điều chỉnh giảm tồn kho khi cập nhật sản phẩm'
                        );
                    }
                }
            }

            if (array_key_exists('variant_inventories', $validated)) {
                foreach ($validated['variant_inventories'] as $index => $inventoryInput) {
                    $variant = $product->variants()
                        ->whereKey($inventoryInput['id'])
                        ->lockForUpdate()
                        ->first();

                    if (! $variant) {
                        throw ValidationException::withMessages([
                            "variant_inventories.{$index}.id" => [
                                'Biến thể không thuộc sản phẩm này.',
                            ],
                        ]);
                    }

                    $inventory = $variant->inventory()
                        ->lockForUpdate()
                        ->first();

                    if (! $inventory) {
                        $inventory = $variant->inventory()->create([
                            'on_hand_quantity' => 0,
                            'reserved_quantity' => 0,
                            'min_stock' => 5,
                        ]);
                    }

                    $newQuantity = (int) $inventoryInput['quantity'];
                    $oldQuantity = (int) $inventory->on_hand_quantity;
                    $reservedQuantity = (int) $inventory->reserved_quantity;

                    if ($newQuantity < $reservedQuantity) {
                        throw ValidationException::withMessages([
                            "variant_inventories.{$index}.quantity" => [
                                'Tồn kho không được nhỏ hơn số lượng sản phẩm đang được giữ chỗ.',
                            ],
                        ]);
                    }

                    $difference = $newQuantity - $oldQuantity;
                    if ($difference === 0) {
                        continue;
                    }

                    $inventory->update(['on_hand_quantity' => $newQuantity]);
                    $this->createInventoryTransaction(
                        $variant,
                        abs($difference),
                        $difference > 0 ? 'import' : 'export',
                        $product->id,
                        $difference > 0
                            ? 'Điều chỉnh tăng tồn kho khi cập nhật sản phẩm'
                            : 'Điều chỉnh giảm tồn kho khi cập nhật sản phẩm'
                    );
                }
            }

            if (array_key_exists('variant_updates', $validated)) {
                foreach ($validated['variant_updates'] as $index => $variantInput) {
                    $variant = $product->variants()
                        ->whereKey($variantInput['id'])
                        ->lockForUpdate()
                        ->first();

                    if (! $variant) {
                        throw ValidationException::withMessages([
                            "variant_updates.{$index}.id" => ['Biến thể không thuộc sản phẩm này.'],
                        ]);
                    }

                    $comparePrice = array_key_exists('compare_price', $variantInput) && $variantInput['compare_price'] !== null
                        ? (float) $variantInput['compare_price']
                        : null;
                    $this->assertValidComparePrice(
                        (float) $variantInput['price'],
                        $comparePrice,
                        "variant_updates.{$index}.compare_price"
                    );

                    $updateFields = [
                        'price' => $variantInput['price'],
                        'compare_price' => $comparePrice,
                    ];

                    if (array_key_exists('cost_price', $variantInput)) {
                        $updateFields['cost_price'] = $variantInput['cost_price'];
                    }

                    if (! empty($variantInput['sku'])) {
                        $normalizedSku = strtoupper(trim((string) $variantInput['sku']));
                        $skuExists = ProductVariant::query()
                            ->where('sku', $normalizedSku)
                            ->where('id', '!=', $variant->id)
                            ->exists();
                        if ($skuExists) {
                            throw ValidationException::withMessages([
                                "variant_updates.{$index}.sku" => ["SKU \"{$normalizedSku}\" đã tồn tại."],
                            ]);
                        }
                        $updateFields['sku'] = $normalizedSku;
                    }

                    if (array_key_exists('is_active', $variantInput) && $variantInput['is_active'] !== null) {
                        $active = (bool) $variantInput['is_active'];
                        $updateFields['is_active'] = $active;
                        $updateFields['status'] = $active ? 'active' : 'inactive';
                    }

                    $variant->update($updateFields);

                    $inventory = $variant->inventory()->lockForUpdate()->first();
                    if (! $inventory) {
                        $inventory = $variant->inventory()->create([
                            'on_hand_quantity' => 0,
                            'reserved_quantity' => 0,
                            'min_stock' => 5,
                        ]);
                    }

                    $newQuantity = (int) $variantInput['quantity'];
                    $oldQuantity = (int) $inventory->on_hand_quantity;
                    $reservedQuantity = (int) $inventory->reserved_quantity;
                    if ($newQuantity < $reservedQuantity) {
                        throw ValidationException::withMessages([
                            "variant_updates.{$index}.quantity" => [
                                'Tồn kho không được nhỏ hơn số lượng sản phẩm đang được giữ chỗ.',
                            ],
                        ]);
                    }

                    $difference = $newQuantity - $oldQuantity;
                    if ($difference !== 0) {
                        $inventory->update(['on_hand_quantity' => $newQuantity]);
                        $this->createInventoryTransaction(
                            $variant,
                            abs($difference),
                            $difference > 0 ? 'import' : 'export',
                            $product->id,
                            $difference > 0
                                ? 'Điều chỉnh tăng tồn kho khi cập nhật biến thể'
                                : 'Điều chỉnh giảm tồn kho khi cập nhật biến thể'
                        );
                    }
                }
            }

            if (! empty($validated['new_variants'])) {
                $existingCombinations = [];
                $existingVariants = $product->variants()->with('attributeValues')->get();
                foreach ($existingVariants as $existingVariant) {
                    $key = $existingVariant->attributeValues->pluck('id')->sort()->implode('-');
                    if ($key !== '') {
                        $existingCombinations[$key] = true;
                    }
                }

                foreach ($validated['new_variants'] as $index => $newVariantData) {
                    $this->createVariantForProduct(
                        $product,
                        $newVariantData,
                        "new_variants.{$index}",
                        $existingCombinations
                    );
                }
            }

            // Cập nhật ảnh đại diện.
            if (! empty($validated['image_url'])) {
                $primaryImg = $product->images()
                    ->where('is_primary', true)
                    ->first();

                if ($primaryImg) {
                    $primaryImg->update([
                        'image_url' => $validated['image_url'],
                    ]);
                } else {
                    $product->images()->create([
                        'image_url' => $validated['image_url'],
                        'alt_text' => $product->name,
                        'is_primary' => true,
                        'sort_order' => 0,
                    ]);
                }
            }

            if (array_key_exists('specifications', $validated)) {
                $this->replaceProductSpecifications($product, $validated['specifications']);
            }
        });

        $this->invalidateProductCache();

        $product->load([
            'brand',
            'category',
            'images',
            'variants.inventory',
            'specifications.definition',
        ])
            ->loadCount(['reviews as reviews_count' => fn ($rq) => $rq->where('status', 'approved')])
            ->loadAvg(['reviews as reviews_avg_rating' => fn ($rq) => $rq->where('status', 'approved')], 'rating');

        return response()->json([
            'status' => true,
            'message' => 'Cập nhật sản phẩm thành công',
            'data' => $product,
        ], 200);
    }

    /**
     * Ngừng kinh doanh một sản phẩm (không xóa vật lý, bảo toàn dữ liệu lịch sử).
     */
    public function destroy(Request $request, $id)
    {
        $product = Product::find($id);

        if (! $product) {
            return response()->json([
                'status' => false,
                'message' => 'Không tìm thấy sản phẩm.',
            ], 404);
        }

        $warnings = $this->collectDiscontinueWarnings($product);
        $oldStatus = $product->status;

        DB::transaction(function () use ($request, $product, $oldStatus, $warnings) {
            $product->update([
                'status' => 'inactive',
            ]);

            $product->variants()->update([
                'is_active' => false,
            ]);

            if ($oldStatus !== 'inactive') {
                $this->recordProductStatusHistory(
                    $product,
                    $oldStatus,
                    'inactive',
                    $request->user()?->id,
                    'discontinue',
                    $request->input('reason') ?: 'Admin ngừng kinh doanh sản phẩm',
                    ['warnings' => $warnings]
                );
            }
        });

        $this->invalidateProductCache();

        $message = 'Đã ngừng kinh doanh sản phẩm thành công. Dữ liệu đơn hàng, đánh giá và lịch sử tồn kho vẫn được bảo toàn.';
        if (! empty($warnings)) {
            $message .= ' Lưu ý: '.implode(' ', $warnings);
        }

        return response()->json([
            'status' => true,
            'is_deactivated' => true,
            'warnings' => $warnings,
            'message' => $message,
            'data' => [
                'id' => $product->id,
                'name' => $product->name,
                'status' => 'inactive',
            ],
        ], 200);
    }

    /**
     * Khôi phục kinh doanh sản phẩm sau khi kiểm tra điều kiện danh mục, thương hiệu, biến thể, giá và tồn kho.
     */
    public function restore(Request $request, $id)
    {
        $product = Product::with(['brand', 'category', 'variants.inventory'])->find($id);

        if (! $product) {
            return response()->json([
                'status' => false,
                'message' => 'Không tìm thấy sản phẩm.',
            ], 404);
        }

        $readinessError = $this->validateProductRestoreReadiness($product);
        if ($readinessError !== null) {
            return response()->json([
                'status' => false,
                'message' => $readinessError,
            ], 422);
        }

        $oldStatus = $product->status;

        DB::transaction(function () use ($request, $product, $oldStatus) {
            $product->update([
                'status' => 'active',
            ]);

            $product->variants()
                ->where('price', '>', 0)
                ->update(['is_active' => true]);

            if ($oldStatus !== 'active') {
                $this->recordProductStatusHistory(
                    $product,
                    $oldStatus,
                    'active',
                    $request->user()?->id,
                    'restore',
                    $request->input('reason') ?: 'Admin khôi phục kinh doanh sản phẩm'
                );
            }
        });

        $this->invalidateProductCache();

        return response()->json([
            'status' => true,
            'message' => "Đã khôi phục kinh doanh sản phẩm \"{$product->name}\" thành công.",
            'data' => $product->fresh(['brand', 'category', 'variants.inventory']),
        ], 200);
    }

    /**
     * Lịch sử chuyển trạng thái kinh doanh của sản phẩm.
     */
    public function statusHistory($id)
    {
        $product = Product::find($id);

        if (! $product) {
            return response()->json([
                'status' => false,
                'message' => 'Không tìm thấy sản phẩm.',
            ], 404);
        }

        $histories = $product->statusHistories()
            ->with('changedBy:id,name,email')
            ->limit(50)
            ->get();

        return response()->json([
            'status' => true,
            'data' => $histories,
        ], 200);
    }

    /**
     * Cập nhật trạng thái nhiều sản phẩm có kiểm tra điều kiện từng bản ghi.
     */
    public function bulkStatus(Request $request)
    {
        $validated = $request->validate([
            'ids' => 'required|array|min:1',
            'ids.*' => 'required|integer|distinct|exists:products,id',
            'status' => 'required|in:active,draft,inactive,out_of_stock',
            'reason' => 'nullable|string|max:255',
        ]);

        $targetStatus = $validated['status'];
        $products = Product::with(['brand', 'category', 'variants.inventory'])
            ->whereIn('id', $validated['ids'])
            ->get();

        $updatedIds = [];
        $failed = [];
        $warnings = [];

        DB::transaction(function () use ($request, $products, $targetStatus, $validated, &$updatedIds, &$failed, &$warnings) {
            foreach ($products as $product) {
                $oldStatus = $product->status;

                if ($targetStatus === 'active') {
                    $readinessError = $this->validateProductRestoreReadiness($product);
                    if ($readinessError !== null) {
                        $failed[] = [
                            'id' => $product->id,
                            'name' => $product->name,
                            'reason' => $readinessError,
                        ];

                        continue;
                    }
                }

                if ($targetStatus === 'inactive') {
                    foreach ($this->collectDiscontinueWarnings($product) as $warning) {
                        $warnings[] = "[{$product->name}] {$warning}";
                    }
                }

                $product->update(['status' => $targetStatus]);

                if ($targetStatus === 'inactive') {
                    $product->variants()->update(['is_active' => false]);
                } elseif ($targetStatus === 'active') {
                    $product->variants()->where('price', '>', 0)->update(['is_active' => true]);
                }

                if ($oldStatus !== $targetStatus) {
                    $action = $targetStatus === 'inactive' ? 'bulk_discontinue' : ($targetStatus === 'active' ? 'bulk_restore' : 'bulk_status');
                    $this->recordProductStatusHistory(
                        $product,
                        $oldStatus,
                        $targetStatus,
                        $request->user()?->id,
                        $action,
                        $validated['reason'] ?? null
                    );
                }

                $updatedIds[] = $product->id;
            }
        });

        $this->invalidateProductCache();

        $updatedCount = count($updatedIds);
        $failedCount = count($failed);
        $message = "Đã cập nhật trạng thái cho {$updatedCount} sản phẩm.";
        if ($failedCount > 0) {
            $message .= " Có {$failedCount} sản phẩm chưa đủ điều kiện khôi phục.";
        }

        return response()->json([
            'status' => true,
            'updated_count' => $updatedCount,
            'failed_count' => $failedCount,
            'failed' => $failed,
            'warnings' => $warnings,
            'message' => $message,
        ], 200);
    }

    /**
     * Ngừng kinh doanh nhiều sản phẩm.
     * Không xóa vật lý để bảo toàn dữ liệu liên quan.
     */
    public function bulkDelete(Request $request)
    {
        $validated = $request->validate([
            'ids' => 'required|array|min:1',
            'ids.*' => 'required|integer|distinct|exists:products,id',
            'reason' => 'nullable|string|max:255',
        ]);

        $products = Product::whereIn('id', $validated['ids'])->get();
        $count = $products->count();
        $warnings = [];

        DB::transaction(function () use ($request, $products, $validated, &$warnings) {
            foreach ($products as $product) {
                $oldStatus = $product->status;
                $itemWarnings = $this->collectDiscontinueWarnings($product);
                foreach ($itemWarnings as $warning) {
                    $warnings[] = "[{$product->name}] {$warning}";
                }

                $product->update(['status' => 'inactive']);
                $product->variants()->update(['is_active' => false]);

                if ($oldStatus !== 'inactive') {
                    $this->recordProductStatusHistory(
                        $product,
                        $oldStatus,
                        'inactive',
                        $request->user()?->id,
                        'bulk_discontinue',
                        $validated['reason'] ?? 'Admin ngừng kinh doanh hàng loạt',
                        ['warnings' => $itemWarnings]
                    );
                }
            }
        });

        $this->invalidateProductCache();

        return response()->json([
            'status' => true,
            'deactivated_count' => $count,
            'warnings' => $warnings,
            'message' => "Đã ngừng kinh doanh {$count} sản phẩm thành công.",
        ], 200);
    }

    /**
     * Đồng bộ thông số kỹ thuật của sản phẩm.
     */
    public function syncSpecifications(Request $request, $product)
    {
        $product = $product instanceof Product ? $product : Product::find($product);

        if (! $product) {
            return response()->json([
                'status' => false,
                'message' => 'Không tìm thấy sản phẩm.',
            ], 404);
        }

        $specs = $request->input('specs', []);
        $first = $specs[0] ?? [];

        if (empty($specs) || array_key_exists('definition_id', $first)) {
            $data = $request->validate([
                'specs' => 'present|array',
                'specs.*.definition_id' => 'required|exists:product_specification_definitions,id',
                'specs.*.value' => 'nullable',
                'specs.*.sort_order' => 'nullable|integer|min:0',
            ]);

            DB::transaction(function () use ($product, $data) {
                foreach ($data['specs'] as $index => $spec) {
                    $def = ProductSpecificationDefinition::find($spec['definition_id']);
                    $payload = [
                        'product_id' => $product->id,
                        'specification_definition_id' => $spec['definition_id'],
                        'value_text' => null,
                        'numeric_value' => null,
                        'value_boolean' => null,
                        'sort_order' => $spec['sort_order'] ?? ($index + 1),
                    ];

                    if ($def) {
                        if ($def->value_type === 'number') {
                            $payload['numeric_value'] = is_numeric($spec['value']) ? (float) $spec['value'] : null;
                        } elseif ($def->value_type === 'boolean') {
                            $payload['value_boolean'] = filter_var($spec['value'], FILTER_VALIDATE_BOOLEAN, FILTER_NULL_ON_FAILURE);
                        } else {
                            $payload['value_text'] = $spec['value'] !== null ? (string) $spec['value'] : null;
                        }
                    }

                    ProductSpecification::updateOrCreate(
                        [
                            'product_id' => $product->id,
                            'specification_definition_id' => $spec['definition_id'],
                        ],
                        $payload
                    );
                }
            });

            return response()->json([
                'status' => true,
                'message' => 'Specifications synced',
                'count' => count($data['specs']),
                'data' => $product->specifications()->with('definition')->orderBy('sort_order')->get(),
            ], 200);
        }

        $validated = $request->validate([
            'specs' => ['present', 'array'],
            'specs.*.specification_name' => [
                'required',
                'string',
                'max:255',
            ],
            'specs.*.specification_value' => [
                'required',
                'string',
                'max:1000',
            ],
            'specs.*.sort_order' => [
                'nullable',
                'integer',
                'min:0',
            ],
        ]);

        DB::transaction(function () use ($product, $validated) {
            $product->specifications()->delete();

            foreach ($validated['specs'] as $index => $spec) {
                $code = Str::slug($spec['specification_name']);
                $def = ProductSpecificationDefinition::firstOrCreate(
                    ['code' => $code ?: ('spec_'.($index + 1))],
                    [
                        'name' => trim($spec['specification_name']),
                        'value_type' => 'text',
                        'applies_to' => 'all',
                        'is_comparable' => true,
                        'is_active' => true,
                    ]
                );

                $product->specifications()->create([
                    'specification_definition_id' => $def->id,
                    'value_text' => trim($spec['specification_value']),
                    'sort_order' => $spec['sort_order'] ?? $index,
                ]);
            }
        });

        return response()->json([
            'status' => true,
            'message' => 'Đồng bộ thông số kỹ thuật thành công.',
            'count' => count($validated['specs']),
            'data' => $product->specifications()
                ->with('definition')
                ->orderBy('sort_order')
                ->get(),
        ], 200);
    }

    private function assertValidComparePrice(float $price, ?float $comparePrice, string $field = 'compare_price'): void
    {
        if ($comparePrice !== null && $comparePrice > 0 && $comparePrice <= $price) {
            throw ValidationException::withMessages([
                $field => ['Giá niêm yết / so sánh phải lớn hơn giá bán hiện tại.'],
            ]);
        }
    }

    private function collectDiscontinueWarnings(Product $product): array
    {
        $warnings = [];

        $variantIds = $product->variants()->pluck('id');
        if ($variantIds->isNotEmpty()) {
            $activeCampaignNames = FlashSaleItem::query()
                ->whereIn('product_variant_id', $variantIds)
                ->whereHas('flashSale', function ($q): void {
                    $q->whereIn('status', ['scheduled', 'active'])
                        ->where('end_at', '>', now());
                })
                ->with('flashSale:id,name')
                ->get()
                ->pluck('flashSale.name')
                ->filter()
                ->unique()
                ->values()
                ->all();

            if (! empty($activeCampaignNames)) {
                $warnings[] = 'Sản phẩm đang nằm trong chiến dịch Flash Sale ('.implode(', ', $activeCampaignNames).') và đã được loại khỏi hiển thị công khai.';
            }
        }

        $pinnedSectionTitles = HomepageSection::query()
            ->where('is_active', true)
            ->get(['title', 'settings'])
            ->filter(function ($section) use ($product): bool {
                $ids = array_map('intval', $section->settings['product_ids'] ?? []);

                return in_array((int) $product->id, $ids, true);
            })
            ->pluck('title')
            ->filter()
            ->values()
            ->all();

        if (! empty($pinnedSectionTitles)) {
            $warnings[] = 'Sản phẩm đang được ghim trong khối trang chủ ('.implode(', ', $pinnedSectionTitles).').';
        }

        return $warnings;
    }

    private function validateProductRestoreReadiness(Product $product): ?string
    {
        if ($product->brand && ! ($product->brand->status ?? $product->brand->is_active ?? true)) {
            return "Không thể khôi phục bán: Thương hiệu \"{$product->brand->name}\" hiện đang ngừng hoạt động.";
        }

        if ($product->category && ! ($product->category->status ?? $product->category->is_active ?? true)) {
            return "Không thể khôi phục bán: Danh mục \"{$product->category->name}\" hiện đang ngừng hoạt động.";
        }

        $variants = $product->variants;
        if ($variants->isEmpty()) {
            return 'Không thể khôi phục bán: Sản phẩm chưa có biến thể nào.';
        }

        $pricedVariants = $variants->filter(fn ($v) => (float) $v->price > 0);
        if ($pricedVariants->isEmpty()) {
            return 'Không thể khôi phục bán: Sản phẩm chưa có biến thể với giá bán hợp lệ (> 0).';
        }

        $totalAvailable = $pricedVariants->sum(fn ($v) => (int) ($v->inventory?->available_quantity ?? 0));
        if ($totalAvailable <= 0) {
            return 'Không thể khôi phục bán: Tổng tồn kho khả dụng bằng 0. Vui lòng nhập thêm tồn kho trước khi mở bán lại.';
        }

        return null;
    }

    private function recordProductStatusHistory(
        Product $product,
        ?string $fromStatus,
        string $toStatus,
        ?int $userId,
        string $action,
        ?string $reason = null,
        array $metadata = []
    ): void {
        ProductStatusHistory::create([
            'product_id' => $product->id,
            'changed_by_user_id' => $userId,
            'from_status' => $fromStatus,
            'to_status' => $toStatus,
            'action' => $action,
            'reason' => $reason,
            'metadata' => ! empty($metadata) ? $metadata : null,
        ]);
    }

    private function invalidateProductCache(): void
    {
        Cache::increment('product_cache_version');
        app(HomepageService::class)->clearCache();
    }
}
