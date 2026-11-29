// src/blueprints/shipper/ShipperDashboardBlueprint.jsx
// Standardized Shipper Mobile Dashboard Page Blueprint.

import Card, { CardHeader, CardBody, CardFooter } from '../../design-system/Card'
import Button from '../../design-system/Button'
import Icon from '../../design-system/Icon'
import Badge, { GlowBadge } from '../../design-system/Badge'
import { SkeletonCard, EmptyState } from '../../design-system/States'

/**
 * @param {{
 *   metrics?: {
 *     todayOrders: number,
 *     deliveredOrders: number,
 *     codTotal: string|number,
 *     successRate: number,
 *   },
 *   nextOrder?: {
 *     id: string|number,
 *     customerName: string,
 *     customerPhone: string,
 *     address: string,
 *     codAmount?: string|number,
 *     estimatedTime?: string,
 *     onStartDelivery?: () => void,
 *     onViewDetail?: () => void,
 *   },
 *   onRefresh?: () => void,
 *   loading?: boolean,
 *   children?: React.ReactNode,
 * }} props
 */
export default function ShipperDashboardBlueprint({
  metrics = {
    todayOrders: 12,
    deliveredOrders: 8,
    codTotal: '15.450.000đ',
    successRate: 98,
  },
  nextOrder,
  onRefresh,
  loading = false,
  children,
}) {
  return (
    <div className="space-y-4 animate-in fade-in duration-200">
      {/* ── Shift Summary Banner ── */}
      <div className="bg-gradient-to-r from-primary-container/30 to-secondary-container/20 rounded-2xl p-4 border border-primary/20 flex items-center justify-between gap-3">
        <div>
          <span className="text-[11px] font-bold text-primary uppercase tracking-wider block">
            Ca giao hàng hôm nay
          </span>
          <div className="flex items-center gap-2 mt-0.5">
            <span className="text-xl font-extrabold text-on-surface">
              {metrics.deliveredOrders} / {metrics.todayOrders} đơn
            </span>
            <GlowBadge label="Đang hoạt động" color="emerald" />
          </div>
        </div>

        {onRefresh && (
          <button
            type="button"
            onClick={onRefresh}
            className="p-2 rounded-xl bg-surface-container-high hover:bg-surface-container-highest text-on-surface transition-colors active:scale-95 cursor-pointer"
            aria-label="Làm mới số liệu"
          >
            <Icon name="refresh" size="sm" />
          </button>
        )}
      </div>

      {/* ── 4 KPI Stats Grid ── */}
      <div className="grid grid-cols-2 gap-3">
        <Card className="p-3.5 space-y-1">
          <span className="text-[10px] font-semibold text-on-surface-variant uppercase">
            Cần giao
          </span>
          <div className="text-xl font-extrabold text-on-surface tabular-nums">
            {metrics.todayOrders - metrics.deliveredOrders} đơn
          </div>
          <div className="text-[10px] text-primary flex items-center gap-0.5">
            <Icon name="schedule" size="xs" />
            <span>Trong ngày</span>
          </div>
        </Card>

        <Card className="p-3.5 space-y-1">
          <span className="text-[10px] font-semibold text-on-surface-variant uppercase">
            Đã hoàn tất
          </span>
          <div className="text-xl font-extrabold text-secondary tabular-nums">
            {metrics.deliveredOrders} đơn
          </div>
          <div className="text-[10px] text-secondary flex items-center gap-0.5">
            <Icon name="check_circle" size="xs" />
            <span>Tỷ lệ {metrics.successRate}%</span>
          </div>
        </Card>

        <Card className="p-3.5 space-y-1 col-span-2 bg-surface-container border-outline-variant/30">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-semibold text-on-surface-variant uppercase">
              Tổng tiền thu hộ (COD)
            </span>
            <Icon name="payments" size="sm" className="text-secondary" />
          </div>
          <div className="text-2xl font-extrabold text-secondary tabular-nums">
            {metrics.codTotal}
          </div>
          <p className="text-[10px] text-on-surface-variant">
            Vui lòng kiểm tra và bàn giao lại điều phối viên cuối ca
          </p>
        </Card>
      </div>

      {/* ── Priority Next Drop-off Card ── */}
      {nextOrder ? (
        <Card className="border-primary/40 bg-surface-container overflow-hidden shadow-md">
          <div className="bg-primary-container/20 px-4 py-2 border-b border-primary/20 flex items-center justify-between">
            <span className="text-[11px] font-extrabold text-primary flex items-center gap-1">
              <Icon name="navigation" size="xs" />
              ĐƠN CẦN GIAO TIẾP THEO
            </span>
            <span className="text-[10px] font-mono font-bold text-on-surface">
              #{nextOrder.id}
            </span>
          </div>

          <CardBody className="p-4 space-y-3">
            {/* Customer name & time */}
            <div className="flex items-center justify-between">
              <div>
                <h4 className="text-sm font-bold text-on-surface">
                  {nextOrder.customerName}
                </h4>
                {nextOrder.estimatedTime && (
                  <p className="text-[11px] text-on-surface-variant flex items-center gap-1 mt-0.5">
                    <Icon name="alarm" size="xs" />
                    <span>Hẹn giao: {nextOrder.estimatedTime}</span>
                  </p>
                )}
              </div>

              {nextOrder.codAmount && (
                <div className="text-right">
                  <span className="text-[10px] text-on-surface-variant block">Thu hộ COD:</span>
                  <span className="text-sm font-bold text-secondary tabular-nums">
                    {nextOrder.codAmount}
                  </span>
                </div>
              )}
            </div>

            {/* Address */}
            <div className="p-2.5 rounded-xl bg-surface-container-low text-xs text-on-surface flex items-start gap-2 border border-outline-variant/20">
              <Icon name="location_on" size="sm" className="text-error shrink-0 mt-0.5" />
              <span className="line-clamp-2 leading-relaxed">{nextOrder.address}</span>
            </div>

            {/* Quick Action Buttons */}
            <div className="grid grid-cols-2 gap-2 pt-1">
              <a
                href={`tel:${nextOrder.customerPhone}`}
                className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold bg-surface-container-high hover:bg-surface-container-highest text-on-surface border border-outline-variant/30 active:scale-95 transition-all"
              >
                <Icon name="call" size="xs" className="text-primary" />
                <span>Gọi khách</span>
              </a>

              <a
                href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(nextOrder.address)}`}
                target="_blank"
                rel="noreferrer"
                className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold bg-surface-container-high hover:bg-surface-container-highest text-on-surface border border-outline-variant/30 active:scale-95 transition-all"
              >
                <Icon name="map" size="xs" className="text-secondary" />
                <span>Chỉ đường</span>
              </a>
            </div>

            {nextOrder.onViewDetail && (
              <Button
                variant="primary"
                size="sm"
                block
                leftIcon="local_shipping"
                onClick={nextOrder.onViewDetail}
              >
                Chi tiết & Cập nhật trạng thái
              </Button>
            )}
          </CardBody>
        </Card>
      ) : (
        <Card className="p-6">
          <EmptyState
            icon="task_alt"
            title="Đã hoàn thành hết đơn!"
            description="Bạn hiện không còn đơn hàng nào cần giao gấp trong ca làm này."
          />
        </Card>
      )}

      {children}
    </div>
  )
}
