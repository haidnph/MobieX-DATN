<?php

namespace App\Http\Controllers;

use App\Models\AttributeValue;
use App\Models\Inventory;
use App\Models\InventoryTransaction;
use App\Models\Product;
use App\Models\ProductImage;
use App\Models\ProductVariant;
use App\Services\MediaStorageService;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

class ProductVariantController extends Controller
{
    // API lấy danh sách biến thể sản phẩm
    public function index()
    {
        $variants = ProductVariant::with([
            'product',
            'attributeValues.attribute',
            'inventory',
        ])->latest()->paginate(10);

        foreach ($variants->items() as $variant) {
            $variant->makeVisible('cost_price');
        }

        return response()->json([
            'status' => true,
            'message' => 'Lấy danh sách biến thể thành công',
            'data' => $variants,
        ], 200);
    }

    // API thêm biến thể sản phẩm
    public function store(Request $request)
    {
        if ($request->has('sku')) {
            $raw = (string) $request->input('sku', '');
            $trimmed = strtoupper(trim($raw));
            if ($trimmed === '') {
                throw ValidationException::withMessages([
                    'sku' => ['SKU không được để trống.'],
                ]);
            }
            $request->merge(['sku' => $trimmed]);
        }

        $validated = $request->validate([
            'product_id' => 'required|exists:products,id',
            'sku' => ['nullable', 'string', 'max:100', 'regex:/^[A-Z0-9_\-\.]+$/', 'unique:product_variants,sku'],
            'price' => 'required|numeric|min:0',
            'compare_price' => 'nullable|numeric|min:0',
            'cost_price' => 'nullable|numeric|min:0',
            'image_url' => 'nullable|string|max:255',
            'status' => 'nullable|in:active,inactive',

            'attribute_value_ids' => 'nullable|array',
            'attribute_value_ids.*' => 'required|distinct|exists:attribute_values,id',

            'quantity' => 'nullable|integer|min:0',
            'min_stock' => 'nullable|integer|min:0',
        ]);

        if ($this->hasDuplicateAttributeTypes(
            $validated['attribute_value_ids'] ?? []
        )) {
            throw ValidationException::withMessages([
                'attribute_value_ids' => [
                    'Mỗi thuộc tính chỉ được chọn một giá trị cho mỗi biến thể.',
                ],
            ]);
        }

        if (
            isset($validated['compare_price']) &&
            $validated['compare_price'] !== null &&
            (float) $validated['compare_price'] > 0 &&
            (float) $validated['compare_price'] <= (float) $validated['price']
        ) {
            throw ValidationException::withMessages([
                'compare_price' => [
                    'Giá niêm yết / so sánh phải lớn hơn giá bán hiện tại.',
                ],
            ]);
        }

        // Tạo biến thể và tồn kho trong một giao dịch
        $variant = DB::transaction(function () use ($validated) {
            $product = Product::findOrFail($validated['product_id']);

            $attributeValues = AttributeValue::with('attribute')
                ->whereIn('id', $validated['attribute_value_ids'] ?? [])
                ->get();

            if ($this->checkDuplicateCombination(
                $product->id,
                $validated['attribute_value_ids'] ?? []
            )) {
                throw ValidationException::withMessages([
                    'attribute_value_ids' => [
                        'Biến thể này đã tồn tại với cùng tổ hợp thuộc tính trong sản phẩm.',
                    ],
                ]);
            }

            // Tự động sinh SKU hoặc dùng SKU đã cung cấp
            $sku = ! empty($validated['sku'])
                ? $validated['sku']
                : $this->generateUniqueSku($product, $attributeValues);

            $sortedIds = collect($validated['attribute_value_ids'] ?? [])
                ->map('intval')
                ->sort()
                ->values()
                ->all();
            $comboHash = ! empty($sortedIds) ? hash('sha256', implode(',', $sortedIds)) : null;

            $optionSignature = $attributeValues->isNotEmpty()
                ? $attributeValues
                    ->sortBy('attribute_id')
                    ->map(fn ($v) => ($v->attribute ? $v->attribute->name : 'Attr').': '.$v->value)
                    ->implode(' | ')
                : 'default';

            $variant = ProductVariant::create([
                'product_id' => $validated['product_id'],
                'sku' => $sku,
                'option_signature' => $optionSignature,
                'combination_hash' => $comboHash,
                'price' => $validated['price'],
                'compare_price' => $validated['compare_price'] ?? null,
                'cost_price' => $validated['cost_price'] ?? null,
                'image_url' => $validated['image_url'] ?? null,
                'status' => $validated['status'] ?? 'active',
            ]);

            // Liên kết các giá trị thuộc tính
            $this->syncVariantAttributes(
                $variant,
                $validated['attribute_value_ids'] ?? []
            );
            // Tạo tồn kho ban đầu
            $initialQuantity = $validated['quantity'] ?? 0;

            Inventory::create([
                'product_variant_id' => $variant->id,
                'on_hand_quantity' => $initialQuantity,
                'reserved_quantity' => 0,
                'min_stock' => $validated['min_stock'] ?? 0,
            ]);

            // Ghi lịch sử nhập kho ban đầu nếu có số lượng
            if ($initialQuantity > 0) {
                $this->recordInventoryTransaction(
                    $variant->id,
                    $initialQuantity,
                    'import',
                    'variant_create',
                    $variant->id,
                    'Nhập kho ban đầu khi tạo biến thể'
                );
            }

            return $variant;
        });

        // Tải đầy đủ thông tin, bao gồm tồn kho
        $variant->load([
            'product',
            'attributeValues.attribute',
            'inventory',
        ]);

        return response()->json([
            'status' => true,
            'message' => 'Thêm biến thể sản phẩm thành công',
            'data' => $variant,
        ], 201);
    }

