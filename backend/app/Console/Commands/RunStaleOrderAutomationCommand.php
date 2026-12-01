<?php

namespace App\Console\Commands;

use App\Services\OrderOperations\AutomationEngine;
use Illuminate\Console\Command;

class RunStaleOrderAutomationCommand extends Command
{
    protected $signature = 'orders:run-stale-automation';

    protected $description = 'Scan long-pending orders against active OrderPendingStale automation rules and flag them for Admin intervention.';

    public function handle(AutomationEngine $engine): int
    {
        $result = $engine->scanStalePendingOrders();

        $this->info("Scanned {$result['scanned']} stale pending order(s); flagged {$result['flagged']} order(s).");

        return self::SUCCESS;
    }
}
