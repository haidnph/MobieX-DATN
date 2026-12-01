
// src/routes/AppRoutes.jsx
// Central routing definition for the MobieX SPA.
// Public routes, customer-protected routes, and admin-protected routes.

import { lazy, Suspense, useEffect } from 'react'
import { Navigate, Route, Routes, useLocation, useNavigationType } from 'react-router-dom'
import StorefrontLayout from '../layouts/StorefrontLayout'
import AdminLayout from '../layouts/AdminLayout'
import ProtectedRoute from './ProtectedRoute'
import PermissionRoute from './PermissionRoute'
import Spinner from '../components/common/Spinner'

// ── Lazy imports ──────────────────────────────────────────────────────────────
// Auth
const LoginPage          = lazy(() => import('../features/auth/LoginPage'))
const AdminLoginPage     = lazy(() => import('../features/auth/AdminLoginPage'))
const RegisterPage       = lazy(() => import('../features/auth/RegisterPage'))
const ForgotPasswordPage = lazy(() => import('../features/auth/ForgotPasswordPage'))
const ResetPasswordPage  = lazy(() => import('../features/auth/ResetPasswordPage'))

// Catalog / Storefront
const HomePage           = lazy(() => import('../features/catalog/HomePage'))
const ProductListPage    = lazy(() => import('../features/catalog/ProductListPage'))
const ProductCatalogExemplarPage = lazy(() => import('../features/catalog/exemplar/ProductCatalogExemplarPage'))
const ProductDetailPage  = lazy(() => import('../features/catalog/ProductDetailPage'))
const ProductComparePage = lazy(() => import('../features/catalog/ProductComparePage'))
const WishlistPage       = lazy(() => import('../features/catalog/WishlistPage'))

// Cart & Checkout
const CartPage          = lazy(() => import('../features/cart/CartPage'))
const CheckoutPage      = lazy(() => import('../features/checkout/CheckoutPage'))
const VNPayPage         = lazy(() => import('../features/checkout/VNPayPage'))
const PaymentReturnPage = lazy(() => import('../features/checkout/PaymentReturnPage'))
const ZaloPayPage       = lazy(() => import('../features/checkout/ZaloPayPage'))
const ZaloPayReturnPage = lazy(() => import('../features/checkout/ZaloPayReturnPage'))
const MoMoPage          = lazy(() => import('../features/checkout/MoMoPage'))
const MoMoReturnPage    = lazy(() => import('../features/checkout/MoMoReturnPage'))
const BankTransferPage  = lazy(() => import('../features/checkout/BankTransferPage'))

// Orders & Returns
const OrderHistoryPage  = lazy(() => import('../features/orders/OrderHistoryPage'))
const OrderDetailPage   = lazy(() => import('../features/orders/OrderDetailPage'))
const OrderInvoicePage  = lazy(() => import('../features/orders/OrderInvoicePage'))
const OrderTrackingPage = lazy(() => import('../features/orders/OrderTrackingPage'))
const ReturnCenterPage  = lazy(() => import('../features/orders/ReturnCenterPage'))
const ReturnRequestPage = lazy(() => import('../features/orders/ReturnRequestPage'))

// Account
const ProfilePage      = lazy(() => import('../features/account/ProfilePage'))
const AddressBookPage  = lazy(() => import('../features/account/AddressBookPage'))

// Admin
const AdminDashboard       = lazy(() => import('../features/admin/AdminDashboard'))
const AdminOrderListPage   = lazy(() => import('../features/admin/AdminOrderListPage'))
const AdminOrdersExemplarPage = lazy(() => import('../features/admin/exemplar/AdminOrdersExemplarPage'))
const AdminOrderDetailPage = lazy(() => import('../features/admin/AdminOrderDetailPage'))
const AdminOrderAutomationPage = lazy(() => import('../features/admin/AdminOrderAutomationPage'))
const AdminProductPage     = lazy(() => import('../features/admin/AdminProductPage'))
const AdminProductCreatePage = lazy(() => import('../features/admin/AdminProductCreatePage'))
const AdminProductEditPage   = lazy(() => import('../features/admin/AdminProductEditPage'))
const AdminCategoryPage    = lazy(() => import('../features/admin/AdminCategoryPage'))
const AdminBrandPage       = lazy(() => import('../features/admin/AdminBrandPage'))
const AdminUserPage        = lazy(() => import('../features/admin/AdminUserPage'))
const AdminCouponPage      = lazy(() => import('../features/admin/AdminCouponPage'))
const AdminFlashSalesPage  = lazy(() => import('../features/admin/AdminFlashSalesPage'))
const AdminCouponCreatePage = lazy(() => import('../features/admin/AdminCouponCreatePage'))
const AdminCouponEditPage   = lazy(() => import('../features/admin/AdminCouponEditPage'))
const AdminReviewPage      = lazy(() => import('../features/admin/AdminReviewPage'))
const AdminBannerPage      = lazy(() => import('../features/admin/AdminBannerPage'))
const AdminBannerCreatePage = lazy(() => import('../features/admin/AdminBannerCreatePage'))
const AdminBannerEditPage   = lazy(() => import('../features/admin/AdminBannerEditPage'))
const AdminHomepagePage     = lazy(() => import('../features/admin/homepage/AdminHomepagePage'))
const AdminTrashPage       = lazy(() => import('../features/admin/AdminTrashPage'))

