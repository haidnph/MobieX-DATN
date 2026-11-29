// src/features/admin/AdminCouponPage.jsx
// Standardized Admin Coupon Management powered by AdminDataListBlueprint & MobieX Design System.
// Preserves YC-07 (Soft deactivate/activate, no hard deletion of used vouchers) and YC-08 (Flash Sale segregation).

import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import axiosClient from '../../api/axiosClient'
import EP from '../../api/endpoints'
import { formatCurrencyVND } from '../../utils/formatCurrencyVND'
import { formatDate } from '../../utils/formatDate'
import { useToast } from '../../contexts/ToastContext'
import { AdminDataListBlueprint } from '../../blueprints'
import { Badge, Button, ConfirmModal, Icon } from '../../design-system'

export default function AdminCouponPage() {
  const { showToast } = useToast()

  const [coupons, setCoupons] = useState([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')

  // Toggle status dialog (Deactivate / Activate - YC-07 & D-03)
  const [toggleTarget, setToggleTarget] = useState(null)
  const [toggling, setToggling] = useState(false)

  const fetchCoupons = () => {
    setLoading(true)
    axiosClient
      .get(EP.ADMIN_COUPONS)
      .then(({ data }) => {
        const payload = data.data ?? data
        setCoupons(Array.isArray(payload) ? payload : (payload.data ?? []))
      })
      .catch((err) => showToast(err.message || 'Không thể tải danh sách mã giảm giá', 'error'))
      .finally(() => setLoading(false))
  }

  useEffect(() => {
    fetchCoupons()
  }, [])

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
      fetchCoupons()
    } catch (err) {
      showToast(err.message || 'Không thể thay đổi trạng thái mã giảm giá', 'error')
    } finally {
      setToggling(false)
    }
  }

  // Filter by search keyword on client
  const filteredCoupons = coupons.filter((c) => {
    if (!search.trim()) return true
    const q = search.toLowerCase()
    return (
      (c.code && c.code.toLowerCase().includes(q)) ||
      (c.name && c.name.toLowerCase().includes(q)) ||
      (c.description && c.description.toLowerCase().includes(q))
    )
  })

  const columns = [
    {
      key: 'code',
      header: 'Mã Code',
      render: (c) => (
        <div>
          <span className="font-mono font-bold text-primary text-sm">{c.code}</span>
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
            <span className="text-secondary font-bold">{discountVal}%</span>
            {c.max_discount && Number(c.max_discount) > 0 && (
              <p className="text-[11px] text-outline">
                Tối đa {formatCurrencyVND(c.max_discount)}
              </p>
            )}
          </div>
        ) : (
          <span className="text-secondary font-bold">
            {formatCurrencyVND(discountVal)}
          </span>
        )
      },
    },
    {
      key: 'min_order',
      header: 'Đơn tối thiểu',
      render: (c) => {
        const minOrder = c.min_order_amount ?? 0
        return (
          <span className="text-xs text-on-surface-variant">
            {Number(minOrder) > 0 ? formatCurrencyVND(minOrder) : 'Không giới hạn'}
          </span>
        )
      },
    },
    {
      key: 'usage',
      header: 'Lượt dùng',
      align: 'center',
      render: (c) => (
        <span className="font-mono text-xs">
          <strong className="text-on-surface">{c.used_count ?? 0}</strong>
          <span className="text-outline"> / {c.usage_limit ?? '∞'}</span>
        </span>
      ),
    },
    {
      key: 'issued',
      header: 'Đã lưu / Phát hành',
      align: 'center',
      render: (c) => (
        <span className="font-mono text-xs">
          <strong className="text-on-surface">{c.collectors_count ?? 0}</strong>
          <span className="text-outline"> / {c.issued_quantity ?? '∞'}</span>
        </span>
      ),
    },
    {
      key: 'expiry',
      header: 'Hạn dùng',
      render: (c) => {
        const expiry = c.end_at || c.expires_at
        return (
          <span className="text-xs text-on-surface-variant">
            {expiry ? formatDate(expiry) : 'Vĩnh viễn'}
          </span>
        )
      },
    },
    {
      key: 'status',
      header: 'Trạng thái',
      align: 'center',
      render: (c) => (
        <Badge variant={c.is_active ? 'success' : 'neutral'} size="sm">
          {c.is_active ? 'Hoạt động' : 'Tạm dừng'}
        </Badge>
      ),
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
        subtitle="Quản lý chiến dịch khuyến mãi, voucher chiết khấu đơn hàng trên MobieX."
        breadcrumbItems={[
          { label: 'Admin', to: '/admin' },
          { label: 'Mã giảm giá' },
        ]}
        primaryAction={
          <Link to="/admin/coupons/create">
            <Button variant="primary" size="sm" leftIcon="add">
              Tạo mã mới
            </Button>
          </Link>
        }
        searchValue={search}
        onSearchChange={setSearch}
        searchPlaceholder="Tìm kiếm theo mã code, tên chương trình..."
        columns={columns}
        data={filteredCoupons}
        keyField="id"
        loading={loading}
        emptyMessage="Chưa có mã giảm giá nào phù hợp."
      />

      {/* Toggle Status Confirmation (YC-07 & D-03: Không xóa cứng) */}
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
