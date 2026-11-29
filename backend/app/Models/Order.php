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
        'shipping_phone',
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
        'cancelled_at',
        'delivered_at',
        'reservation_expires_at',
        'confirmation_email_sent_at',
        'confirmation_email_status',
        'confirmation_email_error',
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

    /**
     * Get the effective recipient email (customer_email or user's email).
     */
    public function getEffectiveCustomerEmailAttribute(): ?string
    {
        return $this->customer_email ?: $this->user?->email;
    }
}
