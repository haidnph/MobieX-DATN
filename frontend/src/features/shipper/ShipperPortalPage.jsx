// src/features/shipper/ShipperPortalPage.jsx
// MobieX Mobile Shipper Portal - Real API Integration & Standardized Blueprints.
// Fully compliant with YC-03, Least-Privilege Data Projection, COD Verification & Delivery Telemetry.

import { useState, useEffect, useCallback, useMemo } from 'react'
import { Link, useNavigate, useLocation } from 'react-router-dom'
import axiosClient from '../../api/axiosClient'
import EP from '../../api/endpoints'
import { useAuth } from '../../contexts/AuthContext'
import { useToast } from '../../contexts/ToastContext'
import { formatCurrencyVND } from '../../utils/formatCurrencyVND'
import { formatDate } from '../../utils/formatDate'
import {
  ShipperMobileLayout,
  ShipperDashboardBlueprint,
  ShipperAssignedOrdersBlueprint,
  ShipperDeliveryDetailBlueprint,
  ShipperStatusUpdateBlueprint,
} from '../../blueprints'
import { Button, Icon, Badge, Spinner } from '../../design-system'

export default function ShipperPortalPage() {
  const { user, loading: authLoading, hasRole, isAdmin, logout } = useAuth()
  const { showToast } = useToast()
  const navigate = useNavigate()
  const location = useLocation()

  // Navigation views: 'dashboard' | 'orders' | 'detail' | 'profile'
  const [currentView, setCurrentView] = useState('dashboard')
  const [selectedOrderId, setSelectedOrderId] = useState(null)

  // Sync view from URL path
  useEffect(() => {
    const path = location.pathname.replace(/\/+$/, '')
    if (path === '/shipper/orders') {
      setCurrentView('orders')
    } else if (path === '/shipper/active') {
      setCurrentView('orders')
      setActiveTab('shipping')
    } else if (path === '/shipper/profile') {
      setCurrentView('profile')
    } else if (path === '/shipper') {
      setCurrentView('dashboard')
    }
  }, [location.pathname])

  // Data states
  const [orders, setOrders] = useState([])
  const [loadingOrders, setLoadingOrders] = useState(true)
  const [errorOrders, setErrorOrders] = useState('')

  // Detail order state
  const [orderDetail, setOrderDetail] = useState(null)
  const [loadingDetail, setLoadingDetail] = useState(false)
  const [errorDetail, setErrorDetail] = useState('')

  // Filter & Search states
  const [activeTab, setActiveTab] = useState('shipping')
  const [searchValue, setSearchValue] = useState('')

  // Status update modal state
  const [statusModalOrder, setStatusModalOrder] = useState(null)
  const [submittingStatus, setSubmittingStatus] = useState(false)

  // Duty status (shift toggle)
  const [isOnline, setIsOnline] = useState(true)

  // Check shipper authorization (must hold shipper role or shipper.orders permission)
  const isAuthorizedShipper = useMemo(() => {
    if (!user) return false
    return hasRole('shipper') || (user.permissions && user.permissions.includes('shipper.orders'))
  }, [user, hasRole])

  // ── Fetch Assigned Orders from Real API ──────────────────────────────────────
  const fetchOrders = useCallback(async () => {
    if (!user || !isAuthorizedShipper) return
    setLoadingOrders(true)
    setErrorOrders('')

    try {
      const res = await axiosClient.get(EP.SHIPPER_ORDERS, {
        params: { per_page: 50 },
      })
      const payload = res.data?.data ?? res.data ?? []
      const orderList = Array.isArray(payload) ? payload : (payload.data ?? [])

      // Transform backend projection to Blueprint structure
      const formatted = orderList.map((ord) => {
        const isPaid = ord.payment_status === 'paid'
        const codAmount = ord.cod_amount_to_collect || 0

        let statusLabel = 'Đang giao'
        let statusVariant = 'warning'
        if (ord.status === 'delivered') {
          statusLabel = 'Thành công'
          statusVariant = 'success'
        } else if (ord.status === 'cancelled') {
          statusLabel = 'Thất bại / Hủy'
          statusVariant = 'error'
        }

        return {
          id: ord.id,
          orderCode: ord.order_code,
          customerName: ord.recipient?.name || 'Khách hàng',
          customerPhone: ord.recipient?.phone || '',
          address: [
            ord.recipient?.address,
            ord.recipient?.ward,
            ord.recipient?.province,
          ].filter(Boolean).join(', ') || 'Chưa cập nhật địa chỉ',
          codAmount: formatCurrencyVND(codAmount),
          rawCodAmount: codAmount,
          isPaid,
          status: ord.status,
          statusLabel,
          statusVariant,
          itemSummary: `${ord.items_count || 1} sản phẩm kiện hàng`,
          assignedAt: ord.created_at ? formatDate(ord.created_at) : 'Gần đây',
          raw: ord,
        }
      })

      setOrders(formatted)
    } catch (err) {
      console.error('Lỗi tải danh sách đơn giao:', err)
      const msg = err.response?.data?.message || 'Không thể tải danh sách đơn hàng được phân công.'
      setErrorOrders(msg)
    } finally {
      setLoadingOrders(false)
    }
  }, [user, isAuthorizedShipper])

  // ── Fetch Order Detail from Real API ─────────────────────────────────────────
  const fetchOrderDetail = useCallback(async (id) => {
    if (!id) return
    setLoadingDetail(true)
    setErrorDetail('')

    try {
      const res = await axiosClient.get(EP.SHIPPER_ORDER_DETAIL(id))
      const ord = res.data?.data ?? res.data

      const isPaid = ord.payment_status === 'paid'
      const codAmount = ord.cod_amount_to_collect || 0

      let statusLabel = 'Đang giao'
      let statusVariant = 'warning'
      if (ord.status === 'delivered') {
        statusLabel = 'Thành công'
        statusVariant = 'success'
      } else if (ord.status === 'cancelled') {
        statusLabel = 'Thất bại / Hủy'
        statusVariant = 'error'
      }

      setOrderDetail({
        id: ord.id,
        orderCode: ord.order_code,
        status: ord.status,
        statusLabel,
        statusVariant,
        customer: {
          name: ord.recipient?.name || 'Khách hàng',
          phone: ord.recipient?.phone || '',
          address: [
            ord.recipient?.address,
            ord.recipient?.ward,
            ord.recipient?.province,
          ].filter(Boolean).join(', ') || 'Chưa cập nhật địa chỉ',
          note: ord.customer_note || '',
        },
        items: (ord.items || []).map((it) => ({
          id: it.id,
          name: it.product_name || 'Sản phẩm MobieX',
          variant: it.variant_name || it.sku || '',
          quantity: it.quantity || 1,
          price: formatCurrencyVND(it.price || 0),
        })),
        payment: {
          method: ord.payment_method?.toUpperCase() || 'COD',
          isPaid,
          codAmount: formatCurrencyVND(codAmount),
          totalAmount: formatCurrencyVND(ord.total_amount || 0),
        },
        raw: ord,
      })
    } catch (err) {
      console.error('Lỗi tải chi tiết đơn hàng:', err)
      const msg = err.response?.data?.message || 'Không thể tải thông tin chi tiết đơn hàng.'
      setErrorDetail(msg)
    } finally {
      setLoadingDetail(false)
    }
  }, [])

  // Initial load
  useEffect(() => {
    if (user && isAuthorizedShipper) {
      fetchOrders()
    }
  }, [user, isAuthorizedShipper, fetchOrders])

  // When selectedOrderId changes, load detail
  useEffect(() => {
    if (selectedOrderId) {
      fetchOrderDetail(selectedOrderId)
    } else {
      setOrderDetail(null)
    }
  }, [selectedOrderId, fetchOrderDetail])

  // ── Handle Status Update Submission to Real API ──────────────────────────────
  const handleUpdateStatus = async ({ status, note }) => {
    if (!statusModalOrder?.id) return
    setSubmittingStatus(true)

    // Backend rule: status must be one of 'shipping', 'delivered', 'cancelled'
    let apiStatus = status
    if (status === 'rescheduled' || status === 'unreachable') {
      apiStatus = 'cancelled'
    }

    const payload = {
      status: apiStatus,
      note: note || (status === 'delivered' ? 'Đã giao thành công tới tay khách hàng' : 'Giao hàng không thành công'),
    }

    try {
      const res = await axiosClient.patch(EP.SHIPPER_ORDER_STATUS(statusModalOrder.id), payload)
      showToast(res.data?.message || 'Cập nhật trạng thái giao hàng thành công!', 'success')

      // Refresh list & detail
      await fetchOrders()
      if (selectedOrderId === statusModalOrder.id) {
        await fetchOrderDetail(statusModalOrder.id)
      }

      setStatusModalOrder(null)
    } catch (err) {
      console.error('Lỗi cập nhật trạng thái đơn:', err)
      const msg = err.response?.data?.message || 'Lỗi khi cập nhật trạng thái giao hàng.'
      showToast(msg, 'error')
    } finally {
      setSubmittingStatus(false)
    }
  }

  // ── Auth Loading or Unauthorized View ────────────────────────────────────────
  if (authLoading) {
    return (
      <div className="flex items-center justify-center min-h-screen bg-slate-100 dark:bg-background">
        <Spinner size="lg" />
      </div>
    )
  }

  if (!user) {
    return (
      <div className="flex flex-col items-center justify-center min-h-screen p-6 text-center bg-slate-100 dark:bg-background">
        <div className="w-16 h-16 rounded-2xl bg-primary-container text-on-primary-container flex items-center justify-center mb-4">
          <Icon name="local_shipping" size="lg" />
        </div>
        <h2 className="text-xl font-bold text-on-surface">Cổng Giao Hàng MobieX</h2>
        <p className="text-sm text-on-surface-variant max-w-xs mt-1 mb-6">
          Vui lòng đăng nhập bằng tài khoản nhân viên giao hàng để tiếp nhận ca trực.
        </p>
        <Button variant="primary" size="lg" onClick={() => navigate('/login')}>
          Đăng nhập ngay
        </Button>
      </div>
    )
  }

  if (!isAuthorizedShipper) {
    return (
      <div className="flex flex-col items-center justify-center min-h-screen p-6 text-center bg-slate-100 dark:bg-background">
        <div className="w-16 h-16 rounded-2xl bg-error/15 text-error flex items-center justify-center mb-4">
          <Icon name="gpp_bad" size="lg" />
        </div>
        <h2 className="text-xl font-bold text-on-surface">Truy Cập Bị Giới Hạn</h2>
        <p className="text-sm text-on-surface-variant max-w-xs mt-1 mb-6">
          Tài khoản {user.email} không có vai trò nhân viên vận chuyển (Shipper).
        </p>
        <div className="flex gap-3">
          <Button variant="outline" size="md" onClick={() => navigate('/')}>
            Về Cửa Hàng
          </Button>
          <Button variant="danger" size="md" onClick={logout}>
            Đăng Xuất
          </Button>
        </div>
      </div>
    )
  }

  // ── Derived Dashboard Metrics ────────────────────────────────────────────────
  const activeShippingOrders = orders.filter((o) => o.status === 'shipping')
  const deliveredOrders = orders.filter((o) => o.status === 'delivered')
  const failedOrders = orders.filter((o) => o.status === 'cancelled')

  const totalCodPending = activeShippingOrders.reduce((sum, o) => {
    return sum + (o.isPaid ? 0 : (o.rawCodAmount || 0))
  }, 0)

  const successRate = orders.length > 0
    ? Math.round((deliveredOrders.length / (deliveredOrders.length + failedOrders.length || 1)) * 100)
    : 100

  const nextOrder = activeShippingOrders[0]
    ? {
        ...activeShippingOrders[0],
        estimatedTime: 'Cần giao sớm',
        onStartDelivery: () => {
          setSelectedOrderId(activeShippingOrders[0].id)
          setCurrentView('detail')
        },
        onViewDetail: () => {
          setSelectedOrderId(activeShippingOrders[0].id)
          setCurrentView('detail')
        },
      }
    : null

  // ── Filtered Orders for Assigned List ────────────────────────────────────────
  const filteredOrders = orders.filter((o) => {
    // Tab filter
    if (activeTab === 'shipping' && o.status !== 'shipping') return false
    if (activeTab === 'delivered' && o.status !== 'delivered') return false
    if (activeTab === 'failed' && o.status !== 'cancelled') return false

    // Search filter
    if (searchValue.trim()) {
      const q = searchValue.trim().toLowerCase()
      const matchCode = (o.orderCode || '').toLowerCase().includes(q)
      const matchPhone = (o.customerPhone || '').toLowerCase().includes(q)
      const matchName = (o.customerName || '').toLowerCase().includes(q)
      return matchCode || matchPhone || matchName
    }

    return true
  })

  const tabsConfig = [
    { key: 'all', label: 'Tất cả', count: orders.length },
    { key: 'shipping', label: 'Cần giao', count: activeShippingOrders.length },
    { key: 'delivered', label: 'Thành công', count: deliveredOrders.length },
    { key: 'failed', label: 'Thất bại', count: failedOrders.length },
  ]

  return (
    <ShipperMobileLayout
      shipper={{
        name: user.name || 'Nhân viên giao hàng',
        id: `SHP-${user.id}`,
        phone: user.phone,
      }}
      isOnline={isOnline}
      onToggleOnline={(val) => setIsOnline(val)}
      assignedCount={activeShippingOrders.length}
      activeCount={activeShippingOrders.length > 0 ? 1 : 0}
    >
      {/* ── Top View Switcher (Dashboard / Orders / Detail) ── */}
      <div className="flex bg-surface-container p-1 rounded-xl border border-outline-variant/30">
        <button
          type="button"
          onClick={() => {
            setCurrentView('dashboard')
            setSelectedOrderId(null)
          }}
          className={[
            'flex-1 py-1.5 text-xs font-bold rounded-lg transition-all cursor-pointer',
            currentView === 'dashboard'
              ? 'bg-primary-container text-on-primary-container shadow-xs'
              : 'text-on-surface-variant hover:text-on-surface',
          ].join(' ')}
        >
          Tổng quan ca
        </button>
        <button
          type="button"
          onClick={() => {
            setCurrentView('orders')
            setSelectedOrderId(null)
          }}
          className={[
            'flex-1 py-1.5 text-xs font-bold rounded-lg transition-all cursor-pointer',
            currentView === 'orders'
              ? 'bg-primary-container text-on-primary-container shadow-xs'
              : 'text-on-surface-variant hover:text-on-surface',
          ].join(' ')}
        >
          Danh sách đơn ({orders.length})
        </button>
        {selectedOrderId && (
          <button
            type="button"
            onClick={() => setCurrentView('detail')}
            className={[
              'flex-1 py-1.5 text-xs font-bold rounded-lg transition-all cursor-pointer',
              currentView === 'detail'
                ? 'bg-primary-container text-on-primary-container shadow-xs'
                : 'text-on-surface-variant hover:text-on-surface',
            ].join(' ')}
          >
            Chi tiết đơn
          </button>
        )}
      </div>

      {/* ── View 1: Shipper Dashboard ── */}
      {currentView === 'dashboard' && (
        <ShipperDashboardBlueprint
          metrics={{
            todayOrders: orders.length,
            deliveredOrders: deliveredOrders.length,
            codTotal: formatCurrencyVND(totalCodPending),
            successRate,
          }}
          nextOrder={nextOrder}
          onRefresh={fetchOrders}
          loading={loadingOrders}
        />
      )}

      {/* ── View 2: Assigned Orders List ── */}
      {currentView === 'orders' && (
        <ShipperAssignedOrdersBlueprint
          orders={filteredOrders}
          tabs={tabsConfig}
          activeTab={activeTab}
          onTabChange={setActiveTab}
          searchValue={searchValue}
          onSearchChange={setSearchValue}
          onOrderClick={(id) => {
            setSelectedOrderId(id)
            setCurrentView('detail')
          }}
          onUpdateStatus={(ord) => {
            setStatusModalOrder(ord)
          }}
          loading={loadingOrders}
          error={errorOrders}
          onRetry={fetchOrders}
        />
      )}

      {/* ── View 3: Delivery Detail ── */}
      {currentView === 'detail' && orderDetail && (
        <ShipperDeliveryDetailBlueprint
          orderId={orderDetail.id}
          orderCode={orderDetail.orderCode}
          status={orderDetail.status}
          statusLabel={orderDetail.statusLabel}
          statusVariant={orderDetail.statusVariant}
          customer={orderDetail.customer}
          items={orderDetail.items}
          payment={orderDetail.payment}
          onBack={() => {
            setCurrentView('orders')
            setSelectedOrderId(null)
          }}
          onOpenStatusModal={() => setStatusModalOrder(orderDetail)}
          loading={loadingDetail}
          error={errorDetail}
          onRetry={() => fetchOrderDetail(selectedOrderId)}
        >
          {/* Quick Return to Orders */}
          <div className="pt-2">
            <Button
              variant="outline"
              size="sm"
              leftIcon="arrow_back"
              fullWidth
              onClick={() => {
                setCurrentView('orders')
                setSelectedOrderId(null)
              }}
            >
              Quay lại danh sách đơn
            </Button>
          </div>
        </ShipperDeliveryDetailBlueprint>
      )}

      {/* ── View 4: Shipper Profile & Session ── */}
      {currentView === 'profile' && (
        <div className="space-y-4 animate-in fade-in duration-200">
          <div className="p-4 rounded-2xl bg-surface-container border border-outline-variant/20 space-y-3">
            <div className="flex items-center gap-3">
              <div className="h-12 w-12 rounded-full bg-primary-container text-on-primary-container flex items-center justify-center font-bold text-base shadow-sm">
                {user.name?.charAt(0) || 'S'}
              </div>
              <div className="min-w-0">
                <h3 className="text-sm font-bold text-on-surface truncate">{user.name}</h3>
                <p className="text-xs text-on-surface-variant truncate">{user.email}</p>
                <div className="flex items-center gap-1.5 mt-1">
                  <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-secondary-container text-on-secondary-container font-semibold">
                    Mã nhân viên: SHP-{user.id}
                  </span>
                </div>
              </div>
            </div>

            <div className="pt-2 border-t border-outline-variant/15 space-y-2 text-xs">
              <div className="flex justify-between py-1">
                <span className="text-on-surface-variant">Tổng đơn đã giao thành công:</span>
                <span className="font-bold text-secondary">{deliveredOrders.length} đơn</span>
              </div>
              <div className="flex justify-between py-1">
                <span className="text-on-surface-variant">Tỷ lệ hoàn tất ca:</span>
                <span className="font-bold text-on-surface">{successRate}%</span>
              </div>
              <div className="flex justify-between py-1">
                <span className="text-on-surface-variant">Trạng thái nhận đơn:</span>
                <span className={isOnline ? 'font-bold text-secondary' : 'font-bold text-outline'}>
                  {isOnline ? 'Đang bật nhận đơn' : 'Tạm nghỉ'}
                </span>
              </div>
            </div>
          </div>

          <div className="space-y-2">
            <Button
              variant="outline"
              size="md"
              fullWidth
              leftIcon="storefront"
              onClick={() => navigate('/')}
            >
              Về Trang Mua Sắm
            </Button>
            <Button
              variant="danger"
              size="md"
              fullWidth
              leftIcon="logout"
              onClick={logout}
            >
              Đăng Xuất Khỏi Thiết Bị
            </Button>
          </div>
        </div>
      )}
      {statusModalOrder && (
        <ShipperStatusUpdateBlueprint
          open={Boolean(statusModalOrder)}
          onClose={() => setStatusModalOrder(null)}
          orderId={statusModalOrder.id}
          orderCode={statusModalOrder.orderCode}
          onSubmit={handleUpdateStatus}
          submitting={submittingStatus}
          useDrawer
        />
      )}
    </ShipperMobileLayout>
  )
}
