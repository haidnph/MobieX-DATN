<?php

namespace App\Http\Requests\Addresses;

use App\Services\VietnamAdministrativeService;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Validator;

class UpdateAddressRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    protected function prepareForValidation(): void
    {
        $merge = [];
        if ($this->has('name') && ! $this->has('full_name')) {
            $merge['full_name'] = $this->input('name');
        }
        if ($this->has('detail') && ! $this->has('address_line')) {
            $merge['address_line'] = $this->input('detail');
        }
        if ($this->has('lat') && ! $this->has('latitude')) {
            $merge['latitude'] = $this->input('lat');
        }
        if ($this->has('lng') && ! $this->has('longitude')) {
            $merge['longitude'] = $this->input('lng');
        }
        if (! empty($merge)) {
            $this->merge($merge);
        }
    }

    /**
     * @return array<string, array<int, mixed>>
     */
    public function rules(): array
    {
        return [
            'label' => [
                'sometimes',
                'nullable',
                'string',
                'max:50',
            ],

            'full_name' => [
                'sometimes',
                'required',
                'string',
                'max:150',
                'regex:/^[^\x00-\x08\x0B\x0C\x0E-\x1F]+$/u',
            ],

            'phone' => [
                'sometimes',
                'required',
                'string',
                'regex:/^(?:0|\+84)(?:3|5|7|8|9)\d{8}$/',
            ],

            'province_code' => ['sometimes', 'nullable', 'string', 'max:20'],
            'province_name' => ['sometimes', 'nullable', 'string', 'max:100'],
            'ward_code' => ['sometimes', 'nullable', 'string', 'max:20'],
            'ward_name' => ['sometimes', 'nullable', 'string', 'max:100'],

            'city' => [
                'sometimes',
                'required',
                'string',
                'max:100',
            ],

            'district' => [
                'sometimes',
                'nullable',
                'string',
                'max:100',
            ],

            'ward' => [
                'sometimes',
                'nullable',
                'string',
                'max:100',
            ],

            'address_line' => [
                'sometimes',
                'required',
                'string',
                'max:255',
                'regex:/^[^\x00-\x08\x0B\x0C\x0E-\x1F]+$/u',
            ],

            'latitude' => [
                'sometimes',
                'required',
                'numeric',
                'between:8.0,24.0',
            ],

            'longitude' => [
                'sometimes',
                'required',
                'numeric',
                'between:102.0,110.0',
            ],
        ];
    }

    public function messages(): array
    {
        return [
            'full_name.required' => 'Họ và tên người nhận không được để trống.',
            'full_name.max' => 'Họ tên không được vượt quá 150 ký tự.',
            'full_name.regex' => 'Họ tên chứa ký tự điều khiển không hợp lệ.',
            'phone.required' => 'Số điện thoại không được để trống.',
            'phone.regex' => 'Số điện thoại không đúng định dạng Việt Nam.',
            'city.required' => 'Tỉnh / Thành phố không được để trống.',
            'district.required' => 'Quận / Huyện không được để trống.',
            'ward.required' => 'Phường / Xã không được để trống.',
            'address_line.required' => 'Địa chỉ chi tiết không được để trống.',
            'address_line.max' => 'Địa chỉ chi tiết không được vượt quá 255 ký tự.',
            'address_line.regex' => 'Địa chỉ chứa ký tự điều khiển không hợp lệ.',
            'latitude.required' => 'Tọa độ vĩ độ (lat) là bắt buộc.',
            'latitude.numeric' => 'Tọa độ vĩ độ (lat) phải là số.',
            'latitude.between' => 'Tọa độ vĩ độ (lat) phải nằm trong lãnh thổ Việt Nam (8.0 đến 24.0).',
            'longitude.required' => 'Tọa độ kinh độ (lng) là bắt buộc.',
            'longitude.numeric' => 'Tọa độ kinh độ (lng) phải là số.',
            'longitude.between' => 'Tọa độ kinh độ (lng) phải nằm trong lãnh thổ Việt Nam (102.0 đến 110.0).',
        ];
    }

    /**
     * @return array<int, callable(Validator): void>
     */
    public function after(): array
    {
        return [
            function (Validator $validator): void {
                $input = $this->all();

                $allowedFields = [
                    'label',
                    'full_name',
                    'name',
                    'phone',
                    'province_code',
                    'province_name',
                    'ward_code',
                    'ward_name',
                    'city',
                    'district',
                    'ward',
                    'address_line',
                    'detail',
                    'latitude',
                    'longitude',
                    'lat',
                    'lng',
                ];

                foreach (
                    array_diff(
                        array_keys($input),
                        $allowedFields,
                    ) as $field
                ) {
                    $validator->errors()->add(
                        (string) $field,
                        'This field is not allowed.',
                    );
                }

                if (
                    array_intersect(
                        array_keys($input),
                        $allowedFields,
                    ) === []
                ) {
                    $validator->errors()->add(
                        'address',
                        'At least one address field must be provided.',
                    );
                }

                if ($this->filled('city') && $this->filled('district') && $this->filled('ward')) {
                    $errors = VietnamAdministrativeService::validateHierarchy(
                        (string) $this->input('city'),
                        (string) $this->input('district'),
                        (string) $this->input('ward')
                    );
                    foreach ($errors as $field => $msg) {
                        $validator->errors()->add($field, $msg);
                    }
                }
            },
        ];
    }
}
