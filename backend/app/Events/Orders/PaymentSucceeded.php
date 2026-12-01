<?php

namespace App\Events\Orders;

use App\Models\Order;
use App\Models\Payment;
use Illuminate\Foundation\Events\Dispatchable;
use Illuminate\Queue\SerializesModels;

class PaymentSucceeded
{
    use Dispatchable, SerializesModels;

    public function __construct(
        public Order $order,
        public ?Payment $payment = null,
        public string $eventKey = '',
    ) {
        $ref = $payment?->gateway_transaction_id ?: $payment?->transaction_code ?: $payment?->id ?: 'paid';
        $this->eventKey = $eventKey ?: "order:{$order->id}:payment_succeeded:{$ref}";
    }
}