// Product Return
const AdminReturnPage = lazy(() => import('../features/admin/AdminReturnPage'))

// Shipper
const ShipperPortalPage = lazy(() => import('../features/shipper/ShipperPortalPage'))

// ── Loading fallback ───────────────────────────────────────────────────────────
function PageLoader() {
  return (
    <div className="flex items-center justify-center min-h-[60vh]">
      <Spinner size="lg" />
    </div>
  )
}

// ── Not Found ──────────────────────────────────────────────────────────────────
function NotFoundPage() {
  return (
    <div className="flex flex-col items-center justify-center min-h-[70vh] gap-4 text-center px-4">
      <span className="text-8xl font-extrabold text-primary opacity-30">404</span>
      <h1 className="text-2xl font-bold text-on-surface">Trang không tồn tại</h1>
      <p className="text-on-surface-variant text-sm">
        Địa chỉ bạn truy cập không tồn tại hoặc đã bị di chuyển.
      </p>
      <a href="/" className="px-5 py-2.5 bg-primary-container text-on-primary-container rounded-xl text-sm font-semibold hover:bg-primary hover:text-on-primary transition-colors">
        Về trang chủ
      </a>
    </div>
  )
}

// ── Admin Guard ────────────────────────────────────────────────────────────────
function AdminGuard({ children }) {
  return (
    <ProtectedRoute adminOnly>
      {children}
    </ProtectedRoute>
  )
}

