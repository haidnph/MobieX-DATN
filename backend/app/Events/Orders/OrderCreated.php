<?php

namespace App\Events\Orders;

use App\Models\Order;
use Illuminate\Foundation\Events\Dispatchable;
use Illuminate\Queue\SerializesModels;

class OrderCreated
{
    use Dispatchable, SerializesModels;

    public function __construct(
        public Order $order,
        public string $eventKey = '',
    ) {
        $this->eventKey = $eventKey ?: "order:{$order->id}:created";
    }
}
