<?php

namespace App\Models;

use App\Support\HtmlSanitizer;
use Illuminate\Database\Eloquent\Casts\Attribute;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\SoftDeletes;

class Product extends Model
{
    use HasFactory, SoftDeletes;

    protected $fillable = [
        'brand_id',
        'category_id',
        'product_type',
        'name',
        'slug',
        'description',
        'status',
    ];

    protected $appends = [
        'min_price',
        'max_price',
        'compare_price_max',
        'discount_percent',
        'rating_average',
        'reviews_count',
        'thumbnail',
        'primary_image_url',
    ];

    protected function description(): Attribute
    {
        return Attribute::make(
            get: static fn (?string $value): ?string => HtmlSanitizer::sanitize($value),
            set: static fn (?string $value): ?string => HtmlSanitizer::sanitize($value),
        );
    }

    public function getThumbnailAttribute(): ?string
    {
        if ($this->relationLoaded('images')) {
            $primary = $this->images->firstWhere('is_primary', true) ?? $this->images->first();

            return $primary?->image_url ?? $primary?->image_path ?? null;
        }

        $primary = $this->images()->where('is_primary', true)->first() ?? $this->images()->first();

        return $primary?->image_url ?? $primary?->image_path ?? null;
    }

    public function getPrimaryImageUrlAttribute(): ?string
    {
        return $this->thumbnail;
    }

    public function getMinPriceAttribute(): float
    {
        if ($this->relationLoaded('variants')) {
            if ($this->variants->isNotEmpty()) {
                $minVariant = $this->variants->where('is_active', true)->min(fn ($v) => $v->final_price ?? (float) $v->price);
                if ($minVariant !== null && (float) $minVariant > 0) {
                    return (float) $minVariant;
                }
            }

            return (float) ($this->attributes['base_price'] ?? 0.0);
        }

        $minVariant = $this->variants()->where('is_active', true)->min('price') ?? $this->variants()->min('price');
        if ($minVariant !== null && (float) $minVariant > 0) {
            return (float) $minVariant;
        }

        return (float) ($this->attributes['base_price'] ?? 0.0);
    }

    public function getMaxPriceAttribute(): ?float
    {
        if ($this->relationLoaded('variants')) {
            if ($this->variants->isNotEmpty()) {
                $activeVariants = $this->variants->where('is_active', true);
                $pool = $activeVariants->isNotEmpty() ? $activeVariants : $this->variants;
                $maxPrice = $pool->max(fn ($v) => (float) ($v->final_price ?? $v->price));

                return ($maxPrice && (float) $maxPrice > 0) ? (float) $maxPrice : null;
            }

            return null;
        }

        $maxPrice = $this->variants()->where('is_active', true)->max('price')
            ?? $this->variants()->max('price');

        return ($maxPrice && (float) $maxPrice > 0) ? (float) $maxPrice : null;
    }

    /**
     * Giá niêm yết (so sánh) tối đa hợp lệ chỉ khi thực sự lớn hơn giá bán hoặc có Flash Sale.
     */
    public function getComparePriceMaxAttribute(): ?float
    {
        $flashSale = $this->attributes['flash_sale'] ?? ($this->relations['flash_sale'] ?? null);
        if (is_array($flashSale) && (float) ($flashSale['original_price'] ?? 0) > (float) ($flashSale['sale_price'] ?? 0)) {
            return (float) $flashSale['original_price'];
        }

        $variants = $this->relationLoaded('variants')
            ? $this->variants
            : $this->variants()->where('is_active', true)->get();

        $activeVariants = $variants->where('is_active', true);
        $pool = $activeVariants->isNotEmpty() ? $activeVariants : $variants;

        $validCompares = $pool
            ->filter(function ($variant) {
                $compare = (float) ($variant->compare_price ?? 0);
                $effective = (float) ($variant->final_price ?? $variant->price ?? 0);

                return $compare > 0 && $compare > $effective;
            })
            ->map(fn ($variant) => (float) $variant->compare_price);

        return $validCompares->isNotEmpty() ? (float) $validCompares->max() : null;
    }

