<?php

namespace App\Events\Orders;

use App\Models\Order;
use Illuminate\Foundation\Events\Dispatchable;
use Illuminate\Queue\SerializesModels;

class OrderCancelled
{
    use Dispatchable, SerializesModels;

    public function __construct(
        public Order $order,
        public string $fromStatus,
        public string $reason,
        public string $actorType = 'system',
        public ?int $actorId = null,
        public string $eventKey = '',
    ) {
        $this->eventKey = $eventKey ?: "order:{$order->id}:cancelled";
    }
}
