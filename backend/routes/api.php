<?php

use App\Http\Controllers\Addresses\AddressController;
use App\Http\Controllers\Admin\AdminBannerController;
use App\Http\Controllers\Admin\AdminCouponController;
use App\Http\Controllers\Admin\AdminDashboardController;
use App\Http\Controllers\Admin\AdminFlashSaleController;
use App\Http\Controllers\Admin\AdminHomepageController;
use App\Http\Controllers\Admin\AdminOmnisearchController;
use App\Http\Controllers\Admin\AdminOrderAutomationController;
use App\Http\Controllers\Admin\AdminOrderBulkController;
use App\Http\Controllers\Admin\AdminOrderController;
use App\Http\Controllers\Admin\AdminPaymentRefundController;
use App\Http\Controllers\Admin\AdminReturnController;
use App\Http\Controllers\Admin\AdminReviewController;
use App\Http\Controllers\Admin\AdminTrashController;
use App\Http\Controllers\Admin\PermissionController;
use App\Http\Controllers\Admin\RoleController;
use App\Http\Controllers\Admin\UserController;
use App\Http\Controllers\Admin\UserRoleController;
use App\Http\Controllers\Admin\UserStatusController;
use App\Http\Controllers\Api\BannerController;
use App\Http\Controllers\Api\CartController;
use App\Http\Controllers\Api\CouponController;
use App\Http\Controllers\Api\GeoController;
use App\Http\Controllers\Api\HomepageController;
use App\Http\Controllers\Api\OrderController;
use App\Http\Controllers\Api\PaymentController;
use App\Http\Controllers\Api\ProductCompatibilityController;
use App\Http\Controllers\Api\ProductImageController;
use App\Http\Controllers\Api\ReturnController;
use App\Http\Controllers\Api\ReviewController;
use App\Http\Controllers\Api\VoucherWalletController;
use App\Http\Controllers\Auth\CurrentUserController;
use App\Http\Controllers\Auth\LoginController;
use App\Http\Controllers\Auth\LogoutController;
use App\Http\Controllers\Auth\PasswordResetController;
use App\Http\Controllers\Auth\RegisterController;
use App\Http\Controllers\Auth\TokenRefreshController;
use App\Http\Controllers\Catalog\AttributeController;
use App\Http\Controllers\Catalog\AttributeValueController;
use App\Http\Controllers\Catalog\BrandController;
use App\Http\Controllers\Catalog\CategoryAttributeController;
use App\Http\Controllers\Catalog\CategoryController;
use App\Http\Controllers\Catalog\InventoryController;
use App\Http\Controllers\ProductController;
use App\Http\Controllers\ProductVariantController;
use App\Http\Controllers\Profile\ProfileController;
use App\Models\ShippingMethod;
use Illuminate\Support\Facades\Route;

Route::get('/health', function () {
    return response()->json([
        'status' => 'ok',
        'service' => (string) config('app.name', 'MobieX API'),
    ]);
})->name('api.health');

/*
|--------------------------------------------------------------------------
| Authentication
|--------------------------------------------------------------------------
*/

Route::post(
    '/auth/register',
    RegisterController::class
)->middleware('throttle:auth-register')
    ->name('api.auth.register');

Route::post(
    '/auth/login',
    LoginController::class
)->middleware('throttle:auth-login')
    ->name('api.auth.login');

/*
 * Logout intentionally does not use the "active" middleware.
 * Inactive users must still be able to revoke their own token.
 */
Route::middleware('auth:sanctum')->post(
    '/auth/logout',
    LogoutController::class
)->name('api.auth.logout');

Route::middleware('auth:sanctum')->post(
    '/auth/refresh',
    TokenRefreshController::class
)->name('api.auth.refresh');

Route::middleware([
    'auth:sanctum',
    'active',
])->get(
    '/me',
    CurrentUserController::class
)->name('api.me');

/*
|--------------------------------------------------------------------------
| Public Catalog Read Endpoints
|--------------------------------------------------------------------------
*/

Route::get(
    '/homepage',
    [HomepageController::class, 'index'],
)->name('api.homepage.index');

Route::get(
    '/banners',
    [BannerController::class, 'index'],
)->name('api.banners.index');
Route::post('/banners/{id}/impression', [BannerController::class, 'recordImpression'])
    ->whereNumber('id')
    ->name('api.banners.impression');
Route::post('/banners/{id}/click', [BannerController::class, 'recordClick'])
    ->whereNumber('id')
    ->name('api.banners.click');

Route::get(
    '/categories',
    [CategoryController::class, 'index'],
)->name('api.categories.index');

Route::get(
    '/categories/{id}',
    [CategoryController::class, 'show'],
)
    ->whereNumber('id')
    ->name('api.categories.show');

Route::get(
    '/products',
    [ProductController::class, 'index'],
)->name('api.products.index');

Route::get(
    '/products/compare',
    [ProductController::class, 'compare'],
)->name('api.products.compare');

Route::get(
    '/compatible-phones',
    [ProductController::class, 'compatiblePhones'],
)->name('api.compatible-phones.index');
Route::get(
    '/products/{id}/compatible-phones',
    [ProductCompatibilityController::class, 'index'],
)->name('api.products.compatible-phones.index');
Route::get(
    '/products/{id}',
    [ProductController::class, 'show'],
)->name('api.products.show');

Route::get(
    '/products/{id}/reviews',
    [ReviewController::class, 'index'],
)->name('api.products.reviews.index');

Route::get(
    '/product-variants',
    [ProductVariantController::class, 'index'],
)->middleware(['auth:sanctum', 'active', 'permission:products.manage'])
    ->name('api.product-variants.index');

Route::get(
    '/product-variants/{id}',
    [ProductVariantController::class, 'show'],
)->whereNumber('id')
    ->middleware(['auth:sanctum', 'active', 'permission:products.manage'])
    ->name('api.product-variants.show');

