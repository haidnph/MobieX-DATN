// src/features/admin/AdminCouponPage.jsx
// Standardized Admin Coupon Management powered by AdminDataListBlueprint & MobieX Design System.
// Preserves YC-07 (Soft deactivate/activate), Item 11 (Lifecycle tabs, Sort, Usage Progress, Pagination), and YC-08.

import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import axiosClient from '../../api/axiosClient'
import EP from '../../api/endpoints'
import { formatCurrencyVND } from '../../utils/formatCurrencyVND'
import { formatDate } from '../../utils/formatDate'
import { useToast } from '../../contexts/ToastContext'
import { AdminDataListBlueprint } from '../../blueprints'
import { Badge, Button, ConfirmModal, Icon, Select } from '../../design-system'

const STATUS_BADGES = {
  active: { label: 'Đang hoạt động', variant: 'success' },
  upcoming: { label: 'Sắp diễn ra', variant: 'info' },
  exhausted: { label: 'Đã hết lượt', variant: 'warning' },
  expired: { label: 'Đã hết hạn', variant: 'danger' },
  paused: { label: 'Tạm dừng', variant: 'neutral' },
}

const LIFECYCLE_TABS = [
  { key: '', label: 'Tất cả' },
  { key: 'active', label: 'Đang hoạt động' },
  { key: 'upcoming', label: 'Sắp diễn ra' },
  { key: 'exhausted', label: 'Hết lượt' },
  { key: 'expired', label: 'Đã hết hạn' },
  { key: 'paused', label: 'Tạm dừng' },
]

