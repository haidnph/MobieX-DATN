// src/features/orders/OrderHistoryPage.jsx
// Customer order list using ClientAccountBlueprint & MobieX Design System.

import { useEffect, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import axiosClient from '../../api/axiosClient'
import EP from '../../api/endpoints'
import { formatCurrencyVND } from '../../utils/formatCurrencyVND'
import { formatDate } from '../../utils/formatDate'
import { formatVariantLabel } from '../../utils/formatVariantLabel'
import { useAuth } from '../../contexts/AuthContext'
import { useCart } from '../../contexts/CartContext'
import { useToast } from '../../contexts/ToastContext'
import { ClientAccountBlueprint } from '../../blueprints'
import { Badge, Button, Card, Icon, Spinner, Tabs, Pagination } from '../../design-system'

const STATUS_TABS = [
  { key: '', label: 'Tất cả' },
  { key: 'pending', label: 'Chờ xử lý' },
  { key: 'confirmed', label: 'Đã xác nhận' },
  { key: 'processing', label: 'Đang đóng gói' },
  { key: 'shipping', label: 'Đang giao' },
  { key: 'delivered', label: 'Đã giao' },
  { key: 'cancelled', label: 'Đã hủy' },
]

const STATUS_CONFIG = {
  pending: { label: 'Chờ xử lý', variant: 'warning' },
  confirmed: { label: 'Đã xác nhận', variant: 'info' },
  processing: { label: 'Đang đóng gói', variant: 'info' },
  shipping: { label: 'Đang giao hàng', variant: 'warning' },
  received: { label: 'Đã nhận hàng', variant: 'success' },
  delivered: { label: 'Hoàn thành', variant: 'success' },
  cancelled: { label: 'Đã hủy', variant: 'error' },
}

export default function OrderHistoryPage() {
  const [searchParams, setSearchParams] = useSearchParams()
  const statusParam = searchParams.get('status') || ''
  const pageParam = Number(searchParams.get('page')) || 1

  const { user } = useAuth()
  const { addToCart } = useCart()
  const { showToast } = useToast()
  const navigate = useNavigate()

  const [orders, setOrders] = useState([])
  const [meta, setMeta] = useState({ current_page: 1, last_page: 1, total: 0 })
  const [loading, setLoading] = useState(true)
  const [reorderingOrderId, setReorderingOrderId] = useState(null)

  const handleReorder = async (order) => {
    const items = order?.items || []
    if (items.length === 0) return

    setReorderingOrderId(order.id)
    let addedCount = 0

    for (const item of items) {
      const variantId = item.product_variant_id || item.variant?.id
      if (variantId) {
        try {
          await addToCart(variantId, item.quantity || 1)
          addedCount++
        } catch {
          // Skip out-of-stock items
        }
      }
    }

    setReorderingOrderId(null)

    if (addedCount > 0) {
      showToast(`Đã thêm ${addedCount} sản phẩm vào giỏ hàng!`, 'success')
      navigate('/cart')
    } else {
      showToast('Sản phẩm trong đơn hiện không còn khả dụng.', 'warning')
    }
  }

  useEffect(() => {
    setLoading(true)
    const params = { page: pageParam, per_page: 8 }
    if (statusParam) params.status = statusParam

    axiosClient
      .get(EP.ORDERS, { params })
      .then(({ data }) => {
        const payload = data.data ?? data
        const items = Array.isArray(payload) ? payload : (payload.data ?? [])
        setOrders(items)
        if (payload.current_page) {
          setMeta({
            current_page: payload.current_page,
            last_page: payload.last_page,
            total: payload.total,
          })
        }
      })
      .catch(() => setOrders([]))
      .finally(() => setLoading(false))
  }, [statusParam, pageParam])

  const handleTabChange = (key) => {
    const next = new URLSearchParams(searchParams)
    if (key) next.set('status', key)
    else next.delete('status')
    next.delete('page')
    setSearchParams(next)
  }

  const handlePageChange = (newPage) => {
    const next = new URLSearchParams(searchParams)
    next.set('page', newPage)
    setSearchParams(next)
  }

  return (
    <ClientAccountBlueprint
      user={user}
      breadcrumbItems={[
        { label: 'Trang chủ', to: '/' },
        { label: 'Tài khoản', to: '/account/profile' },
        { label: 'Đơn hàng của tôi' },
      ]}
      title="Đơn hàng của tôi"
      subtitle="Theo dõi quá trình vận chuyển, kiểm tra hóa đơn và lịch sử mua sắm"
      headerActions={
        <Link to="/returns">
          <Button variant="outline" size="sm" leftIcon="assignment_return">
            Trung tâm đổi trả
          </Button>
        </Link>
      }
    >
      <div className="space-y-6">
        {/* ── Status Tabs ── */}
        <div className="overflow-x-auto pb-1">
          <Tabs
            tabs={STATUS_TABS}
            activeKey={statusParam}
            onChange={handleTabChange}
            variant="pills"
          />
        </div>

        {/* ── Orders List ── */}
        {loading ? (
          <div className="flex items-center justify-center py-20">
            <Spinner size="lg" />
          </div>
        ) : orders.length === 0 ? (
          <Card className="p-12 text-center flex flex-col items-center gap-3">
            <div className="p-3 rounded-full bg-surface-container-high text-on-surface-variant">
              <Icon name="receipt_long" size="lg" />
            </div>
            <h3 className="text-base font-bold text-on-surface">Không tìm thấy đơn hàng nào</h3>
            <p className="text-xs text-on-surface-variant max-w-sm">
              Bạn chưa có đơn hàng nào ở trạng thái này. Khám phá các thiết bị công nghệ mới nhất tại MobieX!
            </p>
            <Link to="/products" className="mt-2">
              <Button variant="primary" size="md" leftIcon="shopping_bag">
                Khám phá sản phẩm
              </Button>
            </Link>
          </Card>
        ) : (
          <div className="space-y-4">
            {orders.map((order) => {
              const cfg = STATUS_CONFIG[order.status] || { label: order.status, variant: 'neutral' }
              const items = order.items ?? []
              const firstItem = items[0]
              const remainingCount = items.length - 1

              return (
                <Card
                  key={order.id}
                  className="p-5 space-y-4 hover:border-outline transition-colors"
                >
                  {/* Order Top Bar */}
                  <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-outline-variant/15 text-xs">
                    <div className="flex items-center gap-2.5 flex-wrap">
                      <span className="font-mono font-bold text-on-surface text-sm">
                        #{order.order_code || order.id}
                      </span>
                      <span className="text-outline">•</span>
                      <span className="text-on-surface-variant">
                        {order.created_at ? formatDate(order.created_at) : 'Gần đây'}
                      </span>
                    </div>

                    <div className="flex items-center gap-2">
                      <Badge variant={cfg.variant} size="sm">
                        {cfg.label}
                      </Badge>
                    </div>
                  </div>

                  {/* Order Items Preview */}
                  {firstItem && (
                    <div className="flex items-center justify-between gap-4 py-2">
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-14 h-14 rounded-xl bg-surface-container-high border border-outline-variant/20 flex items-center justify-center overflow-hidden shrink-0">
                          {firstItem.thumbnail || firstItem.product?.thumbnail ? (
                            <img
                              src={firstItem.thumbnail || firstItem.product?.thumbnail}
                              alt={firstItem.product_name}
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <Icon name="smartphone" size="sm" className="text-on-surface-variant" />
                          )}
                        </div>

                        <div className="min-w-0">
                          <p className="text-xs font-bold text-on-surface truncate">
                            {firstItem.product_name || firstItem.product?.name || 'Sản phẩm MobieX'}
                          </p>
                          <p className="text-[11px] text-on-surface-variant mt-0.5 truncate">
                            {firstItem.variant_name || firstItem.sku ? `Phân loại: ${formatVariantLabel(firstItem.variant_name || firstItem.sku)}` : ''}
                            {firstItem.quantity ? `  × ${firstItem.quantity}` : ''}
                          </p>
                          {remainingCount > 0 && (
                            <span className="text-[10px] text-primary font-semibold mt-1 inline-block">
                              + và {remainingCount} sản phẩm khác trong kiện hàng
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="text-right shrink-0">
                        <span className="text-[10px] text-on-surface-variant block">Tổng thanh toán</span>
                        <span className="text-sm font-extrabold text-primary font-mono">
                          {formatCurrencyVND(order.total_amount)}
                        </span>
                      </div>
                    </div>
                  )}

                  {/* Action Buttons Bar */}
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-outline-variant/15 text-xs">
                    <span className="text-[11px] text-on-surface-variant">
                      Phương thức: <strong className="uppercase text-on-surface">{order.payment_method || 'COD'}</strong>
                    </span>

                    <div className="flex items-center gap-2">
                      <Button
                        variant="outline"
                        size="xs"
                        leftIcon="replay"
                        loading={reorderingOrderId === order.id}
                        onClick={() => handleReorder(order)}
                      >
                        Mua lại
                      </Button>

                      <Link to={`/orders/${order.id}`}>
                        <Button
                          variant="primary"
                          size="xs"
                          rightIcon="chevron_right"
                        >
                          Chi tiết đơn
                        </Button>
                      </Link>
                    </div>
                  </div>
                </Card>
              )
            })}

            {/* Pagination */}
            {meta.last_page > 1 && (
              <div className="pt-4 flex justify-center">
                <Pagination
                  currentPage={meta.current_page}
                  lastPage={meta.last_page}
                  onPageChange={handlePageChange}
                />
              </div>
            )}
          </div>
        )}
      </div>
    </ClientAccountBlueprint>
  )
}
