import VoucherWallet from '../../components/common/VoucherWallet'
// src/features/checkout/CheckoutPage.jsx
// Order checkout page: shipping information, payment method selection, atomic order creation,
// and separate-tab online payment session coordination.

import { useEffect, useRef, useState } from 'react'
import { useNavigate, Link, useSearchParams } from 'react-router-dom'
import { useCart } from '../../contexts/CartContext'
import { useAuth } from '../../contexts/AuthContext'
import { useToast } from '../../contexts/ToastContext'
import axiosClient from '../../api/axiosClient'
import EP from '../../api/endpoints'
import { formatCurrencyVND } from '../../utils/formatCurrencyVND'
import { formatVariantLabel } from '../../utils/formatVariantLabel'
import { ClientCheckoutBlueprint } from '../../blueprints'
import { Button, Input, Card, Badge, Icon, Spinner, ErrorState } from '../../design-system'
import PaymentWaitingPanel from './PaymentWaitingPanel'
import {
  clearActivePaymentSession,
  closeReservedTab,
  getGatewayConfig,
  isOnlineGateway,
  loadActivePaymentSession,
  navigateReservedTab,
  reserveGatewayTab,
  saveActivePaymentSession,
} from '../../utils/paymentTabSync'
export default function CheckoutPage() {
  const cart = useCart()
  const [search] = useSearchParams()
  const variantId = search.get('buy_now')
  const quantity = Number(search.get('quantity') || 1)
  const direct = Boolean(variantId)
  const [quote, setQuote] = useState(null)
  const [quoteError, setQuoteError] = useState('')
  const [quoteLoading, setQuoteLoading] = useState(false)
  const [quoteReloadKey, setQuoteReloadKey] = useState(0)
  const requestQuote = async (code, signal) => {
    const {data} = await axiosClient.post(
      '/checkout/buy-now/quote',
      {variant_id:Number(variantId),quantity,coupon_code:code || null},
      { signal },
    )
    return data.data
  }
  useEffect(()=>{
    if(!direct) return
    let active=true
    const controller = new AbortController()
    setQuote(null);setQuoteError('');setQuoteLoading(true)
    requestQuote(undefined, controller.signal)
      .then(q=>{if(active)setQuote(q)})
      .catch(e=>{
        if(active && e?.code !== 'ERR_CANCELED' && e?.name !== 'CanceledError') setQuoteError(e.message)
      })
      .finally(()=>{if(active)setQuoteLoading(false)})
    return ()=>{
      active=false
      controller.abort()
    }
  },[variantId,quantity,quoteReloadKey])
  const cartItems = direct ? quote?.items ?? [] : cart.cartItems
  const cartSummary = direct ? quote ?? {subtotal:0,discount:0} : cart.cartSummary
  const applyCoupon = direct ? async code=>{setQuote(await requestQuote(code));return {message:'Áp dụng Voucher thành công'}} : cart.applyCoupon
  const clearCoupon = direct ? async()=>setQuote(await requestQuote()) : cart.clearCoupon
  const { user } = useAuth()
  const { showToast } = useToast()
  const navigate = useNavigate()

  const [form, setForm] = useState({
    recipient_name: user?.name || '',
    phone: user?.phone || '',
    email: user?.email || '',
    shipping_address: '',
    city: '',
    note: '',
    payment_method: user ? 'vnpay' : 'cod',
  })
  const [savedAddresses, setSavedAddresses] = useState([])
  const [selectedAddressId, setSelectedAddressId] = useState(null)
  const [useCustomAddress, setUseCustomAddress] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [errors, setErrors] = useState({})
  const [couponInput, setCouponInput] = useState('')
  const [applyingCoupon, setApplyingCoupon] = useState(false)

  // Shipping methods state
  const [shippingMethods, setShippingMethods] = useState([])
  const [selectedShippingId, setSelectedShippingId] = useState(null)
  const [shippingFee, setShippingFee] = useState(0)

  // Separate-tab online payment session state (preserves MobieX Checkout tab cleanly)
  const [activePaymentSession, setActivePaymentSession] = useState(null)
  const submittingRef = useRef(false)
  const paymentTabRef = useRef(null)

  // Restore pending payment session on page reload when cart became empty due to created order
  useEffect(() => {
    if (direct || activePaymentSession || cart.loading || cartItems.length > 0) return
    const saved = loadActivePaymentSession()
    if (!saved?.orderId) return

    let active = true
    axiosClient
      .get(EP.ORDER_DETAIL(saved.orderId))
      .then(({ data }) => {
        if (!active) return
        const ord = data.data ?? data
        if (ord.status === 'cancelled') {
          clearActivePaymentSession()
          return
        }
        setActivePaymentSession({
          orderId: ord.id,
          gateway: saved.gateway,
          order: ord,
          paymentData: null,
          popupBlocked: false,
          tabOpened: false,
          createError: '',
          checkoutSnapshot: saved.checkoutSnapshot || null,
        })
      })
      .catch(() => {
        clearActivePaymentSession()
      })

    return () => { active = false }
  }, [direct, activePaymentSession, cart.loading, cartItems.length])

  // ── Fetch saved addresses ──────────────────────────────────────────────────
  useEffect(() => {
    if (!user) return
    axiosClient
      .get(EP.ADDRESSES)
      .then(({ data }) => {
        const payload = data.data ?? data
        const list = Array.isArray(payload) ? payload : (payload.data ?? [])
        setSavedAddresses(list)
        if (list.length > 0) {
          const defaultAddr = list.find((a) => a.is_default) || list[0]
          setSelectedAddressId(defaultAddr.id)
          const fullAddress = [defaultAddr.address_line, defaultAddr.ward, defaultAddr.district]
            .filter(Boolean)
            .join(', ')
          setForm((prev) => ({
            ...prev,
            recipient_name: defaultAddr.full_name || prev.recipient_name,
            phone: defaultAddr.phone || prev.phone,
            email: prev.email || user?.email || '',
            shipping_address: fullAddress || prev.shipping_address,
            city: defaultAddr.city || prev.city,
          }))
        } else {
          setUseCustomAddress(true)
        }
      })
      .catch(() => {
        setUseCustomAddress(true)
      })
  }, [user])

  // ── Fetch shipping methods ─────────────────────────────────────────────────
  useEffect(() => {
    axiosClient
      .get(EP.SHIPPING_METHODS)
      .then(({ data }) => {
        const methods = data.data ?? []
        setShippingMethods(methods)
        if (methods.length > 0) {
          // Default: select cheapest (first after ordering by fee asc)
          setSelectedShippingId(methods[0].id)
          setShippingFee(parseFloat(methods[0].fee) || 0)
        }
      })
      .catch(() => {
        // Fallback: free shipping if API unavailable
        setShippingFee(0)
      })
  }, [])

  const handleSelectSavedAddress = (addr) => {
    setSelectedAddressId(addr.id)
    setUseCustomAddress(false)
    const fullAddress = [addr.address_line, addr.ward, addr.district].filter(Boolean).join(', ')
    setForm((prev) => ({
      ...prev,
      recipient_name: addr.full_name,
      phone: addr.phone,
      shipping_address: fullAddress,
      city: addr.city,
    }))
    setErrors({})
  }

  const handleChange = (e) => {
    setForm((prev) => ({ ...prev, [e.target.name]: e.target.value }))
    setErrors((prev) => ({ ...prev, [e.target.name]: '' }))
  }

  const handleApplyCoupon = async (e) => {
    e?.preventDefault()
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

  const validateCheckoutForm = () => {
    const nextErrors = {}
    if (!form.recipient_name?.trim()) {
      nextErrors.recipient_name = ['Vui lòng nhập họ và tên người nhận.']
    }
    if (!form.phone?.trim()) {
      nextErrors.phone = ['Vui lòng nhập số điện thoại nhận hàng.']
    }
    if (form.email?.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) {
      nextErrors.email = ['Địa chỉ email không hợp lệ.']
    }
    if (!form.shipping_address?.trim()) {
      nextErrors.shipping_address = ['Vui lòng nhập địa chỉ giao hàng chi tiết.']
    }
    if (!form.city?.trim()) {
      nextErrors.city = ['Vui lòng nhập Tỉnh / Thành phố.']
    }
    return nextErrors
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    if (submittingRef.current || submitting) return

    if (cartItems.length === 0) {
      showToast('Giỏ hàng của bạn đang trống', 'error')
      navigate('/cart')
      return
    }

    const clientErrors = validateCheckoutForm()
    if (Object.keys(clientErrors).length > 0) {
      setErrors(clientErrors)
      showToast('Vui lòng kiểm tra lại thông tin giao hàng.', 'warning')
      return
    }

    submittingRef.current = true
    setSubmitting(true)
    setErrors({})

    const method = !user ? 'cod' : form.payment_method
    const onlineGateway = Boolean(user) && isOnlineGateway(method)
    const gatewayCfg = onlineGateway ? getGatewayConfig(method) : null

    // Synchronously reserve separate tab inside click gesture BEFORE async calls
    let reservedTabInfo = { tab: null, blocked: false }
    if (onlineGateway) {
      reservedTabInfo = reserveGatewayTab(paymentTabRef.current, gatewayCfg.label)
      if (reservedTabInfo.tab) {
        paymentTabRef.current = reservedTabInfo.tab
      }
    }

    try {
      const selectedAddress = !useCustomAddress
        ? savedAddresses.find((address) => address.id === selectedAddressId)
        : null
      const payload = {
        shipping_name: form.recipient_name.trim(),
        recipient_name: form.recipient_name.trim(),
        shipping_phone: form.phone.trim(),
        recipient_phone: form.phone.trim(),
        phone: form.phone.trim(),
        customer_email: form.email?.trim() || user?.email || undefined,
        email: form.email?.trim() || user?.email || undefined,
        shipping_address: form.shipping_address.trim(),
        shipping_address_line: form.shipping_address.trim(),
        shipping_city: form.city.trim(),
        shipping_province_code: selectedAddress?.province_code || undefined,
        shipping_province_name: selectedAddress?.province_name || form.city.trim(),
        shipping_ward_code: selectedAddress?.ward_code || undefined,
        shipping_ward_name: selectedAddress?.ward_name || selectedAddress?.ward || undefined,
        shipping_latitude: selectedAddress?.latitude ?? selectedAddress?.lat ?? undefined,
        shipping_longitude: selectedAddress?.longitude ?? selectedAddress?.lng ?? undefined,
        customer_note: form.note || undefined,
        note: form.note || undefined,
        payment_method: method,
        coupon_code: user ? (cartSummary.couponCode || undefined) : undefined,
        expected_total: Math.max(
          0,
          Math.floor((cartSummary.subtotal || 0) - (user ? (cartSummary.discount || 0) : 0)) + Number(shippingFee || 0),
        ),
        ...(direct
          ? { buy_now_variant_id: Number(variantId), buy_now_quantity: quantity }
          : (!user
              ? {
                  items: cartItems.map((item) => ({
                    variant_id: Number(item.variant_id || item.variant?.id || item.id),
                    quantity: Number(item.quantity || 1),
                  })),
                }
              : {})),
        shipping_method_id: selectedShippingId || undefined,
      }

      const { data } = await axiosClient.post(EP.ORDERS, payload)
      const createdOrder = data.data ?? data

      const snapshot = {
        orderCode: createdOrder.order_code || `#${createdOrder.id}`,
        totalAmount: Number(createdOrder.total_amount ?? createdOrder.grand_total ?? 0),
        recipientName: form.recipient_name.trim(),
        phone: form.phone.trim(),
        shippingAddress: form.shipping_address.trim(),
        city: form.city.trim(),
      }

      if (onlineGateway) {
        try {
          const paymentRes = await axiosClient.post(
            gatewayCfg.createEndpoint,
            { order_id: Number(createdOrder.id) },
            { timeout: 30000 },
          )
          const payPayload = paymentRes.data.data ?? paymentRes.data
          const paymentUrl = payPayload.payment_url || payPayload.order_url

          if (!paymentUrl) {
            closeReservedTab(reservedTabInfo.tab)
            paymentTabRef.current = null
            const errMsg = `Không nhận được liên kết thanh toán từ ${gatewayCfg.label}.`
            setActivePaymentSession({
              orderId: createdOrder.id,
              gateway: method,
              order: createdOrder,
              paymentData: null,
              popupBlocked: false,
              tabOpened: false,
              createError: errMsg,
              checkoutSnapshot: snapshot,
            })
            saveActivePaymentSession({ orderId: createdOrder.id, gateway: method, checkoutSnapshot: snapshot })
          } else {
            let popupBlocked = reservedTabInfo.blocked
            let tabOpened = false
            if (!popupBlocked && reservedTabInfo.tab) {
              const navigated = navigateReservedTab(reservedTabInfo.tab, paymentUrl)
              if (navigated) {
                tabOpened = true
                paymentTabRef.current = reservedTabInfo.tab
              } else {
                closeReservedTab(reservedTabInfo.tab)
                paymentTabRef.current = null
                popupBlocked = true
              }
            }

            setActivePaymentSession({
              orderId: createdOrder.id,
              gateway: method,
              order: { ...createdOrder, ...(payPayload.order || {}) },
              paymentData: payPayload,
              popupBlocked,
              tabOpened,
              createError: '',
              checkoutSnapshot: snapshot,
            })
            saveActivePaymentSession({ orderId: createdOrder.id, gateway: method, checkoutSnapshot: snapshot })
          }
        } catch (payErr) {
          closeReservedTab(reservedTabInfo.tab)
          paymentTabRef.current = null
          const errMsg = payErr.response?.data?.message || payErr.message || `Không thể kết nối ${gatewayCfg.fullName}.`
          setActivePaymentSession({
            orderId: createdOrder.id,
            gateway: method,
            order: createdOrder,
            paymentData: null,
            popupBlocked: false,
            tabOpened: false,
            createError: errMsg,
            checkoutSnapshot: snapshot,
          })
          saveActivePaymentSession({ orderId: createdOrder.id, gateway: method, checkoutSnapshot: snapshot })
          showToast(errMsg, 'error')
        }

        // Refresh cart in background after payment waiting panel is active
        if (!direct) clearCoupon().catch(() => {})
      } else {
        clearActivePaymentSession()

        if (!user) {
          if (!direct && cart.clearCart) {
            await cart.clearCart()
          }
          showToast('Đặt hàng thành công!', 'success')
          navigate(
            `/tracking?code=${encodeURIComponent(createdOrder.order_code || '')}&phone=${encodeURIComponent(form.phone.trim())}&success=1`,
          )
        } else {
          if (!direct) await clearCoupon()
          if (method === 'bank_transfer') {
            navigate(`/payment/bank-transfer?order_id=${createdOrder.id}`)
          } else {
            showToast('Đặt hàng thành công!', 'success')
            navigate(`/orders/${createdOrder.id}?success=1`)
          }
        }
      }
    } catch (err) {
      closeReservedTab(reservedTabInfo.tab)
      paymentTabRef.current = null
      if (err.response?.data?.code === 'PRICE_CHANGED') {
        if (!direct && cart.fetchCart) cart.fetchCart().catch(() => {})
        showToast(err.response?.data?.message || 'Giá đơn hàng đã thay đổi. Vui lòng xác nhận lại tổng tiền mới.', 'warning')
      } else if (err.response?.data?.code === 'OUT_OF_STOCK') {
        if (!direct && cart.fetchCart) cart.fetchCart().catch(() => {})
        showToast(err.response?.data?.message || 'Sản phẩm trong giỏ đã hết hàng trong kho.', 'error')
      } else {
        if (err.validationErrors) {
          setErrors(err.validationErrors)
        }
        showToast(err.message || 'Không thể tạo đơn hàng, vui lòng thử lại', 'error')
      }
    } finally {
      submittingRef.current = false
      setSubmitting(false)
    }
  }

  if (activePaymentSession) {
    return (
      <PaymentWaitingPanel
        gateway={activePaymentSession.gateway}
        orderId={activePaymentSession.orderId}
        initialOrder={activePaymentSession.order}
        initialPayment={activePaymentSession.paymentData}
        initialPopupBlocked={activePaymentSession.popupBlocked}
        initialTabOpened={activePaymentSession.tabOpened}
        initialCreateError={activePaymentSession.createError}
        externalTabRef={paymentTabRef}
        checkoutSnapshot={activePaymentSession.checkoutSnapshot}
        onClearSession={() => setActivePaymentSession(null)}
      />
    )
  }

  if (direct && quoteLoading) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center">
        <Spinner size="lg" />
      </div>
    )
  }

  if (direct && quoteError && !quote) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-16">
        <ErrorState
          message={quoteError}
          onRetry={() => setQuoteReloadKey((current) => current + 1)}
        />
      </div>
    )
  }

  if (!direct && cart.loading) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center">
        <Spinner size="lg" />
      </div>
    )
  }

  if (!direct && cart.error) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-16">
        <ErrorState message={cart.error} onRetry={() => cart.fetchCart().catch(() => {})} />
      </div>
    )
  }

  if (cartItems.length === 0) {
    return (
      <div className="max-w-4xl mx-auto px-4 py-16 text-center space-y-4">
        <span className="material-symbols-outlined text-6xl text-outline">shopping_bag</span>
        <h2 className="text-xl font-bold text-on-surface">Giỏ hàng trống</h2>
        <p className="text-sm text-on-surface-variant">Vui lòng thêm sản phẩm vào giỏ trước khi thanh toán.</p>
        <Link to="/products" className="inline-block text-primary hover:underline">
          Quay lại cửa hàng
        </Link>
      </div>
    )
  }

  return (
    <form onSubmit={handleSubmit}>
      <ClientCheckoutBlueprint
        submitting={submitting}
        addressSlot={
          <div className="bg-surface-container rounded-2xl border border-outline-variant/20 p-6 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-base font-bold text-on-surface">
                <span className="material-symbols-outlined text-primary text-xl">local_shipping</span>
                Thông tin nhận hàng
              </div>
              {user && (
                <Link
                  to="/account/addresses"
                  target="_blank"
                  className="text-xs text-primary hover:underline flex items-center gap-1"
                >
                  <span className="material-symbols-outlined text-xs">edit_note</span>
                  Quản lý sổ địa chỉ
                </Link>
              )}
            </div>

            {/* 1-Click Saved Addresses Selector */}
            {savedAddresses.length > 0 && (
              <div className="space-y-3">
                <p className="text-xs font-semibold text-outline uppercase tracking-wider">
                  Chọn địa chỉ đã lưu (1-Click):
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {savedAddresses.map((addr) => {
                    const isSelected = !useCustomAddress && selectedAddressId === addr.id
                    return (
                      <div
                        key={addr.id}
                        role="radio"
                        aria-checked={isSelected}
                        tabIndex={0}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault()
                            handleSelectSavedAddress(addr)
                          }
                        }}
                        onClick={() => handleSelectSavedAddress(addr)}
                        className={[
                          'p-3.5 rounded-xl border text-xs cursor-pointer transition-all flex flex-col justify-between relative active:scale-[0.99] focus:outline-none focus-visible:ring-2 focus-visible:ring-primary',
                          isSelected
                            ? 'bg-primary/5 border-primary ring-2 ring-primary/20 shadow-sm'
                            : 'bg-surface-container-low border-outline-variant/30 hover:border-outline',
                        ].join(' ')}
                      >
                        <div>
                          <div className="flex items-center justify-between mb-1">
                            <span className="font-bold text-on-surface">{addr.full_name}</span>
                            {addr.label && (
                              <span className="text-[10px] bg-surface-container-high px-1.5 py-0.5 rounded text-outline font-medium">
                                {addr.label}
                              </span>
                            )}
                          </div>
                          <p className="text-outline font-mono mb-1">{addr.phone}</p>
                          <p className="text-on-surface-variant line-clamp-2">
                            {addr.address_line}, {addr.ward ? `${addr.ward}, ` : ''}{addr.district ? `${addr.district}, ` : ''}{addr.city}
                          </p>
                        </div>
                        {isSelected && (
                          <div className="mt-2 flex items-center gap-1 text-primary font-semibold text-[11px]">
                            <span className="material-symbols-outlined text-sm">check_circle</span>
                            Giao tới địa chỉ này
                          </div>
                        )}
                      </div>
                    )
                  })}
                </div>

                <div className="pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      setUseCustomAddress(true)
                      setSelectedAddressId(null)
                    }}
                    className={[
                      'text-xs font-medium flex items-center gap-1.5 transition-colors',
                      useCustomAddress ? 'text-primary font-bold' : 'text-outline hover:text-on-surface',
                    ].join(' ')}
                  >
                    <span className="material-symbols-outlined text-sm">
                      {useCustomAddress ? 'radio_button_checked' : 'radio_button_unchecked'}
                    </span>
                    Nhập địa chỉ giao hàng khác
                  </button>
                </div>
              </div>
            )}

            {/* Inputs: Always visible or expanded when custom address */}
            <div className={`space-y-4 pt-2 ${!useCustomAddress && savedAddresses.length > 0 ? 'bg-surface-container-low/50 p-4 rounded-xl border border-outline-variant/15' : ''}`}>
              {!useCustomAddress && savedAddresses.length > 0 && (
                <p className="text-xs font-medium text-outline">
                  Thông tin được điền tự động từ địa chỉ đã chọn (có thể chỉnh sửa nếu cần):
                </p>
              )}

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <Input
                  label="Họ và tên người nhận"
                  name="recipient_name"
                  value={form.recipient_name}
                  onChange={handleChange}
                  placeholder="Nguyễn Văn A"
                  error={errors.recipient_name?.[0]}
                  required
                />
                <Input
                  label="Số điện thoại"
                  name="phone"
                  value={form.phone}
                  onChange={handleChange}
                  placeholder="0912345678"
                  error={errors.phone?.[0] || errors.recipient_phone?.[0]}
                  required
                />
                <Input
                  label="Email nhận xác nhận"
                  name="email"
                  type="email"
                  value={form.email}
                  onChange={handleChange}
                  placeholder="example@gmail.com"
                  error={errors.customer_email?.[0] || errors.email?.[0]}
                  helperText="Nhận thông báo chi tiết đơn hàng"
                />
              </div>

              <Input
                label="Địa chỉ chi tiết (số nhà, đường, phường/xã)"
                name="shipping_address"
                value={form.shipping_address}
                onChange={handleChange}
                placeholder="Số 123 đường Cầu Giấy, Phường Dịch Vọng"
                error={errors.shipping_address?.[0]}
                required
              />

              <Input
                label="Tỉnh / Thành phố"
                name="city"
                value={form.city}
                onChange={handleChange}
                placeholder="Hà Nội, TP.HCM, ..."
                error={errors.city?.[0] || errors.shipping_city?.[0]}
                required
              />

              <div className="flex flex-col gap-1">
                <label className="text-sm font-medium text-on-surface-variant">Ghi chú đơn hàng (tùy chọn)</label>
                <textarea
                  name="note"
                  value={form.note}
                  onChange={handleChange}
                  rows={2}
                  placeholder="Ví dụ: Giao giờ hành chính, gọi trước khi đến..."
                  className="w-full bg-surface-container-low text-on-surface placeholder:text-outline rounded-xl px-4 py-2.5 text-sm border border-outline-variant/50 focus:outline-none focus:ring-2 focus:ring-primary focus:border-transparent transition-all resize-none"
                />
              </div>
            </div>
          </div>
        }
        shippingMethodSlot={
          shippingMethods.length > 0 && (
            <div className="bg-surface-container rounded-2xl border border-outline-variant/20 p-6 space-y-4">
              <div className="flex items-center gap-2 text-base font-bold text-on-surface">
                <Icon name="local_shipping" size="md" className="text-primary" />
                Phương thức vận chuyển
              </div>
              <div className="space-y-2">
                {shippingMethods.map((method) => {
                  const isSelected = selectedShippingId === method.id
                  return (
                    <div
                      key={method.id}
                      role="radio"
                      aria-checked={isSelected}
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault()
                          setSelectedShippingId(method.id)
                          setShippingFee(parseFloat(method.fee) || 0)
                        }
                      }}
                      onClick={() => {
                        setSelectedShippingId(method.id)
                        setShippingFee(parseFloat(method.fee) || 0)
                      }}
                      className={[
                        'flex items-center justify-between p-4 rounded-xl border cursor-pointer transition-all active:scale-[0.99] focus:outline-none focus-visible:ring-2 focus-visible:ring-primary',
                        isSelected
                          ? 'border-primary bg-primary/5 ring-2 ring-primary/20 shadow-sm'
                          : 'border-outline-variant/30 bg-surface-container-low hover:border-outline',
                      ].join(' ')}
                    >
                      <div className="flex items-center gap-3">
                        <input
                          type="radio"
                          name="shipping_method"
                          checked={isSelected}
                          onChange={() => {
                            setSelectedShippingId(method.id)
                            setShippingFee(parseFloat(method.fee) || 0)
                          }}
                          className="text-primary focus:ring-primary w-4 h-4"
                        />
                        <div>
                          <p className="text-sm font-semibold text-on-surface">{method.name}</p>
                          {method.estimated_days && (
                            <p className="text-xs text-on-surface-variant">Dự kiến: {method.estimated_days}</p>
                          )}
                        </div>
                      </div>
                      <span className={`text-sm font-bold ${isSelected ? 'text-primary' : 'text-on-surface'}`}>
                        {parseFloat(method.fee) > 0 ? formatCurrencyVND(method.fee) : 'Miễn phí'}
                      </span>
                    </div>
                  )
                })}
              </div>
            </div>
          )
        }
        paymentMethodSlot={
          <div className="bg-surface-container rounded-2xl border border-outline-variant/20 p-6 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-base font-bold text-on-surface">
                <Icon name="payments" size="md" className="text-primary" />
                Phương thức thanh toán
              </div>
              <span className="text-xs text-outline">Bảo mật chuẩn PCI-DSS</span>
            </div>

            {!user && (
              <div className="rounded-xl bg-primary/10 border border-primary/25 px-3.5 py-2.5 text-xs text-on-surface flex items-start gap-2">
                <Icon name="info" size="xs" className="text-primary shrink-0 mt-0.5" />
                <span>
                  Khách vãng lai sử dụng phương thức <strong>Thanh toán khi nhận hàng (COD)</strong>. Vui lòng{' '}
                  <Link to="/login" state={{ from: { pathname: '/checkout' } }} className="text-primary font-semibold hover:underline">
                    đăng nhập
                  </Link>{' '}
                  nếu muốn thanh toán trực tuyến hoặc áp dụng Voucher.
                </span>
              </div>
            )}

            <div className="space-y-3">
              <div
                role="radio"
                aria-checked={form.payment_method === 'bank_transfer'}
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault()
                    setForm((prev) => ({ ...prev, payment_method: 'bank_transfer' }))
                  }
                }}
                onClick={() => setForm((prev) => ({ ...prev, payment_method: 'bank_transfer' }))}
                className={`p-4 rounded-2xl border cursor-pointer transition-all space-y-3 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary ${form.payment_method === 'bank_transfer' ? 'border-primary bg-primary/5 ring-2 ring-primary/20 shadow-md' : 'border-outline-variant/30 bg-surface-container-low hover:border-outline'}`}
              >
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <input type="radio" name="payment_method" value="bank_transfer" checked={form.payment_method === 'bank_transfer'} onChange={handleChange} className="text-primary focus:ring-primary w-4 h-4" />
                    <div>
                      <p className="text-sm font-bold text-on-surface">Chuyển khoản ngân hàng</p>
                      <p className="text-xs text-on-surface-variant">Quét VietQR, thông tin đơn hàng và số tiền được điền sẵn.</p>
                    </div>
                  </div>
                  <span className="w-10 h-10 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0"><span className="material-symbols-outlined text-2xl">account_balance</span></span>
                </div>
              </div>

              {/* Option 1: VNPay Gateway (Featured / Recommended) */}
              <div
                role="radio"
                aria-checked={form.payment_method === 'vnpay'}
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault()
                    setForm((prev) => ({ ...prev, payment_method: 'vnpay' }))
                  }
                }}
                onClick={() => setForm((prev) => ({ ...prev, payment_method: 'vnpay' }))}
                className={[
                  'p-4 rounded-2xl border cursor-pointer transition-all space-y-3 active:scale-[0.99] focus:outline-none focus-visible:ring-2 focus-visible:ring-primary',
                  form.payment_method === 'vnpay'
                    ? 'border-primary bg-primary/5 ring-2 ring-primary/20 shadow-md'
                    : 'border-outline-variant/30 bg-surface-container-low hover:border-outline',
                ].join(' ')}
              >
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <input
                      type="radio"
                      name="payment_method"
                      value="vnpay"
                      checked={form.payment_method === 'vnpay'}
                      onChange={handleChange}
                      className="text-primary focus:ring-primary w-4 h-4"
                    />
                    <div>
                      <div className="flex items-center gap-2">
                        <p className="text-sm font-bold text-on-surface">Cổng thanh toán VNPay</p>
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-blue-100 text-blue-700 dark:bg-blue-950 dark:text-blue-300">
                          Khuyên dùng
                        </span>
                      </div>
                      <p className="text-xs text-on-surface-variant">
                        Quét mã VNPAY-QR hoặc dùng Thẻ ATM / Tài khoản ngân hàng / Visa / MasterCard
                      </p>
                    </div>
                  </div>
                  <div className="w-10 h-10 rounded-xl bg-blue-600/10 text-blue-600 flex items-center justify-center shrink-0">
                    <span className="material-symbols-outlined text-2xl">qr_code_scanner</span>
                  </div>
                </div>

                {/* Badges for supported methods under VNPay */}
                <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-outline-variant/15 text-[11px]">
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-surface-container text-on-surface font-medium border border-outline-variant/20">
                    <span className="material-symbols-outlined text-sm text-primary">qr_code_2</span>
                    VNPAY-QR
                  </span>
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-surface-container text-on-surface font-medium border border-outline-variant/20">
                    <span className="material-symbols-outlined text-sm text-blue-500">credit_card</span>
                    Thẻ ATM (NCB, VCB...)
                  </span>
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-surface-container text-on-surface font-medium border border-outline-variant/20">
                    <span className="material-symbols-outlined text-sm text-amber-500">contactless</span>
                    Visa / Mastercard
                  </span>
                </div>

                {/* Informative Preview Note when selected */}
                {form.payment_method === 'vnpay' && (
                  <div className="bg-primary/10 rounded-xl p-3 text-xs text-primary flex items-start gap-2.5">
                    <span className="material-symbols-outlined text-base shrink-0 mt-0.5">info</span>
                    <div className="space-y-1 text-[11px] leading-relaxed">
                      <p className="font-semibold text-primary">Thanh toán trong cửa sổ riêng bảo mật:</p>
                      <p className="text-on-surface-variant">
                        Sau khi bấm <strong>&quot;Thanh toán qua VNPay&quot;</strong>, cổng thanh toán VNPay sẽ được mở trong một tab mới. Trang MobieX vẫn giữ nguyên để theo dõi và tự động cập nhật kết quả giao dịch.
                      </p>
                    </div>
                  </div>
                )}
              </div>

              {/* Option 2: ZaloPay Gateway */}
              <div
                role="radio"
                aria-checked={form.payment_method === 'zalopay'}
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault()
                    setForm((prev) => ({ ...prev, payment_method: 'zalopay' }))
                  }
                }}
                onClick={() => setForm((prev) => ({ ...prev, payment_method: 'zalopay' }))}
                className={[
                  'p-4 rounded-2xl border cursor-pointer transition-all space-y-3 active:scale-[0.99] focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500',
                  form.payment_method === 'zalopay'
                    ? 'border-[#009f73] bg-[#009f73]/5 ring-2 ring-[#009f73]/20 shadow-md'
                    : 'border-outline-variant/30 bg-surface-container-low hover:border-outline',
                ].join(' ')}
              >
                <div className="flex items-center gap-3">
                  <input
                    type="radio"
                    name="payment_method"
                    value="zalopay"
                    checked={form.payment_method === 'zalopay'}
                    onChange={handleChange}
                    className="text-primary focus:ring-primary w-4 h-4"
                  />
                  <div>
                    <div className="flex items-center gap-2">
                      <p className="text-sm font-bold text-on-surface">Cổng thanh toán ZaloPay</p>
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300">
                        Phổ biến
                      </span>
                    </div>
                    <p className="text-xs text-on-surface-variant">
                      Thanh toán qua Ví ZaloPay, Thẻ ATM Nội Địa hoặc Thẻ Visa / Mastercard
                    </p>
                  </div>
                </div>

                {/* Badges */}
                <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-outline-variant/15 text-[11px]">
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-surface-container text-on-surface font-medium border border-outline-variant/20">
                    <span className="material-symbols-outlined text-sm" style={{ color: '#009f73' }}>account_balance_wallet</span>
                    Ví ZaloPay
                  </span>
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-surface-container text-on-surface font-medium border border-outline-variant/20">
                    <span className="material-symbols-outlined text-sm" style={{ color: '#009f73' }}>credit_card</span>
                    ATM / Visa
                  </span>
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-surface-container text-on-surface font-medium border border-outline-variant/20">
                    <span className="material-symbols-outlined text-sm" style={{ color: '#009f73' }}>lock</span>
                    Bảo mật SSL
                  </span>
                </div>

                {/* Info note when selected */}
                {form.payment_method === 'zalopay' && (
                  <div className="rounded-xl p-3 text-xs flex items-start gap-2.5" style={{ backgroundColor: 'rgba(0,159,115,0.1)' }}>
                    <span className="material-symbols-outlined text-base shrink-0 mt-0.5" style={{ color: '#009f73' }}>info</span>
                    <div className="space-y-1 text-[11px] leading-relaxed">
                      <p className="font-semibold" style={{ color: '#009f73' }}>Thanh toán trong cửa sổ riêng bảo mật:</p>
                      <p className="text-on-surface-variant">
                        Sau khi bấm <strong>&quot;Thanh toán qua ZaloPay&quot;</strong>, cổng thanh toán ZaloPay sẽ mở trong tab mới. Trang MobieX vẫn giữ nguyên để tự động cập nhật trạng thái đơn hàng khi hoàn tất.
                      </p>
                    </div>
                  </div>
                )}
              </div>

              {/* Option 3: MoMo Gateway */}
              <div
                role="radio"
                aria-checked={form.payment_method === 'momo'}
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault()
                    setForm((prev) => ({ ...prev, payment_method: 'momo' }))
                  }
                }}
                onClick={() => setForm((prev) => ({ ...prev, payment_method: 'momo' }))}
                className={[
                  'p-4 rounded-2xl border cursor-pointer transition-all space-y-3 active:scale-[0.99] focus:outline-none focus-visible:ring-2 focus-visible:ring-pink-500',
                  form.payment_method === 'momo'
                    ? 'border-[#a50064] bg-[#a50064]/5 ring-2 ring-[#a50064]/20 shadow-md'
                    : 'border-outline-variant/30 bg-surface-container-low hover:border-outline',
                ].join(' ')}
              >
                <div className="flex items-center gap-3">
                  <input
                    type="radio"
                    name="payment_method"
                    value="momo"
                    checked={form.payment_method === 'momo'}
                    onChange={handleChange}
                    className="text-pink-600 focus:ring-pink-500 w-4 h-4"
                  />
                  <div>
                    <div className="flex items-center gap-2">
                      <p className="text-sm font-bold text-on-surface">Cổng thanh toán Ví MoMo</p>
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-pink-100 text-pink-700 dark:bg-pink-950 dark:text-pink-300">
                        Ví điện tử phổ biến
                      </span>
                    </div>
                    <p className="text-xs text-on-surface-variant">
                      Thanh toán qua Ví MoMo, Quét mã QR hoặc Thẻ ngân hàng liên kết
                    </p>
                  </div>
                </div>

                {/* Badges */}
                <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-outline-variant/15 text-[11px]">
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-surface-container text-on-surface font-medium border border-outline-variant/20">
                    <span className="material-symbols-outlined text-sm" style={{ color: '#a50064' }}>account_balance_wallet</span>
                    Ví MoMo
                  </span>
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-surface-container text-on-surface font-medium border border-outline-variant/20">
                    <span className="material-symbols-outlined text-sm" style={{ color: '#a50064' }}>qr_code_2</span>
                    MoMo QR Code
                  </span>
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-surface-container text-on-surface font-medium border border-outline-variant/20">
                    <span className="material-symbols-outlined text-sm text-blue-500">credit_card</span>
                    Thẻ ATM / Quốc tế
                  </span>
                </div>

                {/* Info note when selected */}
                {form.payment_method === 'momo' && (
                  <div className="rounded-xl p-3 text-xs flex items-start gap-2.5" style={{ backgroundColor: 'rgba(165,0,100,0.08)' }}>
                    <span className="material-symbols-outlined text-base shrink-0 mt-0.5" style={{ color: '#a50064' }}>info</span>
                    <div className="space-y-1 text-[11px] leading-relaxed">
                      <p className="font-semibold" style={{ color: '#a50064' }}>Thanh toán trong cửa sổ riêng bảo mật:</p>
                      <p className="text-on-surface-variant">
                        Sau khi bấm <strong>&quot;Thanh toán qua Ví MoMo&quot;</strong>, cổng thanh toán Ví MoMo sẽ mở trong tab mới (kèm mã QR thanh toán nhanh). Trang MobieX vẫn giữ nguyên để theo dõi kết quả.
                      </p>
                    </div>
                  </div>
                )}
              </div>

              {/* Option 4: Cash On Delivery (COD) */}
              <div
                role="radio"
                aria-checked={form.payment_method === 'cod'}
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault()
                    setForm((prev) => ({ ...prev, payment_method: 'cod' }))
                  }
                }}
                onClick={() => setForm((prev) => ({ ...prev, payment_method: 'cod' }))}
                className={[
                  'p-4 rounded-2xl border cursor-pointer transition-all space-y-2 active:scale-[0.99] focus:outline-none focus-visible:ring-2 focus-visible:ring-primary',
                  form.payment_method === 'cod'
                    ? 'border-primary bg-primary/5 ring-2 ring-primary/20 shadow-md'
                    : 'border-outline-variant/30 bg-surface-container-low hover:border-outline',
                ].join(' ')}
              >
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <input
                      type="radio"
                      name="payment_method"
                      value="cod"
                      checked={form.payment_method === 'cod'}
                      onChange={handleChange}
                      className="text-primary focus:ring-primary w-4 h-4"
                    />
                    <div>
                      <p className="text-sm font-bold text-on-surface">Thanh toán khi nhận hàng (COD)</p>
                      <p className="text-xs text-on-surface-variant">
                        Kiểm tra hàng trước khi thanh toán tiền mặt cho nhân viên giao hàng
                      </p>
                    </div>
                  </div>
                  <div className="w-10 h-10 rounded-xl bg-surface-container-high text-on-surface-variant flex items-center justify-center shrink-0">
                    <span className="material-symbols-outlined text-2xl">local_shipping</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        }
        orderReviewSlot={
          <div className="bg-surface-container rounded-2xl border border-outline-variant/20 p-6 space-y-6">
            <h2 className="text-lg font-bold text-on-surface">Chi tiết đơn hàng</h2>

            {/* Items list */}
            <div className="divide-y divide-outline-variant/10 max-h-64 overflow-y-auto pr-1">
              {cartItems.map((item) => {
                const variant = item.variant || item.product_variant || {}
                const product = variant.product || item.product || {}
                const price = item.price ?? variant.price ?? 0

                return (
                  <div key={item.id} className="py-3 flex items-center gap-3">
                    <div className="w-12 h-12 bg-surface-container-high rounded-lg overflow-hidden shrink-0 flex items-center justify-center p-1">
                      {variant.image_url || product.thumbnail ? (
                        <img
                          src={variant.image_url || product.thumbnail}
                          alt={product.name}
                          className="w-full h-full object-contain"
                        />
                      ) : (
                        <span className="material-symbols-outlined text-xl text-outline">devices</span>
                      )}
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-xs font-semibold text-on-surface truncate">{product.name}</p>
                      <p className="text-[11px] text-outline">
                        x{item.quantity} • {formatVariantLabel(variant)}
                      </p>
                    </div>
                    <span className="text-xs font-bold text-on-surface shrink-0">
                      {formatCurrencyVND(price * item.quantity)}
                    </span>
                  </div>
                )
              })}
            </div>

            {user && <VoucherWallet onSelect={setCouponInput} />}
            {/* Coupon Section */}
            <div className="pt-4 border-t border-outline-variant/10 space-y-2">
              <label className="text-xs font-semibold text-on-surface-variant uppercase tracking-wider block">
                Mã giảm giá
              </label>

              {!user ? (
                <div className="flex items-center justify-between gap-2 rounded-xl bg-surface-container-low border border-outline-variant/25 px-3 py-2 text-xs text-on-surface-variant">
                  <span className="flex items-center gap-1.5">
                    <Icon name="lock" size="xs" className="text-primary shrink-0" />
                    Đăng nhập để sử dụng mã giảm giá (Voucher).
                  </span>
                  <Link
                    to="/login"
                    state={{ from: { pathname: '/checkout' } }}
                    className="text-primary font-semibold hover:underline shrink-0"
                  >
                    Đăng nhập
                  </Link>
                </div>
              ) : cartSummary.couponCode ? (
                <div className="flex items-center justify-between bg-secondary-container/10 border border-secondary/20 rounded-xl px-3 py-2">
                  <div className="flex items-center gap-1.5 text-xs text-secondary font-semibold">
                    <span className="material-symbols-outlined text-sm">check_circle</span>
                    <span>Mã: {cartSummary.couponCode}</span>
                    <span className="text-[11px] font-normal text-on-surface-variant">
                      (-{formatCurrencyVND(cartSummary.discount)})
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={handleClearCoupon}
                    className="text-xs text-outline hover:text-error active:scale-95 cursor-pointer transition-all font-medium focus:outline-none focus-visible:ring-1 focus-visible:ring-error rounded"
                  >
                    Bỏ mã
                  </button>
                </div>
              ) : (
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={couponInput}
                    onChange={(e) => setCouponInput(e.target.value.toUpperCase())}
                    placeholder="Nhập mã voucher..."
                    className="flex-1 bg-surface-container-low text-on-surface placeholder:text-outline rounded-xl px-3 py-2 text-xs border border-outline-variant/40 focus:outline-none focus:ring-2 focus:ring-primary uppercase font-mono"
                  />
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    loading={applyingCoupon}
                    onClick={handleApplyCoupon}
                  >
                    Áp dụng
                  </Button>
                </div>
              )}

              {user && cartSummary.couponInvalidReason && (
                <div className="flex items-start gap-1.5 text-xs text-amber-700 dark:text-amber-300 bg-amber-500/10 border border-amber-500/20 rounded-xl px-3 py-2">
                  <span className="material-symbols-outlined text-sm shrink-0 mt-0.5">warning</span>
                  <span>{cartSummary.couponInvalidReason}</span>
                </div>
              )}
            </div>

            {/* Calculations */}
            <div className="space-y-2.5 pt-4 border-t border-outline-variant/10 text-sm">
              <div className="flex justify-between text-on-surface-variant">
                <span>Tạm tính</span>
                <span className="text-on-surface font-medium">{formatCurrencyVND(cartSummary.subtotal)}</span>
              </div>

              {cartSummary.discount > 0 && (
                <div className="flex justify-between text-secondary font-semibold">
                  <span>Giảm giá ({cartSummary.couponCode})</span>
                  <span>-{formatCurrencyVND(cartSummary.discount)}</span>
                </div>
              )}

              <div className="flex justify-between text-on-surface-variant">
                <span>Vận chuyển ({shippingMethods.find((m) => m.id === selectedShippingId)?.name || 'Tiêu chuẩn'})</span>
                <span className={shippingFee > 0 ? 'text-on-surface font-medium' : 'text-secondary font-medium'}>
                  {shippingFee > 0 ? formatCurrencyVND(shippingFee) : 'Miễn phí'}
                </span>
              </div>

              <div className="pt-3 border-t border-outline-variant/10 flex justify-between items-baseline">
                <span className="text-base font-bold text-on-surface">Tổng thanh toán</span>
                <span className="text-2xl font-extrabold text-primary">
                  {formatCurrencyVND(Math.max(0, (cartSummary.subtotal || 0) - (cartSummary.discount || 0)) + shippingFee)}
                </span>
              </div>
            </div>

            <Button
              type="submit"
              variant="primary"
              size="lg"
              className="w-full"
              loading={submitting}
            >
              {form.payment_method === 'bank_transfer'
                ? 'Tạo đơn và hiển thị QR ngân hàng'
                : form.payment_method === 'vnpay'
                ? 'Thanh toán qua VNPay'
                : form.payment_method === 'zalopay'
                  ? 'Thanh toán qua ZaloPay'
                  : form.payment_method === 'momo'
                    ? 'Thanh toán qua Ví MoMo'
                    : 'Hoàn tất đặt hàng'}
            </Button>

            <p className="text-[11px] text-outline text-center">
              Bằng việc bấm đặt hàng, bạn đồng ý với Điều khoản dịch vụ và Chính sách của MobieX.
            </p>
          </div>
        }
      />
    </form>
  )
}
