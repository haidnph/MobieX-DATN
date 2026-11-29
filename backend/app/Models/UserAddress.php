<?php

namespace App\Models;

use Database\Factories\UserAddressFactory;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class UserAddress extends Model
{
    /** @use HasFactory<UserAddressFactory> */
    use HasFactory;

    protected $fillable = [
        'label',
        'full_name',
        'phone',
        'province_code',
        'province_name',
        'ward_code',
        'ward_name',
        'city',
        'district',
        'ward',
        'address_line',
        'latitude',
        'longitude',
        'is_default',
    ];

    /**
     * Get the attributes that should be cast.
     *
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'is_default' => 'boolean',
            'latitude' => 'decimal:7',
            'longitude' => 'decimal:7',
        ];
    }

    public function getLatAttribute(): ?float
    {
        return $this->latitude !== null ? (float) $this->latitude : null;
    }

    public function getLngAttribute(): ?float
    {
        return $this->longitude !== null ? (float) $this->longitude : null;
    }

    public function getNameAttribute(): ?string
    {
        return $this->full_name;
    }

    public function getDetailAttribute(): ?string
    {
        return $this->address_line;
    }

    public function setProvinceCodeAttribute($value): void
    {
        $this->attributes['province_code'] = $value ?? '';
    }

    public function setProvinceNameAttribute($value): void
    {
        $this->attributes['province_name'] = $value ?? '';
    }

    public function setWardCodeAttribute($value): void
    {
        $this->attributes['ward_code'] = $value ?? '';
    }

    public function setWardNameAttribute($value): void
    {
        $this->attributes['ward_name'] = $value ?? '';
    }

    /**
     * Get the owner of this address.
     *
     * @return BelongsTo<User, $this>
     */
    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }
}
