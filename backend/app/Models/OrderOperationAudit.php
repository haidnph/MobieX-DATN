<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class OrderOperationAudit extends Model
{
    public $timestamps = false;

    protected $fillable = [
        'actor_type',
        'actor_id',
        'order_id',
        'order_code',
        'batch_id',
        'rule_id',
        'action',
        'from_status',
        'to_status',
        'status',
        'reason_code',
        'message',
        'metadata',
        'created_at',
    ];

    protected function casts(): array
    {
        return [
            'metadata' => 'array',
            'created_at' => 'datetime',
        ];
    }

    public function actor(): BelongsTo
    {
        return $this->belongsTo(User::class, 'actor_id');
    }

    public function order(): BelongsTo
    {
        return $this->belongsTo(Order::class);
    }

    public function batch(): BelongsTo
    {
        return $this->belongsTo(OrderBulkBatch::class, 'batch_id');
    }

    public function rule(): BelongsTo
    {
        return $this->belongsTo(OrderAutomationRule::class, 'rule_id');
    }
}
