// src/features/admin/AdminOrderListPage.jsx
// Standardized Admin Order Management page powered by AdminDataListBlueprint & MobieX Design System.
// Fully preserves YC-03 (Shipper/Buyer), YC-04 (Batch Print max 50 / D-08), and YC-05 (Unified Filtering & Search).

import { useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import axiosClient from '../../api/axiosClient'
import EP from '../../api/endpoints'
import { formatCurrencyVND } from '../../utils/formatCurrencyVND'
import { formatDateTime } from '../../utils/formatDate'
import { useToast } from '../../contexts/ToastContext'
import { AdminDataListBlueprint } from '../../blueprints'
import { Badge, Button, Select, Input, Icon } from '../../design-system'

const STATUS_CONFIG = {
  pending:    { label: 'Chờ xác nhận',  variant: 'pending', icon: 'pending_actions' },
  confirmed:  { label: 'Đã xác nhận',   variant: 'info',    icon: 'task_alt' },
  processing: { label: 'Đang chuẩn bị', variant: 'info',    icon: 'package_2' },
  shipping:   { label: 'Đang giao',     variant: 'warning', icon: 'local_shipping' },
  received:   { label: 'Đã nhận hàng',  variant: 'info',    icon: 'inventory' },
  delivered:  { label: 'Hoàn thành',    variant: 'success', icon: 'check_circle' },
  cancelled:  { label: 'Đã hủy',        variant: 'error',   icon: 'cancel' },
}

const STATUS_TABS = [
  { key: '',           label: 'Tất cả' },
  { key: 'pending',    label: 'Chờ xác nhận' },
  { key: 'confirmed',  label: 'Đã xác nhận' },
  { key: 'processing', label: 'Đang chuẩn bị' },
  { key: 'shipping',   label: 'Đang giao' },
  { key: 'received',   label: 'Đã nhận hàng' },
  { key: 'delivered',  label: 'Hoàn thành' },
  { key: 'cancelled',  label: 'Đã hủy' },
]

export default function AdminOrderListPage() {
  const [searchParams, setSearchParams] = useSearchParams()

  const statusParam        = searchParams.get('status') || ''
  const searchParam        = searchParams.get('q') || searchParams.get('search') || ''
  const paymentStatusParam = searchParams.get('payment_status') || ''
  const shipperParam       = searchParams.get('shipper') || ''
  const fromDateParam      = searchParams.get('from_date') || ''
  const toDateParam        = searchParams.get('to_date') || ''
  const pageParam          = Number(searchParams.get('page')) || 1

  const { showToast } = useToast()

  const [orders, setOrders] = useState([])
  const [shippers, setShippers] = useState([])
  const [selectedOrderIds, setSelectedOrderIds] = useState([])
  const [meta, setMeta] = useState({ current_page: 1, last_page: 1, total: 0 })
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [keyword, setKeyword] = useState(searchParam)

  // Keep search keyword in sync if URL param changes externally
  useEffect(() => {
    setKeyword(searchParam)
  }, [searchParam])

  // Fetch shippers for filter dropdown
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

  // Fetch orders with current filters and pagination
  const fetchOrders = () => {
    setLoading(true)
    setError('')

    const params = { page: pageParam, per_page: 10 }
    if (statusParam) params.status = statusParam
    if (searchParam) params.search = searchParam
    if (paymentStatusParam) params.payment_status = paymentStatusParam
    if (shipperParam) params.shipper = shipperParam
    if (fromDateParam) params.from_date = fromDateParam
    if (toDateParam) params.to_date = toDateParam

    axiosClient
      .get(EP.ADMIN_ORDERS, { params })
      .then(({ data }) => {
        let items = []
        let current_page = 1
        let last_page = 1
        let total = 0

        if (Array.isArray(data)) {
          items = data
          total = data.length
        } else if (Array.isArray(data.data)) {
          items = data.data
          current_page = data.current_page ?? data.meta?.current_page ?? 1
          last_page = data.last_page ?? data.meta?.last_page ?? 1
          total = data.total ?? data.meta?.total ?? items.length
        } else if (data.data && Array.isArray(data.data.data)) {
          items = data.data.data
          current_page = data.data.current_page ?? 1
          last_page = data.data.last_page ?? 1
          total = data.data.total ?? items.length
        }

        setOrders(items)
        setMeta({ current_page, last_page, total })
      })
      .catch((err) => {
        setOrders([])
        setError(err.response?.data?.message || err.message || 'Không thể tải danh sách đơn hàng.')
      })
      .finally(() => setLoading(false))
  }

  useEffect(() => {
    fetchOrders()
  }, [statusParam, searchParam, paymentStatusParam, shipperParam, fromDateParam, toDateParam, pageParam])

  // Query param helper
  const updateQueryParam = (key, value) => {
    const next = new URLSearchParams(searchParams)
    if (value) next.set(key, value)
    else next.delete(key)
    next.delete('page')
    setSearchParams(next)
  }

  const handlePageChange = (newPage) => {
    const next = new URLSearchParams(searchParams)
    next.set('page', String(newPage))
    setSearchParams(next)
  }

  const handleResetFilters = () => {
    setKeyword('')
    setSearchParams(new URLSearchParams())
  }

  // Cross-page selection logic (TC-04.01, TC-04.02, TC-04.03)
  const currentPageIds = useMemo(() => orders.map((o) => o.id), [orders])
  const isAllCurrentSelected =
    currentPageIds.length > 0 && currentPageIds.every((id) => selectedOrderIds.includes(id))

  const handleToggleOrder = (orderId) => {
    setSelectedOrderIds((prev) =>
      prev.includes(orderId) ? prev.filter((id) => id !== orderId) : [...prev, orderId]
    )
  }

  const handleToggleAllCurrent = () => {
    if (isAllCurrentSelected) {
      setSelectedOrderIds((prev) => prev.filter((id) => !currentPageIds.includes(id)))
    } else {
      setSelectedOrderIds((prev) => Array.from(new Set([...prev, ...currentPageIds])))
    }
  }

  const handleClearSelected = () => {
    setSelectedOrderIds([])
  }

  // Batch print action (YC-04, D-08, TC-04.06, TC-04.07)
  const handleBatchPrint = () => {
    if (selectedOrderIds.length === 0) {
      showToast('Vui lòng chọn ít nhất 1 đơn hàng để in (TC-04.06)', 'warning')
      return
    }
    if (selectedOrderIds.length > 50) {
      showToast('Tối đa 50 đơn hàng mỗi lần in theo quy tắc D-08. Vui lòng chia đợt in.', 'error')
      return
    }
    window.open(`/api/admin/orders/batch-print?order_ids=${selectedOrderIds.join(',')}&format=html`, '_blank')
  }

  // CSV Export action with UTF-8 BOM
  const handleExportCSV = () => {
    if (orders.length === 0) return

    const BOM = '\uFEFF'
    const headers = [
      'Mã đơn hàng',
      'Khách hàng',
      'SĐT',
      'Địa chỉ',
      'Ngày tạo',
      'Tổng tiền (VNĐ)',
      'Trạng thái đơn',
      'Thanh toán',
    ]

    const rows = orders.map((o) => [
      `"${o.order_code || o.id}"`,
      `"${o.recipient_name || o.shipping_name || o.user?.name || 'Khách lẻ'}"`,
      `"${o.recipient_phone || o.shipping_phone || o.user?.phone || ''}"`,
      `"${(o.shipping_address_line || o.shipping_address || '').replace(/"/g, '""')}"`,
      `"${formatDateTime(o.created_at)}"`,
      `"${o.total_amount || 0}"`,
      `"${STATUS_CONFIG[o.status]?.label || o.status}"`,
      `"${o.payment_status === 'paid' ? 'Đã thanh toán' : 'Chưa thanh toán'}"`,
    ])

    const csvContent = BOM + [headers.join(','), ...rows.map((r) => r.join(','))].join('\r\n')
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.setAttribute('download', `MobieX_DonHang_${new Date().toISOString().slice(0, 10)}.csv`)
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
    URL.revokeObjectURL(url)
  }

  // Active filters list
  const activeFilters = useMemo(() => {
    const list = []
    if (statusParam) {
      list.push({
        key: 'status',
        label: `Trạng thái: ${STATUS_CONFIG[statusParam]?.label || statusParam}`,
        onRemove: () => updateQueryParam('status', ''),
      })
    }
    if (searchParam) {
      list.push({
        key: 'q',
        label: `Tìm: "${searchParam}"`,
        onRemove: () => {
          setKeyword('')
          updateQueryParam('q', '')
        },
      })
    }
    if (paymentStatusParam) {
      list.push({
        key: 'payment_status',
        label: `Thanh toán: ${paymentStatusParam === 'paid' ? 'Đã thanh toán' : 'Chưa thanh toán'}`,
        onRemove: () => updateQueryParam('payment_status', ''),
      })
    }
    if (shipperParam) {
      const sh = shippers.find((s) => String(s.id) === shipperParam)
      const label = shipperParam === 'unassigned' ? 'Shipper: Chưa phân công' : `Shipper: ${sh?.name || '#' + shipperParam}`
      list.push({
        key: 'shipper',
        label,
        onRemove: () => updateQueryParam('shipper', ''),
      })
    }
    if (fromDateParam) {
      list.push({
        key: 'from_date',
        label: `Từ: ${fromDateParam}`,
        onRemove: () => updateQueryParam('from_date', ''),
      })
    }
    if (toDateParam) {
      list.push({
        key: 'to_date',
        label: `Đến: ${toDateParam}`,
        onRemove: () => updateQueryParam('to_date', ''),
      })
    }
    return list
  }, [statusParam, searchParam, paymentStatusParam, shipperParam, shippers, fromDateParam, toDateParam])

  // Table Columns Definition
  const columns = [
    {
      key: 'order_code',
      header: 'Mã đơn',
      render: (order) => (
        <Link
          to={`/admin/orders/${order.id}`}
          className="font-mono font-bold text-primary hover:underline inline-flex items-center gap-1.5 whitespace-nowrap"
        >
          <Icon name="receipt" size="xs" />
          <span>{order.order_code || `#${order.id}`}</span>
        </Link>
      ),
    },
    {
      key: 'customer',
      header: 'Khách hàng / Người nhận',
      render: (order) => (
        <div className="space-y-0.5 min-w-[130px]">
          <div className="font-semibold text-on-surface">
            {order.recipient_name || order.shipping_name || order.user?.name || 'Khách lẻ'}
          </div>
          <div className="text-xs text-on-surface-variant">
            {order.recipient_phone || order.shipping_phone || order.user?.phone || '—'}
          </div>
          {order.buyer?.name && order.recipient_name && order.buyer.name !== order.recipient_name && (
            <div className="text-[10px] text-outline">
              Đặt bởi: {order.buyer.name}
            </div>
          )}
        </div>
      ),
    },
    {
      key: 'shipper',
      header: 'Shipper',
      render: (order) =>
        order.shipper ? (
          <div className="flex items-center gap-1.5 text-xs font-medium text-on-surface whitespace-nowrap">
            <Icon name="delivery_dining" size="xs" className="text-primary" />
            <span>{order.shipper.name}</span>
          </div>
        ) : (
          <span className="text-xs text-outline italic whitespace-nowrap">Chưa giao</span>
        ),
    },
    {
      key: 'created_at',
      header: 'Ngày đặt',
      render: (order) => (
        <span className="text-xs text-on-surface-variant tabular-nums whitespace-nowrap">
          {formatDateTime(order.created_at)}
        </span>
      ),
    },
    {
      key: 'total_amount',
      header: 'Tổng tiền',
      align: 'right',
      render: (order) => (
        <span className="font-semibold text-primary tabular-nums whitespace-nowrap">
          {formatCurrencyVND(order.total_amount || 0)}
        </span>
      ),
    },
    {
      key: 'status',
      header: 'Trạng thái',
      align: 'center',
      render: (order) => {
        const cfg = STATUS_CONFIG[order.status] || {
          label: order.status,
          variant: 'neutral',
          icon: 'info',
        }
        return (
          <div className="inline-flex justify-center whitespace-nowrap">
            <Badge variant={cfg.variant} size="sm" icon={cfg.icon}>
              {cfg.label}
            </Badge>
          </div>
        )
      },
    },
    {
      key: 'payment_status',
      header: 'Thanh toán',
      align: 'center',
      render: (order) => {
        const isPaid = order.payment_status === 'paid'
        return (
          <div className="inline-flex justify-center whitespace-nowrap">
            <Badge
              variant={isPaid ? 'success' : 'neutral'}
              size="sm"
              icon={isPaid ? 'check_circle' : 'schedule'}
            >
              {isPaid ? 'Đã thanh toán' : 'Chưa thanh toán'}
            </Badge>
          </div>
        )
      },
    },
    {
      key: 'actions',
      header: 'Thao tác',
      align: 'right',
      render: (order) => (
        <div className="flex items-center justify-end gap-1.5">
          <button
            type="button"
            onClick={() => window.open(`/api/admin/orders/${order.id}/print?format=html`, '_blank')}
            title="In phiếu đơn này"
            className="p-1.5 rounded-lg bg-surface-container-high hover:bg-surface-bright text-on-surface-variant hover:text-primary transition-all text-xs border border-outline-variant/30 cursor-pointer"
          >
            <Icon name="print" size="xs" />
          </button>
          <Link
            to={`/admin/orders/${order.id}`}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-surface-container-high hover:bg-primary hover:text-on-primary transition-all text-xs font-semibold text-on-surface border border-outline-variant/30"
            title="Xem chi tiết đơn hàng"
          >
            <span>Xem</span>
            <Icon name="arrow_forward" size="xs" />
          </Link>
        </div>
      ),
    },
  ]

  // Filter controls JSX
  const filterControls = (
    <div className="flex flex-col md:flex-row items-stretch md:items-center gap-2.5">
      <div className="w-full md:w-48">
        <Select
          value={paymentStatusParam}
          onChange={(e) => updateQueryParam('payment_status', e.target.value)}
          options={[
            { value: '', label: 'Tất cả thanh toán' },
            { value: 'paid', label: 'Đã thanh toán (Paid)' },
            { value: 'unpaid', label: 'Chưa thanh toán (Unpaid)' },
          ]}
        />
      </div>

      <div className="w-full md:w-48">
        <Select
          value={shipperParam}
          onChange={(e) => updateQueryParam('shipper', e.target.value)}
          options={[
            { value: '', label: 'Tất cả shipper' },
            { value: 'unassigned', label: 'Chưa phân công' },
            ...shippers.map((s) => ({ value: String(s.id), label: s.name })),
          ]}
        />
      </div>

      <div className="w-full md:w-36">
        <Input
          type="date"
          aria-label="Từ ngày"
          value={fromDateParam}
          onChange={(e) => updateQueryParam('from_date', e.target.value)}
        />
      </div>

      <div className="w-full md:w-36">
        <Input
          type="date"
          aria-label="Đến ngày"
          value={toDateParam}
          onChange={(e) => updateQueryParam('to_date', e.target.value)}
        />
      </div>
    </div>
  )

  return (
    <AdminDataListBlueprint
      title="Quản lý đơn hàng"
      subtitle={loading ? 'Đang tải danh sách đơn hàng...' : `Tổng số: ${meta.total} đơn hàng trên hệ thống`}
      breadcrumbItems={[
        { label: 'Admin', to: '/admin' },
        { label: 'Đơn hàng' },
      ]}
      primaryAction={
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            leftIcon="file_download"
            onClick={handleExportCSV}
            disabled={orders.length === 0}
          >
            Xuất CSV
          </Button>
          <Button
            variant="primary"
            size="sm"
            leftIcon="print"
            onClick={handleBatchPrint}
          >
            In hàng loạt {selectedOrderIds.length > 0 ? `(${selectedOrderIds.length})` : ''}
          </Button>
        </div>
      }
      tabs={STATUS_TABS}
      activeTab={statusParam}
      onTabChange={(key) => updateQueryParam('status', key)}
      searchValue={keyword}
      onSearchChange={setKeyword}
      onSearchSubmit={() => updateQueryParam('q', keyword.trim())}
      searchPlaceholder="Tìm mã đơn, tên hoặc số điện thoại khách hàng..."
      filterControls={filterControls}
      activeFilters={activeFilters}
      onClearFilters={handleResetFilters}
      // Selection & Bulk Actions
      selectable
      selectedKeys={selectedOrderIds}
      selectedCount={selectedOrderIds.length}
      onSelectRow={handleToggleOrder}
      onSelectAll={handleToggleAllCurrent}
      onClearSelection={handleClearSelected}
      bulkActions={
        <Button
          variant="outline"
          size="sm"
          leftIcon="print"
          className="bg-white/10 text-white border-white/20 hover:bg-white/20"
          onClick={handleBatchPrint}
        >
          In {selectedOrderIds.length} phiếu đơn
        </Button>
      }
      // Table Data
      columns={columns}
      data={orders}
      keyField="id"
      loading={loading}
      currentPage={meta.current_page}
      lastPage={meta.last_page}
      total={meta.total}
      onPageChange={handlePageChange}
      error={error}
      onRetry={fetchOrders}
      emptyMessage="Không tìm thấy đơn hàng nào phù hợp với bộ lọc."
    />
  )
}
