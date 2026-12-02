<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\OrderItem;
use App\Models\Product;
use App\Models\Review;
use App\Models\ReviewImage;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;

class ReviewController extends Controller
{
    /**
     * Display approved reviews for a given product with rating filter, sorting & summary.
     */
    public function index(Request $request, int|string $productId): JsonResponse
    {
        $product = is_numeric($productId)
            ? Product::findOrFail((int) $productId)
            : Product::where('slug', $productId)->firstOrFail();

        $baseQuery = Review::query()
            ->where('product_id', $product->id)
            ->where('status', 'approved');

        $countsByRating = (clone $baseQuery)
            ->selectRaw('rating, COUNT(*) as total')
            ->groupBy('rating')
            ->pluck('total', 'rating');

        $totalApproved = (int) $countsByRating->sum();
        $weightedSum = 0;
        $distribution = [];
        for ($star = 5; $star >= 1; $star--) {
            $starCount = (int) ($countsByRating[$star] ?? 0);
            $distribution[$star] = $starCount;
            $weightedSum += $star * $starCount;
        }
        $avgRating = $totalApproved > 0 ? round($weightedSum / $totalApproved, 1) : null;

        $query = (clone $baseQuery)->with([
            'user:id,name',
            'images',
        ]);

        if ($request->filled('rating')) {
            $rating = (int) $request->query('rating');
            if ($rating >= 1 && $rating <= 5) {
                $query->where('rating', $rating);
            }
        }

        if ($request->boolean('with_images') || $request->query('sort') === 'with_images') {
            $query->whereHas('images');
        }

        match ($request->query('sort', 'latest')) {
            'highest' => $query->orderByDesc('rating')->latest('id'),
            'lowest' => $query->orderBy('rating')->latest('id'),
            default => $query->latest('id'),
        };

        $perPage = min(max((int) $request->query('per_page', 10), 1), 50);
        $reviews = $query->paginate($perPage);
        $reviews->getCollection()->transform(function (Review $review): Review {
            $review->setAttribute('is_verified_purchase', $review->order_item_id !== null);

            return $review;
        });

        $payload = $reviews->toArray();
        $payload['rating_summary'] = [
            'average' => $avgRating,
            'count' => $totalApproved,
            'distribution' => $distribution,
        ];

        return response()->json($payload);
    }

    /**
     * Submit a verified purchase review for a product.
     */
    public function store(Request $request, int|string $productId): JsonResponse
    {
        $product = is_numeric($productId)
            ? Product::findOrFail((int) $productId)
            : Product::where('slug', $productId)->firstOrFail();

        $validated = $request->validate([
            'order_item_id' => ['required', 'integer', 'exists:order_items,id'],
            'rating' => ['required', 'integer', 'between:1,5'],
            'title' => ['nullable', 'string', 'max:255'],
            'content' => ['nullable', 'string', 'max:3000'],
            'images' => ['nullable', 'array', 'max:5'],
            'images.*' => ['image', 'max:4096'],
        ]);

        $orderItem = OrderItem::with('order')->findOrFail($validated['order_item_id']);

        if ((int) $orderItem->product_id !== (int) $product->id) {
            return response()->json([
                'message' => 'Món hàng không thuộc sản phẩm này.',
            ], 422);
        }

        $userId = $request->user()->id;

        if ((int) $orderItem->order->user_id !== (int) $userId) {
            return response()->json([
                'message' => 'Bạn không thể đánh giá đơn hàng của người khác.',
            ], 403);
        }

        if ($orderItem->order->status !== 'delivered') {
            return response()->json([
                'message' => 'Chỉ có thể đánh giá sản phẩm khi đơn hàng đã được giao thành công (delivered).',
            ], 422);
        }

        if (Review::where('order_item_id', $orderItem->id)->exists()) {
            return response()->json([
                'message' => 'Món hàng này đã được đánh giá.',
            ], 422);
        }

        $review = DB::transaction(function () use ($request, $product, $orderItem, $userId, $validated): Review {
            $review = Review::create([
                'product_id' => $product->id,
                'user_id' => $userId,
                'order_item_id' => $orderItem->id,
                'rating' => $validated['rating'],
                'title' => $validated['title'] ?? null,
                'content' => $validated['content'] ?? null,
                'status' => 'pending',
            ]);

            foreach ($request->file('images', []) as $file) {
                $path = $file->store('reviews', 'public');
                ReviewImage::create([
                    'review_id' => $review->id,
                    'image_path' => $path,
                    'alt_text' => $product->name,
                    'created_at' => now(),
                ]);
            }

            return $review->load('images');
        });

        return response()->json([
            'message' => 'Gửi đánh giá thành công. Đánh giá của bạn đang chờ kiểm duyệt.',
            'data' => $review,
        ], 201);
    }

    /**
     * Allow customer to edit their own pending review prior to approval.
     */
    public function update(Request $request, int $id): JsonResponse
    {
        $review = Review::findOrFail($id);

        if ((int) $review->user_id !== (int) $request->user()->id) {
            return response()->json(['message' => 'Bạn không có quyền chỉnh sửa đánh giá này.'], 403);
        }

        if ($review->status !== 'pending') {
            return response()->json([
                'message' => 'Chỉ có thể chỉnh sửa đánh giá đang ở trạng thái chờ duyệt.',
            ], 422);
        }

        $validated = $request->validate([
            'rating' => ['sometimes', 'integer', Rule::in([1, 2, 3, 4, 5])],
            'title' => ['nullable', 'string', 'max:255'],
            'content' => ['nullable', 'string', 'max:3000'],
        ]);

        $review->update($validated);
        Cache::increment('product_cache_version');

        return response()->json([
            'message' => 'Đã cập nhật đánh giá.',
            'data' => $review->fresh('images'),
        ]);
    }
}
