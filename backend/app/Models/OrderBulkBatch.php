<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class OrderBulkBatch extends Model
{
    protected $fillable = [
        'batch_code',
        'idempotency_key',
        'user_id',
        'action',
        'target_status',
        'selection_mode',
        'filter_snapshot',
        'parameters',
        'status',
        'total_requested',
        'eligible_count',
        'processed_count',
        'success_count',
        'failed_count',
        'skipped_count',
        'duration_ms',
        'started_at',
        'finished_at',
    ];

    protected function casts(): array
    {
        return [
            'filter_snapshot' => 'array',
            'parameters' => 'array',
            'started_at' => 'datetime',
            'finished_at' => 'datetime',
        ];
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    public function items(): HasMany
    {
        return $this->hasMany(OrderBulkBatchItem::class, 'batch_id')->orderBy('id');
    }
}
