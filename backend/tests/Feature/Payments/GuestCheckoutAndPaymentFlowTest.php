<?php

namespace Tests\Feature\Payments;

use App\Models\Brand;
use App\Models\Category;
use App\Models\Inventory;
use App\Models\Order;
use App\Models\OrderStatusHistory;
use App\Models\Payment;
use App\Models\Product;
use App\Models\ProductVariant;
use App\Models\ShippingMethod;
use App\Models\User;
use App\Services\VNPayService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Http;
use Tests\TestCase;

class GuestCheckoutAndPaymentFlowTest extends TestCase
{
    use RefreshDatabase;

    private ProductVariant $variant;

    private Inventory $inventory;

    private ShippingMethod $shippingMethod;

    protected function setUp(): void
    {
        parent::setUp();

        config([
            'vnpay.tmn_code' => 'TEST_TMN',
            'vnpay.hash_secret' => 'TEST_SECRET_KEY_1234567890',
            'vnpay.url' => 'https://sandbox.vnpayment.vn/paymentv2/vpcpay.html',
            'vnpay.return_url' => 'http://localhost:5173/payment/vnpay/return',
            'vnpay.allow_verified_return_fallback' => false,
            'zalopay.app_id' => '2554',
            'zalopay.key1' => 'sdngKKJmqEMzvh5QQcdD2A9XBSKUNaYn',
            'zalopay.key2' => 'trMrHtvjo6myautxDUiAcYsVtaeQ8nhf',
            'zalopay.endpoint' => 'https://sb-openapi.zalopay.vn/v2/create',
            'zalopay.callback_url' => 'http://localhost:8000/api/payments/zalopay/callback',
            'zalopay.redirect_url' => 'http://localhost:5173/payment/zalopay/return',
            'momo.partner_code' => 'MOMOBKUN20180529',
            'momo.access_key' => 'klm0567shj9qRrA',
            'momo.secret_key' => 'at67qH6mk8w5Y1nAyMoYKMWACiEi2bsa',
            'momo.endpoint' => 'https://test-payment.momo.vn/v2/gateway/api/create',
            'momo.redirect_url' => 'http://localhost:5173/payment/momo/return',
            'momo.ipn_url' => 'http://localhost:8000/api/payments/momo/callback',
            'orders.reservation_expiration_minutes' => 30,
        ]);

        $category = Category::create([
            'name' => 'Smartphones',
            'slug' => 'smartphones',
            'is_active' => true,
        ]);

        $brand = Brand::create([
            'name' => 'Apple',
            'slug' => 'apple',
            'is_active' => true,
        ]);

        $product = Product::create([
            'category_id' => $category->id,
            'brand_id' => $brand->id,
            'product_type' => 'phone',
            'name' => 'iPhone 16 Pro',
            'slug' => 'iphone-16-pro',
            'status' => 'active',
        ]);

        $this->variant = ProductVariant::create([
            'product_id' => $product->id,
            'sku' => 'IP16P-128',
            'price' => 25000000,
            'stock_quantity' => 10,
            'is_active' => true,
            'status' => 'active',
        ]);

        $this->inventory = Inventory::create([
            'product_variant_id' => $this->variant->id,
            'on_hand_quantity' => 10,
            'reserved_quantity' => 0,
        ]);

        $this->shippingMethod = ShippingMethod::create([
            'name' => 'Standard',
            'code' => 'STD',
            'fee' => 30000,
            'is_active' => true,
        ]);
    }

    private function createGuestOrderPayload(string $paymentMethod = 'vnpay', int $quantity = 2): array
    {
        return [
            'shipping_name' => 'Khách Vãng Lai',
            'shipping_phone' => '0912345678',
            'customer_email' => 'guest@example.com',
            'shipping_address_line' => '123 Cầu Giấy',
            'shipping_city' => 'Hà Nội',
            'shipping_method_id' => $this->shippingMethod->id,
            'payment_method' => $paymentMethod,
            'items' => [
                [
                    'variant_id' => $this->variant->id,
                    'quantity' => $quantity,
                ],
            ],
        ];
    }