    /**
     * Phần trăm giảm giá thực tế tính từ Flash Sale hoặc compare_price hợp lệ.
     */
    public function getDiscountPercentAttribute(): int
    {
        $flashSale = $this->attributes['flash_sale'] ?? ($this->relations['flash_sale'] ?? null);
        if (is_array($flashSale)) {
            $sale = (float) ($flashSale['sale_price'] ?? 0);
            $orig = (float) ($flashSale['original_price'] ?? 0);
            if ($sale > 0 && $orig > $sale) {
                return (int) round((($orig - $sale) / $orig) * 100);
            }
        }

        $variants = $this->relationLoaded('variants')
            ? $this->variants
            : $this->variants()->where('is_active', true)->get();

        $activeVariants = $variants->where('is_active', true);
        $pool = $activeVariants->isNotEmpty() ? $activeVariants : $variants;

        $maxPercent = 0;
        foreach ($pool as $variant) {
            $effective = (float) ($variant->final_price ?? $variant->price ?? 0);
            $compare = (float) ($variant->compare_price ?? 0);
            if ($compare > 0 && $compare > $effective) {
                $pct = (int) round((($compare - $effective) / $compare) * 100);
                if ($pct > $maxPercent) {
                    $maxPercent = $pct;
                }
            }
        }

        return $maxPercent;
    }

    /**
     * Số lượng đánh giá hợp lệ (đã duyệt).
     */
    public function getReviewsCountAttribute(): int
    {
        if (array_key_exists('reviews_count', $this->attributes)) {
            return (int) $this->attributes['reviews_count'];
        }

        if ($this->relationLoaded('reviews')) {
            return $this->reviews->where('status', 'approved')->count();
        }

        return (int) $this->reviews()->where('status', 'approved')->count();
    }

    /**
     * Điểm trung bình thực tế từ đánh giá đã duyệt; trả null nếu chưa có đánh giá.
     */
    public function getRatingAverageAttribute(): ?float
    {
        if ($this->reviews_count <= 0) {
            return null;
        }

        if (array_key_exists('reviews_avg_rating', $this->attributes) && $this->attributes['reviews_avg_rating'] !== null) {
            return round((float) $this->attributes['reviews_avg_rating'], 1);
        }

        if ($this->relationLoaded('reviews')) {
            $approved = $this->reviews->where('status', 'approved');
            if ($approved->isEmpty()) {
                return null;
            }

            return round((float) $approved->avg('rating'), 1);
        }

        $avg = $this->reviews()->where('status', 'approved')->avg('rating');

        return $avg !== null ? round((float) $avg, 1) : null;
    }

    public function brand(): BelongsTo
    {
        return $this->belongsTo(Brand::class);
    }

    public function category(): BelongsTo
    {
        return $this->belongsTo(Category::class);
    }

    public function variants(): HasMany
    {
        return $this->hasMany(ProductVariant::class);
    }

    public function images(): HasMany
    {
        return $this->hasMany(ProductImage::class, 'product_id')
            ->orderBy('sort_order');
    }

    public function specifications(): HasMany
    {
        return $this->hasMany(ProductSpecification::class);
    }

    public function compatibilities(): HasMany
    {
        return $this->hasMany(ProductCompatibility::class, 'product_id');
    }

    public function attributeValues(): HasMany
    {
        return $this->hasMany(ProductAttributeValue::class);
    }

    public function reviews(): HasMany
    {
        return $this->hasMany(Review::class);
    }

    public function statusHistories(): HasMany
    {
        return $this->hasMany(ProductStatusHistory::class)->latest();
    }

    // Danh sách sản phẩm tương thích với sản phẩm hiện tại
    public function compatibleProducts(): BelongsToMany
    {
        return $this->belongsToMany(
            Product::class,
            'product_compatibilities',
            'accessory_product_id',
            'compatible_phone_product_id'
        )->withPivot('note');
    }

    // Danh sách phụ kiện tương thích với sản phẩm hiện tại
    public function compatibleAccessories(): BelongsToMany
    {
        return $this->belongsToMany(
            Product::class,
            'product_compatibilities',
            'compatible_phone_product_id',
            'accessory_product_id'
        )->withPivot('note');
    }
}