Route::get(
    '/product-images',
    [ProductImageController::class, 'index'],
)->name('api.product-images.index');

Route::get(
    '/admin/product-images',
    [ProductImageController::class, 'adminIndex'],
)->middleware(['auth:sanctum', 'active', 'permission:products.manage'])
    ->name('api.admin.product-images.index');
/*
 * Public Category Attribute assignments.
 *
 * Returns active attributes directly assigned to the category.
 * No parent-to-child inheritance is performed.
 */
Route::get(
    '/categories/{categoryId}/attributes',
    [CategoryAttributeController::class, 'index'],
)
    ->whereNumber('categoryId')
    ->name('api.categories.attributes.index');

Route::get(
    '/brands',
    [BrandController::class, 'index'],
)->name('api.brands.index');

Route::get(
    '/brands/{id}',
    [BrandController::class, 'show'],
)
    ->whereNumber('id')
    ->name('api.brands.show');

Route::get(
    '/attributes',
    [AttributeController::class, 'index'],
)->name('api.attributes.index');

Route::get(
    '/attributes/{id}',
    [AttributeController::class, 'show'],
)
    ->whereNumber('id')
    ->name('api.attributes.show');

/*
|--------------------------------------------------------------------------
| Public Attribute Value Read Endpoint
|--------------------------------------------------------------------------
*/

Route::get(
    '/attributes/{attribute}/values',
    [AttributeValueController::class, 'index'],
)
    ->whereNumber('attribute')
    ->name('api.attributes.values.index');

/*
|--------------------------------------------------------------------------
| Attribute Management Endpoints
|--------------------------------------------------------------------------
*/

Route::middleware([
    'auth:sanctum',
    'active',
    'permission:attributes.manage',
])->group(function (): void {
    Route::post(
        '/attributes',
        [AttributeController::class, 'store'],
    )->name('api.attributes.store');

    Route::patch(
        '/attributes/{id}',
        [AttributeController::class, 'update'],
    )
        ->whereNumber('id')
        ->name('api.attributes.update');

    Route::delete(
        '/attributes/{id}',
        [AttributeController::class, 'destroy'],
    )
        ->whereNumber('id')
        ->name('api.attributes.destroy');

    Route::post(
        '/attributes/{attribute}/values',
        [AttributeValueController::class, 'store'],
    )
        ->whereNumber('attribute')
        ->name('api.attributes.values.store');

    Route::patch(
        '/attributes/{attribute}/values/{value}',
        [AttributeValueController::class, 'update'],
    )
        ->whereNumber('attribute')
        ->whereNumber('value')
        ->name('api.attributes.values.update');

    Route::delete(
        '/attributes/{attribute}/values/{value}',
        [AttributeValueController::class, 'destroy'],
    )
        ->whereNumber('attribute')
        ->whereNumber('value')
        ->name('api.attributes.values.destroy');

    Route::put(
        '/categories/{categoryId}/attributes',
        [CategoryAttributeController::class, 'sync'],
    )
        ->whereNumber('categoryId')
        ->name('api.categories.attributes.sync');
});

/*
|--------------------------------------------------------------------------
| Public Guest Order Lookup
|--------------------------------------------------------------------------
*/
Route::post(
    '/orders/lookup',
    [OrderController::class, 'lookup'],
)->middleware('throttle:order-lookup')->name('api.orders.lookup');

Route::post(
    '/orders',
    [OrderController::class, 'store'],
)->name('api.orders.store');

/*
|--------------------------------------------------------------------------
| Public Shipping Methods
|--------------------------------------------------------------------------
*/
Route::get('/shipping-methods', function () {
    $methods = ShippingMethod::where('is_active', true)
        ->orderBy('fee')
        ->get(['id', 'name', 'code', 'fee', 'estimated_days', 'description']);

    return response()->json([
        'status' => true,
        'data' => $methods,
    ]);
})->name('api.shipping-methods.index');

/*
|--------------------------------------------------------------------------
| Category Write Endpoints
|--------------------------------------------------------------------------
*/

Route::middleware([
    'auth:sanctum',
    'active',
    'permission:categories.manage',
])->group(function (): void {
    Route::get(
        '/admin/categories',
        [CategoryController::class, 'adminIndex'],
    )->name('api.admin.categories.index');

    Route::post(
        '/categories',
        [CategoryController::class, 'store'],
    )->name('api.categories.store');

    Route::patch(
        '/categories/{id}',
        [CategoryController::class, 'update'],
    )
        ->whereNumber('id')
        ->name('api.categories.update');

    Route::delete(
        '/categories/{id}',
        [CategoryController::class, 'destroy'],
    )
        ->whereNumber('id')
        ->name('api.categories.destroy');
});

/*
|--------------------------------------------------------------------------
| Brand Management Endpoints
|--------------------------------------------------------------------------
|
| All brand write endpoints require:
| - Sanctum authentication.
| - An active user account.
| - brands.manage permission.
|
*/

Route::middleware([
    'auth:sanctum',
    'active',
    'permission:brands.manage',
])->group(function (): void {
    Route::get(
        '/admin/brands',
        [BrandController::class, 'adminIndex'],
    )->name('api.admin.brands.index');

    Route::post(
        '/admin/brands/{id}/deactivate',
        [BrandController::class, 'deactivate'],
    )
        ->whereNumber('id')
        ->name('api.admin.brands.deactivate');

    Route::post(
        '/admin/brands/{id}/restore',
        [BrandController::class, 'restore'],
    )
        ->whereNumber('id')
        ->name('api.admin.brands.restore');

    Route::post(
        '/brands',
        [BrandController::class, 'store'],
    )->name('api.brands.store');

    Route::patch(
        '/brands/{id}',
        [BrandController::class, 'update'],
    )
        ->whereNumber('id')
        ->name('api.brands.update');

    Route::delete(
        '/brands/{id}',
        [BrandController::class, 'destroy'],
    )
        ->whereNumber('id')
        ->name('api.brands.destroy');
});
/*
|--------------------------------------------------------------------------
| Product, Variant and Image Management
|--------------------------------------------------------------------------
*/