    // API xem chi tiết biến thể sản phẩm
    public function show($id)
    {
        $variant = ProductVariant::with([
            'product',
            'attributeValues.attribute',
            'inventory',
        ])->find($id);

        if (! $variant) {
            return response()->json([
                'status' => false,
                'message' => 'Không tìm thấy biến thể sản phẩm',
            ], 404);
        }

        $variant->makeVisible('cost_price');

        return response()->json([
            'status' => true,
            'message' => 'Lấy chi tiết biến thể thành công',
            'data' => $variant,
        ], 200);
    }

    // API cập nhật biến thể sản phẩm
    public function update(Request $request, $id)
    {
        $variant = ProductVariant::find($id);

        if (! $variant) {
            return response()->json([
                'status' => false,
                'message' => 'Không tìm thấy biến thể sản phẩm',
            ], 404);
        }

        if ($request->has('sku')) {
            $raw = (string) $request->input('sku', '');
            $trimmed = strtoupper(trim($raw));
            if ($trimmed === '') {
                throw ValidationException::withMessages([
                    'sku' => ['SKU không được để trống.'],
                ]);
            }
            $request->merge(['sku' => $trimmed]);
        }

        $validated = $request->validate([
            'sku' => ['sometimes', 'nullable', 'string', 'max:100', 'regex:/^[A-Z0-9_\-\.]+$/', Rule::unique('product_variants', 'sku')->ignore($variant->id)],
            'price' => 'sometimes|required|numeric|min:0',
            'compare_price' => 'sometimes|nullable|numeric|min:0',
            'cost_price' => 'sometimes|nullable|numeric|min:0',
            'image_url' => 'sometimes|nullable|string|max:255',
            'status' => 'sometimes|required|in:active,inactive',

            'attribute_value_ids' => 'sometimes|array',
            'attribute_value_ids.*' => 'required|distinct|exists:attribute_values,id',

            'quantity' => 'sometimes|required|integer|min:0',
            'min_stock' => 'sometimes|required|integer|min:0',
        ]);

        if (
            array_key_exists('attribute_value_ids', $validated)
            && $this->hasDuplicateAttributeTypes($validated['attribute_value_ids'])
        ) {
            throw ValidationException::withMessages([
                'attribute_value_ids' => [
                    'Mỗi thuộc tính chỉ được chọn một giá trị cho mỗi biến thể.',
                ],
            ]);
        }

        $effectivePrice = array_key_exists('price', $validated)
            ? (float) $validated['price']
            : (float) $variant->price;
        $effectiveCompare = array_key_exists('compare_price', $validated)
            ? ($validated['compare_price'] !== null ? (float) $validated['compare_price'] : null)
            : ($variant->compare_price !== null ? (float) $variant->compare_price : null);

        if ($effectiveCompare !== null && $effectiveCompare > 0 && $effectiveCompare <= $effectivePrice) {
            throw ValidationException::withMessages([
                'compare_price' => [
                    'Giá niêm yết / so sánh phải lớn hơn giá bán hiện tại.',
                ],
            ]);
        }

        DB::transaction(function () use ($variant, $validated) {
            // Kiểm tra trùng tổ hợp thuộc tính
            if (array_key_exists('attribute_value_ids', $validated)) {
                if ($this->checkDuplicateCombination(
                    $variant->product_id,
                    $validated['attribute_value_ids'],
                    $variant->id
                )) {
                    throw ValidationException::withMessages([
                        'attribute_value_ids' => [
                            'Tổ hợp thuộc tính này đã tồn tại ở một biến thể khác.',
                        ],
                    ]);
                }
            }

            // Cập nhật thông tin biến thể
            $variantData = [];

            foreach (
                [
                    'sku',
                    'price',
                    'compare_price',
                    'cost_price',
                    'image_url',
                    'status',
                ] as $field
            ) {
                if (array_key_exists($field, $validated)) {
                    $variantData[$field] = $validated[$field];
                }
            }

            if (! empty($variantData)) {
                $variant->update($variantData);
            }

            // Cập nhật thuộc tính nếu có
            if (array_key_exists('attribute_value_ids', $validated)) {
                $this->syncVariantAttributes(
                    $variant,
                    $validated['attribute_value_ids']
                );
            }

            // Cập nhật tồn kho nếu có gửi dữ liệu
            if (
                array_key_exists('quantity', $validated)
                || array_key_exists('min_stock', $validated)
            ) {
                // Khóa bản ghi tồn kho để tránh cập nhật đồng thời
                $inventory = Inventory::query()
                    ->where('product_variant_id', $variant->id)
                    ->lockForUpdate()
                    ->first();

                // Tạo tồn kho nếu chưa tồn tại
                if (! $inventory) {
                    $inventory = Inventory::create([
                        'product_variant_id' => $variant->id,
                        'on_hand_quantity' => 0,
                        'reserved_quantity' => 0,
                        'min_stock' => $validated['min_stock'] ?? 0,
                    ]);
                }

                $inventoryData = [];

                // Cập nhật số lượng tồn tối thiểu
                if (array_key_exists('min_stock', $validated)) {
                    $inventoryData['min_stock'] = $validated['min_stock'];
                }

                // Cập nhật số lượng tồn kho
                if (array_key_exists('quantity', $validated)) {
                    $oldQuantity = (int) $inventory->on_hand_quantity;
                    $newQuantity = (int) $validated['quantity'];
                    $reservedQuantity = (int) $inventory->reserved_quantity;

                    // Không cho tồn kho thấp hơn số lượng đã giữ
                    if ($newQuantity < $reservedQuantity) {
                        throw ValidationException::withMessages([
                            'quantity' => [
                                'Tồn kho không thể thấp hơn số lượng sản phẩm đã được giữ.',
                            ],
                        ]);
                    }

                    $difference = $newQuantity - $oldQuantity;

                    $inventoryData['on_hand_quantity'] = $newQuantity;

                    // Ghi lịch sử nhập kho khi tăng số lượng
                    if ($difference > 0) {
                        $this->recordInventoryTransaction(
                            $variant->id,
                            $difference,
                            'import',
                            'variant_update',
                            $variant->id,
                            'Điều chỉnh tăng tồn kho khi cập nhật biến thể'
                        );
                    }

                    // Ghi lịch sử xuất kho khi giảm số lượng
                    if ($difference < 0) {
                        $this->recordInventoryTransaction(
                            $variant->id,
                            abs($difference),
                            'export',
                            'variant_update',
                            $variant->id,
                            'Điều chỉnh giảm tồn kho khi cập nhật biến thể'
                        );
                    }
                }

                $inventory->update($inventoryData);
            }
        });

        // Tải lại dữ liệu mới nhất
        $variant->refresh();

        $variant->load([
            'product',
            'attributeValues.attribute',
            'inventory',
        ]);

        return response()->json([
            'status' => true,
            'message' => 'Cập nhật biến thể sản phẩm thành công',
            'data' => $variant,
        ], 200);
    }

