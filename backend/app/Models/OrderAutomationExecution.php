<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class OrderAutomationExecution extends Model
{
    public $timestamps = false;

    protected $fillable = [
        'rule_id',
        'order_id',
        'order_code',
        'trigger_event',
        'event_key',
        'idempotency_key',
        'execution_mode',
        'status',
        'from_status',
        'to_status',
        'error_type',
        'message',
        'context_snapshot',
        'duration_ms',
        'executed_by',
        'created_at',
    ];

    protected function casts(): array
    {
        return [
            'context_snapshot' => 'array',
            'created_at' => 'datetime',
        ];
    }

    public function rule(): BelongsTo
    {
        return $this->belongsTo(OrderAutomationRule::class, 'rule_id');
    }

    public function order(): BelongsTo
    {
        return $this->belongsTo(Order::class);
    }

    public function executedBy(): BelongsTo
    {
        return $this->belongsTo(User::class, 'executed_by');
    }
}