Route::middleware([
    'auth:sanctum',
    'active',
])->group(function (): void {
    // Products
    // Quản lý điện thoại tương thích với phụ kiện
    Route::post(
        '/products/{id}/compatible-phones',
        [ProductCompatibilityController::class, 'store'],
    )->middleware('permission:products.manage')->whereNumber('id')
        ->name('api.products.compatible-phones.store');

    Route::patch(
        '/products/{id}/compatible-phones/{phoneId}',
        [ProductCompatibilityController::class, 'update'],
    )->middleware('permission:products.manage')->whereNumber('id')
        ->whereNumber('phoneId')
        ->name('api.products.compatible-phones.update');

    Route::delete(
        '/products/{id}/compatible-phones/{phoneId}',
        [ProductCompatibilityController::class, 'destroy'],
    )->middleware('permission:products.manage')->whereNumber('id')
        ->whereNumber('phoneId')
        ->name('api.products.compatible-phones.destroy');
    Route::post(
        '/products',
        [ProductController::class, 'store'],
    )->middleware('permission:products.manage')->name('api.products.store');

    Route::match(
        ['put', 'patch'],
        '/products/{id}',
        [ProductController::class, 'update'],
    )->middleware('permission:products.manage')->whereNumber('id')
        ->name('api.products.update');

    Route::delete(
        '/products/{id}',
        [ProductController::class, 'destroy'],
    )->middleware(['permission:products.manage', 'permission:products.publish'])->whereNumber('id')
        ->name('api.products.destroy');

    // Admin product aliases
    Route::post(
        '/admin/products/bulk-status',
        [ProductController::class, 'bulkStatus'],
    )->middleware(['permission:products.manage', 'permission:products.publish'])->name('api.admin.products.bulk-status');

    Route::post(
        '/admin/products/bulk-delete',
        [ProductController::class, 'bulkDelete'],
    )->middleware(['permission:products.manage', 'permission:products.publish'])->name('api.admin.products.bulk-delete');

    Route::post(
        '/admin/products',
        [ProductController::class, 'store'],
    )->middleware('permission:products.manage')->name('api.admin.products.store');

    Route::get(
        '/admin/products/{id}',
        [ProductController::class, 'adminShow'],
    )->middleware('permission:products.manage')->whereNumber('id')
        ->name('api.admin.products.show');

    Route::match(
        ['put', 'patch'],
        '/admin/products/{id}',
        [ProductController::class, 'update'],
    )->middleware('permission:products.manage')->whereNumber('id')
        ->name('api.admin.products.update');

    Route::delete(
        '/admin/products/{id}',
        [ProductController::class, 'destroy'],
    )->middleware(['permission:products.manage', 'permission:products.publish'])->whereNumber('id')
        ->name('api.admin.products.destroy');

    Route::post(
        '/admin/products/{id}/restore',
        [ProductController::class, 'restore'],
    )->middleware(['permission:products.manage', 'permission:products.publish'])->whereNumber('id')
        ->name('api.admin.products.restore');

    Route::get(
        '/admin/products/{id}/status-history',
        [ProductController::class, 'statusHistory'],
    )->middleware('permission:products.manage')->whereNumber('id')
        ->name('api.admin.products.status-history');

    // Product variants
    Route::post(
        '/product-variants',
        [ProductVariantController::class, 'store'],
    )->middleware('permission:products.manage')->name('api.product-variants.store');

    Route::patch(
        '/product-variants/{id}',
        [ProductVariantController::class, 'update'],
    )->middleware('permission:products.manage')->whereNumber('id')
        ->name('api.product-variants.update');

    Route::delete(
        '/product-variants/{id}',
        [ProductVariantController::class, 'destroy'],
    )->middleware('permission:products.manage')->whereNumber('id')
        ->name('api.product-variants.destroy');

    // PRD-VARIANT-PREVIEW
    Route::post(
        '/admin/products/{id}/variants/preview',
        [ProductVariantController::class, 'preview'],
    )->middleware('permission:products.manage')->whereNumber('id')
        ->name('api.admin.products.variants.preview');
    Route::post(
        '/products/{id}/variants/preview',
        [ProductVariantController::class, 'preview'],
    )->middleware('permission:products.manage')->whereNumber('id');

    // PRD-VARIANT-SYNC
    Route::put(
        '/admin/products/{id}/variants',
        [ProductVariantController::class, 'sync'],
    )->middleware('permission:products.manage')->whereNumber('id')
        ->name('api.admin.products.variants.sync');
    Route::put(
        '/products/{id}/variants',
        [ProductVariantController::class, 'sync'],
    )->middleware('permission:products.manage')->whereNumber('id');

    // PRD-VARIANT-OFF
    Route::patch(
        '/admin/variants/{id}/deactivate',
        [ProductVariantController::class, 'deactivate'],
    )->middleware('permission:products.manage')->whereNumber('id')
        ->name('api.admin.variants.deactivate');
    Route::patch(
        '/variants/{id}/deactivate',
        [ProductVariantController::class, 'deactivate'],
    )->middleware('permission:products.manage')->whereNumber('id');

    // Product images
    Route::post(
        '/product-images',
        [ProductImageController::class, 'store'],
    )->middleware('permission:products.manage')->name('api.product-images.store');

    Route::match(
        ['post', 'patch', 'put'],
        '/product-images/reorder',
        [ProductImageController::class, 'reorder'],
    )->middleware('permission:products.manage')->name('api.product-images.reorder');

    Route::match(
        ['post', 'patch', 'put'],
        '/product-images/{id}/primary',
        [ProductImageController::class, 'setPrimary'],
    )->middleware('permission:products.manage')->whereNumber('id')->name('api.product-images.primary');

    Route::match(
        ['put', 'patch'],
        '/product-images/{id}',
        [ProductImageController::class, 'update'],
    )->middleware('permission:products.manage')->whereNumber('id')
        ->name('api.product-images.update');

    Route::delete(
        '/product-images/{id}',
        [ProductImageController::class, 'destroy'],
    )->middleware('permission:products.manage')->whereNumber('id')
        ->name('api.product-images.destroy');

    // Admin product image aliases
    Route::post(
        '/admin/product-images',
        [ProductImageController::class, 'store'],
    )->middleware('permission:products.manage')->name('api.admin.product-images.store');

    Route::match(
        ['post', 'patch', 'put'],
        '/admin/product-images/reorder',
        [ProductImageController::class, 'reorder'],
    )->middleware('permission:products.manage')->name('api.admin.product-images.reorder');

    Route::match(
        ['post', 'patch', 'put'],
        '/admin/product-images/{id}/primary',
        [ProductImageController::class, 'setPrimary'],
    )->middleware('permission:products.manage')->whereNumber('id')->name('api.admin.product-images.primary');

    Route::match(
        ['put', 'patch'],
        '/admin/product-images/{id}',
        [ProductImageController::class, 'update'],
    )->middleware('permission:products.manage')->whereNumber('id')->name('api.admin.product-images.update');

    Route::delete(
        '/admin/product-images/{id}',
        [ProductImageController::class, 'destroy'],
    )->middleware('permission:products.manage')->whereNumber('id')->name('api.admin.product-images.destroy');

});