    // API xóa biến thể sản phẩm
    public function destroy($id)
    {
        $imagesToDelete = [];
        $result = DB::transaction(function () use ($id, &$imagesToDelete) {
            $variant = ProductVariant::query()
                ->whereKey($id)
                ->lockForUpdate()
                ->first();

            if (! $variant) {
                return [
                    'status' => false,
                    'code' => 404,
                    'message' => 'Không tìm thấy biến thể sản phẩm',
                ];
            }

            $hasCart = DB::table('cart_items')
                ->where('product_variant_id', $id)
                ->exists();
            $hasFlashSale = DB::table('flash_sale_items')
                ->where('product_variant_id', $id)
                ->exists();
            $hasOrder = DB::table('order_items')
                ->where('product_variant_id', $id)
                ->exists();
            $hasTransactions = DB::table('inventory_transactions')
                ->where('product_variant_id', $id)
                ->exists();

            if ($hasCart || $hasFlashSale || $hasOrder || $hasTransactions) {
                return [
                    'status' => false,
                    'code' => 409,
                    'message' => 'Không thể xóa biến thể vì đang có dữ liệu liên quan',
                ];
            }

            $imagesToDelete = ProductImage::query()
                ->where('product_variant_id', $id)
                ->get(['image_path', 'storage_provider']);

            $variant->attributeValues()->detach();
            $variant->inventory()->delete();
            ProductImage::query()->where('product_variant_id', $id)->delete();
            $variant->delete();

            return [
                'status' => true,
                'code' => 200,
                'message' => 'Xóa biến thể sản phẩm thành công',
            ];
        });

        if ($result['status']) {
            $mediaStorage = app(MediaStorageService::class);
            foreach ($imagesToDelete as $image) {
                $mediaStorage->delete($image->image_path, $image->storage_provider);
            }
        }

        return response()->json([
            'status' => $result['status'],
            'message' => $result['message'],
        ], $result['code']);
    }

