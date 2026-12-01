<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class OrderBulkBatchItem extends Model
{
    protected $fillable = [
        'batch_id',
        'order_id',
        'order_code',
        'validation_bucket',
        'execution_status',
        'from_status',
        'to_status',
        'reason_code',
        'message',
        'attempts',
        'retryable',
        'processed_at',
    ];

    protected function casts(): array
    {
        return [
            'retryable' => 'boolean',
            'processed_at' => 'datetime',
        ];
    }

    public function batch(): BelongsTo
    {
        return $this->belongsTo(OrderBulkBatch::class, 'batch_id');
    }

    public function order(): BelongsTo
    {
        return $this->belongsTo(Order::class);
    }
}