/*
|--------------------------------------------------------------------------
| Profile and Address Book
|--------------------------------------------------------------------------
*/

Route::middleware([
    'auth:sanctum',
    'active',
])->group(function (): void {
    // Profile

    Route::get(
        '/profile',
        [ProfileController::class, 'show'],
    )->name('api.profile.show');

    Route::patch(
        '/profile',
        [ProfileController::class, 'update'],
    )->name('api.profile.update');

    Route::patch(
        '/profile/password',
        [ProfileController::class, 'changePassword'],
    )->name('api.profile.password.update');

    // Address book

    Route::get(
        '/addresses',
        [AddressController::class, 'index'],
    )->name('api.addresses.index');

    Route::post(
        '/addresses',
        [AddressController::class, 'store'],
    )->name('api.addresses.store');

    Route::patch(
        '/addresses/{id}/default',
        [AddressController::class, 'setDefault'],
    )
        ->whereNumber('id')
        ->name('api.addresses.default');

    Route::match(
        ['put', 'patch'],
        '/addresses/{id}',
        [AddressController::class, 'update'],
    )
        ->whereNumber('id')
        ->name('api.addresses.update');

    Route::delete(
        '/addresses/{id}',
        [AddressController::class, 'destroy'],
    )
        ->whereNumber('id')
        ->name('api.addresses.destroy');

    // Geo & Map search (YC-02, D-25: 30/min)
    Route::get(
        '/geo/search',
        [GeoController::class, 'search'],
    )->middleware('throttle:30,1')->name('api.geo.search');

    Route::get(
        '/geo/reverse',
        [GeoController::class, 'reverse'],
    )->middleware('throttle:30,1')->name('api.geo.reverse');
    // Cart
    Route::get(
        '/cart',
        [CartController::class, 'index'],
    )->name('api.cart.index');

    Route::post(
        '/cart/items',
        [CartController::class, 'store'],
    )->name('api.cart.items.store');

    Route::match(
        ['put', 'patch'],
        '/cart/items/{id}',
        [CartController::class, 'update'],
    )->whereNumber('id')
        ->name('api.cart.items.update');

    Route::delete(
        '/cart/items/{id}',
        [CartController::class, 'destroy'],
    )->whereNumber('id')
        ->name('api.cart.items.destroy');

    Route::delete(
        '/cart/clear',
        [CartController::class, 'clear'],
    )->name('api.cart.clear');

    Route::post(
        '/cart/apply-coupon',
        [CouponController::class, 'applyCoupon'],
    )->name('api.cart.apply-coupon');

    // Orders
    Route::get(
        '/orders',
        [OrderController::class, 'index'],
    )->name('api.orders.index');

    Route::get(
        '/orders/{id}',
        [OrderController::class, 'show'],
    )->whereNumber('id')
        ->name('api.orders.show');

    Route::match(['patch', 'post'], '/orders/{id}/cancel', [OrderController::class, 'cancel'])
        ->whereNumber('id')
        ->name('api.orders.cancel');

    Route::patch('/orders/{id}/confirm-received', [OrderController::class, 'confirmReceived'])
        ->whereNumber('id')
        ->name('api.orders.confirm-received');

    Route::post('/orders/{id}/reorder', [OrderController::class, 'reorder'])
        ->whereNumber('id')
        ->name('api.orders.reorder');

    // Product review submission & update
    Route::post('/products/{id}/reviews', [ReviewController::class, 'store'])
        ->whereNumber('id')
        ->name('api.products.reviews.store');
    Route::patch('/reviews/{id}', [ReviewController::class, 'update'])
        ->whereNumber('id')
        ->name('api.reviews.update');

    // Customer Return & Refund Requests
    Route::get('/returns', [ReturnController::class, 'index'])->name('api.returns.index');
    Route::get('/returns/{id}', [ReturnController::class, 'show'])->whereNumber('id')->name('api.returns.show');
    Route::post('/returns', [ReturnController::class, 'store'])->name('api.returns.store');
    Route::patch('/returns/{id}/shipping', [ReturnController::class, 'shippingBack'])->whereNumber('id')->name('api.returns.shipping');
    Route::post('/returns/{id}/supplement', [ReturnController::class, 'supplement'])->whereNumber('id')->name('api.returns.supplement');
    Route::patch('/returns/{id}/cancel', [ReturnController::class, 'cancel'])->whereNumber('id')->name('api.returns.cancel');

    // Online Payments
    Route::post('/payments/vnpay/create', [PaymentController::class, 'createVNPayPayment'])
        ->name('api.payments.vnpay.create');

    Route::post('/payments/zalopay/create', [PaymentController::class, 'createZaloPayPayment'])
        ->name('api.payments.zalopay.create');

    Route::post('/payments/momo/create', [PaymentController::class, 'createMoMoPayment'])
        ->name('api.payments.momo.create');

    Route::post('/payments/bank-transfer/create', [PaymentController::class, 'createBankTransferPayment'])
        ->name('api.payments.bank.create');

    Route::post('/payments/bank-transfer/confirm-paid', [PaymentController::class, 'confirmBankTransferPaid'])
        ->name('api.payments.bank.confirm-paid');

    Route::post('/payments/orders/{orderId}/verify-status', [PaymentController::class, 'verifyOrderPaymentStatus'])
        ->whereNumber('orderId')
        ->middleware('throttle:60,1')
        ->name('api.payments.orders.verify-status');

});