    /**
     * PRD-VARIANT-PREVIEW: Tự động tổng hợp tổ hợp thuộc tính (xem trước).
     */
    public function preview(Request $request, $productId)
    {
        $product = Product::findOrFail($productId);

        $attributesInput = $request->input('attributes');
        $attributeValueIds = $request->input('attribute_value_ids');

        $groupedAttributes = [];

        if (is_array($attributesInput) && ! empty($attributesInput)) {
            foreach ($attributesInput as $attr) {
                $attrId = (int) ($attr['attribute_id'] ?? 0);
                $valIds = $attr['value_ids'] ?? [];
                if (! is_array($valIds) || empty($valIds)) {
                    continue;
                }
                $intValIds = array_values(array_unique(array_map('intval', $valIds)));

                $dbValues = AttributeValue::whereIn('id', $intValIds)->get();
                $normalizedTextValues = [];
                foreach ($dbValues as $dbVal) {
                    $norm = mb_strtolower(trim($dbVal->value));
                    if (isset($normalizedTextValues[$norm])) {
                        throw ValidationException::withMessages([
                            'attributes' => ['Giá trị thuộc tính trùng lặp sau chuẩn hóa trong cùng thuộc tính.'],
                        ]);
                    }
                    $normalizedTextValues[$norm] = true;
                }
                $groupedAttributes[$attrId] = $intValIds;
            }
        } elseif (is_array($attributeValueIds) && ! empty($attributeValueIds)) {
            $values = AttributeValue::with('attribute')
                ->whereIn('id', $attributeValueIds)
                ->get();
            if ($values->count() !== count(array_unique($attributeValueIds))) {
                throw ValidationException::withMessages([
                    'attribute_value_ids' => ['Có giá trị thuộc tính không tồn tại.'],
                ]);
            }
            foreach ($values as $val) {
                $groupedAttributes[$val->attribute_id][] = (int) $val->id;
            }
            foreach ($groupedAttributes as $k => $v) {
                $groupedAttributes[$k] = array_values(array_unique($v));
            }
        }

        if (empty($groupedAttributes)) {
            throw ValidationException::withMessages([
                'attributes' => ['Tập thuộc tính rỗng hoặc không hợp lệ.'],
            ]);
        }

        // Kiểm tra số lượng tổ hợp tối đa (D-11: tối đa 100)
        $totalCombinations = 1;
        foreach ($groupedAttributes as $valIds) {
            $totalCombinations *= count($valIds);
        }

        if ($totalCombinations > 100) {
            throw ValidationException::withMessages([
                'attributes' => ['Số lượng tổ hợp tối đa cho phép là 100 (D-11).'],
            ]);
        }

        // Tính Cartesian product
        $cartesian = [[]];
        foreach ($groupedAttributes as $attrId => $valIds) {
            $append = [];
            foreach ($cartesian as $productCombination) {
                foreach ($valIds as $valId) {
                    $append[] = array_merge($productCombination, [$valId]);
                }
            }
            $cartesian = $append;
        }

        // Load all values with attribute info
        $allValueIds = array_merge(...array_values($groupedAttributes));
        $allValues = AttributeValue::with('attribute')->whereIn('id', $allValueIds)->get()->keyBy('id');

        // Load existing variants of the product
        $existingVariants = ProductVariant::with(['attributeValues.attribute', 'inventory'])
            ->where('product_id', $product->id)
            ->get();

        $previewList = [];

        foreach ($cartesian as $comboValueIds) {
            sort($comboValueIds);
            $comboHash = hash('sha256', implode(',', $comboValueIds));

            $existing = $existingVariants->first(function ($v) use ($comboValueIds, $comboHash) {
                if ($v->combination_hash && $v->combination_hash === $comboHash) {
                    return true;
                }
                $vIds = $v->attributeValues->pluck('id')->map(fn ($id) => (int) $id)->sort()->values()->all();

                return $vIds === $comboValueIds;
            });

            $comboValues = collect($comboValueIds)->map(fn ($id) => $allValues->get($id))->filter();
            $attributeList = $comboValues->map(function ($val) {
                return [
                    'attribute_id' => $val->attribute_id,
                    'attribute_name' => $val->attribute?->name,
                    'attribute_code' => $val->attribute?->code,
                    'value_id' => $val->id,
                    'value_name' => $val->value,
                ];
            })->values()->all();

            $comboName = $comboValues->pluck('value')->join(' • ');

            if ($existing) {
                $previewList[] = [
                    'attribute_value_ids' => $comboValueIds,
                    'combination_hash' => $comboHash,
                    'name' => $comboName,
                    'attributes' => $attributeList,
                    'is_existing' => true,
                    'existing_variant_id' => $existing->id,
                    'sku' => $existing->sku,
                    'price' => (int) $existing->price,
                    'compare_price' => $existing->compare_price ? (int) $existing->compare_price : null,
                    'cost_price' => $existing->cost_price ? (int) $existing->cost_price : null,
                    'stock' => (int) ($existing->inventory?->on_hand_quantity ?? 0),
                    'min_stock' => (int) ($existing->inventory?->min_stock ?? 0),
                    'is_active' => (bool) $existing->is_active,
                ];
            } else {
                $suggestedSku = $this->generateUniqueSku($product, $comboValues);
                $previewList[] = [
                    'attribute_value_ids' => $comboValueIds,
                    'combination_hash' => $comboHash,
                    'name' => $comboName,
                    'attributes' => $attributeList,
                    'is_existing' => false,
                    'existing_variant_id' => null,
                    'sku' => $suggestedSku,
                    'price' => (int) ($product->price ?? 100000),
                    'compare_price' => null,
                    'cost_price' => null,
                    'stock' => 0,
                    'min_stock' => 0,
                    'is_active' => true,
                ];
            }
        }

        return response()->json([
            'status' => true,
            'message' => 'Bản xem trước tổ hợp biến thể',
            'data' => [
                'product_id' => $product->id,
                'total_combinations' => count($previewList),
                'combinations' => $previewList,
            ],
        ], 200);
    }

