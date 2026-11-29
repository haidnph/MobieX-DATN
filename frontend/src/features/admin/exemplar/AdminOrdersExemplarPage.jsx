// src/features/admin/exemplar/AdminOrdersExemplarPage.jsx
// MobieX Foundation Exemplar: Admin Orders List built with AdminDataListBlueprint.
// Demonstrates template-first development: ~65% reduction in boilerplate with TailAdmin Pro styling.

import { useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import axiosClient from '../../../api/axiosClient'
import EP from '../../../api/endpoints'
import { formatCurrencyVND } from '../../../utils/formatCurrencyVND'
import { formatDateTime } from '../../../utils/formatDate'
import { useToast } from '../../../contexts/ToastContext'
import { AdminDataListBlueprint } from '../../../blueprints'
import { Badge, Button, Select, Input, Icon } from '../../../design-system'

const STATUS_TABS = [
  { key: '', label: 'Tất cả' },
  { key: 'pending', label: 'Chờ xác nhận' },
  { key: 'confirmed', label: 'Đã xác nhận' },
  { key: 'processing', label: 'Đang chuẩn bị' },
  { key: 'shipping', label: 'Đang giao' },
  { key: 'received', label: 'Đã nhận hàng' },
  { key: 'delivered', label: 'Hoàn thành' },
  { key: 'cancelled', label: 'Đã hủy' },
]

export default function AdminOrdersExemplarPage() {
  const [searchParams, setSearchParams] = useSearchParams()

  const statusParam = searchParams.get('status') || ''
  const searchParam = searchParams.get('q') || ''
  const paymentStatusParam = searchParams.get('payment_status') || ''
  const shipperParam = searchParams.get('shipper') || ''
  const fromDateParam = searchParams.get('from_date') || ''
  const toDateParam = searchParams.get('to_date') || ''
  const pageParam = Number(searchParams.get('page')) || 1

  const { showToast } = useToast()

  const [orders, setOrders] = useState([])
  const [shippers, setShippers] = useState([])
  const [selectedOrderIds, setSelectedOrderIds] = useState([])
  const [meta, setMeta] = useState({ current_page: 1, last_page: 1, total: 0 })
  const [loading, setLoading] = useState(true)
  const [keyword, setKeyword] = useState(searchParam)
  const [error, setError] = useState('')

  // Fetch shippers
  useEffect(() => {
    axiosClient
      .get(EP.ADMIN_USERS, { params: { role: 'shipper', status: 'active', per_page: 50 } })
      .then(({ data }) => {
        const payload = data.data ?? data
        const list = Array.isArray(payload) ? payload : payload.data ?? []
        setShippers(list)
      })
      .catch(() => setShippers([]))
  }, [])

  // Fetch orders
  const fetchOrders = () => {
    setLoading(true)
    setError('')

    const params = { page: pageParam }
    if (statusParam) params.status = statusParam
    if (searchParam) params.q = searchParam
    if (paymentStatusParam) params.payment_status = paymentStatusParam
    if (shipperParam) params.shipper = shipperParam
    if (fromDateParam) params.from_date = fromDateParam
    if (toDateParam) params.to_date = toDateParam

    axiosClient
      .get(EP.ADMIN_ORDERS, { params })
      .then(({ data }) => {
        const payload = data.data ?? data
        setOrders(payload.data ?? (Array.isArray(payload) ? payload : []))
        setMeta({
          current_page: payload.current_page || 1,
          last_page: payload.last_page || 1,
          total: payload.total || 0,
        })
      })
      .catch((err) => {
        setError(err.response?.data?.message || err.message || 'Không thể tải danh sách đơn hàng.')
      })
      .finally(() => setLoading(false))
  }

  useEffect(() => {
    fetchOrders()
  }, [statusParam, searchParam, paymentStatusParam, shipperParam, fromDateParam, toDateParam, pageParam])

  // Update query params helper
  const updateQueryParam = (key, value) => {
    const next = new URLSearchParams(searchParams)
    if (value) next.set(key, value)
    else next.delete(key)
    next.set('page', '1')
    setSearchParams(next)
  }

  // Cross-page selection handlers
  const currentPageIds = useMemo(() => orders.map((o) => o.id), [orders])
  const handleToggleOrder = (orderId) => {
    setSelectedOrderIds((prev) =>
      prev.includes(orderId) ? prev.filter((id) => id !== orderId) : [...prev, orderId]
    )
  }

  const handleToggleAllCurrent = () => {
    const isAll = currentPageIds.every((id) => selectedOrderIds.includes(id))
    if (isAll) {
      setSelectedOrderIds((prev) => prev.filter((id) => !currentPageIds.includes(id)))
    } else {
      setSelectedOrderIds((prev) => Array.from(new Set([...prev, ...currentPageIds])))
    }
  }

  // Active filters calculation
  const activeFilters = useMemo(() => {
    const list = []
    if (searchParam) {
      list.push({
        key: 'q',
        label: `Từ khóa: "${searchParam}"`,
        onRemove: () => {
          setKeyword('')
          updateQueryParam('q', '')
        },
      })
    }
    if (paymentStatusParam) {
      list.push({
        key: 'payment_status',
        label: paymentStatusParam === 'paid' ? 'Đã thanh toán' : 'Chưa thanh toán',
        onRemove: () => updateQueryParam('payment_status', ''),
      })
    }
    if (shipperParam) {
      const sh = shippers.find((s) => String(s.id) === shipperParam)
      list.push({
        key: 'shipper',
        label: shipperParam === 'unassigned' ? 'Shipper: Chưa phân công' : `Shipper: ${sh?.name || '#' + shipperParam}`,
        onRemove: () => updateQueryParam('shipper', ''),
      })
    }
    if (fromDateParam) {
      list.push({
        key: 'from_date',
        label: `Từ ngày: ${fromDateParam}`,
        onRemove: () => updateQueryParam('from_date', ''),
      })
    }
    if (toDateParam) {
      list.push({
        key: 'to_date',
        label: `Đến ngày: ${toDateParam}`,
        onRemove: () => updateQueryParam('to_date', ''),
      })
    }
    return list
  }, [searchParam, paymentStatusParam, shipperParam, shippers, fromDateParam, toDateParam])

  // Table Columns Definition
  const columns = [
    {
      key: 'order_code',
      header: 'Mã đơn',
      render: (order) => (
        <Link
          to={`/admin/orders/${order.id}`}
          className="font-mono font-bold text-primary hover:underline"
        >
          {order.order_code || `#${order.id}`}
        </Link>
      ),
    },
    {
      key: 'customer',
      header: 'Khách hàng / Người nhận',
      render: (order) => (
        <div className="space-y-0.5">
          <p className="font-semibold text-on-surface">
            {order.shipping_name || order.user?.name || 'Khách vãng lai'}
          </p>
          <p className="text-[11px] text-on-surface-variant">
            {order.shipping_phone || order.user?.phone || '—'}
          </p>
        </div>
      ),
    },
    {
      key: 'shipper',
      header: 'Shipper phụ trách',
      render: (order) =>
        order.shipper ? (
          <div className="flex items-center gap-1.5 text-xs text-on-surface">
            <Icon name="local_shipping" size="xs" className="text-primary" />
            <span className="font-medium">{order.shipper.name}</span>
          </div>
        ) : (
          <span className="text-xs text-outline italic">Chưa chỉ định</span>
        ),
    },
    {
      key: 'created_at',
      header: 'Ngày đặt',
      render: (order) => (
        <span className="text-xs text-on-surface-variant tabular-nums">
          {formatDateTime(order.created_at)}
        </span>
      ),
    },
    {
      key: 'total_amount',
      header: 'Tổng tiền',
      align: 'right',
      render: (order) => (
        <span className="text-xs font-bold text-on-surface tabular-nums">
          {formatCurrencyVND(order.total_amount || 0)}
        </span>
      ),
    },
    {
      key: 'status',
      header: 'Trạng thái',
      align: 'center',
      render: (order) => {
        const variantMap = {
          pending: 'warning',
          confirmed: 'info',
          processing: 'info',
          shipping: 'warning',
          delivered: 'success',
          cancelled: 'error',
        }
        return (
          <Badge variant={variantMap[order.status] || 'neutral'} size="sm">
            {order.status}
          </Badge>
        )
      },
    },
    {
      key: 'payment_status',
      header: 'Thanh toán',
      align: 'center',
      render: (order) => (
        <Badge variant={order.payment_status === 'paid' ? 'success' : 'warning'} size="sm">
          {order.payment_status === 'paid' ? 'Đã TT' : 'Chưa TT'}
        </Badge>
      ),
    },
    {
      key: 'actions',
      header: 'Thao tác',
      align: 'right',
      render: (order) => (
        <div className="flex items-center justify-end gap-1.5">
          <Link
            to={`/admin/orders/${order.id}`}
            className="p-1.5 rounded-lg text-on-surface-variant hover:text-primary hover:bg-surface-container-high transition-colors"
            title="Chi tiết đơn hàng"
          >
            <Icon name="visibility" size="sm" />
          </Link>
          <a
            href={`/admin/orders/${order.id}/invoice`}
            target="_blank"
            rel="noreferrer"
            className="p-1.5 rounded-lg text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high transition-colors"
            title="In hóa đơn"
          >
            <Icon name="print" size="sm" />
          </a>
        </div>
      ),
    },
  ]

  // Filter controls JSX
  const filterControls = (
    <div className="flex flex-col md:flex-row items-stretch md:items-center gap-2.5">
      <Select
        placeholder="Thanh toán"
        value={paymentStatusParam}
        onChange={(e) => updateQueryParam('payment_status', e.target.value)}
        options={[
          { value: '', label: 'Tất cả thanh toán' },
          { value: 'paid', label: 'Đã thanh toán (Paid)' },
          { value: 'unpaid', label: 'Chưa thanh toán (Unpaid)' },
        ]}
      />

      <Select
        placeholder="Shipper"
        value={shipperParam}
        onChange={(e) => updateQueryParam('shipper', e.target.value)}
        options={[
          { value: '', label: 'Tất cả shipper' },
          { value: 'unassigned', label: 'Chưa phân công' },
          ...shippers.map((s) => ({ value: String(s.id), label: s.name })),
        ]}
      />
    </div>
  )

  return (
    <AdminDataListBlueprint
      title="Quản lý Đơn hàng (Exemplar Blueprint)"
      subtitle="Trang mẫu chuẩn hóa theo TailAdmin React Pro & MobieX Foundation"
      breadcrumbItems={[
        { label: 'Admin', to: '/admin' },
        { label: 'Đơn hàng' },
      ]}
      primaryAction={
        <div className="flex items-center gap-2">
          <a
            href="/api/admin/orders/export-csv"
            target="_blank"
            rel="noreferrer"
          >
            <Button variant="outline" size="sm" leftIcon="download">
              Xuất CSV
            </Button>
          </a>
        </div>
      }
      tabs={STATUS_TABS}
      activeTab={statusParam}
      onTabChange={(key) => updateQueryParam('status', key)}
      searchValue={keyword}
      onSearchChange={setKeyword}
      onSearchSubmit={() => updateQueryParam('q', keyword.trim())}
      searchPlaceholder="Tìm mã đơn, tên khách, SĐT..."
      filterControls={filterControls}
      activeFilters={activeFilters}
      onClearFilters={() => {
        setKeyword('')
        setSearchParams(new URLSearchParams())
      }}
      // Selection & Bulk
      selectable
      selectedKeys={selectedOrderIds}
      selectedCount={selectedOrderIds.length}
      onSelectRow={handleToggleOrder}
      onSelectAll={handleToggleAllCurrent}
      onClearSelection={() => setSelectedOrderIds([])}
      bulkActions={
        <Button
          variant="outline"
          size="sm"
          leftIcon="print"
          className="bg-white/10 text-white border-white/20 hover:bg-white/20"
          onClick={() => {
            window.open(`/api/admin/orders/batch-print?order_ids=${selectedOrderIds.join(',')}&format=html`, '_blank')
          }}
        >
          In {selectedOrderIds.length} phiếu đơn
        </Button>
      }
      // Table data
      columns={columns}
      data={orders}
      loading={loading}
      currentPage={meta.current_page}
      lastPage={meta.last_page}
      total={meta.total}
      onPageChange={(page) => updateQueryParam('page', String(page))}
      error={error}
      onRetry={fetchOrders}
    />
  )
}