export default function AdminCouponPage() {
  const { showToast } = useToast()

  const [coupons, setCoupons] = useState([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [lifecycleTab, setLifecycleTab] = useState('')
  const [sortBy, setSortBy] = useState('latest')
  const [page, setPage] = useState(1)
  const [meta, setMeta] = useState({ current_page: 1, last_page: 1, total: 0 })

  const [toggleTarget, setToggleTarget] = useState(null)
  const [toggling, setToggling] = useState(false)

  const fetchCoupons = (targetPage = page) => {
    setLoading(true)
    axiosClient
      .get(EP.ADMIN_COUPONS, {
        params: {
          page: targetPage,
          per_page: 15,
          search: search.trim() || undefined,
          lifecycle_status: lifecycleTab || undefined,
          sort: sortBy || undefined,
        },
      })
      .then(({ data }) => {
        const list = Array.isArray(data?.data) ? data.data : Array.isArray(data) ? data : []
        setCoupons(list)
        setMeta({
          current_page: data?.current_page ?? 1,
          last_page: data?.last_page ?? 1,
          total: data?.total ?? list.length,
        })
      })
      .catch((err) => showToast(err.message || 'Không thể tải danh sách mã giảm giá', 'error'))
      .finally(() => setLoading(false))
  }

  useEffect(() => {
    fetchCoupons(page)
  }, [page, lifecycleTab, sortBy])

  useEffect(() => {
    const t = setTimeout(() => {
      if (page === 1) fetchCoupons(1)
      else setPage(1)
    }, 300)
    return () => clearTimeout(t)
  }, [search])

  const handleToggleStatus = async () => {
    if (!toggleTarget) return
    setToggling(true)
    const isActivating = !toggleTarget.is_active
    try {
      if (isActivating) {
        await axiosClient.post(`/admin/coupons/${toggleTarget.id}/activate`)
        showToast('Đã kích hoạt lại mã giảm giá thành công!', 'success')
      } else {
        await axiosClient.post(`/admin/coupons/${toggleTarget.id}/deactivate`)
        showToast('Đã ngừng kích hoạt mã giảm giá!', 'info')
      }
      setToggleTarget(null)
      fetchCoupons(page)
    } catch (err) {
      showToast(err.message || 'Không thể thay đổi trạng thái mã giảm giá', 'error')
    } finally {
      setToggling(false)
    }
  }

  const columns = [
    {
      key: 'code',
      header: 'Mã & Tên chương trình',
      render: (c) => (
        <div className="space-y-0.5">
          <div className="flex items-center gap-1.5">
            <span className="font-mono font-bold text-primary text-sm">{c.code}</span>
            {c.show_on_home && (
              <Badge variant="info" size="sm">Trang chủ</Badge>
            )}
          </div>
          {c.name && <span className="block text-xs text-on-surface-variant">{c.name}</span>}
        </div>
      ),
    },
    {
      key: 'discount',
      header: 'Loại & Mức giảm',
      render: (c) => {
        const isPercent = (c.discount_type || c.type) === 'percent'
        const discountVal = c.discount_value ?? c.value
        return isPercent ? (
          <div className="space-y-0.5">
            <span className="text-secondary font-bold">{Number(discountVal)}%</span>
            {c.max_discount && Number(c.max_discount) > 0 && (
              <p className="text-[11px] text-outline">Tối đa {formatCurrencyVND(c.max_discount)}</p>
            )}
          </div>
        ) : (
          <span className="text-secondary font-bold">{formatCurrencyVND(discountVal)}</span>
        )
      },
    },
    {
      key: 'min_order',
      header: 'Điều kiện đơn',
      render: (c) => {
        const minOrder = c.min_order_amount ?? 0
        return (
          <div className="text-xs text-on-surface-variant space-y-0.5">
            <p>{Number(minOrder) > 0 ? `Từ ${formatCurrencyVND(minOrder)}` : 'Không tối thiểu'}</p>
            <p className="text-[11px] text-outline">
              {c.max_uses_per_customer ? `${c.max_uses_per_customer} lượt/khách` : 'Không giới hạn/khách'}
            </p>
          </div>
        )
      },
    },
    {
      key: 'usage',
      header: 'Tiến độ sử dụng',
      align: 'center',
      render: (c) => {
        const used = Number(c.used_count ?? 0) + Number(c.reserved_count ?? 0)
        const limit = c.usage_limit ? Number(c.usage_limit) : null
        const pct = limit ? Math.min(100, Math.round((used / limit) * 100)) : 0
        return (
          <div className="min-w-[110px] space-y-1 text-left">
            <div className="flex justify-between font-mono text-[11px]">
              <strong className="text-on-surface">{used}</strong>
              <span className="text-outline">/ {limit ?? '∞'}</span>
            </div>
            {limit && (
              <div className="w-full h-1.5 rounded-full bg-surface-container-high overflow-hidden">
                <div
                  className={`h-full rounded-full ${pct >= 100 ? 'bg-error' : pct >= 80 ? 'bg-amber-500' : 'bg-primary'}`}
                  style={{ width: `${pct}%` }}
                />
              </div>
            )}
          </div>
        )
      },
    },
    {
      key: 'expiry',
      header: 'Thời gian hiệu lực',
      render: (c) => (
        <div className="text-xs text-on-surface-variant space-y-0.5">
          <p>Từ: {c.start_at ? formatDate(c.start_at) : 'Ngay lập tức'}</p>
          <p>Đến: {c.end_at || c.expires_at ? formatDate(c.end_at || c.expires_at) : 'Vĩnh viễn'}</p>
        </div>
      ),
    },
    {
      key: 'status',
      header: 'Trạng thái',
      align: 'center',
      render: (c) => {
        const st = c.lifecycle_status || (c.is_active ? 'active' : 'paused')
        const cfg = STATUS_BADGES[st] || STATUS_BADGES.paused
        return <Badge variant={cfg.variant} size="sm">{cfg.label}</Badge>
      },
    },
    {
      key: 'actions',
      header: 'Thao tác',
      align: 'right',
      render: (c) => (
        <div className="flex items-center justify-end gap-1.5">
          <Link
            to={`/admin/coupons/${c.id}/edit`}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-surface-container-high hover:bg-primary hover:text-on-primary rounded-xl text-xs font-semibold text-on-surface transition-colors cursor-pointer border border-outline-variant/30"
          >
            <Icon name="edit" size="xs" />
            <span>Sửa</span>
          </Link>
          <button
            type="button"
            onClick={() => setToggleTarget(c)}
            className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-semibold transition-colors cursor-pointer active:scale-95 border ${
              c.is_active
                ? 'bg-amber-500/15 hover:bg-amber-500/25 text-amber-700 dark:text-amber-400 border-amber-500/30'
                : 'bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-700 dark:text-emerald-400 border-emerald-500/30'
            }`}
          >
            <Icon name={c.is_active ? 'pause_circle' : 'play_circle'} size="xs" />
            <span>{c.is_active ? 'Tạm dừng' : 'Kích hoạt'}</span>
          </button>
        </div>
      ),
    },
  ]

  return (
    <>
      <AdminDataListBlueprint
        title="Mã giảm giá (Coupons)"
        subtitle="Quản lý chiến dịch khuyến mãi, theo dõi tiến độ sử dụng và lịch sử điều chỉnh trên MobieX."
        breadcrumbItems={[
          { label: 'Admin', to: '/admin' },
          { label: 'Mã giảm giá' },
        ]}
        primaryAction={
          <Button as={Link} to="/admin/coupons/create" variant="primary" size="sm" leftIcon="add">
            Tạo mã mới
          </Button>
        }
        tabs={LIFECYCLE_TABS}
        activeTab={lifecycleTab}
        onTabChange={(k) => {
          setLifecycleTab(k)
          setPage(1)
        }}
        searchValue={search}
        onSearchChange={setSearch}
        searchPlaceholder="Tìm kiếm theo mã code, tên chương trình..."
        filterControls={
          <div className="w-full md:w-48">
            <Select
              value={sortBy}
              onChange={(e) => {
                setSortBy(e.target.value)
                setPage(1)
              }}
              options={[
                { value: 'latest', label: 'Mới nhất' },
                { value: 'end_at_asc', label: 'Sắp hết hạn' },
                { value: 'used_desc', label: 'Dùng nhiều nhất' },
                { value: 'created_asc', label: 'Cũ nhất' },
              ]}
            />
          </div>
        }
        columns={columns}
        data={coupons}
        keyField="id"
        loading={loading}
        currentPage={meta.current_page}
        lastPage={meta.last_page}
        total={meta.total}
        onPageChange={(nextPage) => setPage(nextPage)}
        emptyMessage="Chưa có mã giảm giá nào phù hợp."
      />

      <ConfirmModal
        open={Boolean(toggleTarget)}
        onClose={() => setToggleTarget(null)}
        onConfirm={handleToggleStatus}
        title={toggleTarget?.is_active ? 'Tạm dừng mã giảm giá' : 'Kích hoạt lại mã giảm giá'}
        message={
          toggleTarget?.is_active
            ? `Bạn có chắc chắn muốn tạm dừng mã "${toggleTarget?.code}"? Khách hàng sẽ không thể tiếp tục áp dụng mã này khi đặt hàng.`
            : `Kích hoạt lại mã "${toggleTarget?.code}" để khách hàng tiếp tục sử dụng?`
        }
        confirmText={toggleTarget?.is_active ? 'Tạm dừng mã' : 'Kích hoạt mã'}
        variant={toggleTarget?.is_active ? 'warning' : 'primary'}
        loading={toggling}
      />
    </>
  )
}