    /**
     * PRD-VARIANT-SYNC: Lưu và đồng bộ biến thể (All-or-nothing trong transaction).
     */
    public function sync(Request $request, $productId)
    {
        $product = Product::findOrFail($productId);

        $variantsInput = $request->input('variants');
        if (! is_array($variantsInput) || empty($variantsInput)) {
            throw ValidationException::withMessages([
                'variants' => ['Danh sách biến thể không được để trống.'],
            ]);
        }

        if (count($variantsInput) > 100) {
            throw ValidationException::withMessages([
                'variants' => ['Số lượng tổ hợp tối đa cho phép là 100 (D-11).'],
            ]);
        }

        $errors = [];
        $normalizedVariants = [];
        $seenCombinations = [];
        $seenSkusInBatch = [];

        // Load existing variants to identify self-updates even when id is omitted in payload
        $currentProductVariants = ProductVariant::with(['attributeValues'])
            ->where('product_id', $product->id)
            ->get();

        foreach ($variantsInput as $i => $item) {
            $attrValueIds = $item['attribute_value_ids'] ?? [];
            if (! is_array($attrValueIds) || empty($attrValueIds)) {
                $errors["variants.{$i}.attribute_value_ids"] = ['Tổ hợp thuộc tính không được rỗng.'];

                continue;
            }

            $attrValueIds = array_values(array_unique(array_map('intval', $attrValueIds)));
            sort($attrValueIds);
            $comboHash = hash('sha256', implode(',', $attrValueIds));

            if (isset($seenCombinations[$comboHash])) {
                $errors["variants.{$i}.attribute_value_ids"] = ['Tổ hợp thuộc tính bị trùng lặp trong danh sách.'];
            }
            $seenCombinations[$comboHash] = true;

            if ($this->hasDuplicateAttributeTypes($attrValueIds)) {
                $errors["variants.{$i}.attribute_value_ids"] = ['Mỗi thuộc tính chỉ được chọn một giá trị cho mỗi biến thể.'];
            }

            // Price validation (D-11 & TC-01.07: integer VND > 0)
            if (! isset($item['price']) || ! is_numeric($item['price']) || (int) $item['price'] != $item['price'] || (int) $item['price'] <= 0) {
                $errors["variants.{$i}.price"] = ['Giá sản phẩm phải là số nguyên VND lớn hơn 0.'];
            }

            // Stock / quantity validation (TC-01.07: integer >= 0)
            $stock = $item['stock'] ?? $item['quantity'] ?? 0;
            if (! is_numeric($stock) || (int) $stock != $stock || (int) $stock < 0) {
                $errors["variants.{$i}.stock"] = ['Số lượng tồn kho phải là số nguyên không âm.'];
            }

            // Find matching existing variant for self SKU check
            $matchedExisting = $currentProductVariants->first(function ($v) use ($item, $comboHash, $attrValueIds) {
                if (! empty($item['id']) && $v->id === (int) $item['id']) {
                    return true;
                }
                if ($v->combination_hash && $v->combination_hash === $comboHash) {
                    return true;
                }
                $vIds = $v->attributeValues->pluck('id')->map(fn ($id) => (int) $id)->sort()->values()->all();

                return $vIds === $attrValueIds;
            });

            // SKU validation & normalization
            $sku = null;
            if (isset($item['sku']) && $item['sku'] !== null) {
                $rawSku = (string) $item['sku'];
                $sku = strtoupper(trim($rawSku));

                if ($sku === '') {
                    $errors["variants.{$i}.sku"] = ['SKU không được để trống.'];
                } elseif (strlen($sku) > 100) {
                    $errors["variants.{$i}.sku"] = ['SKU không được vượt quá 100 ký tự.'];
                } elseif (! preg_match('/^[A-Z0-9_\-\.]+$/', $sku)) {
                    $errors["variants.{$i}.sku"] = ['SKU chứa ký tự không hợp lệ.'];
                } else {
                    if (isset($seenSkusInBatch[$sku])) {
                        $errors["variants.{$i}.sku"] = ["SKU '{$sku}' bị trùng lặp trong lô đồng bộ."];
                    }
                    $seenSkusInBatch[$sku] = true;

                    $existingVariantId = $matchedExisting?->id ?? ($item['id'] ?? null);
                    $skuConflict = ProductVariant::where('sku', $sku)
                        ->when($existingVariantId, fn ($q) => $q->where('id', '!=', $existingVariantId))
                        ->exists();

                    if ($skuConflict) {
                        $errors["variants.{$i}.sku"] = ["SKU '{$sku}' đã tồn tại trên hệ thống."];
                    }
                }
            }

            $comparePriceVal = isset($item['compare_price']) && is_numeric($item['compare_price']) ? (int) $item['compare_price'] : null;
            $priceVal = (int) ($item['price'] ?? 0);
            if ($comparePriceVal !== null && $comparePriceVal > 0 && $comparePriceVal <= $priceVal) {
                $errors["variants.{$i}.compare_price"] = ['Giá niêm yết / so sánh phải lớn hơn giá bán hiện tại.'];
            }

            $normalizedVariants[] = [
                'id' => $matchedExisting?->id ?? ($item['id'] ?? null),
                'attribute_value_ids' => $attrValueIds,
                'combination_hash' => $comboHash,
                'sku' => $sku,
                'price' => $priceVal,
                'compare_price' => $comparePriceVal,
                'cost_price' => isset($item['cost_price']) && is_numeric($item['cost_price']) ? (int) $item['cost_price'] : null,
                'stock' => (int) $stock,
                'min_stock' => (int) ($item['min_stock'] ?? 0),
                'is_active' => isset($item['is_active']) ? (bool) $item['is_active'] : true,
            ];
        }

        // Verify attribute values exist in DB
        if (! empty($normalizedVariants)) {
            $allIds = array_unique(array_merge(...array_column($normalizedVariants, 'attribute_value_ids')));
            $validValueCount = AttributeValue::whereIn('id', $allIds)->count();
            if ($validValueCount !== count($allIds)) {
                $errors['variants'] = ['Có giá trị thuộc tính không tồn tại trong hệ thống.'];
            }
        }

        if (! empty($errors)) {
            throw ValidationException::withMessages($errors);
        }

        // All-or-nothing in a single DB transaction
        DB::transaction(function () use ($product, $normalizedVariants) {
            $existingVariants = ProductVariant::with(['attributeValues', 'inventory'])
                ->where('product_id', $product->id)
                ->lockForUpdate()
                ->get();

            $processedVariantIds = [];

            foreach ($normalizedVariants as $item) {
                $comboHash = $item['combination_hash'];
                $comboIds = $item['attribute_value_ids'];

                $existing = $existingVariants->first(function ($v) use ($item, $comboHash, $comboIds) {
                    if (! empty($item['id']) && $v->id === (int) $item['id']) {
                        return true;
                    }
                    if ($v->combination_hash && $v->combination_hash === $comboHash) {
                        return true;
                    }
                    $vIds = $v->attributeValues->pluck('id')->map(fn ($id) => (int) $id)->sort()->values()->all();

                    return $vIds === $comboIds;
                });

                if ($existing) {
                    $updateData = [];
                    if (! empty($item['sku'])) {
                        $updateData['sku'] = $item['sku'];
                    }
                    if (! empty($item['price'])) {
                        $updateData['price'] = $item['price'];
                    }
                    if (array_key_exists('compare_price', $item)) {
                        $updateData['compare_price'] = $item['compare_price'];
                    }
                    if (array_key_exists('cost_price', $item)) {
                        $updateData['cost_price'] = $item['cost_price'];
                    }

                    $updateData['is_active'] = $item['is_active'];
                    $updateData['status'] = $item['is_active'] ? 'active' : 'inactive';
                    $updateData['combination_hash'] = $comboHash;

                    $existing->update($updateData);

                    $inventory = $existing->inventory;
                    if (! $inventory) {
                        $inventory = Inventory::create([
                            'product_variant_id' => $existing->id,
                            'on_hand_quantity' => $item['stock'],
                            'reserved_quantity' => 0,
                            'min_stock' => $item['min_stock'],
                        ]);
                    } else {
                        $diff = $item['stock'] - (int) $inventory->on_hand_quantity;
                        $inventory->update([
                            'on_hand_quantity' => $item['stock'],
                            'min_stock' => $item['min_stock'],
                        ]);
                        if ($diff > 0) {
                            $this->recordInventoryTransaction(
                                $existing->id,
                                $diff,
                                'import',
                                'variant_sync',
                                $existing->id,
                                'Điều chỉnh tồn kho khi đồng bộ biến thể'
                            );
                        } elseif ($diff < 0) {
                            $this->recordInventoryTransaction(
                                $existing->id,
                                abs($diff),
                                'export',
                                'variant_sync',
                                $existing->id,
                                'Điều chỉnh giảm tồn kho khi đồng bộ biến thể'
                            );
                        }
                    }

                    $this->syncVariantAttributes($existing, $comboIds);
                    $processedVariantIds[] = $existing->id;
                } else {
                    $attrValues = AttributeValue::with('attribute')->whereIn('id', $comboIds)->get();
                    $sku = ! empty($item['sku'])
                        ? $item['sku']
                        : $this->generateUniqueSku($product, $attrValues);

                    $optionSignature = $attrValues
                        ->sortBy('attribute_id')
                        ->map(fn ($v) => ($v->attribute ? $v->attribute->name : 'Attr').': '.$v->value)
                        ->implode(' | ');

                    $variant = ProductVariant::create([
                        'product_id' => $product->id,
                        'sku' => $sku,
                        'option_signature' => $optionSignature,
                        'combination_hash' => $comboHash,
                        'price' => $item['price'],
                        'compare_price' => $item['compare_price'] ?? null,
                        'cost_price' => $item['cost_price'] ?? null,
                        'is_active' => $item['is_active'],
                        'status' => $item['is_active'] ? 'active' : 'inactive',
                    ]);

                    $this->syncVariantAttributes($variant, $comboIds);

                    Inventory::create([
                        'product_variant_id' => $variant->id,
                        'on_hand_quantity' => $item['stock'],
                        'reserved_quantity' => 0,
                        'min_stock' => $item['min_stock'],
                    ]);

                    if ($item['stock'] > 0) {
                        $this->recordInventoryTransaction(
                            $variant->id,
                            $item['stock'],
                            'import',
                            'variant_create',
                            $variant->id,
                            'Nhập kho ban đầu khi đồng bộ biến thể'
                        );
                    }

                    $processedVariantIds[] = $variant->id;
                }
            }

            // Variants omitted: deactivate if has orders, else soft-delete / deactivate
            foreach ($existingVariants as $oldVariant) {
                if (! in_array($oldVariant->id, $processedVariantIds, true)) {
                    $hasOrders = $oldVariant->orderItems()->exists();
                    if ($hasOrders) {
                        $oldVariant->update(['is_active' => false, 'status' => 'inactive']);
                    } else {
                        $oldVariant->update(['is_active' => false, 'status' => 'inactive']);
                        $oldVariant->delete();
                    }
                }
            }
        });

        return response()->json([
            'status' => true,
            'message' => 'Đồng bộ biến thể thành công',
            'data' => ProductVariant::with(['attributeValues.attribute', 'inventory'])
                ->where('product_id', $product->id)
                ->get(),
        ], 201);
    }

