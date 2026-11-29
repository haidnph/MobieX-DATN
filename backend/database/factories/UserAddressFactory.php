<?php

namespace Database\Factories;

use App\Models\User;
use App\Models\UserAddress;
use Illuminate\Database\Eloquent\Factories\Factory;

/**
 * @extends Factory<UserAddress>
 */
class UserAddressFactory extends Factory
{
    protected $model = UserAddress::class;

    /**
     * Define the model's default state.
     *
     * @return array<string, mixed>
     */
    public function definition(): array
    {
        return [
            'user_id' => User::factory(),

            'label' => fake()->randomElement([
                'Home',
                'Work',
                'Other',
            ]),

            'full_name' => fake()->name(),

            'phone' => fake()->numerify('09########'),

            'city' => 'Ha Noi',

            'district' => 'Cau Giay',

            'ward' => 'Dich Vong',

            'address_line' => fake()->streetAddress(),

            'latitude' => 21.0285,

            'longitude' => 105.8542,

            'is_default' => false,
        ];
    }
}
