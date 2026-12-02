// src/features/admin/AdminOrderDetailPage.jsx
// Admin order detail management with strict state machine workflow transition controls.

import { useEffect, useState } from 'react'
import { useParams, Link } from 'react-router-dom'
import axiosClient from '../../api/axiosClient'
import EP from '../../api/endpoints'
import { formatCurrencyVND } from '../../utils/formatCurrencyVND'
import { formatDateTime } from '../../utils/formatDate'
import { useToast } from '../../contexts/ToastContext'
import { getProviderTransactionReference } from './paymentRefundReference'
import { useAuth } from '../../contexts/AuthContext'
import {
  Badge,
  Button,
  Input,
  Select,
  Spinner,
  Modal,
  Icon,
} from '../../design-system'

const STATUS_CONFIG = {
  pending: { label: 'Chờ xác nhận', variant: 'pending' },
  confirmed: { label: 'Đã xác nhận', variant: 'info' },
  processing: { label: 'Đang chuẩn bị hàng', variant: 'info' },
  shipping: { label: 'Đang giao hàng (Xuất kho)', variant: 'warning' },
  received: { label: 'Khách đã nhận hàng', variant: 'info' },
  delivered: { label: 'Giao hàng thành công', variant: 'success' },
  cancelled: { label: 'Đã hủy (Giải phóng kho)', variant: 'error' },
}

// Strict one-way state machine
const VALID_TRANSITIONS = {
  pending: ['confirmed', 'cancelled'],
  confirmed: ['processing', 'cancelled'],
  processing: ['shipping', 'cancelled'],
  shipping: [],
  received: ['delivered'],
  delivered: [],
  cancelled: [],
}