// ── Main Routes ────────────────────────────────────────────────────────────────
export default function AppRoutes() {
  const { pathname } = useLocation()
  const navigationType = useNavigationType()

  useEffect(() => {
    if (navigationType !== 'POP') {
      window.scrollTo(0, 0)
    }
  }, [pathname, navigationType])

  return (
    <Suspense fallback={<PageLoader />}>
      <Routes>
        {/* ── Auth pages (no layout wrapper) ── */}
        <Route path="/login"           element={<LoginPage />} />
        <Route path="/admin/login"     element={<AdminLoginPage />} />
        <Route path="/register"        element={<RegisterPage />} />
        <Route path="/forgot-password" element={<ForgotPasswordPage />} />
        <Route path="/reset-password"  element={<ResetPasswordPage />} />

        {/* ── Storefront pages ── */}
        <Route element={<StorefrontLayout />}>
          <Route index element={<HomePage />} />
          <Route path="products"     element={<ProductListPage />} />
          <Route path="products-exemplar" element={<ProductCatalogExemplarPage />} />
          <Route path="products/:id" element={<ProductDetailPage />} />
          <Route path="compare"      element={<ProductComparePage />} />
          <Route path="wishlist"     element={<WishlistPage />} />
          <Route path="cart"         element={<CartPage />} />
          <Route path="tracking"     element={<OrderTrackingPage />} />

          {/* ── Customer-protected routes ── */}
          <Route
            path="checkout"
            element={
              <ProtectedRoute>
                <CheckoutPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="payment/vnpay"
            element={
              <ProtectedRoute>
                <VNPayPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="checkout/vnpay"
            element={
              <ProtectedRoute>
                <VNPayPage />
              </ProtectedRoute>
            }
          />
          <Route path="payment/vnpay/return" element={<PaymentReturnPage />} />

          <Route
            path="payment/zalopay"
            element={
              <ProtectedRoute>
                <ZaloPayPage />
              </ProtectedRoute>
            }
          />
          <Route path="payment/zalopay/return" element={<ZaloPayReturnPage />} />

          <Route
            path="payment/momo"
            element={
              <ProtectedRoute>
                <MoMoPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="payment/bank-transfer"
            element={
              <ProtectedRoute>
                <BankTransferPage />
              </ProtectedRoute>
            }
          />
          <Route path="payment/momo/return" element={<MoMoReturnPage />} />

          <Route
            path="orders"
            element={
              <ProtectedRoute>
                <OrderHistoryPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="orders/:id"
            element={
              <ProtectedRoute>
                <OrderDetailPage />
              </ProtectedRoute>
            }
          />

          <Route
            path="orders/:id/invoice"
            element={
              <ProtectedRoute>
                <OrderInvoicePage />
              </ProtectedRoute>
            }
          />

          {/* ── Product Returns & Refunds (Customer) ── */}
          <Route
            path="returns"
            element={
              <ProtectedRoute>
                <ReturnCenterPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="orders/:id/return"
            element={
              <ProtectedRoute>
                <ReturnRequestPage />
              </ProtectedRoute>
            }
          />

          {/* ── Customer Account ── */}
          <Route
            path="account/profile"
            element={
              <ProtectedRoute>
                <ProfilePage />
              </ProtectedRoute>
            }
          />
          <Route
            path="account/addresses"
            element={
              <ProtectedRoute>
                <AddressBookPage />
              </ProtectedRoute>
            }
          />

          {/* ── 404 inside storefront ── */}
          <Route path="*" element={<NotFoundPage />} />
        </Route>

        {/* ── Shipper Portal ── */}
        <Route path="/shipper/*" element={<ShipperPortalPage />} />
        <Route path="/shipper" element={<ShipperPortalPage />} />

        {/* ── Admin portal ── */}
        <Route
          path="/admin"
          element={
            <AdminGuard>
              <AdminLayout />
            </AdminGuard>
          }
        >
          <Route index element={<PermissionRoute permission="dashboard.view"><AdminDashboard /></PermissionRoute>} />
          <Route path="orders" element={<PermissionRoute permission="orders.view"><AdminOrderListPage /></PermissionRoute>} />
          <Route path="orders/operations" element={<PermissionRoute permission="orders.view"><AdminOrderAutomationPage /></PermissionRoute>} />
          <Route path="orders-exemplar" element={<PermissionRoute permission="orders.view"><AdminOrdersExemplarPage /></PermissionRoute>} />
          <Route path="orders/:id" element={<PermissionRoute permission="orders.view"><AdminOrderDetailPage /></PermissionRoute>} />
          <Route path="products" element={<PermissionRoute permission="products.view"><AdminProductPage /></PermissionRoute>} />
          <Route path="products/create" element={<PermissionRoute permission="products.manage"><AdminProductCreatePage /></PermissionRoute>} />
          <Route path="products/:id/edit" element={<PermissionRoute permission="products.manage"><AdminProductEditPage /></PermissionRoute>} />
          <Route path="categories" element={<PermissionRoute permission="categories.view"><AdminCategoryPage /></PermissionRoute>} />
          <Route path="brands" element={<PermissionRoute permission="brands.view"><AdminBrandPage /></PermissionRoute>} />
          <Route path="users" element={<PermissionRoute permission="users.view"><AdminUserPage /></PermissionRoute>} />
          <Route path="coupons" element={<PermissionRoute permission="coupons.view"><AdminCouponPage /></PermissionRoute>} />
          <Route path="flash-sales" element={<PermissionRoute permission="flash_sales.view"><AdminFlashSalesPage /></PermissionRoute>} />
          <Route path="coupons/create" element={<PermissionRoute permission="coupons.manage"><AdminCouponCreatePage /></PermissionRoute>} />
          <Route path="coupons/new" element={<PermissionRoute permission="coupons.manage"><AdminCouponCreatePage /></PermissionRoute>} />
          <Route path="coupons/:id/edit" element={<PermissionRoute permission="coupons.manage"><AdminCouponEditPage /></PermissionRoute>} />
          <Route path="reviews" element={<PermissionRoute permission="reviews.view"><AdminReviewPage /></PermissionRoute>} />
          <Route path="banners" element={<PermissionRoute permission="banners.view"><AdminBannerPage /></PermissionRoute>} />
          <Route path="banners/create" element={<PermissionRoute permission="banners.manage"><AdminBannerCreatePage /></PermissionRoute>} />
          <Route path="banners/:id/edit" element={<PermissionRoute permission="banners.manage"><AdminBannerEditPage /></PermissionRoute>} />
          <Route path="homepage" element={<PermissionRoute permission="banners.view"><AdminHomepagePage /></PermissionRoute>} />
          <Route path="trash" element={<PermissionRoute permission="products.view"><AdminTrashPage /></PermissionRoute>} />

          {/* ── Product Return Management ── */}
          <Route path="returns" element={<PermissionRoute permission="orders.view"><AdminReturnPage /></PermissionRoute>} />

          <Route path="*" element={<Navigate to="/admin" replace />} />
        </Route>
      </Routes>
    </Suspense>
  )
}