    private function signVNPayParams(array $params): array
    {
        ksort($params);
        $hashData = '';
        $i = 0;
        foreach ($params as $key => $value) {
            $hashData .= ($i === 1 ? '&' : '').urlencode((string) $key).'='.urlencode((string) $value);
            $i = 1;
        }
        $params['vnp_SecureHash'] = hash_hmac('sha512', $hashData, (string) config('vnpay.hash_secret'));

        return $params;
    }

    public function test_guest_vnpay_order_starts_pending_and_settles_only_after_verified_ipn(): void
    {
        // 1. Guest creates order -> pending, not auto-paid, inventory reserved
        $orderRes = $this->postJson('/api/orders', $this->createGuestOrderPayload('vnpay', 2));
        $orderRes->assertCreated()
            ->assertJsonPath('data.payment_method', 'vnpay')
            ->assertJsonPath('data.payment_status', 'pending')
            ->assertJsonPath('data.status', 'pending');

        $orderId = $orderRes->json('data.id');
        $guestToken = $orderRes->json('data.guest_access_token');
        $this->assertNotEmpty($guestToken);

        $this->inventory->refresh();
        $this->assertSame(10, $this->inventory->on_hand_quantity);
        $this->assertSame(2, $this->inventory->reserved_quantity);

        // 2. IDOR protection: without token -> 401; wrong token -> 403
        $this->postJson('/api/payments/vnpay/create', ['order_id' => $orderId])
            ->assertStatus(401);

        $this->withHeader('X-Guest-Token', 'invalid-token')
            ->postJson('/api/payments/vnpay/create', ['order_id' => $orderId])
            ->assertStatus(403);

        // 3. Guest initiates VNPay payment with valid X-Guest-Token
        $payRes = $this->withHeader('X-Guest-Token', $guestToken)
            ->postJson('/api/payments/vnpay/create', ['order_id' => $orderId]);
        $payRes->assertOk();
        $paymentUrl = $payRes->json('data.payment_url');
        $this->assertStringContainsString('vnpayment.vn', $paymentUrl);

        $payment = Payment::where('order_id', $orderId)->firstOrFail();

        // 4. Guest visits Return URL (even with 00) when fallback is off -> stays pending, NOT paid!
        $returnParams = $this->signVNPayParams([
            'vnp_TmnCode' => 'TEST_TMN',
            'vnp_Amount' => (string) (50030000 * 100),
            'vnp_TxnRef' => $payment->transaction_code,
            'vnp_ResponseCode' => '00',
            'vnp_TransactionStatus' => '00',
            'vnp_TransactionNo' => 'VNP123456',
            'vnp_OrderInfo' => 'Thanh toan don hang',
            'vnp_PayDate' => '20261203230000',
        ]);

        $this->getJson('/api/payments/vnpay/return?'.http_build_query($returnParams))
            ->assertOk()
            ->assertJsonPath('status', 'pending_confirmation')
            ->assertJsonPath('data.payment_status', 'pending');

        $this->assertSame('pending', Order::find($orderId)->payment_status);

        // 5. VNPay IPN arrives -> order settles to paid & confirmed
        $ipnParams = $this->signVNPayParams([
            'vnp_TmnCode' => 'TEST_TMN',
            'vnp_Amount' => (string) (50030000 * 100),
            'vnp_TxnRef' => $payment->transaction_code,
            'vnp_ResponseCode' => '00',
            'vnp_TransactionStatus' => '00',
            'vnp_TransactionNo' => 'VNP123456',
        ]);

        $this->getJson('/api/payments/vnpay/ipn?'.http_build_query($ipnParams))
            ->assertOk()
            ->assertJson(['RspCode' => '00']);

        $order = Order::find($orderId);
        $this->assertSame('paid', $order->payment_status);
        $this->assertSame('confirmed', $order->status);

        // 6. Duplicate IPN callback -> idempotent, no duplicate confirmation
        $this->getJson('/api/payments/vnpay/ipn?'.http_build_query($ipnParams))
            ->assertOk()
            ->assertJson(['RspCode' => '02']);

        $this->assertSame(2, OrderStatusHistory::where('order_id', $orderId)->count());
    }