/*
|--------------------------------------------------------------------------
| Payment Callbacks & Webhooks & Public Config
|--------------------------------------------------------------------------
*/

Route::get('/payments/config', [PaymentController::class, 'getPaymentConfig'])
    ->name('api.payments.config');

Route::get('/payments/vnpay/return', [PaymentController::class, 'vnpayReturn'])
    ->name('api.payments.vnpay.return');

Route::get('/payments/vnpay/ipn', [PaymentController::class, 'vnpayIpn'])
    ->name('api.payments.vnpay.ipn');

Route::get('/payments/zalopay/return', [PaymentController::class, 'zalopayReturn'])
    ->name('api.payments.zalopay.return');

Route::post('/payments/zalopay/callback', [PaymentController::class, 'zalopayCallback'])
    ->name('api.payments.zalopay.callback');

Route::get('/payments/momo/return', [PaymentController::class, 'momoReturn'])
    ->name('api.payments.momo.return');

Route::post('/payments/momo/callback', [PaymentController::class, 'momoCallback'])
    ->name('api.payments.momo.callback');

/*
|--------------------------------------------------------------------------
| Password Reset
|--------------------------------------------------------------------------
*/

Route::post(
    '/auth/forgot-password',
    [PasswordResetController::class, 'sendResetLink']
)->middleware('throttle:auth-forgot-password')
    ->name('api.auth.password.email');

Route::post(
    '/auth/reset-password',
    [PasswordResetController::class, 'reset']
)->middleware('throttle:auth-reset-password')
    ->name('api.auth.password.reset');

/*
|--------------------------------------------------------------------------
| Admin User and RBAC Read-Only Endpoints
|--------------------------------------------------------------------------
*/

Route::prefix('admin')
    ->name('api.admin.')
    ->middleware([
        'auth:sanctum',
        'active',
        'permission:users.view',
    ])
    ->group(function (): void {
        Route::get(
            '/roles',
            [RoleController::class, 'index'],
        )->name('roles.index');

        Route::get(
            '/permissions',
            [PermissionController::class, 'index'],
        )->name('permissions.index');

        Route::get(
            '/users',
            [UserController::class, 'index'],
        )->name('users.index');

        Route::get(
            '/users/{user}',
            [UserController::class, 'show'],
        )
            ->whereNumber('user')
            ->name('users.show');

        Route::get(
            '/users/{user}/lock-history',
            [UserStatusController::class, 'lockHistory'],
        )
            ->whereNumber('user')
            ->name('users.lock-history');
    });

/*
|--------------------------------------------------------------------------
| Admin User Management Endpoints
|--------------------------------------------------------------------------
*/

Route::prefix('admin')
    ->name('api.admin.')
    ->middleware([
        'auth:sanctum',
        'active',
        'permission:users.manage',
    ])
    ->group(function (): void {
        Route::post(
            '/users/{user}/roles',
            [UserRoleController::class, 'store'],
        )
            ->whereNumber('user')
            ->name('users.roles.store');

        Route::delete(
            '/users/{user}/roles/{roleSlug}',
            [UserRoleController::class, 'destroy'],
        )
            ->whereNumber('user')
            ->name('users.roles.destroy');

        Route::patch(
            '/users/{user}/status',
            [UserStatusController::class, 'update'],
        )
            ->whereNumber('user')
            ->name('users.status.update');

        Route::post(
            '/users/{user}/lock',
            [UserStatusController::class, 'lock'],
        )
            ->whereNumber('user')
            ->name('users.lock');

        Route::post(
            '/users/{user}/unlock',
            [UserStatusController::class, 'unlock'],
        )
            ->whereNumber('user')
            ->name('users.unlock');

        Route::post(
            '/users',
            [UserController::class, 'store'],
        )->name('users.store');

        Route::patch(
            '/users/{user}',
            [UserController::class, 'update'],
        )
            ->whereNumber('user')
            ->name('users.update');

        Route::patch(
            '/users/{user}/password',
            [UserController::class, 'resetPassword'],
        )
            ->whereNumber('user')
            ->name('users.password.reset');

        Route::put(
            '/roles/{role}/permissions',
            [RoleController::class, 'syncPermissions'],
        )
            ->middleware('permission:roles.manage')
            ->name('roles.permissions.sync');
    });

/*
|--------------------------------------------------------------------------
| Admin Orders Management Endpoints
|--------------------------------------------------------------------------
*/