    /**
     * PRD-VARIANT-OFF: Ngừng bán biến thể (chuyển inactive, không xóa cứng).
     */
    public function deactivate(Request $request, $id)
    {
        $variant = ProductVariant::findOrFail($id);

        $variant->update([
            'is_active' => false,
            'status' => 'inactive',
        ]);

        return response()->json([
            'status' => true,
            'message' => 'Ngừng bán biến thể thành công',
            'data' => $variant->fresh(['attributeValues.attribute', 'inventory']),
        ], 200);
    }

    /**
     * Ghi nhận lịch sử nhập xuất kho.
     */
    private function recordInventoryTransaction(
        int $variantId,
        int $quantity,
        string $transactionType,
        string $referenceType,
        int $referenceId,
        string $note
    ): void {
        InventoryTransaction::create([
            'product_variant_id' => $variantId,
            'user_id' => Auth::id(),
            'type' => $transactionType,
            'quantity_delta' => in_array($transactionType, ['export', 'dispatch'], true) ? -$quantity : $quantity,
            'unit_cost' => ProductVariant::find($variantId)?->cost_price,
            'reference_type' => $referenceType,
            'reference_id' => $referenceId,
            'idempotency_key' => $referenceType.'_'.$referenceId.'_'.Str::uuid(),
            'note' => $note,
        ]);
    }

