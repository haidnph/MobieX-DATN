<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\Relations\HasOne;

class Order extends Model
{
    use HasFactory;

    protected $hidden = ['flash_sale_reservation_status'];

    protected $fillable = [
        'order_code',
        'user_id',
        'shipper_id',
        'coupon_id',
        'coupon_code',
        'shipping_method_id',
        'shipping_method_code',
        'shipping_method_name',
        'subtotal',
        'discount_amount',
        'shipping_fee',
        'total_amount',
        'currency_code',
        'customer_email',
        'shipping_name',
        'recipient_name',
        'shipping_phone',
        'recipient_phone',
        'shipping_province_code',
        'shipping_province_name',
        'shipping_ward_code',
        'shipping_ward_name',
        'shipping_address_line',
        'shipping_latitude',
        'shipping_longitude',
        'payment_method',
        'payment_status',
        'flash_sale_reservation_status',
        'status',
        'customer_note',
        'cancel_reason',
        'attention_flag',
        'attention_flagged_at',
        'dispatched_at',
        'carrier_delivery_status',
        'carrier_delivered_at',
        'carrier_delivery_proof',
        'customer_confirmed_received_at',
        'auto_complete_due_at',
        'auto_complete_notified_at',
        'auto_completed_at',
        'auto_complete_reason',
        'cancelled_at',
        'delivered_at',
        'reservation_expires_at',
        'confirmation_email_sent_at',
        'confirmation_email_status',
        'confirmation_email_error',
    ];

    protected $appends = [
        'buyer',
        'recipient',
    ];

    protected function casts(): array
    {
        return [
            'subtotal' => 'decimal:2',
            'discount_amount' => 'decimal:2',
            'shipping_fee' => 'decimal:2',
            'total_amount' => 'decimal:2',
            'shipping_latitude' => 'decimal:7',
            'shipping_longitude' => 'decimal:7',
            'attention_flagged_at' => 'datetime',
            'dispatched_at' => 'datetime',
            'carrier_delivered_at' => 'datetime',
            'customer_confirmed_received_at' => 'datetime',
            'auto_complete_due_at' => 'datetime',
            'auto_complete_notified_at' => 'datetime',
            'auto_completed_at' => 'datetime',
            'cancelled_at' => 'datetime',
            'delivered_at' => 'datetime',
            'reservation_expires_at' => 'datetime',
            'confirmation_email_sent_at' => 'datetime',
        ];
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    public function shipper(): BelongsTo
    {
        return $this->belongsTo(User::class, 'shipper_id');
    }

    public function assignmentHistories(): HasMany
    {
        return $this->hasMany(OrderAssignmentHistory::class)->orderBy('id', 'asc');
    }

    public function recipientHistories(): HasMany
    {
        return $this->hasMany(OrderRecipientHistory::class)->orderBy('id', 'asc');
    }

    /**
     * Get distinct buyer block (TC-03.01 & TC-03.03).
     *
     * @return array<string, mixed>
     */
    public function getBuyerAttribute(): array
    {
        return [
            'id' => $this->user_id,
            'name' => $this->user?->name ?? $this->shipping_name,
            'email' => $this->customer_email ?: $this->user?->email,
            'phone' => $this->user?->phone ?: $this->shipping_phone,
            'is_guest' => $this->user_id === null,
        ];
    }

    /**
     * Get distinct recipient block (TC-03.01 & TC-03.08).
     *
     * @return array<string, mixed>
     */
    public function getRecipientAttribute(): array
    {
        return [
            'name' => $this->recipient_name ?: $this->shipping_name,
            'phone' => $this->recipient_phone ?: $this->shipping_phone,
            'address_line' => $this->shipping_address_line,
            'province_code' => $this->shipping_province_code,
            'province_name' => $this->shipping_province_name,
            'ward_code' => $this->shipping_ward_code,
            'ward_name' => $this->shipping_ward_name,
            'latitude' => $this->shipping_latitude !== null ? (float) $this->shipping_latitude : null,
            'longitude' => $this->shipping_longitude !== null ? (float) $this->shipping_longitude : null,
        ];
    }

    public function coupon(): BelongsTo
    {
        return $this->belongsTo(Coupon::class);
    }

    public function shippingMethod(): BelongsTo
    {
        return $this->belongsTo(ShippingMethod::class);
    }

    public function items(): HasMany
    {
        return $this->hasMany(OrderItem::class);
    }

    public function statusHistories(): HasMany
    {
        return $this->hasMany(OrderStatusHistory::class);
    }

    public function payments(): HasMany
    {
        return $this->hasMany(Payment::class);
    }

    public function couponRedemption(): HasOne
    {
        return $this->hasOne(CouponRedemption::class);
    }

    public function emailLogs(): HasMany
    {
        return $this->hasMany(OrderEmailLog::class);
    }

    public function returnRequests(): HasMany
    {
        return $this->hasMany(ReturnRequest::class);
    }

    public function operationAudits(): HasMany
    {
        return $this->hasMany(OrderOperationAudit::class)->latest('id');
    }

    /**
     * Get the effective recipient email (customer_email or user's email).
     */
    public function getEffectiveCustomerEmailAttribute(): ?string
    {
        return $this->customer_email ?: $this->user?->email;
    }
}