Route::prefix('admin')
    ->name('api.admin.')
    ->middleware([
        'auth:sanctum',
        'active',
    ])
    ->group(function (): void {
        Route::middleware('permission:products.manage')->group(function (): void {
            Route::match(['put', 'patch'], '/attribute-values/{id}', [AttributeValueController::class, 'updateDirect'])
                ->whereNumber('id')
                ->name('attribute-values.update');

            Route::delete('/attribute-values/{id}', [AttributeValueController::class, 'destroyDirect'])
                ->whereNumber('id')
                ->name('attribute-values.destroy');
        });

        Route::middleware('permission:orders.view')->group(function (): void {
            Route::get(
                '/orders',
                [AdminOrderController::class, 'index'],
            )->name('orders.index');

            Route::match(['get', 'post'], '/orders/batch-print', [AdminOrderController::class, 'batchPrint'])
                ->name('orders.batch-print');
            Route::match(['get', 'post'], '/orders/print', [AdminOrderController::class, 'batchPrint'])
                ->name('orders.print-multiple');

            // Smart Order Operations — Bulk Read/Export & Automation Monitoring (View)
            Route::post('/orders/bulk/export', [AdminOrderBulkController::class, 'export'])
                ->name('orders.bulk.export');
            Route::get('/orders/bulk/batches', [AdminOrderBulkController::class, 'batches'])
                ->name('orders.bulk.batches.index');
            Route::get('/orders/bulk/batches/{id}', [AdminOrderBulkController::class, 'showBatch'])
                ->whereNumber('id')
                ->name('orders.bulk.batches.show');

            Route::get('/orders/automation/dashboard', [AdminOrderAutomationController::class, 'dashboard'])
                ->name('orders.automation.dashboard');
            Route::get('/orders/automation/rules', [AdminOrderAutomationController::class, 'rules'])
                ->name('orders.automation.rules.index');
            Route::get('/orders/automation/executions', [AdminOrderAutomationController::class, 'executions'])
                ->name('orders.automation.executions.index');
            Route::get('/orders/audit-logs', [AdminOrderAutomationController::class, 'audits'])
                ->name('orders.audits.index');

            Route::get(
                '/orders/{id}',
                [AdminOrderController::class, 'show'],
            )
                ->whereNumber('id')
                ->name('orders.show');

            Route::get(
                '/orders/{id}/email-logs',
                [AdminOrderController::class, 'emailLogs'],
            )
                ->whereNumber('id')
                ->name('orders.email-logs');

            Route::get(
                '/orders/{id}/print',
                [AdminOrderController::class, 'printOrder'],
            )->whereNumber('id')->name('orders.print');

            Route::get(
                '/orders/{id}/assignment-history',
                [AdminOrderController::class, 'assignmentHistory'],
            )->whereNumber('id')->name('orders.assignment-history');

            Route::get(
                '/orders/{id}/status-history',
                [AdminOrderController::class, 'statusHistory'],
            )->whereNumber('id')->name('orders.status-history');

            Route::get(
                '/orders/{id}/history',
                [AdminOrderController::class, 'statusHistory'],
            )->whereNumber('id')->name('orders.history');

            // Admin Return Management (View)
            Route::get('/returns', [AdminReturnController::class, 'index'])->name('admin.returns.index');
            Route::get('/returns/{id}', [AdminReturnController::class, 'show'])->whereNumber('id')->name('admin.returns.show');
        });

        Route::middleware('permission:orders.manage')->group(function (): void {
            // Smart Order Operations — Bulk Processing & Automation Mutations
            Route::post('/orders/bulk/preview', [AdminOrderBulkController::class, 'preview'])
                ->name('orders.bulk.preview');
            Route::post('/orders/bulk/execute', [AdminOrderBulkController::class, 'execute'])
                ->name('orders.bulk.execute');
            Route::post('/orders/bulk/batches/{id}/retry', [AdminOrderBulkController::class, 'retryBatch'])
                ->whereNumber('id')
                ->name('orders.bulk.batches.retry');

            Route::patch('/orders/automation/rules/{id}', [AdminOrderAutomationController::class, 'updateRule'])
                ->whereNumber('id')
                ->name('orders.automation.rules.update');
            Route::post('/orders/automation/rules/{id}/toggle', [AdminOrderAutomationController::class, 'toggleRule'])
                ->whereNumber('id')
                ->name('orders.automation.rules.toggle');
            Route::post('/orders/automation/rules/{id}/dry-run', [AdminOrderAutomationController::class, 'dryRun'])
                ->whereNumber('id')
                ->name('orders.automation.rules.dry-run');
            Route::post('/orders/automation/scan-stale', [AdminOrderAutomationController::class, 'scanStale'])
                ->name('orders.automation.scan-stale');

            Route::patch(
                '/orders/{id}/status',
                [AdminOrderController::class, 'updateStatus'],
            )
                ->whereNumber('id')
                ->withoutMiddleware('permission:orders.manage')
                ->middleware('permission:orders.manage|orders.update-status')
                ->name('orders.status.update');

            Route::match(['patch', 'post'], '/orders/{id}/cancel', [AdminOrderController::class, 'cancel'])
                ->whereNumber('id')
                ->name('orders.cancel');

            Route::post(
                '/orders/{id}/assign',
                [AdminOrderController::class, 'assignShipper'],
            )
                ->whereNumber('id')
                ->name('orders.assign');

            Route::patch(
                '/orders/{id}/recipient',
                [AdminOrderController::class, 'updateRecipient'],
            )
                ->whereNumber('id')
                ->name('orders.recipient.update');

            Route::post(
                '/orders/{id}/resend-confirmation-email',
                [AdminOrderController::class, 'resendConfirmationEmail'],
            )
                ->whereNumber('id')
                ->name('orders.resend-confirmation-email');

            Route::post(
                '/orders/{id}/confirm-bank-transfer',
                [AdminOrderController::class, 'confirmBankTransfer'],
            )
                ->whereNumber('id')
                ->name('orders.confirm-bank-transfer');

            Route::post(
                '/orders/{id}/confirm-carrier-delivery',
                [AdminOrderController::class, 'confirmCarrierDelivery'],
            )
                ->whereNumber('id')
                ->withoutMiddleware('permission:orders.manage')
                ->middleware('permission:orders.manage|orders.update-status')
                ->name('orders.confirm-carrier-delivery');

            Route::post(
                '/orders/{orderId}/verify-payment',
                [PaymentController::class, 'adminVerifyOrderPaymentStatus'],
            )
                ->whereNumber('orderId')
                ->middleware('throttle:30,1')
                ->name('orders.verify-payment');

            Route::post(
                '/payments/{payment}/confirm-refund',
                [AdminOrderController::class, 'confirmRefund'],
            )
                ->whereNumber('payment')
                ->name('payments.confirm-refund');

            Route::post(
                '/payments/{payment}/refund',
                [AdminPaymentRefundController::class, 'store'],
            )->middleware('throttle:20,1')->whereNumber('payment')->name('payments.refund.store');

            Route::post(
                '/payments/{payment}/refund/status',
                [AdminPaymentRefundController::class, 'refresh'],
            )->middleware('throttle:30,1')->whereNumber('payment')->name('payments.refund.status');

            Route::post('/payments/bank-transfer/simulate', [PaymentController::class, 'simulateBankTransfer'])
                ->name('payments.bank-transfer.simulate');
            Route::post('/payments/momo/simulate', [PaymentController::class, 'simulateMoMoPayment'])
                ->name('payments.momo.simulate');

            // Admin Return Management (Process)
            Route::patch('/returns/{id}/approve', [AdminReturnController::class, 'approve'])->whereNumber('id')->name('admin.returns.approve');
            Route::patch('/returns/{id}/request-info', [AdminReturnController::class, 'requestInfo'])->whereNumber('id')->name('admin.returns.request-info');
            Route::patch('/returns/{id}/reject', [AdminReturnController::class, 'reject'])->whereNumber('id')->name('admin.returns.reject');
            Route::patch('/returns/{id}/receive', [AdminReturnController::class, 'receive'])->whereNumber('id')->name('admin.returns.receive');
            Route::patch('/returns/{id}/inspect', [AdminReturnController::class, 'inspect'])->whereNumber('id')->name('admin.returns.inspect');
            Route::patch('/returns/{id}/start-refund', [AdminReturnController::class, 'startRefund'])->whereNumber('id')->name('admin.returns.start-refund');
            Route::patch('/returns/{id}/complete', [AdminReturnController::class, 'complete'])->whereNumber('id')->name('admin.returns.complete');
        });

        // Admin Coupon Management
        Route::middleware('permission:coupons.view')->group(function (): void {
            Route::get(
                '/coupons',
                [AdminCouponController::class, 'index'],
            )->name('coupons.index');

            Route::get(
                '/coupons/{id}',
                [AdminCouponController::class, 'show'],
            )
                ->whereNumber('id')
                ->name('coupons.show');
        });

        Route::middleware('permission:coupons.manage')->group(function (): void {
            Route::post(
                '/coupons',
                [AdminCouponController::class, 'store'],
            )->name('coupons.store');

            Route::match(
                ['put', 'patch'],
                '/coupons/{id}',
                [AdminCouponController::class, 'update'],
            )
                ->whereNumber('id')
                ->name('coupons.update');

            Route::post(
                '/coupons/{id}/deactivate',
                [AdminCouponController::class, 'deactivate'],
            )->whereNumber('id')->name('coupons.deactivate');

            Route::post(
                '/coupons/{id}/activate',
                [AdminCouponController::class, 'activate'],
            )->whereNumber('id')->name('coupons.activate');

            Route::delete(
                '/coupons/{id}',
                [AdminCouponController::class, 'destroy'],
            )
                ->whereNumber('id')
                ->name('coupons.destroy');
        });

        // Admin Flash Sale Management
        Route::middleware('permission:flash_sales.view')->group(function (): void {
            Route::get('/inventory/slow-moving', [InventoryController::class, 'slowMoving'])->name('inventory.slow-moving');
            Route::get('/flash-sales', [AdminFlashSaleController::class, 'index'])->name('flash-sales.index');
            Route::get('/flash-sales/{id}', [AdminFlashSaleController::class, 'show'])
                ->whereNumber('id')->name('flash-sales.show');
        });

        Route::middleware('permission:flash_sales.manage')->group(function (): void {
            Route::get('/flash-sales/variant-options', [AdminFlashSaleController::class, 'variantOptions'])
                ->name('flash-sales.variant-options');
            Route::post('/flash-sales', [AdminFlashSaleController::class, 'store'])->name('flash-sales.store');
            Route::match(['put', 'patch'], '/flash-sales/{id}', [AdminFlashSaleController::class, 'update'])
                ->whereNumber('id')->name('flash-sales.update');
            Route::patch('/flash-sales/{id}/pause', [AdminFlashSaleController::class, 'pause'])
                ->whereNumber('id')->name('flash-sales.pause');
            Route::patch('/flash-sales/{id}/resume', [AdminFlashSaleController::class, 'resume'])
                ->whereNumber('id')->name('flash-sales.resume');
            Route::patch('/flash-sales/{id}/end', [AdminFlashSaleController::class, 'end'])
                ->whereNumber('id')->name('flash-sales.end');
            Route::delete('/flash-sales/{id}', [AdminFlashSaleController::class, 'destroy'])
                ->whereNumber('id')->name('flash-sales.destroy');
        });

        // Admin Banner Management
        Route::middleware('permission:banners.view')->group(function (): void {
            Route::get(
                '/banners',
                [AdminBannerController::class, 'index'],
            )->name('banners.index');

            Route::get(
                '/banners/{id}',
                [AdminBannerController::class, 'show'],
            )
                ->whereNumber('id')
                ->name('banners.show');
        });

        Route::middleware('permission:banners.manage')->group(function (): void {
            Route::post(
                '/banners',
                [AdminBannerController::class, 'store'],
            )->name('banners.store');

            Route::post(
                '/banners/upload-image',
                [AdminBannerController::class, 'uploadImage'],
            )->name('banners.upload-image');

            Route::match(
                ['put', 'patch'],
                '/banners/{id}',
                [AdminBannerController::class, 'update'],
            )
                ->whereNumber('id')
                ->name('banners.update');

            Route::delete(
                '/banners/{id}',
                [AdminBannerController::class, 'destroy'],
            )
                ->whereNumber('id')
                ->name('banners.destroy');
        });

        // Admin Homepage Management
        Route::middleware('permission:banners.view')->group(function (): void {
            Route::get(
                '/homepage',
                [AdminHomepageController::class, 'index'],
            )->name('homepage.index');

            Route::get(
                '/homepage/preview',
                [AdminHomepageController::class, 'preview'],
            )->name('homepage.preview');

            Route::get(
                '/homepage/audit-logs',
                [AdminHomepageController::class, 'auditLogs'],
            )->name('homepage.audit-logs');
        });

        Route::middleware('permission:banners.manage')->group(function (): void {
            Route::put(
                '/homepage/sections/{id}',
                [AdminHomepageController::class, 'update'],
            )
                ->whereNumber('id')
                ->name('homepage.sections.update');

            Route::post(
                '/homepage/reorder',
                [AdminHomepageController::class, 'reorder'],
            )->name('homepage.reorder');

            Route::post(
                '/homepage/publish',
                [AdminHomepageController::class, 'publish'],
            )->name('homepage.publish');

            Route::post(
                '/homepage/revert',
                [AdminHomepageController::class, 'revert'],
            )->name('homepage.revert');

            Route::post(
                '/homepage/reset-defaults',
                [AdminHomepageController::class, 'resetDefaults'],
            )->name('homepage.reset-defaults');
        });

        // Admin Review Management
        Route::middleware('permission:reviews.view')->group(function (): void {
            Route::get(
                '/reviews',
                [AdminReviewController::class, 'index'],
            )->name('reviews.index');

            Route::get(
                '/reviews/{id}',
                [AdminReviewController::class, 'show'],
            )
                ->whereNumber('id')
                ->name('reviews.show');
        });

        Route::middleware('permission:reviews.moderate')->group(function (): void {
            Route::patch(
                '/reviews/{id}/status',
                [AdminReviewController::class, 'updateStatus'],
            )
                ->whereNumber('id')
                ->name('reviews.status.update');
        });

        // Admin Dashboard & Reports
        Route::middleware('permission:dashboard.view')->group(function (): void {
            Route::get(
                '/dashboard/stats',
                [AdminDashboardController::class, 'stats'],
            )->name('dashboard.stats');

            Route::get(
                '/dashboard/summary',
                [AdminDashboardController::class, 'summary'],
            )->name('dashboard.summary');

            Route::get(
                '/dashboard/revenue-chart',
                [AdminDashboardController::class, 'revenueChart'],
            )->name('dashboard.revenue-chart');

            Route::get(
                '/dashboard/top-products',
                [AdminDashboardController::class, 'topProducts'],
            )->name('dashboard.top-products');

            Route::get(
                '/dashboard/order-status',
                [AdminDashboardController::class, 'orderStatusDistribution'],
            )->name('dashboard.order-status');
        });

        // Admin Omnisearch / Command Palette
        Route::get('omnisearch', [AdminOmnisearchController::class, 'search'])
            ->middleware('permission:dashboard.view')
            ->name('omnisearch');

        // Admin Trash (Recycle Bin)
        Route::prefix('trash')->name('trash.')->middleware('permission:dashboard.view')->group(function (): void {
            Route::get('summary', [AdminTrashController::class, 'summary'])->name('summary');
            Route::get('{type}', [AdminTrashController::class, 'index'])->name('index');
            Route::middleware('permission:trash.manage')->group(function (): void {
                Route::post('restore-all/{type}', [AdminTrashController::class, 'restoreAll'])->name('restore-all');
                Route::post('{type}/{id}/restore', [AdminTrashController::class, 'restore'])->name('restore');
                Route::delete('empty/{type}', [AdminTrashController::class, 'emptyTrash'])->name('empty');
                Route::delete('{type}/{id}', [AdminTrashController::class, 'forceDelete'])->name('force-delete');
            });
        });
    });

Route::get('/vouchers/public', [VoucherWalletController::class, 'available']);
Route::middleware(['auth:sanctum', 'active'])->group(function () {
    Route::get('/inventories', [InventoryController::class, 'index'])->name('api.inventories.index');
    Route::get('/vouchers/wallet', [VoucherWalletController::class, 'wallet']);
    Route::post('/vouchers/{id}/collect', [VoucherWalletController::class, 'collect'])->whereNumber('id');
    Route::post('/checkout/buy-now/quote', [CouponController::class, 'buyNowQuote']);
});

/*
|--------------------------------------------------------------------------
| Shipper Dedicated Order Endpoints (Decommissioned - Item 10)
|--------------------------------------------------------------------------
*/
Route::any('/shipper/{any?}', static function (): \Illuminate\Http\JsonResponse {
    return response()->json([
        'message' => 'Vai trò và cổng Shipper đã ngừng hoạt động theo chuẩn phân quyền mới.',
        'code' => 'SHIPPER_ROLE_DECOMMISSIONED',
    ], 410);
})
    ->where('any', '.*')
    ->middleware(['auth:sanctum', 'active']);
