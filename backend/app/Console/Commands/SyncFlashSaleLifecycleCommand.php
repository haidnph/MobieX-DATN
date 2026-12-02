<?php

namespace App\Console\Commands;

use App\Models\FlashSale;
use App\Models\FlashSaleHistory;
use App\Services\HomepageService;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;

class SyncFlashSaleLifecycleCommand extends Command
{
    protected $signature = 'flash-sales:sync-lifecycle';

    protected $description = 'Automatically activate scheduled Flash Sales on start_at and end overdue campaigns on end_at.';

    public function handle(): int
    {
        $now = now();
        $activated = 0;
        $ended = 0;

        DB::transaction(function () use ($now, &$activated, &$ended): void {
            $toActivate = FlashSale::query()
                ->where('status', 'scheduled')
                ->where('start_at', '<=', $now)
                ->where('end_at', '>', $now)
                ->lockForUpdate()
                ->get();

            foreach ($toActivate as $sale) {
                $sale->update(['status' => 'active']);
                FlashSaleHistory::create([
                    'flash_sale_id' => $sale->id,
                    'actor_id' => null,
                    'action' => 'auto_activated',
                    'summary' => "Hệ thống tự động kích hoạt chiến dịch {$sale->name} khi đến giờ bắt đầu.",
                    'created_at' => $now,
                ]);
                $activated++;
            }

            $toEnd = FlashSale::query()
                ->whereIn('status', ['scheduled', 'active', 'paused'])
                ->where('end_at', '<=', $now)
                ->lockForUpdate()
                ->get();

            foreach ($toEnd as $sale) {
                $sale->update(['status' => 'ended']);
                FlashSaleHistory::create([
                    'flash_sale_id' => $sale->id,
                    'actor_id' => null,
                    'action' => 'auto_ended',
                    'summary' => "Hệ thống tự động kết thúc chiến dịch {$sale->name} do đã hết thời gian.",
                    'created_at' => $now,
                ]);
                $ended++;
            }
        });

        if ($activated > 0 || $ended > 0) {
            Cache::forever('product_cache_version', uniqid('v', true));
            app(HomepageService::class)->clearCache();
        }

        $this->info("Flash Sale lifecycle synced: {$activated} activated, {$ended} ended.");

        return self::SUCCESS;
    }
}
