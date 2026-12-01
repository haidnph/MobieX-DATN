<?php

namespace App\Jobs;

use App\Services\OrderOperations\BulkOrderEngine;
use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Bus\Dispatchable;
use Illuminate\Queue\InteractsWithQueue;
use Illuminate\Queue\SerializesModels;

class ProcessBulkOrderChunkJob implements ShouldQueue
{
    use Dispatchable, InteractsWithQueue, Queueable, SerializesModels;

    public int $tries = 3;

    public int $backoff = 5;

    /**
     * @param list<int> $itemIds
     */
    public function __construct(
        public int $batchId,
        public array $itemIds,
    ) {
    }

    public function handle(BulkOrderEngine $engine): void
    {
        $engine->processBatchItemChunk($this->batchId, $this->itemIds);
    }
}