    /**
     * Tạo SKU duy nhất cho biến thể.
     */
    private function generateUniqueSku($product, $attributeValues)
    {
        $productCode = $this->generateProductCode($product->slug);

        $colorCode = null;
        $ramCode = null;
        $storageCode = null;
        $otherCodes = [];

        foreach ($attributeValues as $attributeValue) {
            $attributeCode = $attributeValue->attribute->code ?? '';
            $value = trim($attributeValue->value);

            if ($attributeCode === 'color') {
                $normalizedColor = Str::lower(Str::ascii($value));

                $colorMap = [
                    'den' => 'BLK',
                    'trang' => 'WHT',
                    'xanh duong' => 'BLU',
                    'titan tu nhien' => 'NAT',
                    'titan trang' => 'TWH',
                ];

                $colorCode = $colorMap[$normalizedColor]
                    ?? strtoupper(substr(
                        preg_replace('/[^a-zA-Z0-9]/', '', Str::ascii($value)),
                        0,
                        3
                    ));
            } elseif ($attributeCode === 'ram') {
                preg_match('/\d+/', $value, $matches);
                $ramCode = $matches[0] ?? null;
            } elseif ($attributeCode === 'storage') {
                preg_match('/\d+/', $value, $matches);
                $storageCode = $matches[0] ?? null;
            } else {
                $attributePrefix = strtoupper(substr($attributeCode, 0, 3));

                $attributeValueCode = strtoupper(
                    preg_replace('/[^a-zA-Z0-9]/', '', Str::ascii($value))
                );

                if ($attributePrefix && $attributeValueCode) {
                    $otherCodes[] = $attributePrefix.$attributeValueCode;
                }
            }
        }

        $parts = ['MBX', $productCode];

        if ($colorCode) {
            $parts[] = $colorCode;
        }

        if ($ramCode) {
            $parts[] = $ramCode;
        }

        if ($storageCode) {
            $parts[] = $storageCode;
        }

        $parts = array_merge($parts, $otherCodes);

        $baseSku = implode('-', $parts);

        // Kiểm tra trùng SKU và tự thêm hậu tố
        $sku = $baseSku;
        $counter = 2;

        while (ProductVariant::where('sku', $sku)->exists()) {
            $sku = $baseSku.'-'.$counter;
            $counter++;
        }

        return $sku;
    }

