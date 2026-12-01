<?php

namespace App\Listeners\Orders;

use App\Events\Orders\OrderCancelled;
use App\Events\Orders\OrderCreated;
use App\Events\Orders\OrderDeliveryConfirmed;
use App\Events\Orders\OrderStatusChanged;
use App\Events\Orders\PaymentFailed;
use App\Events\Orders\PaymentSucceeded;
use App\Services\OrderOperations\AutomationEngine;

class HandleOrderAutomationEvent
{
    public function __construct(
        protected AutomationEngine $automationEngine,
    ) {
    }

    public function handle(object $event): void
    {
        match (true) {
            $event instanceof OrderCreated => $this->automationEngine->handleEvent(
                'OrderCreated',
                $event->order,
                $event->eventKey,
                ['trigger_source' => 'order_created']
            ),
            $event instanceof PaymentSucceeded => $this->automationEngine->handleEvent(
                'PaymentSucceeded',
                $event->order,
                $event->eventKey,
                ['payment_method' => $event->order->payment_method, 'trigger_source' => 'payment_succeeded']
            ),
            $event instanceof PaymentFailed => $this->automationEngine->handleEvent(
                'PaymentFailed',
                $event->order,
                $event->eventKey,
                ['payment_method' => $event->order->payment_method, 'trigger_source' => 'payment_failed']
            ),
            $event instanceof OrderStatusChanged => $this->automationEngine->handleEvent(
                'OrderStatusChanged',
                $event->order,
                $event->eventKey,
                ['trigger_source' => "{$event->fromStatus}->{$event->toStatus}"]
            ),
            $event instanceof OrderCancelled => $this->automationEngine->handleEvent(
                'OrderCancelled',
                $event->order,
                $event->eventKey,
                ['trigger_source' => 'order_cancelled']
            ),
            $event instanceof OrderDeliveryConfirmed => $this->automationEngine->handleEvent(
                'OrderDeliveryConfirmed',
                $event->order,
                $event->eventKey,
                ['trigger_source' => $event->confirmedByType]
            ),
            default => null,
        };
    }
}
