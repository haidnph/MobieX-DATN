// src/contexts/CartContext.jsx
// Global shopping cart state — synced with backend when authenticated,
// persisted locally for Guests, and merged into account cart upon login.

import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import axiosClient from '../api/axiosClient'
import EP from '../api/endpoints'
import { useAuth } from './AuthContext'
import storage from '../utils/storage'

const CartContext = createContext(null)
const COUPON_STORAGE_KEY = 'applied_coupon'
const GUEST_CART_STORAGE_KEY = 'guest_cart'
const MAX_PER_PRODUCT = 4

function normalizeGuestItems(raw) {
  if (!Array.isArray(raw)) return []
  return raw
    .filter((item) => item && item.variant_id && Number(item.quantity) > 0)
    .map((item) => {
      const variant = item.variant || {}
      const unitPrice = Number(item.price ?? variant.effective_price ?? variant.flash_sale_price ?? variant.price ?? 0)
      return {
        ...item,
        id: Number(item.id ?? item.variant_id),
        variant_id: Number(item.variant_id),
        product_variant_id: Number(item.variant_id),
        quantity: Number(item.quantity),
        price: unitPrice,
      }
    })
}

function summarizeGuestCart(items) {
  const subtotal = items.reduce((sum, item) => {
    const unitPrice = Number(item.price ?? item.variant?.effective_price ?? item.variant?.price ?? 0)
    return sum + unitPrice * Number(item.quantity || 1)
  }, 0)

  return {
    subtotal,
    discount: 0,
    total: subtotal,
    couponCode: null,
    couponInvalidReason: null,
    quantityLimitAdjusted: false,
    hasDiscontinuedItems: items.some((i) => i.variant?.product?.status === 'discontinued'),
    discontinuedItemsCount: items.filter((i) => i.variant?.product?.status === 'discontinued').length,
  }
}

