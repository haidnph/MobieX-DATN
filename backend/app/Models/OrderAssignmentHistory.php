<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class OrderAssignmentHistory extends Model
{
    public $timestamps = false;

    protected $fillable = [
        'order_id',
        'from_shipper_id',
        'to_shipper_id',
        'assigned_by',
        'note',
        'created_at',
    ];

    protected function casts(): array
    {
        return [
            'created_at' => 'datetime',
        ];
    }

    public function order(): BelongsTo
    {
        return $this->belongsTo(Order::class);
    }

    public function fromShipper(): BelongsTo
    {
        return $this->belongsTo(User::class, 'from_shipper_id');
    }

    public function toShipper(): BelongsTo
    {
        return $this->belongsTo(User::class, 'to_shipper_id');
    }

    public function assignedBy(): BelongsTo
    {
        return $this->belongsTo(User::class, 'assigned_by');
    }
}
