<?php

namespace App\Console\Commands;

use App\Services\UserLockService;
use Illuminate\Console\Command;

class UnlockExpiredUsersCommand extends Command
{
    protected $signature = 'users:unlock-expired';

    protected $description = 'Automatically unlock user accounts whose temporary lock duration has expired.';

    public function handle(UserLockService $userLockService): int
    {
        $unlocked = $userLockService->unlockExpiredUsers();
        $this->info("Unlocked {$unlocked} expired temporary user lock(s).");

        return self::SUCCESS;
    }
}
