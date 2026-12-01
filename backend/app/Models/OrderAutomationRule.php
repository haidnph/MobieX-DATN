<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class OrderAutomationRule extends Model
{
    protected $fillable = [
        'code',
        'name',
        'description',
        'trigger_event',
        'conditions',
        'action_type',
        'action_config',
        'priority',
        'is_active',
        'is_high_impact',
        'require_confirmation',
        'created_by',
        'updated_by',
        'last_executed_at',
        'execution_count',
        'failure_count',
    ];

    protected function casts(): array
    {
        return [
            'conditions' => 'array',
            'action_config' => 'array',
            'is_active' => 'boolean',
            'is_high_impact' => 'boolean',
            'require_confirmation' => 'boolean',
            'last_executed_at' => 'datetime',
        ];
    }

    public function createdBy(): BelongsTo
    {
        return $this->belongsTo(User::class, 'created_by');
    }

    public function updatedBy(): BelongsTo
    {
        return $this->belongsTo(User::class, 'updated_by');
    }

    public function executions(): HasMany
    {
        return $this->hasMany(OrderAutomationExecution::class, 'rule_id')->latest('id');
    }
}
