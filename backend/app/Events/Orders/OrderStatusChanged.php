<?php

namespace App\Events\Orders;

use App\Models\Order;
use Illuminate\Foundation\Events\Dispatchable;
use Illuminate\Queue\SerializesModels;

class OrderStatusChanged
{
    use Dispatchable, SerializesModels;

    public function __construct(
        public Order $order,
        public string $fromStatus,
        public string $toStatus,
        public string $actorType = 'system',
        public ?int $actorId = null,
        public string $eventKey = '',
    ) {
        $this->eventKey = $eventKey ?: "order:{$order->id}:status:{$fromStatus}->{$toStatus}";
    }
}
