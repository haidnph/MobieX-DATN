// src/blueprints/client/ClientCheckoutBlueprint.jsx
// Standardized Client Checkout Page Blueprint (Flowbite Pro E-Commerce pattern).

import { Link } from 'react-router-dom'
import Icon from '../../design-system/Icon'
import { ErrorState, Skeleton } from '../../design-system/States'

/**
 * @param {{
 *   addressSlot: React.ReactNode,
 *   shippingMethodSlot?: React.ReactNode,
 *   paymentMethodSlot: React.ReactNode,
 *   orderReviewSlot: React.ReactNode,
 *   loading?: boolean,
 *   submitting?: boolean,
 *   error?: string,
 *   onRetry?: () => void,
 *   children?: React.ReactNode,
 * }} props
 */
export default function ClientCheckoutBlueprint({
  addressSlot,
  shippingMethodSlot,
  paymentMethodSlot,
  orderReviewSlot,
  loading = false,
  submitting = false,
  error,
  onRetry,
  children,
}) {
  if (error) {
    return (
      <div className="max-w-[1440px] mx-auto px-4 py-16">
        <ErrorState message={error} onRetry={onRetry} />
      </div>
    )
  }

  return (
    <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-8 animate-in fade-in duration-200">
      {/* ── Checkout Steps Header ── */}
      <div className="flex items-center justify-between border-b border-outline-variant/20 pb-4">
        <div className="flex items-center gap-3">
          <Link
            to="/cart"
            className="p-1.5 rounded-xl bg-surface-container-high hover:bg-surface-container-highest text-on-surface-variant hover:text-on-surface transition-colors"
            title="Quay lại giỏ hàng"
          >
            <Icon name="arrow_back" size="sm" />
          </Link>
          <h1 className="text-xl sm:text-2xl font-extrabold text-on-surface tracking-tight">
            Thanh toán đơn hàng
          </h1>
        </div>

        <div className="hidden sm:flex items-center gap-4 text-xs font-semibold text-on-surface-variant">
          <span className="text-primary flex items-center gap-1">
            <Icon name="check_circle" size="xs" />
            1. Giỏ hàng
          </span>
          <span className="text-outline">/</span>
          <span className="text-on-surface font-bold flex items-center gap-1">
            <span className="w-4 h-4 rounded-full bg-primary text-on-primary text-[10px] inline-flex items-center justify-center">2</span>
            2. Thanh toán
          </span>
          <span className="text-outline">/</span>
          <span className="text-outline">3. Hoàn tất</span>
        </div>
      </div>

      {/* ── Main Checkout Layout (2/3 Forms + 1/3 Order Review) ── */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8 items-start">
        {/* Left Column: Delivery Address & Payment Method */}
        <div className="lg:col-span-2 space-y-6">
          {/* Address Section */}
          <section aria-label="Địa chỉ nhận hàng">
            {addressSlot}
          </section>

          {/* Shipping Method Section */}
          {shippingMethodSlot && (
            <section aria-label="Phương thức vận chuyển">
              {shippingMethodSlot}
            </section>
          )}

          {/* Payment Method Section */}
          <section aria-label="Phương thức thanh toán">
            {paymentMethodSlot}
          </section>
        </div>

        {/* Right Column: Sticky Order Summary & Place Order */}
        <div className="lg:col-span-1 lg:sticky lg:top-24 space-y-6">
          {orderReviewSlot}
        </div>
      </div>

      {children}
    </div>
  )
}