    public function test_guest_failed_or_cancelled_payment_allows_retry_and_never_marks_paid(): void
    {
        $orderRes = $this->postJson('/api/orders', $this->createGuestOrderPayload('vnpay', 1));
        $orderRes->assertCreated();
        $orderId = $orderRes->json('data.id');
        $guestToken = $orderRes->json('data.guest_access_token');

        $this->withHeader('X-Guest-Token', $guestToken)
            ->postJson('/api/payments/vnpay/create', ['order_id' => $orderId])
            ->assertOk();

        $payment = Payment::where('order_id', $orderId)->firstOrFail();

        // Guest cancels at VNPay (ResponseCode 24)
        $cancelParams = $this->signVNPayParams([
            'vnp_TmnCode' => 'TEST_TMN',
            'vnp_Amount' => (string) (25030000 * 100),
            'vnp_TxnRef' => $payment->transaction_code,
            'vnp_ResponseCode' => '24',
            'vnp_TransactionStatus' => '02',
            'vnp_TransactionNo' => '0',
        ]);

        $this->getJson('/api/payments/vnpay/return?'.http_build_query($cancelParams))
            ->assertStatus(400)
            ->assertJsonPath('status', 'cancelled')
            ->assertJsonPath('data.payment_status', 'pending');

        // Gateway sends failed IPN
        $this->getJson('/api/payments/vnpay/ipn?'.http_build_query($cancelParams))
            ->assertOk()
            ->assertJson(['RspCode' => '00']);

        $order = Order::find($orderId);
        $this->assertSame('failed', $order->payment_status);
        $this->assertSame('pending', $order->status);

        // Guest can retry payment after failure
        $retryRes = $this->withHeader('X-Guest-Token', $guestToken)
            ->postJson('/api/payments/vnpay/create', ['order_id' => $orderId]);
        $retryRes->assertOk();
        $this->assertNotEmpty($retryRes->json('data.payment_url'));
        $this->assertSame(2, Payment::where('order_id', $orderId)->count());
    }

    public function test_guest_unpaid_expired_order_releases_inventory_once(): void
    {
        $orderRes = $this->postJson('/api/orders', $this->createGuestOrderPayload('vnpay', 3));
        $orderRes->assertCreated();
        $orderId = $orderRes->json('data.id');

        $this->inventory->refresh();
        $this->assertSame(3, $this->inventory->reserved_quantity);

        Order::whereKey($orderId)->update([
            'reservation_expires_at' => now()->subMinutes(5),
        ]);

        $this->artisan('orders:expire-reservations')->assertExitCode(0);

        $order = Order::find($orderId);
        $this->assertSame('cancelled', $order->status);
        $this->assertSame('failed', $order->payment_status);

        $this->inventory->refresh();
        $this->assertSame(0, $this->inventory->reserved_quantity);
        $this->assertSame(10, $this->inventory->on_hand_quantity);

        // Running expiration again does not double-release
        $this->artisan('orders:expire-reservations')->assertExitCode(0);
        $this->inventory->refresh();
        $this->assertSame(0, $this->inventory->reserved_quantity);
    }

