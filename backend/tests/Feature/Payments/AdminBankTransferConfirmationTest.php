<?php

namespace Tests\Feature\Payments;

use App\Models\Order;
use App\Models\Payment;
use App\Models\Permission;
use App\Models\Role;
use App\Models\ShippingMethod;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class AdminBankTransferConfirmationTest extends TestCase
{
    use RefreshDatabase;

    private User $admin;

    private User $customer;

    private ShippingMethod $shipping;

    protected function setUp(): void
    {
        parent::setUp();

        $permView = Permission::firstOrCreate(['slug' => 'orders.view'], ['name' => 'Xem đơn hàng']);
        $permManage = Permission::firstOrCreate(['slug' => 'orders.manage'], ['name' => 'Quản lý đơn hàng']);
        $role = Role::firstOrCreate(['slug' => 'admin'], ['name' => 'Admin', 'is_system' => true]);
        $role->permissions()->syncWithoutDetaching([$permView->id, $permManage->id]);

        $this->admin = User::factory()->create(['is_active' => true]);
        $this->admin->roles()->attach($role->id);

        $this->customer = User::factory()->create(['is_active' => true]);
        $this->shipping = ShippingMethod::create([
            'name' => 'Standard',
            'code' => 'STD-BANK-CONFIRM',
            'fee' => 0,
            'is_active' => true,
        ]);
    }

    private function createOrder(string $method = 'bank_transfer', string $status = 'pending', float $total = 1500000): Order
    {
        $order = Order::create([
            'user_id' => $this->customer->id,
            'order_code' => 'BANK-CFM-'.uniqid(),
            'shipping_method_id' => $this->shipping->id,
            'shipping_method_code' => $this->shipping->code,
            'shipping_method_name' => $this->shipping->name,
            'subtotal' => $total,
            'discount_amount' => 0,
            'shipping_fee' => 0,
            'total_amount' => $total,
            'currency_code' => 'VND',
            'shipping_name' => $this->customer->name,
            'shipping_phone' => '0912345678',
            'shipping_province_code' => '01',
            'shipping_province_name' => 'Hà Nội',
            'shipping_ward_code' => '001',
            'shipping_ward_name' => 'Ba Đình',
            'shipping_address_line' => '123 Bank Street',
            'payment_method' => $method,
            'payment_status' => 'pending',
            'status' => $status,
        ]);

        Payment::create([
            'order_id' => $order->id,
            'transaction_code' => 'PAY-BANK-'.uniqid(),
            'idempotency_key' => 'bank-cfm-'.$order->id,
            'method' => $method,
            'amount' => $total,
            'currency_code' => 'VND',
            'status' => 'pending',
        ]);

        return $order;
    }

    public function test_admin_can_confirm_bank_transfer_with_actor_timestamp_note_and_payment_history(): void
    {
        $order = $this->createOrder('bank_transfer', 'pending', 2500000);

        $res = $this->actingAs($this->admin, 'sanctum')
            ->postJson("/api/admin/orders/{$order->id}/confirm-bank-transfer", [
                'transaction_no' => 'FT263360012345',
                'received_amount' => 2500000,
                'note' => 'Đã kiểm tra sao kê Vietcombank khớp 2.500.000đ',
            ]);

        $res->assertOk()
            ->assertJsonPath('data.payment_status', 'paid')
            ->assertJsonPath('data.status', 'confirmed')
            ->assertJsonPath('data.payments.0.verification_mode', 'manual_bank_transfer')
            ->assertJsonPath('data.payments.0.verified_by_user_id', $this->admin->id)
            ->assertJsonPath('data.payments.0.gateway_transaction_id', 'FT263360012345');

        $this->assertDatabaseHas('payment_status_histories', [
            'order_id' => $order->id,
            'user_id' => $this->admin->id,
            'from_status' => 'pending',
            'to_status' => 'success',
            'verification_mode' => 'manual_bank_transfer',
            'gateway_transaction_id' => 'FT263360012345',
        ]);

        // Duplicate confirmation is blocked cleanly with 409 Conflict
        $this->actingAs($this->admin, 'sanctum')
            ->postJson("/api/admin/orders/{$order->id}/confirm-bank-transfer", [
                'transaction_no' => 'FT263360012345',
                'received_amount' => 2500000,
            ])
            ->assertConflict();
    }

    public function test_amount_mismatch_requires_explicit_confirmation_and_filter_finds_awaiting_orders(): void
    {
        $order = $this->createOrder('bank_transfer', 'pending', 3000000);
        $this->createOrder('cod', 'pending', 1000000);

        // Quick admin filter for awaiting bank confirmation
        $listRes = $this->actingAs($this->admin, 'sanctum')
            ->getJson('/api/admin/orders?payment_status=awaiting_bank_confirmation');
        $listRes->assertOk();
        $ids = collect($listRes->json('data'))->pluck('id')->all();
        $this->assertSame([$order->id], $ids);

        // Mismatched amount without explicit confirm_amount_mismatch is rejected with 422 AMOUNT_MISMATCH
        $this->actingAs($this->admin, 'sanctum')
            ->postJson("/api/admin/orders/{$order->id}/confirm-bank-transfer", [
                'transaction_no' => 'FT-SHORT-1',
                'received_amount' => 2900000,
            ])
            ->assertUnprocessable()
            ->assertJsonPath('code', 'AMOUNT_MISMATCH');

        // Explicit confirm_amount_mismatch allows recording discrepancy with clear note
        $this->actingAs($this->admin, 'sanctum')
            ->postJson("/api/admin/orders/{$order->id}/confirm-bank-transfer", [
                'transaction_no' => 'FT-SHORT-1',
                'received_amount' => 2900000,
                'confirm_amount_mismatch' => true,
                'note' => 'Khách chuyển thiếu 100k, đã thu tiền mặt bù',
            ])
            ->assertOk()
            ->assertJsonPath('amount_mismatch', true)
            ->assertJsonPath('data.payment_status', 'paid');
    }

    public function test_customer_cannot_call_admin_confirm_bank_transfer(): void
    {
        $order = $this->createOrder('bank_transfer', 'pending', 1500000);

        $this->actingAs($this->customer, 'sanctum')
            ->postJson("/api/admin/orders/{$order->id}/confirm-bank-transfer", [
                'transaction_no' => 'HACK-1',
            ])
            ->assertForbidden();
    }
}
