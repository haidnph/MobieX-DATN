<?php

namespace App\Events\Orders;

use App\Models\Order;
use App\Models\Payment;
use Illuminate\Foundation\Events\Dispatchable;
use Illuminate\Queue\SerializesModels;

class PaymentFailed
{
    use Dispatchable, SerializesModels;

    public function __construct(
        public Order $order,
        public ?Payment $payment = null,
        public string $eventKey = '',
    ) {
        $ref = $payment?->transaction_code ?: $payment?->id ?: 'failed';
        $this->eventKey = $eventKey ?: "order:{$order->id}:payment_failed:{$ref}";
    }
}