export default function AdminOrderDetailPage() {
  const { id } = useParams()
  const { showToast } = useToast()
  const { hasPermission, isAdmin } = useAuth()

  const [order, setOrder] = useState(null)
  const [loading, setLoading] = useState(true)

  // Status transition state
  const [nextStatus, setNextStatus] = useState('')
  const [transitionNote, setTransitionNote] = useState('')
  const [updating, setUpdating] = useState(false)
  const [verifyingGateway, setVerifyingGateway] = useState(false)
  const [simulatingPayment, setSimulatingPayment] = useState(false)
  const [bankConfirmForm, setBankConfirmForm] = useState({
    transaction_no: '',
    received_amount: '',
    note: '',
    confirm_amount_mismatch: false,
  })
  const [confirmingBankTransfer, setConfirmingBankTransfer] = useState(false)
  const [carrierForm, setCarrierForm] = useState({
    proof: '',
    waiting_hours: '72',
    note: '',
  })
  const [confirmingCarrierDelivery, setConfirmingCarrierDelivery] = useState(false)
  const [refundDrafts, setRefundDrafts] = useState({})
  const [savingRefundPaymentId, setSavingRefundPaymentId] = useState(null)
  const [gatewayRefundPaymentId, setGatewayRefundPaymentId] = useState(null)
  const [refreshingGatewayRefundPaymentId, setRefreshingGatewayRefundPaymentId] = useState(null)

  // Shipper assignment state
  const [shippers, setShippers] = useState([])
  const [selectedShipperId, setSelectedShipperId] = useState('')
  const [shipperNote, setShipperNote] = useState('')
  const [assigningShipper, setAssigningShipper] = useState(false)

  // Recipient modal state
  const [showRecipientModal, setShowRecipientModal] = useState(false)
  const [recipientForm, setRecipientForm] = useState({
    recipient_name: '',
    recipient_phone: '',
    shipping_address_line: '',
    shipping_ward_name: '',
    shipping_province_name: '',
    note: '',
  })
  const [savingRecipient, setSavingRecipient] = useState(false)

  const fetchOrder = () => {
    setLoading(true)
    axiosClient
      .get(EP.ADMIN_ORDER_DETAIL(id))
      .then(({ data }) => {
        const ord = data.data ?? data
        setOrder(ord)
        setSelectedShipperId(ord.shipper_id ? String(ord.shipper_id) : '')
        setBankConfirmForm({
          transaction_no: '',
          received_amount: String(Math.round(Number(ord.total_amount ?? ord.total ?? 0))),
          note: '',
          confirm_amount_mismatch: false,
        })
        // Reset next status selection
        const available = VALID_TRANSITIONS[ord.status] || []
        setNextStatus(available[0] || '')
      })
      .catch((err) => showToast(err.message || 'Không thể tải thông tin đơn hàng', 'error'))
      .finally(() => setLoading(false))
  }

  useEffect(() => {
    fetchOrder()
  }, [id])

  useEffect(() => {
    axiosClient
      .get(EP.ADMIN_USERS, { params: { role: 'shipper', status: 'active', per_page: 50 } })
      .then(({ data }) => {
        const payload = data.data ?? data
        const list = Array.isArray(payload) ? payload : (payload.data ?? [])
        setShippers(list)
      })
      .catch(() => setShippers([]))
  }, [])

  const handleUpdateStatus = async (e) => {
    e.preventDefault()
    if (!nextStatus) return

    setUpdating(true)
    try {
      await axiosClient.patch(EP.ADMIN_ORDER_STATUS(id), {
        status: nextStatus,
        note: transitionNote.trim() || undefined,
      })
      showToast(`Đã chuyển trạng thái đơn hàng sang: ${STATUS_CONFIG[nextStatus]?.label || nextStatus}`, 'success')
      setTransitionNote('')
      fetchOrder()
    } catch (err) {
      showToast(err.message || 'Không thể cập nhật trạng thái đơn hàng', 'error')
    } finally {
      setUpdating(false)
    }
  }

  const handleAdminVerifyGateway = async () => {
    if (!order?.id || verifyingGateway) return
    setVerifyingGateway(true)
    try {
      const { data } = await axiosClient.post(EP.ADMIN_ORDER_VERIFY_PAYMENT(order.id), {}, { timeout: 15000 })
      const resData = data.data ?? data
      if (resData?.payment_status === 'paid') {
        showToast('Cổng thanh toán đã xác nhận đơn hàng thanh toán thành công!', 'success')
      } else if (resData?.payment_status === 'failed') {
        showToast(data.message || 'Cổng thanh toán báo giao dịch không thành công.', 'warning')
      } else {
        showToast(data.message || 'Chưa nhận được xác nhận thanh toán từ cổng.', 'info')
      }
      fetchOrder()
    } catch (err) {
      showToast(err.message || 'Không thể đối soát trạng thái với cổng thanh toán.', 'error')
    } finally {
      setVerifyingGateway(false)
    }
  }

  const handleSimulatePayment = async (action) => {
    const endpoint = order.payment_method === 'momo'
      ? EP.ADMIN_SIMULATE_MOMO_PAYMENT
      : EP.ADMIN_SIMULATE_BANK_PAYMENT
    setSimulatingPayment(true)
    try {
      await axiosClient.post(endpoint, { order_id: order.id, action })
      showToast(action === 'success' ? 'Đã mô phỏng thanh toán thành công.' : 'Đã mô phỏng giao dịch thất bại.', action === 'success' ? 'success' : 'info')
      fetchOrder()
    } catch (err) {
      showToast(err.message || 'Không thể mô phỏng thanh toán.', 'error')
    } finally {
      setSimulatingPayment(false)
    }
  }

  const handleConfirmBankTransfer = async (event) => {
    event.preventDefault()
    if (!order) return

    const expectedTotal = Math.round(Number(order.total_amount ?? order.total ?? 0))
    const receivedVal = bankConfirmForm.received_amount !== ''
      ? Number(bankConfirmForm.received_amount)
      : expectedTotal
    const hasMismatch = Number.isFinite(receivedVal) && Math.abs(receivedVal - expectedTotal) >= 1

    if (hasMismatch && !bankConfirmForm.confirm_amount_mismatch) {
      showToast('Số tiền thực nhận không khớp tổng tiền đơn hàng. Vui lòng kiểm tra hoặc xác nhận chênh lệch.', 'warning')
      return
    }

    setConfirmingBankTransfer(true)
    try {
      const { data } = await axiosClient.post(EP.ADMIN_CONFIRM_BANK_TRANSFER(order.id), {
        transaction_no: bankConfirmForm.transaction_no.trim() || undefined,
        received_amount: receivedVal,
        note: bankConfirmForm.note.trim() || undefined,
        confirm_amount_mismatch: Boolean(bankConfirmForm.confirm_amount_mismatch),
      })
      showToast(
        data.message || 'Xác nhận thanh toán chuyển khoản ngân hàng thành công.',
        data.amount_mismatch ? 'warning' : 'success',
      )
      fetchOrder()
    } catch (err) {
      const msg = err.response?.data?.message || err.message || 'Không thể xác nhận thanh toán chuyển khoản.'
      showToast(msg, 'error')
    } finally {
      setConfirmingBankTransfer(false)
    }
  }

  const handleConfirmCarrierDelivery = async (event) => {
    event.preventDefault()
    if (!carrierForm.proof.trim()) {
      showToast('Vui lòng nhập căn cứ/mã vận đơn giao hàng thành công từ ĐVVC.', 'error')
      return
    }
    setConfirmingCarrierDelivery(true)
    try {
      const { data } = await axiosClient.post(EP.ADMIN_CONFIRM_CARRIER_DELIVERY(order.id), {
        proof: carrierForm.proof.trim(),
        waiting_hours: Number(carrierForm.waiting_hours || 72),
        note: carrierForm.note.trim() || undefined,
      })
      showToast(data.message || 'Đã ghi nhận giao hàng thành công từ ĐVVC.', 'success')
      setCarrierForm({ proof: '', waiting_hours: '72', note: '' })
      fetchOrder()
    } catch (err) {
      const msg = err.response?.data?.message || err.message || 'Không thể ghi nhận giao hàng ĐVVC.'
      showToast(msg, 'error')
    } finally {
      setConfirmingCarrierDelivery(false)
    }
  }

  const handleConfirmRefund = async (event, payment) => {
    event.preventDefault()
    const draft = refundDrafts[payment.id] || {}
    setSavingRefundPaymentId(payment.id)
    try {
      await axiosClient.post(EP.ADMIN_CONFIRM_PAYMENT_REFUND(payment.id), {
        refund_transaction_id: draft.transactionId,
        refund_amount: payment.amount,
        refund_note: draft.note,
      })
      showToast('Đã ghi nhận giao dịch hoàn tiền đã thực hiện trên cổng thanh toán.', 'success')
      fetchOrder()
    } catch (err) {
      showToast(err.message || 'Không thể ghi nhận đối soát hoàn tiền.', 'error')
    } finally {
      setSavingRefundPaymentId(null)
    }
  }

  const handleGatewayRefund = async (payment) => {
    const note = refundDrafts[payment.id]?.note?.trim()
    if (!note || note.length < 5) {
      showToast('Nhập lý do hoàn tiền (ít nhất 5 ký tự) trước khi gửi cổng thanh toán.', 'error')
      return
    }
    setGatewayRefundPaymentId(payment.id)
    try {
      const { data } = await axiosClient.post(EP.ADMIN_REQUEST_PAYMENT_REFUND(payment.id), { note })
      showToast(data.message || 'Đã gửi yêu cầu hoàn tiền.', data.data?.status === 'succeeded' ? 'success' : 'info')
      fetchOrder()
    } catch (err) {
      showToast(err.message || 'Không thể gửi yêu cầu hoàn tiền.', 'error')
      fetchOrder()
    } finally {
      setGatewayRefundPaymentId(null)
    }
  }

  const handleRefreshGatewayRefund = async (payment) => {
    setRefreshingGatewayRefundPaymentId(payment.id)
    try {
      const { data } = await axiosClient.post(EP.ADMIN_REFRESH_PAYMENT_REFUND(payment.id))
      showToast(data.message || 'Đã cập nhật trạng thái hoàn tiền.', data.data?.status === 'succeeded' ? 'success' : 'info')
      fetchOrder()
    } catch (err) {
      showToast(err.message || 'Không thể truy vấn trạng thái hoàn tiền.', 'error')
    } finally {
      setRefreshingGatewayRefundPaymentId(null)
    }
  }

  const handleAssignShipper = async (e) => {
    e.preventDefault()
    if (!selectedShipperId) {
      showToast('Vui lòng chọn nhân viên giao hàng', 'warning')
      return
    }
    setAssigningShipper(true)
    try {
      await axiosClient.post(EP.ADMIN_ORDER_ASSIGN_SHIPPER(id), {
        shipper_id: Number(selectedShipperId),
        note: shipperNote.trim() || undefined,
      })
      showToast('Phân công nhân viên giao hàng thành công', 'success')
      setShipperNote('')
      fetchOrder()
    } catch (err) {
      showToast(err.message || 'Không thể phân công shipper', 'error')
    } finally {
      setAssigningShipper(false)
    }
  }

  const openRecipientModal = () => {
    setRecipientForm({
      recipient_name: order.recipient_name || order.shipping_name || '',
      recipient_phone: order.recipient_phone || order.shipping_phone || '',
      shipping_address_line: order.shipping_address_line || '',
      shipping_ward_name: order.shipping_ward_name || '',
      shipping_province_name: order.shipping_province_name || '',
      note: '',
    })
    setShowRecipientModal(true)
  }

  const handleSaveRecipient = async (e) => {
    e.preventDefault()
    setSavingRecipient(true)
    try {
      await axiosClient.patch(EP.ADMIN_ORDER_UPDATE_RECIPIENT(id), recipientForm)
      showToast('Cập nhật thông tin người nhận thành công', 'success')
      setShowRecipientModal(false)
      fetchOrder()
    } catch (err) {
      showToast(err.message || 'Không thể cập nhật người nhận', 'error')
    } finally {
      setSavingRecipient(false)
    }
  }

  const handlePrintOrder = () => {
    window.open(`/api/admin/orders/${id}/print`, '_blank')
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[60vh]">
        <Spinner size="lg" />
      </div>
    )
  }

  if (!order) {
    return (
      <div className="max-w-md mx-auto px-4 py-20 text-center space-y-4">
        <span className="material-symbols-outlined text-6xl text-outline">error</span>
        <h2 className="text-xl font-bold text-on-surface">Không tìm thấy đơn hàng</h2>
        <Link to="/admin/orders" className="text-primary hover:underline">
          Quay lại danh sách quản lý
        </Link>
      </div>
    )
  }

  const cfg = STATUS_CONFIG[order.status] || { label: order.status, variant: 'neutral' }
  const allowedNext = VALID_TRANSITIONS[order.status] || []
  const items = order.items ?? []
  const histories = order.status_histories ?? []

  return (
    <div className="space-y-6">
      {/* Top Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <nav className="flex items-center gap-2 text-xs text-on-surface-variant mb-1">
            <Link to="/admin/orders" className="hover:text-on-surface">Quản lý đơn hàng</Link>
            <span>/</span>
            <span className="font-mono text-on-surface">#{order.order_code || order.id}</span>
          </nav>
          <h1 className="text-2xl font-bold text-on-surface flex items-center gap-3">
            Đơn hàng <span className="font-mono text-primary">#{order.order_code || order.id}</span>
            <Badge variant={cfg.variant}>{cfg.label}</Badge>
          </h1>
        </div>
        <div className="flex items-center gap-2">
          <Button type="button" variant="outline" size="sm" onClick={handlePrintOrder}>
            <span className="material-symbols-outlined text-sm">print</span>
            In phiếu đơn hàng
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Info, Items, Timeline (8 cols) */}
        <div className="lg:col-span-8 space-y-6">
          {/* Customer & Shipping Summary */}
          <div className="bg-surface-container rounded-2xl border border-outline-variant/20 p-6 space-y-6">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pb-6 border-b border-outline-variant/15">
              {/* Buyer info */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-bold text-primary uppercase tracking-wider flex items-center gap-1.5">
                    <span className="material-symbols-outlined text-base">person</span>
                    Người đặt hàng (Buyer)
                  </h3>
                  <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-surface-container-high text-on-surface-variant">
                    {order.user_id ? 'Tài khoản đăng ký' : 'Khách vãng lai'}
                  </span>
                </div>
                <p className="text-sm font-semibold text-on-surface">{order.buyer?.name || order.user?.name || 'Khách vãng lai'}</p>
                <p className="text-xs text-on-surface-variant flex items-center gap-1">
                  <span className="material-symbols-outlined text-xs text-outline">call</span>
                  {order.buyer?.phone || order.user?.phone || '—'}
                </p>
                <p className="text-xs text-on-surface-variant flex items-center gap-1">
                  <span className="material-symbols-outlined text-xs text-outline">mail</span>
                  {order.buyer?.email || order.user?.email || order.customer_email || '—'}
                </p>
                {order.user_id && (
                  <p className="text-[11px] text-outline font-mono">User ID: #{order.user_id}</p>
                )}
              </div>

              {/* Recipient info */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-bold text-secondary uppercase tracking-wider flex items-center gap-1.5">
                    <span className="material-symbols-outlined text-base">local_shipping</span>
                    Người nhận hàng (Recipient)
                  </h3>
                  {['pending', 'confirmed', 'processing'].includes(order.status) && (
                    <button
                      type="button"
                      onClick={openRecipientModal}
                      className="text-xs text-primary font-semibold hover:underline flex items-center gap-1"
                    >
                      <span className="material-symbols-outlined text-xs">edit</span>
                      Sửa
                    </button>
                  )}
                </div>
                <p className="text-sm font-semibold text-on-surface">{order.recipient_name || order.shipping_name || '—'}</p>
                <p className="text-xs text-on-surface-variant flex items-center gap-1">
                  <span className="material-symbols-outlined text-xs text-outline">call</span>
                  {order.recipient_phone || order.shipping_phone || '—'}
                </p>
                <p className="text-xs text-on-surface-variant">
                  Địa chỉ: {[
                    order.shipping_address_line,
                    order.shipping_ward_name,
                    order.shipping_province_name,
                  ].filter(Boolean).join(', ') || '—'}
                </p>
                {order.shipping_latitude && order.shipping_longitude && (
                  <p className="text-[10px] text-primary/80 font-mono">
                    Tọa độ: {order.shipping_latitude}, {order.shipping_longitude}
                  </p>
                )}
                {order.note && (
                  <p className="text-xs text-outline italic">Ghi chú giao: {order.note}</p>
                )}
              </div>
            </div>

            {/* Shipper & Payment Row */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {/* Shipper info & assignment */}
              <div className="space-y-3">
                <h3 className="text-xs font-bold text-on-surface-variant uppercase tracking-wider flex items-center gap-1.5">
                  <span className="material-symbols-outlined text-base">delivery_dining</span>
                  Nhân viên vận chuyển (Shipper)
                </h3>
                {order.shipper ? (
                  <div className="bg-surface-container-low p-3 rounded-xl border border-outline-variant/30 space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-semibold text-on-surface">{order.shipper.name}</span>
                      <span className="text-[10px] px-2 py-0.5 rounded-full bg-success/15 text-success font-semibold">Đã chỉ định</span>
                    </div>
                    <p className="text-xs text-on-surface-variant">SĐT: {order.shipper.phone || '—'}</p>
                    <p className="text-xs text-on-surface-variant">Email: {order.shipper.email || '—'}</p>
                  </div>
                ) : (
                  <div className="bg-surface-container-low p-3 rounded-xl border border-dashed border-outline-variant/40 text-xs text-outline text-center">
                    Chưa phân công nhân viên giao hàng
                  </div>
                )}

                {!['delivered', 'cancelled'].includes(order.status) && (
                  <form onSubmit={handleAssignShipper} className="space-y-2 pt-2">
                    <label className="text-[11px] font-semibold text-on-surface-variant block">
                      Phân công / Đổi nhân viên giao hàng:
                    </label>
                    <select
                      value={selectedShipperId}
                      onChange={(e) => setSelectedShipperId(e.target.value)}
                      className="w-full bg-surface-container-low text-on-surface rounded-xl px-3 py-2 text-xs border border-outline-variant/40 focus:outline-none focus:ring-2 focus:ring-primary"
                    >
                      <option value="">-- Chọn Shipper ({shippers.length} nhân viên) --</option>
                      {shippers.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name} ({s.phone || s.email})
                        </option>
                      ))}
                    </select>
                    <input
                      type="text"
                      value={shipperNote}
                      onChange={(e) => setShipperNote(e.target.value)}
                      placeholder="Ghi chú phân công (tùy chọn)..."
                      className="w-full bg-surface-container-low text-on-surface text-xs rounded-xl px-3 py-2 border border-outline-variant/40"
                    />
                    <Button
                      type="submit"
                      variant="outline"
                      size="sm"
                      loading={assigningShipper}
                      disabled={!selectedShipperId || assigningShipper}
                      className="w-full"
                    >
                      <span className="material-symbols-outlined text-sm">badge</span>
                      Lưu phân công Shipper
                    </Button>
                  </form>
                )}
              </div>

              {/* Payment & Promotions */}
              <div className="space-y-2">
                <h3 className="text-xs font-bold text-on-surface-variant uppercase tracking-wider">
                  Thanh toán & Khuyến mãi
                </h3>
              <div className="flex justify-between text-xs">
                <span className="text-outline">Phương thức:</span>
                <span className="font-mono font-semibold uppercase text-on-surface">{order.payment_method || 'COD'}</span>
              </div>
              <div className="flex justify-between text-xs">
                <span className="text-outline">Trạng thái:</span>
                <span className="font-semibold text-secondary">
                  {order.payment_status === 'refunded'
                    ? 'Đã hoàn tiền'
                    : order.payment_status === 'settled' || order.payment_status === 'paid'
                      ? 'Đã thu tiền'
                      : order.payment_status === 'failed'
                        ? 'Thanh toán thất bại'
                        : 'Chưa thu tiền'}
                </span>
              </div>
              {['vnpay', 'zalopay', 'momo'].includes(order.payment_method) && order.payment_status !== 'paid' && order.status !== 'cancelled' && (isAdmin() || hasPermission('orders.manage')) && (
                <div className="pt-2 space-y-2 border-t border-outline-variant/15">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    loading={verifyingGateway}
                    disabled={verifyingGateway}
                    onClick={handleAdminVerifyGateway}
                    className="w-full text-xs"
                  >
                    <span className="material-symbols-outlined text-sm">sync</span>
                    Đối soát trạng thái với cổng {order.payment_method.toUpperCase()}
                  </Button>
                </div>
              )}
              {(order.payments || []).length > 0 && (
                <div className="pt-2 border-t border-outline-variant/15 space-y-2 text-[11px]">
                  <p className="font-semibold text-on-surface-variant">Lịch sử giao dịch & xác nhận ({order.payments.length}):</p>
                  {order.payments.slice(0, 3).map((p) => (
                    <div key={p.id} className="bg-surface-container-low rounded-lg px-2.5 py-2 space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono truncate text-on-surface">{p.transaction_code}</span>
                        <span className="text-outline shrink-0">
                          {p.status} · {p.verification_mode === 'manual_bank_transfer'
                            ? 'Xác nhận thủ công (CK)'
                            : p.status === 'success'
                              ? 'Tự động qua cổng'
                              : ((p.webhook_events || []).length > 0 ? 'Đã có Webhook' : 'Chưa xác nhận')}
                        </span>
                      </div>
                      {p.gateway_transaction_id && (
                        <p className="font-mono text-[10px] text-primary break-all">Mã GD NH/Cổng: {p.gateway_transaction_id}</p>
                      )}
                      {p.verified_by && (
                        <p className="text-[10px] text-secondary">
                          Người xác nhận: <strong>{p.verified_by.name}</strong> {p.paid_at ? `• ${formatDateTime(p.paid_at)}` : ''}
                        </p>
                      )}
                      {p.received_amount != null && Number(p.received_amount) !== Number(p.amount) && (
                        <p className="text-[10px] text-amber-500 font-semibold">
                          Thực nhận: {formatCurrencyVND(p.received_amount)} (Đơn: {formatCurrencyVND(p.amount)})
                        </p>
                      )}
                      {p.verification_note && (
                        <p className="text-[10px] text-on-surface-variant italic">Ghi chú: {p.verification_note}</p>
                      )}
                      {(p.status_histories || []).length > 0 && (
                        <div className="pt-1 border-t border-outline-variant/10 space-y-0.5">
                          {p.status_histories.slice(0, 3).map((ph) => (
                            <div key={ph.id} className="flex justify-between gap-2 text-[10px] text-outline">
                              <span>{ph.from_status || 'init'} → {ph.to_status}{ph.actor?.name ? ` (${ph.actor.name})` : ''}</span>
                              <span>{formatDateTime(ph.created_at)}</span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
              {(order.return_requests || []).length > 0 && (
                <div className="pt-2 border-t border-outline-variant/15 space-y-1.5 text-[11px]">
                  <p className="font-semibold text-primary">Yêu cầu đổi/trả ({order.return_requests.length}):</p>
                  {order.return_requests.map((r) => (
                    <div key={r.id} className="flex items-center justify-between gap-2 bg-surface-container-low rounded-lg px-2.5 py-1.5">
                      <span className="font-mono text-on-surface truncate">
                        {r.return_code} · {r.return_type === 'replacement' ? 'Đổi hàng' : 'Hoàn tiền'}
                      </span>
                      <Link to="/admin/returns" className="text-primary font-semibold hover:underline shrink-0">
                        {r.status} →
                      </Link>
                    </div>
                  ))}
                </div>
              )}
              {(order.payments || []).filter((payment) => (
                payment.refund_required
                || payment.status === 'refunded'
                || (payment.status === 'success' && order.payment_status === 'paid')
              )).map((payment) => (
                (() => {
                  const refund = payment.refunds?.[0]
                  const refundInProgress = refund && ['pending', 'processing', 'unknown'].includes(refund.status)
                  return (
                <div key={payment.id} role="alert" className="rounded-xl border border-error/30 bg-error-container/40 p-3 text-xs text-on-error-container">
                  <p className="font-bold">
                    {payment.refund_required
                      ? 'Giao dịch capture trùng — cần hoàn tiền/đối soát'
                      : payment.status === 'refunded'
                        ? 'Đã đối soát hoàn tiền'
                        : 'Giao dịch đã thu tiền — cần hoàn tiền nếu hủy đơn'}
                  </p>
                  <p className="mt-1">{payment.method?.toUpperCase()} · {formatCurrencyVND(payment.amount)}</p>
                  <p className="mt-1 break-all font-mono">
                    Mã giao dịch gốc: {getProviderTransactionReference(payment) || 'Chưa có mã giao dịch từ cổng'}
                  </p>
                  {payment.status === 'refunded' ? (
                    <div className="mt-2 space-y-1">
                      <p>Mã hoàn tiền: <span className="font-mono">{payment.refund_transaction_id}</span></p>
                      <p>Ghi nhận lúc: {formatDateTime(payment.refunded_at)}</p>
                      <p>{payment.refund_note}</p>
                    </div>
                  ) : hasPermission('orders.manage') ? (
                    <form className="mt-3 space-y-2 border-t border-error/20 pt-3" onSubmit={(event) => handleConfirmRefund(event, payment)}>
                      {refund && (
                        <div className="rounded-lg border border-outline-variant bg-surface/70 p-2">
                          <p>Yêu cầu hoàn tự động: <strong>{refund.status}</strong></p>
                          {refundInProgress && (
                            <button
                              type="button"
                              onClick={() => handleRefreshGatewayRefund(payment)}
                              disabled={refreshingGatewayRefundPaymentId === payment.id}
                              className="mt-2 rounded-lg border border-outline-variant px-3 py-2 font-semibold disabled:opacity-60"
                            >
                              {refreshingGatewayRefundPaymentId === payment.id ? 'Đang truy vấn…' : 'Truy vấn trạng thái cổng'}
                            </button>
                          )}
                          {refund.status === 'failed' && <p className="mt-1">Cổng từ chối yêu cầu. Có thể tiếp tục hoàn ngoài cổng rồi ghi nhận bên dưới.</p>}
                        </div>
                      )}
                      {!refund && ['vnpay', 'momo', 'zalopay'].includes(payment.method) && (
                        <button
                          type="button"
                          onClick={() => handleGatewayRefund(payment)}
                          disabled={gatewayRefundPaymentId === payment.id}
                          className="w-full rounded-lg bg-error px-3 py-2 font-semibold text-white disabled:opacity-60"
                        >
                          {gatewayRefundPaymentId === payment.id ? 'Đang gửi yêu cầu…' : `Gửi yêu cầu hoàn ${payment.method.toUpperCase()}`}
                        </button>
                      )}
                      {!refundInProgress && (
                      <>
                      <p className="font-semibold">Chỉ ghi nhận sau khi đã hoàn tiền thật trên cổng thanh toán.</p>
                      <input
                        required
                        maxLength={100}
                        value={refundDrafts[payment.id]?.transactionId || ''}
                        onChange={(event) => setRefundDrafts((current) => ({
                          ...current,
                          [payment.id]: { ...current[payment.id], transactionId: event.target.value },
                        }))}
                        placeholder="Mã giao dịch hoàn tiền từ cổng"
                        className="w-full rounded-lg border border-outline-variant bg-surface px-3 py-2 text-on-surface"
                      />
                      <textarea
                        required
                        minLength={5}
                        maxLength={1000}
                        value={refundDrafts[payment.id]?.note || ''}
                        onChange={(event) => setRefundDrafts((current) => ({
                          ...current,
                          [payment.id]: { ...current[payment.id], note: event.target.value },
                        }))}
                        placeholder="Ghi chú đối soát"
                        rows={2}
                        className="w-full rounded-lg border border-outline-variant bg-surface px-3 py-2 text-on-surface"
                      />
                      <button
                        type="submit"
                        disabled={savingRefundPaymentId === payment.id}
                        className="rounded-lg bg-error px-3 py-2 font-semibold text-white disabled:opacity-60"
                      >
                        {savingRefundPaymentId === payment.id ? 'Đang lưu…' : 'Ghi nhận đã hoàn tiền'}
                      </button>
                      </>
                      )}
                    </form>
                  ) : null}
                </div>
                  )
                })()
              ))}
              {order.coupon_code && (
                <div className="flex justify-between text-xs">
                  <span className="text-outline">Voucher áp dụng:</span>
                  <span className="font-mono font-bold text-secondary">{order.coupon_code}</span>
                </div>
              )}
              <div className="flex justify-between text-xs">
                <span className="text-outline">Thời gian tạo:</span>
                <span className="text-on-surface">{formatDateTime(order.created_at)}</span>
              </div>
            </div>
          </div>
        </div>

          {/* Items */}
          <div className="bg-surface-container rounded-2xl border border-outline-variant/20 p-6 space-y-4">
            <h3 className="text-sm font-bold text-on-surface uppercase tracking-wider">
              Danh sách sản phẩm ({items.length})
            </h3>
            <div className="divide-y divide-outline-variant/10">
              {items.map((item) => {
                const variant = item.variant || item.product_variant || {}
                const product = variant.product || item.product || {}
                const price = item.price ?? variant.price ?? 0

                return (
                  <div key={item.id} className="py-3 flex items-center justify-between gap-4">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-12 h-12 bg-surface-container-high rounded-xl overflow-hidden shrink-0 flex items-center justify-center p-1">
                        {variant.image_url || product.thumbnail ? (
                          <img
                            src={variant.image_url || product.thumbnail}
                            alt={item.product_name}
                            className="w-full h-full object-contain"
                          />
                        ) : (
                          <span className="material-symbols-outlined text-xl text-outline">devices</span>
                        )}
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-on-surface truncate">{item.product_name || product.name}</p>
                        <p className="text-xs text-outline font-mono">
                          SKU: {variant.sku || '—'} • SL: {item.quantity}
                        </p>
                      </div>
                    </div>

                    <div className="text-right shrink-0">
                      <p className="text-sm font-bold text-on-surface">{formatCurrencyVND(price * item.quantity)}</p>
                      <p className="text-xs text-outline">{formatCurrencyVND(price)} / cái</p>
                    </div>
                  </div>
                )
              })}
            </div>

            {/* Total breakdown */}
            <div className="pt-4 border-t border-outline-variant/10 space-y-2 text-sm max-w-xs ml-auto">
              <div className="flex justify-between text-on-surface-variant">
                <span>Tạm tính:</span>
                <span className="text-on-surface">{formatCurrencyVND(order.subtotal_amount ?? order.subtotal)}</span>
              </div>
              {Number(order.discount_amount) > 0 && (
                <div className="flex justify-between text-secondary">
                  <span>Giảm giá:</span>
                  <span>-{formatCurrencyVND(order.discount_amount)}</span>
                </div>
              )}
              <div className="flex justify-between text-base font-extrabold text-on-surface pt-2 border-t border-outline-variant/10">
                <span>Tổng cộng:</span>
                <span className="text-xl text-primary">{formatCurrencyVND(order.total_amount ?? order.total)}</span>
              </div>
            </div>
          </div>

          {/* Timeline */}
          {histories.length > 0 && (
            <div className="bg-surface-container rounded-2xl border border-outline-variant/20 p-6 space-y-4">
              <h3 className="text-sm font-bold text-on-surface uppercase tracking-wider">
                Lịch sử luồng trạng thái
              </h3>
              <div className="space-y-4">
                {histories.map((hist, idx) => (
                  <div key={idx} className="flex items-start gap-3 text-xs border-l-2 border-primary/40 pl-3">
                    <div className="flex-1">
                      <span className="font-bold text-on-surface">
                        {STATUS_CONFIG[hist.status]?.label || hist.status}
                      </span>
                      {hist.from_status && (
                        <span className="text-outline"> (từ: {STATUS_CONFIG[hist.from_status]?.label || hist.from_status})</span>
                      )}
                      {hist.note && <p className="text-on-surface-variant mt-0.5">{hist.note}</p>}
                    </div>
                    <span className="text-outline">{formatDateTime(hist.created_at)}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Recipient Changes Audit */}
          {(order.recipient_histories || []).length > 0 && (
            <div className="bg-surface-container rounded-2xl border border-outline-variant/20 p-6 space-y-4">
              <h3 className="text-sm font-bold text-on-surface uppercase tracking-wider flex items-center gap-2">
                <span className="material-symbols-outlined text-base text-secondary">history_edu</span>
                Lịch sử thay đổi người nhận ({order.recipient_histories.length})
              </h3>
              <div className="space-y-3">
                {order.recipient_histories.map((rh, idx) => (
                  <div key={idx} className="flex items-start gap-3 text-xs border-l-2 border-secondary/40 pl-3">
                    <div className="flex-1 space-y-1">
                      <p className="font-semibold text-on-surface">
                        Người nhận: <span className="text-primary">{rh.recipient_name}</span> ({rh.recipient_phone})
                      </p>
                      <p className="text-outline">
                        Cũ: {rh.old_recipient_name || '—'} ({rh.old_recipient_phone || '—'})
                      </p>
                      {rh.note && <p className="text-on-surface-variant italic">Lý do: {rh.note}</p>}
                    </div>
                    <span className="text-outline">{formatDateTime(rh.created_at)}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Shipper Assignment Audit */}
          {(order.assignment_histories || []).length > 0 && (
            <div className="bg-surface-container rounded-2xl border border-outline-variant/20 p-6 space-y-4">
              <h3 className="text-sm font-bold text-on-surface uppercase tracking-wider flex items-center gap-2">
                <span className="material-symbols-outlined text-base text-primary">local_shipping</span>
                Lịch sử phân công Shipper ({order.assignment_histories.length})
              </h3>
              <div className="space-y-3">
                {order.assignment_histories.map((ah, idx) => (
                  <div key={idx} className="flex items-start gap-3 text-xs border-l-2 border-primary/40 pl-3">
                    <div className="flex-1 space-y-1">
                      <p className="font-semibold text-on-surface">
                        Chỉ định: <span className="text-primary">{ah.shipper?.name || 'Shipper #' + ah.shipper_id}</span>
                        {ah.previous_shipper && (
                          <span className="text-outline"> (Thay thế: {ah.previous_shipper.name})</span>
                        )}
                      </p>
                      {ah.note && <p className="text-on-surface-variant italic">Ghi chú: {ah.note}</p>}
                    </div>
                    <span className="text-outline">{formatDateTime(ah.created_at)}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Right: State Machine Workflow Controls (4 cols) */}
        <div className="lg:col-span-4 space-y-6">
          {order.payment_method === 'bank_transfer' &&
            order.payment_status !== 'paid' &&
            !['cancelled', 'delivered'].includes(order.status) &&
            (isAdmin() || hasPermission('orders.manage')) && (
              <div className="bg-primary/5 rounded-2xl border border-primary/30 p-5 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-bold text-on-surface flex items-center gap-1.5">
                      <span className="material-symbols-outlined text-primary text-base">account_balance</span>
                      Xác nhận thanh toán chuyển khoản
                    </h3>
                    <p className="text-xs text-on-surface-variant mt-1">
                      Kiểm tra sao kê ngân hàng trước khi xác nhận đã nhận tiền đơn hàng.
                    </p>
                  </div>
                </div>

                <form onSubmit={handleConfirmBankTransfer} className="space-y-3 text-xs">
                  <div className="space-y-1">
                    <label className="font-semibold text-on-surface-variant block">
                      Mã giao dịch ngân hàng (tùy chọn)
                    </label>
                    <input
                      type="text"
                      maxLength={100}
                      value={bankConfirmForm.transaction_no}
                      onChange={(e) => setBankConfirmForm((prev) => ({ ...prev, transaction_no: e.target.value }))}
                      placeholder="VD: FT263360012345"
                      className="w-full rounded-xl border border-outline-variant/40 bg-surface-container-low px-3 py-2 text-on-surface font-mono focus:outline-none focus:ring-2 focus:ring-primary"
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="font-semibold text-on-surface-variant block">
                      Số tiền thực nhận (VNĐ)
                    </label>
                    <input
                      type="number"
                      min="0"
                      value={bankConfirmForm.received_amount}
                      onChange={(e) => setBankConfirmForm((prev) => ({ ...prev, received_amount: e.target.value }))}
                      className="w-full rounded-xl border border-outline-variant/40 bg-surface-container-low px-3 py-2 text-on-surface font-mono focus:outline-none focus:ring-2 focus:ring-primary"
                      required
                    />
                  </div>

                  {bankConfirmForm.received_amount !== '' &&
                    Math.abs(Number(bankConfirmForm.received_amount) - Math.round(Number(order.total_amount ?? order.total ?? 0))) >= 1 && (
                      <div className="rounded-xl border border-warning/40 bg-warning/10 p-3 space-y-2 text-amber-700 dark:text-amber-300">
                        <p className="font-semibold">
                          Cảnh báo chênh lệch: Thực nhận {formatCurrencyVND(Number(bankConfirmForm.received_amount))} khác với tổng đơn {formatCurrencyVND(order.total_amount ?? order.total)}.
                        </p>
                        <label className="flex items-center gap-2 cursor-pointer select-none">
                          <input
                            type="checkbox"
                            checked={Boolean(bankConfirmForm.confirm_amount_mismatch)}
                            onChange={(e) => setBankConfirmForm((prev) => ({ ...prev, confirm_amount_mismatch: e.target.checked }))}
                            className="rounded border-warning text-warning focus:ring-warning"
                          />
                          <span>Tôi đã kiểm tra và vẫn xác nhận ghi nhận khoản tiền này</span>
                        </label>
                      </div>
                    )}

                  <div className="space-y-1">
                    <label className="font-semibold text-on-surface-variant block">
                      Ghi chú kiểm tra / đối soát
                    </label>
                    <textarea
                      rows={2}
                      maxLength={500}
                      value={bankConfirmForm.note}
                      onChange={(e) => setBankConfirmForm((prev) => ({ ...prev, note: e.target.value }))}
                      placeholder="VD: Đã khớp lệnh VietQR trên sao kê Vietcombank"
                      className="w-full rounded-xl border border-outline-variant/40 bg-surface-container-low px-3 py-2 text-on-surface focus:outline-none focus:ring-2 focus:ring-primary resize-none"
                    />
                  </div>

                  <Button
                    type="submit"
                    variant="primary"
                    size="sm"
                    loading={confirmingBankTransfer}
                    disabled={confirmingBankTransfer}
                    className="w-full"
                  >
                    <span className="material-symbols-outlined text-sm">check_circle</span>
                    Xác nhận thanh toán
                  </Button>
                </form>
              </div>
            )}

          {order.payment_method === 'momo' && order.payment_status !== 'paid' && (isAdmin() || hasPermission('orders.manage')) && (
            <div className="bg-amber-500/5 rounded-2xl border border-amber-500/25 p-5 space-y-3">
              <div>
                <h3 className="text-sm font-bold text-on-surface">Mô phỏng thanh toán (ĐATN)</h3>
                <p className="text-xs text-on-surface-variant mt-1">Chỉ quản trị viên có quyền xác nhận kết quả kiểm thử.</p>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <Button type="button" variant="primary" size="sm" loading={simulatingPayment} disabled={simulatingPayment} onClick={() => handleSimulatePayment('success')}>
                  Thành công
                </Button>
                <Button type="button" variant="outline" size="sm" loading={simulatingPayment} disabled={simulatingPayment} onClick={() => handleSimulatePayment('failed')}>
                  Thất bại
                </Button>
              </div>
            </div>
          )}

          <div className="bg-surface-container rounded-2xl border border-outline-variant/20 p-6 space-y-5">
            <div>
              <h3 className="text-base font-bold text-on-surface">Cập nhật trạng thái đơn</h3>
              <p className="text-xs text-on-surface-variant mt-1">
                Quy trình State Machine một chiều theo kiến trúc MobieX.
              </p>
            </div>

            {order.status === 'shipping' ? (
              <div className="space-y-4">
                <div className="bg-amber-50 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-800/40 rounded-xl p-4 text-sm text-amber-900 dark:text-amber-200 space-y-2">
                  <div className="flex items-start gap-2">
                    <Icon name="local_shipping" className="text-[18px] shrink-0 mt-0.5" />
                    <p>
                      {order.carrier_delivered_at
                        ? 'ĐVVC đã ghi nhận giao thành công. Đơn hàng đang chờ khách hàng xác nhận hoặc tự động hoàn tất khi hết hạn.'
                        : 'Đơn đang giao vận. Chờ khách hàng xác nhận đã nhận hàng hoặc ghi nhận bằng chứng giao thành công từ ĐVVC.'}
                    </p>
                  </div>
                  {order.carrier_delivered_at && (
                    <div className="text-xs space-y-1 pt-2 border-t border-amber-200/70 dark:border-amber-800/40">
                      <p>
                        <span className="font-semibold">Căn cứ ĐVVC:</span> {order.carrier_delivery_proof || '—'}
                      </p>
                      <p>
                        <span className="font-semibold">Thời điểm ĐVVC giao:</span> {formatDateTime(order.carrier_delivered_at)}
                      </p>
                      {order.auto_complete_due_at && (
                        <p>
                          <span className="font-semibold">Tự động hoàn tất dự kiến:</span> {formatDateTime(order.auto_complete_due_at)}
                        </p>
                      )}
                    </div>
                  )}
                </div>

                {!order.carrier_delivered_at && (
                  <form onSubmit={handleConfirmCarrierDelivery} className="space-y-3 bg-surface-container-low rounded-xl p-4 border border-outline-variant/20">
                    <p className="text-xs font-bold uppercase tracking-wider text-on-surface-variant flex items-center gap-1.5">
                      <Icon name="verified" className="text-[16px] text-primary" />
                      Ghi nhận giao thành công từ ĐVVC
                    </p>
                    <Input
                      label="Mã vận đơn / bằng chứng ĐVVC *"
                      placeholder="VD: POD-GHN-889214 (Ảnh chữ ký khách)"
                      value={carrierForm.proof}
                      onChange={(e) => setCarrierForm((prev) => ({ ...prev, proof: e.target.value }))}
                      required
                    />
                    <Input
                      label="Thời gian chờ khách xác nhận (giờ)"
                      type="number"
                      min={1}
                      max={336}
                      value={carrierForm.waiting_hours}
                      onChange={(e) => setCarrierForm((prev) => ({ ...prev, waiting_hours: e.target.value }))}
                    />
                    <Input
                      label="Ghi chú nội bộ"
                      placeholder="Tùy chọn..."
                      value={carrierForm.note}
                      onChange={(e) => setCarrierForm((prev) => ({ ...prev, note: e.target.value }))}
                    />
                    <Button
                      type="submit"
                      variant="primary"
                      size="sm"
                      fullWidth
                      loading={confirmingCarrierDelivery}
                      disabled={confirmingCarrierDelivery}
                      icon={<Icon name="task_alt" className="text-[16px]" />}
                    >
                      Xác nhận ĐVVC đã giao
                    </Button>
                  </form>
                )}
              </div>
            ) : allowedNext.length === 0 ? (
              <div className="bg-surface-container-low rounded-xl p-4 text-center text-xs text-outline space-y-1.5">
                <Icon name="lock" className="text-2xl text-secondary block mx-auto" />
                <p>Đơn hàng đã ở trạng thái kết thúc (<strong>{cfg.label}</strong>). Không thể chuyển tiếp.</p>
                {order.auto_completed_at && (
                  <p className="text-[11px] text-emerald-700 dark:text-emerald-400">
                    Tự động hoàn tất lúc {formatDateTime(order.auto_completed_at)}
                    {order.auto_complete_reason ? ` — ${order.auto_complete_reason}` : ''}
                  </p>
                )}
              </div>
            ) : (
              <form onSubmit={handleUpdateStatus} className="space-y-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-on-surface-variant uppercase tracking-wider block">
                    Trạng thái kế tiếp:
                  </label>
                  <select
                    value={nextStatus}
                    onChange={(e) => setNextStatus(e.target.value)}
                    className="w-full bg-surface-container-low text-on-surface rounded-xl px-4 py-2.5 text-sm border border-outline-variant/40 focus:outline-none focus:ring-2 focus:ring-primary"
                    required
                  >
                    {allowedNext.map((st) => (
                      <option key={st} value={st}>
                        {STATUS_CONFIG[st]?.label || st}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-on-surface-variant uppercase tracking-wider block">
                    Ghi chú điều chuyển (tùy chọn):
                  </label>
                  <textarea
                    value={transitionNote}
                    onChange={(e) => setTransitionNote(e.target.value)}
                    rows={3}
                    placeholder="Nhập ghi chú cho lượt cập nhật..."
                    className="w-full bg-surface-container-low text-on-surface placeholder:text-outline rounded-xl px-3 py-2 text-sm border border-outline-variant/40 focus:outline-none focus:ring-2 focus:ring-primary resize-none"
                  />
                </div>

                <div className="p-3 bg-primary/10 border border-primary/20 rounded-xl text-xs text-on-surface-variant leading-relaxed">
                  {nextStatus === 'shipping' && (
                    <span>
                      ⚠️ <strong>Thời điểm Dispatch:</strong> Hệ thống sẽ xuất kho và trừ tồn thực tế (<code>on_hand_quantity</code>).
                    </span>
                  )}
                  {nextStatus === 'cancelled' && (
                    <span>
                      ⚠️ <strong>Hủy đơn:</strong> Hệ thống sẽ tự động hoàn trả số lượng giữ chỗ (<code>reserved_quantity</code>) về kho.
                    </span>
                  )}
                  {nextStatus !== 'shipping' && nextStatus !== 'cancelled' && (
                    <span>Hệ thống ghi nhận lịch sử trạng thái có định danh Admin thực hiện.</span>
                  )}
                </div>

                <Button type="submit" variant="primary" size="md" className="w-full" loading={updating}>
                  Xác nhận chuyển trạng thái
                </Button>
              </form>
            )}
          </div>
        </div>
      </div>

      {/* Recipient Edit Modal */}
      <Modal
        open={showRecipientModal}
        onClose={() => setShowRecipientModal(false)}
        title="Chỉnh sửa thông tin người nhận"
        size="md"
      >
        <form onSubmit={handleSaveRecipient} className="space-y-4">
          <div>
            <label className="text-xs font-semibold text-on-surface-variant block mb-1">
              Họ tên người nhận <span className="text-error">*</span>
            </label>
            <input
              type="text"
              required
              maxLength={150}
              value={recipientForm.recipient_name}
              onChange={(e) => setRecipientForm((prev) => ({ ...prev, recipient_name: e.target.value }))}
              placeholder="Nguyễn Văn A"
              className="w-full bg-surface-container-low text-on-surface rounded-xl px-3 py-2 text-sm border border-outline-variant/40 focus:outline-none focus:ring-2 focus:ring-primary"
            />
          </div>

          <div>
            <label className="text-xs font-semibold text-on-surface-variant block mb-1">
              Số điện thoại người nhận <span className="text-error">*</span>
            </label>
            <input
              type="text"
              required
              pattern="^(0|\+84)[0-9]{9,10}$"
              value={recipientForm.recipient_phone}
              onChange={(e) => setRecipientForm((prev) => ({ ...prev, recipient_phone: e.target.value }))}
              placeholder="0912345678"
              className="w-full bg-surface-container-low text-on-surface rounded-xl px-3 py-2 text-sm border border-outline-variant/40 focus:outline-none focus:ring-2 focus:ring-primary"
            />
          </div>

          <div>
            <label className="text-xs font-semibold text-on-surface-variant block mb-1">
              Địa chỉ chi tiết (Số nhà, tên đường)
            </label>
            <input
              type="text"
              value={recipientForm.shipping_address_line}
              onChange={(e) => setRecipientForm((prev) => ({ ...prev, shipping_address_line: e.target.value }))}
              placeholder="123 Đường ABC..."
              className="w-full bg-surface-container-low text-on-surface rounded-xl px-3 py-2 text-sm border border-outline-variant/40 focus:outline-none focus:ring-2 focus:ring-primary"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-semibold text-on-surface-variant block mb-1">
                Phường / Xã
              </label>
              <input
                type="text"
                value={recipientForm.shipping_ward_name}
                onChange={(e) => setRecipientForm((prev) => ({ ...prev, shipping_ward_name: e.target.value }))}
                placeholder="Phường..."
                className="w-full bg-surface-container-low text-on-surface rounded-xl px-3 py-2 text-sm border border-outline-variant/40"
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-on-surface-variant block mb-1">
                Tỉnh / Thành phố
              </label>
              <input
                type="text"
                value={recipientForm.shipping_province_name}
                onChange={(e) => setRecipientForm((prev) => ({ ...prev, shipping_province_name: e.target.value }))}
                placeholder="Tỉnh/Thành..."
                className="w-full bg-surface-container-low text-on-surface rounded-xl px-3 py-2 text-sm border border-outline-variant/40"
              />
            </div>
          </div>

          <div>
            <label className="text-xs font-semibold text-on-surface-variant block mb-1">
              Lý do thay đổi (ghi vào nhật ký đối soát)
            </label>
            <textarea
              rows={2}
              value={recipientForm.note}
              onChange={(e) => setRecipientForm((prev) => ({ ...prev, note: e.target.value }))}
              placeholder="Khách gọi nhờ đổi số điện thoại..."
              className="w-full bg-surface-container-low text-on-surface rounded-xl px-3 py-2 text-sm border border-outline-variant/40 focus:outline-none focus:ring-2 focus:ring-primary resize-none"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-outline-variant/20">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setShowRecipientModal(false)}
            >
              Hủy
            </Button>
            <Button
              type="submit"
              variant="primary"
              size="sm"
              loading={savingRecipient}
            >
              Lưu thay đổi
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  )
  
}
