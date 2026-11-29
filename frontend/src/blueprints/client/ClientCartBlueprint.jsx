// src/blueprints/client/ClientCartBlueprint.jsx
// Standardized Client Shopping Cart Page Blueprint (Flowbite Pro E-Commerce pattern).

import { Link } from 'react-router-dom'
import Card, { CardHeader, CardBody, CardFooter } from '../../design-system/Card'
import Button from '../../design-system/Button'
import Icon from '../../design-system/Icon'
import { EmptyState, SkeletonCard, ErrorState } from '../../design-system/States'

/**
 * @param {{
 *   itemCount: number,
 *   cartItemsSlot: React.ReactNode,
 *   orderSummarySlot: React.ReactNode,
 *   voucherSlot?: React.ReactNode,
 *   recommendationsSlot?: React.ReactNode,
 *   loading?: boolean,
 *   error?: string,
 *   onRetry?: () => void,
 *   children?: React.ReactNode,
 * }} props
 */
export default function ClientCartBlueprint({
  itemCount = 0,
  cartItemsSlot,
  orderSummarySlot,
  voucherSlot,
  recommendationsSlot,
  loading = false,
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

  if (!loading && itemCount === 0) {
    return (
      <div className="max-w-[1440px] mx-auto px-4 py-16">
        <EmptyState
          icon="shopping_cart"
          title="Giỏ hàng của bạn đang trống"
          description="Hãy khám phá các sản phẩm công nghệ đỉnh cao và ưu đãi độc quyền tại MobieX."
          action={
            <Link to="/products">
              <Button variant="primary" size="md" leftIcon="arrow_back">
                Tiếp tục mua sắm
              </Button>
            </Link>
          }
        />
      </div>
    )
  }

  return (
    <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-8 animate-in fade-in duration-200">
      {/* ── Page Title ── */}
      <div className="flex items-center justify-between border-b border-outline-variant/20 pb-4">
        <h1 className="text-xl sm:text-2xl font-extrabold text-on-surface tracking-tight flex items-center gap-2.5">
          <Icon name="shopping_cart" size="lg" className="text-primary" />
          <span>Giỏ hàng</span>
          <span className="text-sm font-semibold text-on-surface-variant">
            ({itemCount} sản phẩm)
          </span>
        </h1>

        <Link
          to="/products"
          className="text-xs font-semibold text-primary hover:underline flex items-center gap-1"
        >
          <Icon name="arrow_back" size="xs" />
          <span className="hidden sm:inline">Tiếp tục chọn thêm</span>
        </Link>
      </div>

      {/* ── Main Cart Layout (Left Items + Right Summary) ── */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8 items-start">
        {/* Left: Cart Items List */}
        <div className="lg:col-span-2 space-y-4">
          {loading ? (
            <div className="space-y-4">
              <SkeletonCard />
              <SkeletonCard />
            </div>
          ) : (
            cartItemsSlot
          )}

          {voucherSlot && (
            <div className="pt-2">
              {voucherSlot}
            </div>
          )}
        </div>

        {/* Right: Sticky Order Summary */}
        <div className="lg:col-span-1 lg:sticky lg:top-24 space-y-6">
          {orderSummarySlot}
        </div>
      </div>

      {/* ── Cross-sell Recommendations ── */}
      {recommendationsSlot && (
        <section aria-label="Gợi ý phụ kiện đi kèm" className="pt-8 border-t border-outline-variant/20 space-y-4">
          {recommendationsSlot}
        </section>
      )}

      {children}
    </div>
  )
}