    /**
     * Tạo mã sản phẩm từ slug.
     */
    private function generateProductCode($slug)
    {
        $words = explode('-', Str::lower($slug));

        if (empty($words)) {
            return 'PRODUCT';
        }

        $code = strtoupper(substr($words[0], 0, 2));

        foreach (array_slice($words, 1) as $word) {
            if (preg_match('/^\d+$/', $word)) {
                $code .= $word;
            } else {
                $code .= strtoupper(substr($word, 0, 1));
            }
        }

        return $code ?: 'PRODUCT';
    }

    /**
     * Kiểm tra trùng tổ hợp thuộc tính trong cùng sản phẩm.
     */
    private function checkDuplicateCombination(
        $productId,
        array $attributeValueIds,
        $exceptVariantId = null
    ): bool {
        $attributeValueIds = array_map('intval', $attributeValueIds);
        sort($attributeValueIds);

        if (empty($attributeValueIds)) {
            return ProductVariant::where('product_id', $productId)
                ->when($exceptVariantId, fn ($query) => $query->where('id', '!=', $exceptVariantId))
                ->where(function ($q) {
                    $q->whereNull('option_signature')
                        ->orWhere('option_signature', 'default')
                        ->orWhere('option_signature', '')
                        ->orWhereDoesntHave('attributeValues');
                })
                ->exists();
        }

        $variants = ProductVariant::where('product_id', $productId)
            ->when($exceptVariantId, function ($query) use ($exceptVariantId) {
                $query->where('id', '!=', $exceptVariantId);
            })
            ->with('attributeValues:id')
            ->get();

        foreach ($variants as $existingVariant) {
            $existingIds = $existingVariant->attributeValues
                ->pluck('id')
                ->map(fn ($id) => (int) $id)
                ->sort()
                ->values()
                ->all();

            if ($existingIds === $attributeValueIds) {
                return true;
            }
        }

        return false;
    }

    /**
     * Kiểm tra một biến thể có chọn nhiều giá trị thuộc cùng thuộc tính không.
     */
    private function hasDuplicateAttributeTypes(array $attributeValueIds): bool
    {
        if (empty($attributeValueIds)) {
            return false;
        }

        $duplicateCount = AttributeValue::whereIn('id', $attributeValueIds)
            ->select('attribute_id')
            ->groupBy('attribute_id')
            ->havingRaw('COUNT(*) > 1')
            ->count();

        return $duplicateCount > 0;
    }

    /**
     * Đồng bộ giá trị thuộc tính cho biến thể.
     */
    private function syncVariantAttributes(
        ProductVariant $variant,
        array $attributeValueIds
    ): void {
        $attributeValues = AttributeValue::whereIn('id', $attributeValueIds)
            ->get(['id', 'attribute_id']);

        $syncData = [];

        foreach ($attributeValues as $attributeValue) {
            $syncData[$attributeValue->id] = [
                'attribute_id' => $attributeValue->attribute_id,
            ];
        }

        $variant->attributeValues()->sync($syncData);
    }
}