export function CartProvider({ children }) {
  const { user } = useAuth()
  const syncedGuestForUserRef = useRef(null)

  const [cartItems, setCartItems] = useState([])
  const [cartSummary, setCartSummary] = useState({
    subtotal: 0,
    discount: 0,
    total: 0,
    couponCode: storage.get(COUPON_STORAGE_KEY) || null,
    couponInvalidReason: null,
    quantityLimitAdjusted: false,
    hasDiscontinuedItems: false,
    discontinuedItemsCount: 0,
  })
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  const readAndSetGuestCart = useCallback(() => {
    const items = normalizeGuestItems(storage.get(GUEST_CART_STORAGE_KEY, []))
    setCartItems(items)
    setCartSummary(summarizeGuestCart(items))
    setError('')
    return items
  }, [])

  // ── Fetch cart from backend (or localStorage when Guest) ─────────────────
  const fetchCart = useCallback(async (forcedCouponCode) => {
    if (!user) {
      readAndSetGuestCart()
      return
    }
    setLoading(true)
    setError('')
    try {
      // Sync localStorage guest cart into user DB cart on first authenticated load
      if (syncedGuestForUserRef.current !== user.id) {
        syncedGuestForUserRef.current = user.id
        const pendingGuestItems = normalizeGuestItems(storage.get(GUEST_CART_STORAGE_KEY, []))
        if (pendingGuestItems.length > 0) {
          for (const gItem of pendingGuestItems) {
            try {
              await axiosClient.post(EP.CART_ITEMS, {
                variant_id: gItem.variant_id,
                product_variant_id: gItem.variant_id,
                quantity: gItem.quantity,
              })
            } catch {
              // Ignore single-item stock conflict during guest merge
            }
          }
          storage.remove(GUEST_CART_STORAGE_KEY)
        }
      }

      const activeCoupon =
        forcedCouponCode !== undefined
          ? (forcedCouponCode || null)
          : (storage.get(COUPON_STORAGE_KEY) || null)

      const params = activeCoupon ? { coupon_code: activeCoupon } : {}
      const { data } = await axiosClient.get(EP.CART, { params })
      const payload = data.data ?? data
      setCartItems(payload.items ?? [])

      if (payload.coupon_code) {
        storage.set(COUPON_STORAGE_KEY, payload.coupon_code)
        setCartSummary({
          subtotal: payload.subtotal ?? 0,
          discount: payload.discount ?? 0,
          total: payload.total ?? (payload.subtotal ?? 0),
          couponCode: payload.coupon_code,
          couponInvalidReason: null,
          quantityLimitAdjusted: Boolean(payload.quantity_limit_adjusted),
          hasDiscontinuedItems: Boolean(payload.has_discontinued_items),
          discontinuedItemsCount: Number(payload.discontinued_items_count ?? 0),
        })
      } else {
        if (payload.coupon_invalid_reason) {
          storage.remove(COUPON_STORAGE_KEY)
        }
        setCartSummary({
          subtotal: payload.subtotal ?? 0,
          discount: 0,
          total: payload.total ?? (payload.subtotal ?? 0),
          couponCode: null,
          couponInvalidReason: payload.coupon_invalid_reason ?? null,
          quantityLimitAdjusted: Boolean(payload.quantity_limit_adjusted),
          hasDiscontinuedItems: Boolean(payload.has_discontinued_items),
          discontinuedItemsCount: Number(payload.discontinued_items_count ?? 0),
        })
      }
    } catch (requestError) {
      const message = requestError.message || 'Không thể tải giỏ hàng.'
      setError(message)
    } finally {
      setLoading(false)
    }
  }, [user, readAndSetGuestCart])

  // Refresh cart whenever the logged-in user changes
  useEffect(() => {
    if (!user) syncedGuestForUserRef.current = null
    fetchCart().catch(() => {})
  }, [fetchCart, user])

  // ── Add item (Backend or Guest localStorage) ────────────────────────────
  const addToCart = useCallback(async (variantId, quantity = 1, variantSnapshot = null) => {
    if (!user) {
      const current = normalizeGuestItems(storage.get(GUEST_CART_STORAGE_KEY, []))
      const targetId = Number(variantId)
      const existingIdx = current.findIndex((i) => Number(i.variant_id) === targetId)

      const productId = variantSnapshot?.product_id ?? variantSnapshot?.product?.id ?? current[existingIdx]?.product_id ?? null
      const productQtySum = current.reduce((sum, item) => {
        const pid = item.product_id ?? item.variant?.product_id ?? item.variant?.product?.id
        return productId && Number(pid) === Number(productId) ? sum + Number(item.quantity || 0) : sum
      }, 0)

      if (productQtySum + Number(quantity) > MAX_PER_PRODUCT) {
        throw new Error(`Bạn chỉ có thể mua tối đa ${MAX_PER_PRODUCT} chiếc cho mỗi sản phẩm trong một đơn hàng.`)
      }

      const maxStock = Number(
        variantSnapshot?.available_quantity ??
        current[existingIdx]?.variant?.available_quantity ??
        MAX_PER_PRODUCT,
      )
      const currentQty = existingIdx >= 0 ? Number(current[existingIdx].quantity || 0) : 0
      if (currentQty + Number(quantity) > maxStock) {
        throw new Error(`Số lượng vượt quá tồn kho khả dụng (${maxStock}).`)
      }

      const next = [...current]
      if (existingIdx >= 0) {
        next[existingIdx] = {
          ...next[existingIdx],
          quantity: currentQty + Number(quantity),
          ...(variantSnapshot ? { variant: variantSnapshot, price: Number(variantSnapshot.effective_price ?? variantSnapshot.price ?? next[existingIdx].price) } : {}),
        }
      } else {
        const snapPrice = Number(variantSnapshot?.effective_price ?? variantSnapshot?.flash_sale_price ?? variantSnapshot?.price ?? 0)
        next.push({
          id: targetId,
          variant_id: targetId,
          product_variant_id: targetId,
          product_id: productId,
          quantity: Number(quantity),
          price: snapPrice,
          variant: variantSnapshot || { id: targetId, price: snapPrice },
        })
      }

      storage.set(GUEST_CART_STORAGE_KEY, next)
      readAndSetGuestCart()
      return
    }

    await axiosClient.post(EP.CART_ITEMS, {
      variant_id: variantId,
      product_variant_id: variantId,
      quantity,
    })
    await fetchCart()
  }, [user, fetchCart, readAndSetGuestCart])

  // ── Update quantity ────────────────────────────────────────────────────
  const updateQuantity = useCallback(async (cartItemId, quantity) => {
    if (!user) {
      const current = normalizeGuestItems(storage.get(GUEST_CART_STORAGE_KEY, []))
      const next = current.map((item) =>
        Number(item.id) === Number(cartItemId) || Number(item.variant_id) === Number(cartItemId)
          ? { ...item, quantity: Math.max(1, Math.min(MAX_PER_PRODUCT, Number(quantity))) }
          : item,
      )
      storage.set(GUEST_CART_STORAGE_KEY, next)
      readAndSetGuestCart()
      return
    }

    await axiosClient.put(EP.CART_ITEM(cartItemId), { quantity })
    await fetchCart()
  }, [user, fetchCart, readAndSetGuestCart])

  // ── Remove item ────────────────────────────────────────────────────────
  const removeFromCart = useCallback(async (cartItemId) => {
    if (!user) {
      const current = normalizeGuestItems(storage.get(GUEST_CART_STORAGE_KEY, []))
      const next = current.filter(
        (item) => Number(item.id) !== Number(cartItemId) && Number(item.variant_id) !== Number(cartItemId),
      )
      storage.set(GUEST_CART_STORAGE_KEY, next)
      readAndSetGuestCart()
      return
    }

    await axiosClient.delete(EP.CART_ITEM(cartItemId))
    await fetchCart()
  }, [user, fetchCart, readAndSetGuestCart])

  // ── Apply coupon (Strictly Blocked for Guests — Item 22) ───────────────
  const applyCoupon = useCallback(async (couponCode) => {
    if (!user) {
      throw new Error('Vui lòng đăng nhập để sử dụng mã giảm giá.')
    }
    const code = (couponCode || '').trim().toUpperCase()
    if (!code) {
      throw new Error('Vui lòng nhập mã giảm giá')
    }
    const { data } = await axiosClient.post(EP.CART_APPLY_COUPON, { coupon_code: code })
    const resPayload = data.data ?? data
    storage.set(COUPON_STORAGE_KEY, code)
    await fetchCart(code)
    return {
      status: true,
      message: data.message || 'Áp dụng mã giảm giá thành công!',
      ...resPayload,
    }
  }, [user, fetchCart])

  // ── Clear coupon ───────────────────────────────────────────────────────
  const clearCoupon = useCallback(async () => {
    storage.remove(COUPON_STORAGE_KEY)
    setCartSummary((prev) => ({
      ...prev,
      discount: 0,
      total: prev.subtotal,
      couponCode: null,
      couponInvalidReason: null,
    }))
    if (user) {
      await fetchCart('')
    }
  }, [user, fetchCart])

  // ── Clear entire cart ───────────────────────────────────────────────────
  const clearCart = useCallback(async () => {
    storage.remove(COUPON_STORAGE_KEY)
    if (!user) {
      storage.remove(GUEST_CART_STORAGE_KEY)
      readAndSetGuestCart()
      return
    }
    await axiosClient.delete(EP.CART_CLEAR)
    await fetchCart('')
  }, [user, fetchCart, readAndSetGuestCart])

  // ── Computed ───────────────────────────────────────────────────────────
  const itemCount = cartItems.length
  const cartBadgeCount = itemCount > 99 ? '99+' : itemCount

  return (
    <CartContext.Provider
      value={{
        cartItems,
        cartSummary,
        itemCount,
        cartBadgeCount,
        loading,
        error,
        fetchCart,
        addToCart,
        updateQuantity,
        removeFromCart,
        clearCart,
        applyCoupon,
        clearCoupon,
      }}
    >
      {children}
    </CartContext.Provider>
  )
}

export function useCart() {
  const ctx = useContext(CartContext)
  if (!ctx) throw new Error('useCart must be used inside <CartProvider>')
  return ctx
}
