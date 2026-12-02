<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Banner;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class BannerController extends Controller
{
    /**
     * Display a listing of active banners for public storefront.
     */
    public function index(Request $request): JsonResponse
    {
        $query = Banner::live();

        if ($request->filled('position')) {
            $query->where('position', (string) $request->query('position'));
        }

        $banners = $query->orderBy('sort_order', 'asc')
            ->orderBy('id', 'desc')
            ->get()
            ->filter(fn (Banner $banner): bool => $banner->isTargetAvailable())
            ->values();

        return response()->json([
            'data' => $banners,
        ]);
    }

    public function recordImpression(int|string $id): JsonResponse
    {
        Banner::query()->whereKey($id)->increment('impressions_count');

        return response()->json(['ok' => true]);
    }

    public function recordClick(int|string $id): JsonResponse
    {
        Banner::query()->whereKey($id)->increment('clicks_count');

        return response()->json(['ok' => true]);
    }
}
