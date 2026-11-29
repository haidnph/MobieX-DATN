// src/features/admin/AdminCouponPage.jsx
// Admin promotional coupon code management list interface.
// Links to Dedicated Pages for Create (/admin/coupons/create) and Edit (/admin/coupons/:id/edit).

import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import axiosClient from '../../api/axiosClient'
import EP from '../../api/endpoints'
import { formatCurrencyVND } from '../../utils/formatCurrencyVND'
import { formatDate } from '../../utils/formatDate'
import { useToast } from '../../contexts/ToastContext'
import Button from '../../components/common/Button'
import ConfirmDialog from '../../components/feedback/ConfirmDialog'
import Spinner from '../../components/common/Spinner'
import Badge from '../../components/common/Badge'

export default function AdminCouponPage() {
  const navigate = useNavigate()
  const { showToast } = useToast()

  const [coupons, setCoupons] = useState([])
  const [loading, setLoading] = useState(true)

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

  return (
    <div className="space-y-6">
      {/* Page Title & Add Button */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-on-surface">Mã giảm giá (Coupons)</h1>
          <p className="text-sm text-on-surface-variant">
            Quản lý chiến dịch khuyến mãi, voucher chiết khấu đơn hàng trên MobieX.
          </p>
        </div>
        <Link
          to="/admin/coupons/create"
          className="inline-flex items-center gap-1.5 px-4 py-2 bg-primary text-on-primary rounded-xl font-semibold text-sm hover:opacity-90 shadow-sm transition-all cursor-pointer active:scale-95 focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none"
        >
          <span className="material-symbols-outlined text-base">add</span>
          Tạo mã mới
        </Link>
      </div>

      {/* Table */}
      <div className="bg-surface-container rounded-2xl border border-outline-variant/20 overflow-hidden shadow-sm">
        {loading ? (
          <div className="flex items-center justify-center py-20">
            <Spinner size="lg" />
          </div>
        ) : coupons.length === 0 ? (
          <div className="p-12 text-center text-on-surface-variant space-y-3">
            <span className="material-symbols-outlined text-5xl text-outline">local_offer</span>
            <p className="text-sm font-medium">Chưa có mã giảm giá nào được tạo.</p>
            <Link
              to="/admin/coupons/create"
              className="inline-flex items-center gap-1 text-sm text-primary hover:underline font-semibold"
            >
              <span className="material-symbols-outlined text-sm">add</span>
              Tạo mã đầu tiên ngay
            </Link>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-surface-container-high text-xs uppercase text-on-surface-variant border-b border-outline-variant/20">
                <tr>
                  <th className="px-5 py-3.5">Mã Code</th>
                  <th className="px-5 py-3.5">Loại & Mức giảm</th>
                  <th className="px-5 py-3.5">Đơn tối thiểu</th>
                  <th className="px-5 py-3.5 text-center">Lượt dùng</th>
                  <th className="px-5 py-3.5 text-center">Đã lưu / Phát hành</th>
                  <th className="px-5 py-3.5">Hạn dùng</th>
                  <th className="px-5 py-3.5 text-center">Trạng thái</th>
                  <th className="px-5 py-3.5 text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-outline-variant/10">
                {coupons.map((c) => {
                  const isPercent = (c.discount_type || c.type) === 'percent'
                  const discountVal = c.discount_value ?? c.value
                  const minOrder = c.min_order_amount ?? 0
                  const expiry = c.end_at || c.expires_at

                  return (
                    <tr key={c.id} className="hover:bg-surface-container-high/40 transition-colors">
                      <td className="px-5 py-4">
                        <span className="font-mono font-bold text-primary text-sm">{c.code}</span>
                        {c.name && <span className="block text-xs text-on-surface-variant">{c.name}</span>}
                      </td>
                      <td className="px-5 py-4">
                        {isPercent ? (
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
                        )}
                      </td>
                      <td className="px-5 py-4 text-xs text-on-surface-variant">
                        {Number(minOrder) > 0 ? formatCurrencyVND(minOrder) : 'Không giới hạn'}
                      </td>
                      <td className="px-5 py-4 text-center font-mono text-xs">
                        <span className="font-semibold text-on-surface">{c.used_count ?? 0}</span>
                        <span className="text-outline"> / {c.usage_limit ?? '∞'}</span>
                      </td>
                      <td className="px-5 py-4 text-center font-mono text-xs">
                        <span className="font-semibold text-on-surface">{c.collectors_count ?? 0}</span>
                        <span className="text-outline"> / {c.issued_quantity ?? '∞'}</span>
                      </td>
                      <td className="px-5 py-4 text-xs text-on-surface-variant">
                        {expiry ? formatDate(expiry) : 'Vĩnh viễn'}
                      </td>
                      <td className="px-5 py-4 text-center">
                        <Badge variant={c.is_active ? 'success' : 'neutral'}>
                          {c.is_active ? 'Hoạt động' : 'Tạm dừng'}
                        </Badge>
                      </td>
                      <td className="px-5 py-4 text-right space-x-2">
                        <Link
                          to={`/admin/coupons/${c.id}/edit`}
                          className="inline-flex items-center gap-1 px-2.5 py-1 bg-surface-container-high hover:bg-primary hover:text-on-primary rounded-lg text-xs font-semibold text-on-surface transition-colors cursor-pointer active:scale-95 focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none"
                        >
                          <span className="material-symbols-outlined text-xs">edit</span>
                          Sửa
                        </Link>
                        <button
                          type="button"
                          onClick={() => setToggleTarget(c)}
                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors cursor-pointer active:scale-95 focus-visible:ring-2 focus-visible:outline-none ${
                            c.is_active
                              ? 'bg-amber-500/15 hover:bg-amber-500/25 text-amber-700 dark:text-amber-400 focus-visible:ring-amber-500'
                              : 'bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-700 dark:text-emerald-400 focus-visible:ring-emerald-500'
                          }`}
                        >
                          <span className="material-symbols-outlined text-xs">
                            {c.is_active ? 'pause_circle' : 'play_circle'}
                          </span>
                          {c.is_active ? 'Tạm dừng' : 'Kích hoạt'}
                        </button>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Toggle Status Confirmation (YC-07 & D-03: Không xóa cứng) */}
      <ConfirmDialog
        open={!!toggleTarget}
        title={toggleTarget?.is_active ? 'Tạm dừng mã giảm giá' : 'Kích hoạt lại mã giảm giá'}
        message={
          toggleTarget?.is_active
            ? `Bạn có chắc chắn muốn tạm dừng mã "${toggleTarget?.code}"? Khách hàng sẽ không thể tiếp tục áp dụng mã này khi đặt hàng.`
            : `Kích hoạt lại mã "${toggleTarget?.code}" để khách hàng tiếp tục sử dụng?`
        }
        confirmLabel={toggleTarget?.is_active ? 'Tạm dừng mã' : 'Kích hoạt mã'}
        onConfirm={handleToggleStatus}
        onCancel={() => setToggleTarget(null)}
        loading={toggling}
      />
    </div>
  )
}
