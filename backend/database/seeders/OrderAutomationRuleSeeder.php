<?php

namespace Database\Seeders;

use App\Services\OrderOperations\AutomationEngine;
use Illuminate\Database\Seeder;

class OrderAutomationRuleSeeder extends Seeder
{
    public function run(AutomationEngine $engine): void
    {
        $engine->ensureDefaultRules();
    }
}
