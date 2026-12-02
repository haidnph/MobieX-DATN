// src/features/cart/CartPage.jsx
// Shopping cart page using ClientCartBlueprint & MobieX Design System.
// Handles item quantities, product max limits, flash sale prices, coupon code input, and order summary.

import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useCart } from '../../contexts/CartContext'
import { useAuth } from '../../contexts/AuthContext'
import { useToast } from '../../contexts/ToastContext'
import { formatCurrencyVND } from '../../utils/formatCurrencyVND'
import { formatVariantLabel } from '../../utils/formatVariantLabel'
import { ClientCartBlueprint } from '../../blueprints'
import { Button, Input, Card, Badge, Icon, Spinner, Modal } from '../../design-system'
import VoucherWallet from '../../components/common/VoucherWallet'

export default function CartPage() {
  const {
    cartItems,
    cartSummary,
    updateQuantity,
    removeFromCart,
    clearCart,
    applyCoupon,
    clearCoupon,
    loading,
    error,
    fetchCart,
  } = useCart()
  const { user } = useAuth()
  const { showToast } = useToast()
  const navigate = useNavigate()

  const [couponInput, setCouponInput] = useState('')
  const [applyingCoupon, setApplyingCoupon] = useState(false)
  const [updatingId, setUpdatingId] = useState(null)
  const [clearDialogOpen, setClearDialogOpen] = useState(false)
  const [clearingCart, setClearingCart] = useState(false)

  const handleClearCart = async () => {
    setClearingCart(true)
    try {
      await clearCart()
      showToast('Đã xóa toàn bộ sản phẩm khỏi giỏ hàng', 'info')
      setClearDialogOpen(false)
    } catch (err) {
      showToast(err.message || 'Không thể xóa giỏ hàng', 'error')
    } finally {
      setClearingCart(false)
    }
  }

  const handleQuantity = async (itemId, currentQty, delta, maxStock) => {
    const newQty = currentQty + delta
    if (newQty < 1) return
    if (maxStock && newQty > maxStock) {
      showToast(`Số lượng tối đa có thể mua là ${maxStock}`, 'warning')
      return
    }

    setUpdatingId(itemId)
    try {
      await updateQuantity(itemId, newQty)
    } catch (err) {
      showToast(err.message || 'Không thể cập nhật số lượng', 'error')
    } finally {
      setUpdatingId(null)
    }
  }

  const handleRemove = async (itemId) => {
    setUpdatingId(itemId)
    try {
      await removeFromCart(itemId)
      showToast('Đã xóa sản phẩm khỏi giỏ hàng', 'info')
    } catch (err) {
      showToast(err.message || 'Không thể xóa sản phẩm', 'error')
    } finally {
      setUpdatingId(null)
    }
  }

  const handleApplyCoupon = async (e) => {
    e.preventDefault()
    if (!couponInput.trim()) return
    setApplyingCoupon(true)
    try {
      const res = await applyCoupon(couponInput.trim())
      showToast(res.message || 'Áp dụng mã giảm giá thành công!', 'success')
      setCouponInput('')
    } catch (err) {
      showToast(err.message || 'Mã giảm giá không hợp lệ', 'error')
    } finally {
      setApplyingCoupon(false)
    }
  }

  const handleClearCoupon = async () => {
    try {
      await clearCoupon()
      showToast('Đã hủy áp dụng mã giảm giá', 'info')
    } catch (err) {
      showToast(err.message || 'Không thể hủy mã', 'error')
    }
  }

  const handleProceedToCheckout = () => {
    if (cartSummary.hasDiscontinuedItems || cartItems.some((item) => item.is_discontinued)) {
      showToast('Giỏ hàng có sản phẩm đã ngừng kinh doanh. Vui lòng xóa khỏi giỏ hàng trước khi thanh toán.', 'error')
      return
    }
    navigate('/checkout')
  }

  const productQuantities = cartItems.reduce((totals, item) => {
    const productId = item.product_id ?? item.product?.id ?? item.variant?.product_id
    totals[productId] = (totals[productId] ?? 0) + Number(item.quantity || 0)
    return totals
  }, {})

  const hasDiscontinuedItems = Boolean(
    cartSummary.hasDiscontinuedItems || cartItems.some((item) => item.is_discontinued)
  )

  // ── Slot 1: Cart Items List ──
  const cartItemsSlot = (
    <div className="space-y-4">
      {hasDiscontinuedItems && (
        <div className="rounded-2xl border border-error/40 bg-error/10 p-3.5 text-xs text-error flex items-center gap-2">
          <Icon name="warning" size="xs" className="shrink-0" />
          <span>
            Một số sản phẩm trong giỏ hàng hiện đã <strong>ngừng kinh doanh</strong> và không thể đặt mua. Vui lòng xóa khỏi giỏ hàng trước khi tiếp tục thanh toán.
          </span>
        </div>
      )}

      {cartSummary.quantityLimitAdjusted && (
        <div className="rounded-2xl border border-amber-500/30 bg-amber-500/10 p-3.5 text-xs text-amber-700 flex items-center gap-2">
          <Icon name="info" size="xs" className="shrink-0 text-amber-600" />
          <span>Số lượng trong giỏ hàng đã được điều chỉnh theo giới hạn mua tối đa 4 chiếc và tồn kho khả dụng.</span>
        </div>
      )}

      {/* Clear all header button */}
      <div className="flex justify-end">
        <Button
          variant="outline"
          size="xs"
          leftIcon="delete_sweep"
          className="text-error border-error/30 hover:bg-error/10"
          onClick={() => setClearDialogOpen(true)}
        >
          Xóa toàn bộ giỏ hàng
        </Button>
      </div>

      <div className="space-y-3">
        {cartItems.map((item) => {
          const variant = item.variant || item.product_variant || {}
          const product = variant.product || item.product || {}
          const productQuantity = productQuantities[item.product_id ?? product.id ?? variant.product_id] ?? 0
          const productLimitReached = productQuantity >= 4
          const maxStock = variant.inventory?.available_quantity ?? variant.available_quantity ?? 99
          const price = item.price ?? variant.price ?? 0
          const itemTotal = price * item.quantity
          const activeFlashSale = item.flash_sale
          const regularPrice = Number(variant.price ?? price)
          const isDiscontinued = Boolean(item.is_discontinued)

          const thumbnail =
            variant.image_url ||
            product.thumbnail ||
            product.images?.find((i) => i.is_primary)?.image_url ||
            product.images?.[0]?.image_url

          return (
            <Card
              key={item.id}
              className={`p-4 sm:p-5 flex flex-col sm:flex-row items-center gap-4 relative ${
                isDiscontinued ? 'border-error/40 bg-error/5 opacity-85' : ''
              }`}
            >
              {/* Product Thumbnail */}
              <div className="w-20 h-20 rounded-xl bg-surface-container-high border border-outline-variant/20 overflow-hidden shrink-0 flex items-center justify-center p-2">
                {thumbnail ? (
                  <img
                    src={thumbnail}
                    alt={product.name}
                    className={`w-full h-full object-contain ${isDiscontinued ? 'grayscale' : ''}`}
                  />
                ) : (
                  <Icon name="smartphone" size="md" className="text-on-surface-variant" />
                )}
              </div>

              {/* Product Info */}
              <div className="flex-1 min-w-0 text-center sm:text-left space-y-1">
                <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2">
                  <Link
                    to={`/products/${product.id}${activeFlashSale ? `?variant=${variant.id}` : ''}`}
                    className="text-sm font-bold text-on-surface hover:text-primary transition-colors line-clamp-1"
                  >
                    {product.name || 'Sản phẩm MobieX'}
                  </Link>
                  {isDiscontinued && (
                    <Badge variant="error" size="xs">Ngừng kinh doanh</Badge>
                  )}
                </div>

                <p className="text-xs text-on-surface-variant">
                  Phiên bản: <strong className="text-on-surface">{formatVariantLabel(variant)}</strong>
                </p>

                {isDiscontinued ? (
                  <p className="text-xs font-semibold text-error pt-0.5">
                    {item.unavailable_reason || 'Sản phẩm hiện đã ngừng kinh doanh và không thể đặt hàng.'}
                  </p>
                ) : (
                  <div className="flex items-center justify-center sm:justify-start gap-2 pt-0.5">
                    <span className={`text-sm font-extrabold font-mono ${activeFlashSale ? 'text-error' : 'text-primary'}`}>
                      {formatCurrencyVND(price)}
                    </span>
                    {activeFlashSale && (
                      <Badge variant="error" size="xs">Flash Sale</Badge>
                    )}
                    {activeFlashSale && regularPrice > price && (
                      <span className="text-xs text-outline line-through font-mono">
                        {formatCurrencyVND(regularPrice)}
                      </span>
                    )}
                  </div>
                )}

                {!isDiscontinued && productLimitReached && (
                  <p className="text-[10px] text-amber-500 font-medium">Đã đạt giới hạn mua tối đa 4 chiếc.</p>
                )}
              </div>

              {/* Quantity Selector & Item Total */}
              <div className="flex sm:flex-col items-center sm:items-end justify-between w-full sm:w-auto gap-3 shrink-0">
                {!isDiscontinued && (
                  <div className="flex items-center border border-outline-variant/40 rounded-xl overflow-hidden bg-surface-container-low select-none">
                    <button
                      type="button"
                      onClick={() => handleQuantity(item.id, item.quantity, -1, maxStock)}
                      disabled={item.quantity <= 1 || updatingId === item.id}
                      className="px-2.5 py-1 text-on-surface hover:bg-surface-container-high transition-colors disabled:opacity-30 disabled:cursor-not-allowed"
                      aria-label="Giảm số lượng"
                    >
                      <Icon name="remove" size="xs" />
                    </button>
                    <span className="px-3 py-1 text-xs font-bold text-on-surface min-w-[2rem] text-center font-mono">
                      {updatingId === item.id ? '...' : item.quantity}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleQuantity(item.id, item.quantity, 1, maxStock)}
                      disabled={productLimitReached || item.quantity >= maxStock || updatingId === item.id}
                      className="px-2.5 py-1 text-on-surface hover:bg-surface-container-high transition-colors disabled:opacity-30 disabled:cursor-not-allowed"
                      aria-label="Tăng số lượng"
                    >
                      <Icon name="add" size="xs" />
                    </button>
                  </div>
                )}

                <div className="flex items-center gap-2">
                  <span className="text-sm font-extrabold text-on-surface font-mono">
                    {isDiscontinued ? 'Không tính tiền' : formatCurrencyVND(itemTotal)}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleRemove(item.id)}
                    disabled={updatingId === item.id}
                    className="p-1 rounded-lg text-outline hover:text-error hover:bg-error/10 transition-colors"
                    aria-label="Xóa sản phẩm"
                  >
                    <Icon name="delete" size="xs" />
                  </button>
                </div>
              </div>
            </Card>
          )
        })}
      </div>
    </div>
  )

  // ── Slot 2: Order Summary Card ──
  const orderSummarySlot = (
    <Card className="p-5 sm:p-6 space-y-5 sticky top-24">
      <h3 className="text-base font-bold text-on-surface pb-3 border-b border-outline-variant/15 flex items-center justify-between">
        <span>Tóm tắt đơn hàng</span>
        <span className="text-xs font-normal text-on-surface-variant font-mono">
          {cartItems.length} sản phẩm
        </span>
      </h3>

      {/* Coupon input form (Authenticated only — Guests blocked per Item 22) */}
      {user ? (
        <form onSubmit={handleApplyCoupon} className="space-y-2">
          <label className="text-xs font-semibold text-on-surface block">
            Mã giảm giá / Voucher
          </label>
          <div className="flex gap-2">
            <Input
              value={couponInput}
              onChange={(e) => setCouponInput(e.target.value)}
              placeholder="Nhập mã ưu đãi..."
              icon="confirmation_number"
              className="flex-1"
            />
            <Button
              type="submit"
              variant="primary"
              size="md"
              loading={applyingCoupon}
            >
              Áp dụng
            </Button>
          </div>
        </form>
      ) : (
        <div className="rounded-xl bg-surface-container-low border border-outline-variant/25 p-3 space-y-2 text-xs">
          <p className="text-on-surface-variant flex items-center gap-1.5">
            <Icon name="lock" size="xs" className="text-primary shrink-0" />
            <span>Đăng nhập để sử dụng mã giảm giá (Voucher) cho đơn hàng của bạn.</span>
          </p>
          <Link
            to="/login"
            state={{ from: { pathname: '/cart' } }}
            className="inline-flex items-center gap-1 text-primary font-semibold hover:underline"
          >
            Đăng nhập ngay →
          </Link>
        </div>
      )}

      {/* Active coupon badge */}
      {(cartSummary.coupon || cartSummary.couponCode) && (
        <div className="p-3 rounded-xl bg-secondary-container/20 border border-secondary/30 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Icon name="verified" size="xs" className="text-secondary" />
            <span className="text-xs font-bold text-secondary font-mono">
              {cartSummary.coupon?.code || cartSummary.couponCode}
            </span>
          </div>
          <button
            type="button"
            onClick={handleClearCoupon}
            className="text-xs text-error hover:underline cursor-pointer"
          >
            Hủy mã
          </button>
        </div>
      )}

      {/* Financial breakdown */}
      <div className="space-y-2.5 pt-2 text-xs">
        <div className="flex justify-between text-on-surface-variant">
          <span>Tạm tính hàng hóa:</span>
          <span className="font-semibold text-on-surface font-mono">
            {formatCurrencyVND(cartSummary.subtotal || 0)}
          </span>
        </div>

        {cartSummary.discount > 0 && (
          <div className="flex justify-between text-secondary">
            <span>Giảm giá khuyến mãi:</span>
            <span className="font-bold font-mono">
              -{formatCurrencyVND(cartSummary.discount)}
            </span>
          </div>
        )}

        <div className="flex justify-between text-on-surface-variant">
          <span>Phí vận chuyển:</span>
          <span className="text-secondary font-semibold">Miễn phí toàn quốc</span>
        </div>

        <div className="pt-3 border-t border-outline-variant/15 flex justify-between items-baseline">
          <span className="text-sm font-bold text-on-surface">Tổng thanh toán:</span>
          <div className="text-right">
            <span className="text-xl font-extrabold text-primary font-mono block">
              {formatCurrencyVND(cartSummary.total || 0)}
            </span>
            <span className="text-[10px] text-on-surface-variant">(Đã bao gồm VAT)</span>
          </div>
        </div>
      </div>

      <Button
        variant="primary"
        size="lg"
        fullWidth
        rightIcon="arrow_forward"
        disabled={hasDiscontinuedItems}
        onClick={handleProceedToCheckout}
      >
        Tiến hành đặt hàng
      </Button>
    </Card>
  )

  // ── Slot 3: Voucher Wallet Drawer (Authenticated only) ──
  const voucherSlot = user ? (
    <VoucherWallet
      cart
      onApplyCoupon={(code) => {
        applyCoupon(code)
          .then((res) => showToast(res.message || 'Áp dụng Voucher thành công!', 'success'))
          .catch((err) => showToast(err.message || 'Mã không hợp lệ', 'error'))
      }}
    />
  ) : null

  return (
    <>
      <ClientCartBlueprint
        itemCount={cartItems.length}
        cartItemsSlot={cartItemsSlot}
        orderSummarySlot={orderSummarySlot}
        voucherSlot={voucherSlot}
        loading={loading}
        error={error}
        onRetry={() => fetchCart().catch(() => {})}
      />

      {/* ── Clear Cart Confirmation Modal ── */}
      <Modal
        open={clearDialogOpen}
        onClose={() => setClearDialogOpen(false)}
        title="Xóa toàn bộ giỏ hàng?"
        size="sm"
      >
        <div className="space-y-4">
          <p className="text-xs text-on-surface-variant">
            Bạn có chắc chắn muốn xóa tất cả {cartItems.length} sản phẩm khỏi giỏ hàng? Thao tác này không thể hoàn tác.
          </p>
          <div className="flex justify-end gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setClearDialogOpen(false)}
            >
              Hủy
            </Button>
            <Button
              variant="danger"
              size="sm"
              loading={clearingCart}
              onClick={handleClearCart}
            >
              Xác nhận xóa
            </Button>
          </div>
        </div>
      </Modal>
    </>
  )
}
