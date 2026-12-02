<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class Payment extends Model
{
    use HasFactory;

    protected $hidden = [
        'idempotency_key',
        'response_data',
        'refund_required',
        'gateway_succeeded_at',
        'refund_note',
        'refund_confirmed_by',
    ];

    protected $fillable = [
        'order_id',
        'transaction_code',
        'idempotency_key',
        'method',
        'amount',
        'received_amount',
        'currency_code',
        'status',
        'gateway_transaction_id',
        'verified_by_user_id',
        'verification_mode',
        'verification_note',
        'response_data',
        'paid_at',
        'refund_required',
        'gateway_succeeded_at',
        'refunded_at',
        'refund_transaction_id',
        'refund_note',
        'refund_confirmed_by',
    ];

    protected function casts(): array
    {
        return [
            'amount' => 'decimal:2',
            'received_amount' => 'decimal:2',
            'response_data' => 'array',
            'paid_at' => 'datetime',
            'refund_required' => 'boolean',
            'gateway_succeeded_at' => 'datetime',
            'refunded_at' => 'datetime',
        ];
    }

    protected static function booted(): void
    {
        static::creating(function (Payment $payment): void {
            if ($payment->status === 'success' && empty($payment->verification_mode)) {
                $payment->verification_mode = 'gateway_auto';
            }
        });

        static::updating(function (Payment $payment): void {
            if ($payment->isDirty('status') && $payment->status === 'success' && empty($payment->verification_mode)) {
                $payment->verification_mode = 'gateway_auto';
            }
        });

        static::created(function (Payment $payment): void {
            if ($payment->verification_mode === 'manual_bank_transfer') {
                return;
            }

            PaymentStatusHistory::create([
                'payment_id' => $payment->id,
                'order_id' => $payment->order_id,
                'user_id' => $payment->verified_by_user_id,
                'from_status' => null,
                'to_status' => (string) ($payment->status ?? 'pending'),
                'verification_mode' => $payment->verification_mode ?? 'gateway_auto',
                'received_amount' => $payment->received_amount ?? ($payment->status === 'success' ? $payment->amount : null),
                'gateway_transaction_id' => $payment->gateway_transaction_id,
                'note' => 'Khởi tạo giao dịch '.strtoupper((string) $payment->method),
                'created_at' => now(),
            ]);
        });

        static::updated(function (Payment $payment): void {
            if (! $payment->wasChanged('status')) {
                return;
            }
            if ($payment->verification_mode === 'manual_bank_transfer' && $payment->status === 'success') {
                return;
            }

            PaymentStatusHistory::create([
                'payment_id' => $payment->id,
                'order_id' => $payment->order_id,
                'user_id' => $payment->verified_by_user_id ?? $payment->refund_confirmed_by,
                'from_status' => (string) $payment->getOriginal('status'),
                'to_status' => (string) $payment->status,
                'verification_mode' => $payment->verification_mode ?? 'gateway_auto',
                'received_amount' => $payment->received_amount ?? ($payment->status === 'success' ? $payment->amount : null),
                'gateway_transaction_id' => $payment->gateway_transaction_id ?: $payment->refund_transaction_id,
                'note' => $payment->verification_note ?: ($payment->status === 'success'
                    ? 'Cổng thanh toán xác nhận tự động ('.strtoupper((string) $payment->method).')'
                    : "Trạng thái giao dịch chuyển sang {$payment->status}"),
                'created_at' => now(),
            ]);
        });
    }

    public function order(): BelongsTo
    {
        return $this->belongsTo(Order::class);
    }

    public function verifiedBy(): BelongsTo
    {
        return $this->belongsTo(User::class, 'verified_by_user_id');
    }

    public function statusHistories(): HasMany
    {
        return $this->hasMany(PaymentStatusHistory::class)->orderByDesc('id');
    }

    public function webhookEvents(): HasMany
    {
        return $this->hasMany(PaymentWebhookEvent::class);
    }

    public function refunds(): HasMany
    {
        return $this->hasMany(PaymentRefund::class);
    }
}
