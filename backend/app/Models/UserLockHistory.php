<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class UserLockHistory extends Model
{
    use HasFactory;

    public $timestamps = false;

    protected $table = 'user_lock_histories';

    protected $fillable = [
        'user_id',
        'actor_id',
        'actor_type',
        'action',
        'lock_type',
        'locked_until',
        'reason',
        'created_at',
    ];

    protected $casts = [
        'locked_until' => 'datetime',
        'created_at' => 'datetime',
    ];

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class, 'user_id');
    }

    public function actor(): BelongsTo
    {
        return $this->belongsTo(User::class, 'actor_id');
    }
}