    public function test_guest_bank_transfer_and_cod_and_momo_work_with_guest_token(): void
    {
        // 1. Bank Transfer
        $bankOrderRes = $this->postJson('/api/orders', $this->createGuestOrderPayload('bank_transfer', 1));
        $bankOrderRes->assertCreated();
        $bankOrderId = $bankOrderRes->json('data.id');
        $bankToken = $bankOrderRes->json('data.guest_access_token');

        $this->withHeader('X-Guest-Token', $bankToken)
            ->postJson('/api/payments/bank-transfer/create', ['order_id' => $bankOrderId])
            ->assertOk()
            ->assertJsonPath('data.payment_status', 'pending');

        $this->withHeader('X-Guest-Token', $bankToken)
            ->postJson('/api/payments/bank-transfer/confirm-paid', ['order_id' => $bankOrderId])
            ->assertOk()
            ->assertJsonPath('data.is_waiting_confirmation', true);

        $this->assertSame('pending', Order::find($bankOrderId)->payment_status);

        // 2. COD
        $codOrderRes = $this->postJson('/api/orders', $this->createGuestOrderPayload('cod', 1));
        $codOrderRes->assertCreated()
            ->assertJsonPath('data.payment_method', 'cod')
            ->assertJsonPath('data.payment_status', 'pending')
            ->assertJsonPath('data.status', 'pending');

        // 3. MoMo
        Http::fake([
            'https://test-payment.momo.vn/*' => Http::response([
                'resultCode' => 0,
                'payUrl' => 'https://test-payment.momo.vn/v2/gateway/pay?t=guest123',
                'qrCodeUrl' => 'momo://qr/guest123',
            ], 200),
        ]);

        $momoOrderRes = $this->postJson('/api/orders', $this->createGuestOrderPayload('momo', 1));
        $momoOrderRes->assertCreated();
        $momoOrderId = $momoOrderRes->json('data.id');
        $momoToken = $momoOrderRes->json('data.guest_access_token');

        $this->withHeader('X-Guest-Token', $momoToken)
            ->postJson('/api/payments/momo/create', ['order_id' => $momoOrderId])
            ->assertOk()
            ->assertJsonPath('data.payment_url', 'https://test-payment.momo.vn/v2/gateway/pay?t=guest123');
    }

    public function test_guest_token_cannot_access_customer_order_and_lookup_returns_token_only_for_guest(): void
    {
        $customer = User::factory()->create(['is_active' => true]);
        $customerOrder = Order::create([
            'user_id' => $customer->id,
            'order_code' => 'MX-CUST-123',
            'shipping_method_id' => $this->shippingMethod->id,
            'shipping_method_code' => $this->shippingMethod->code,
            'shipping_method_name' => $this->shippingMethod->name,
            'subtotal' => 25000000,
            'discount_amount' => 0,
            'shipping_fee' => 30000,
            'total_amount' => 25030000,
            'currency_code' => 'VND',
            'shipping_name' => $customer->name,
            'shipping_phone' => '0988888888',
            'shipping_province_code' => '01',
            'shipping_province_name' => 'Ha Noi',
            'shipping_ward_code' => '001',
            'shipping_ward_name' => 'Test',
            'shipping_address_line' => '123 Test',
            'payment_method' => 'vnpay',
            'payment_status' => 'pending',
            'status' => 'pending',
        ]);

        // Lookup for customer order must NOT expose guest_access_token
        $this->postJson('/api/orders/lookup', [
            'order_code' => 'MX-CUST-123',
            'phone' => '0988888888',
        ])->assertOk()
            ->assertJsonMissingPath('data.guest_access_token');

        // Guest cannot access customer order
        $this->getJson("/api/orders/{$customerOrder->id}")
            ->assertStatus(401);

        // Guest order lookup DOES return guest_access_token
        $guestRes = $this->postJson('/api/orders', $this->createGuestOrderPayload('vnpay', 1));
        $guestCode = $guestRes->json('data.order_code');
        $guestId = $guestRes->json('data.id');

        $lookupRes = $this->postJson('/api/orders/lookup', [
            'order_code' => $guestCode,
            'phone' => '0912345678',
        ])->assertOk();

        $lookupToken = $lookupRes->json('data.guest_access_token');
        $this->assertNotEmpty($lookupToken);

        $this->withHeader('X-Guest-Token', $lookupToken)
            ->getJson("/api/orders/{$guestId}")
            ->assertOk()
            ->assertJsonPath('data.order_code', $guestCode);
    }
}
