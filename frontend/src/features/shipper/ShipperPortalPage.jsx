// src/features/shipper/ShipperPortalPage.jsx
// MobieX Foundation Exemplar: Shipper Mobile Portal.
// Full workflow: Mobile Layout -> Duty Dashboard -> Assigned Orders -> Status Update Drawer.

import { useState } from 'react'
import {
  ShipperMobileLayout,
  ShipperDashboardBlueprint,
  ShipperAssignedOrdersBlueprint,
  ShipperStatusUpdateBlueprint,
} from '../../blueprints'
import { useToast } from '../../contexts/ToastContext'

const MOCK_ORDERS = [
  {
    id: 1042,
    orderCode: 'MX-2611-1042',
    customerName: 'Trần Minh Hoàng',
    customerPhone: '0908123456',
    address: 'Toà nhà Landmark 81, 720A Điện Biên Phủ, Phường 22, Bình Thạnh, TP.HCM',
    codAmount: '32.990.000đ',
    isPaid: false,
    status: 'shipping',
    statusLabel: 'Cần giao gấp',
    statusVariant: 'warning',
    itemSummary: 'iPhone 16 Pro Max 256GB Titan Sa Mạc (x1)',
    assignedAt: '10:30 sáng nay',
  },
  {
    id: 1045,
    orderCode: 'MX-2611-1045',
    customerName: 'Lê Hoàng Yến',
    customerPhone: '0987654321',
    address: 'Vinhomes Central Park, Park 5, Tầng 18, Bình Thạnh, TP.HCM',
    codAmount: '0đ',
    isPaid: true,
    status: 'shipping',
    statusLabel: 'Đã thanh toán',
    statusVariant: 'info',
    itemSummary: 'Samsung Galaxy S24 Ultra 512GB Xám Titan (x1)',
    assignedAt: '11:15 sáng nay',
  },
  {
    id: 1039,
    orderCode: 'MX-2611-1039',
    customerName: 'Võ Quốc Huy',
    customerPhone: '0912345678',
    address: '152 Nguyễn Hữu Cảnh, Phường 22, Bình Thạnh, TP.HCM',
    codAmount: '24.500.000đ',
    isPaid: false,
    status: 'delivered',
    statusLabel: 'Thành công',
    statusVariant: 'success',
    itemSummary: 'Xiaomi 14 Ultra 512GB Đen (x1)',
    assignedAt: '09:00 sáng nay',
  },
]

export default function ShipperPortalPage() {
  const { showToast } = useToast()
  const [activeTab, setActiveTab] = useState('shipping')
  const [orders, setOrders] = useState(MOCK_ORDERS)
  const [statusModalOrder, setStatusModalOrder] = useState(null)
  const [submittingStatus, setSubmittingStatus] = useState(false)
  const [currentView, setCurrentView] = useState('dashboard') // 'dashboard' | 'orders'

  const activeShippingOrders = orders.filter((o) => o.status === 'shipping')

  const nextOrder = activeShippingOrders[0]
    ? {
        ...activeShippingOrders[0],
        estimatedTime: 'Trước 12:00 trưa nay',
        onViewDetail: () => setStatusModalOrder(activeShippingOrders[0]),
      }
    : null

  const handleUpdateStatus = (payload) => {
    setSubmittingStatus(true)
    setTimeout(() => {
      setOrders((prev) =>
        prev.map((ord) =>
          ord.id === statusModalOrder.id
            ? {
                ...ord,
                status: payload.status,
                statusLabel:
                  payload.status === 'delivered'
                    ? 'Thành công'
                    : payload.status === 'rescheduled'
                    ? 'Hẹn giao lại'
                    : 'Giao thất bại',
                statusVariant: payload.status === 'delivered' ? 'success' : 'error',
              }
            : ord
        )
      )
      setSubmittingStatus(false)
      setStatusModalOrder(null)
      showToast('Đã cập nhật trạng thái đơn hàng thành công!', 'success')
    }, 600)
  }

  return (
    <ShipperMobileLayout
      shipper={{ name: 'Nguyễn Văn Hùng', id: 'SP-108' }}
      assignedCount={activeShippingOrders.length}
      activeCount={activeShippingOrders.length > 0 ? 1 : 0}
    >
      {/* Quick View Switcher for previewing both blueprints in 1 live page */}
      <div className="flex bg-surface-container p-1 rounded-xl border border-outline-variant/30">
        <button
          type="button"
          onClick={() => setCurrentView('dashboard')}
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
          onClick={() => setCurrentView('orders')}
          className={[
            'flex-1 py-1.5 text-xs font-bold rounded-lg transition-all cursor-pointer',
            currentView === 'orders'
              ? 'bg-primary-container text-on-primary-container shadow-xs'
              : 'text-on-surface-variant hover:text-on-surface',
          ].join(' ')}
        >
          Danh sách đơn ({orders.length})
        </button>
      </div>

      {currentView === 'dashboard' ? (
        <ShipperDashboardBlueprint
          metrics={{
            todayOrders: orders.length,
            deliveredOrders: orders.filter((o) => o.status === 'delivered').length,
            codTotal: '57.490.000đ',
            successRate: 100,
          }}
          nextOrder={nextOrder}
        />
      ) : (
        <ShipperAssignedOrdersBlueprint
          orders={
            activeTab === 'all'
              ? orders
              : orders.filter((o) => (activeTab === 'shipping' ? o.status === 'shipping' : o.status === activeTab))
          }
          activeTab={activeTab}
          onTabChange={setActiveTab}
          onOrderClick={(id) => {
            const found = orders.find((o) => o.id === id)
            if (found) setStatusModalOrder(found)
          }}
          onUpdateStatus={(order) => setStatusModalOrder(order)}
        />
      )}

      {/* Status Update Modal / Drawer */}
      {statusModalOrder && (
        <ShipperStatusUpdateBlueprint
          open={Boolean(statusModalOrder)}
          onClose={() => setStatusModalOrder(null)}
          orderId={statusModalOrder.id}
          orderCode={statusModalOrder.orderCode}
          onSubmit={handleUpdateStatus}
          submitting={submittingStatus}
        />
      )}
    </ShipperMobileLayout>
  )
}
