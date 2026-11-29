// src/blueprints/shipper/ShipperAssignedOrdersBlueprint.jsx
// Standardized Shipper Assigned Orders Page Blueprint.

import { useState } from 'react'
import { Tabs } from '../../design-system/Navigation'
import Input from '../../design-system/Input'
import Card, { CardBody } from '../../design-system/Card'
import Button from '../../design-system/Button'
import Icon from '../../design-system/Icon'
import Badge from '../../design-system/Badge'
import { SkeletonCard, EmptyState, ErrorState } from '../../design-system/States'

/**
 * @param {{
 *   orders: Array<{
 *     id: string|number,
 *     orderCode: string,
 *     customerName: string,
 *     customerPhone: string,
 *     address: string,
 *     codAmount?: string|number,
 *     isPaid?: boolean,
 *     status: string,
 *     statusLabel?: string,
 *     statusVariant?: string,
 *     itemSummary?: string,
 *     assignedAt?: string,
 *   }>,
 *   tabs?: Array<{ key: string, label: string, count?: number }>,
 *   activeTab?: string,
 *   onTabChange?: (key: string) => void,
 *   searchValue?: string,
 *   onSearchChange?: (val: string) => void,
 *   onOrderClick?: (orderId: string|number) => void,
 *   onUpdateStatus?: (order: any) => void,
 *   loading?: boolean,
 *   error?: string,
 *   onRetry?: () => void,
 * }} props
 */
export default function ShipperAssignedOrdersBlueprint({
  orders = [],
  tabs = [
    { key: 'all', label: 'Tất cả' },
    { key: 'shipping', label: 'Cần giao' },
    { key: 'delivered', label: 'Thành công' },
    { key: 'failed', label: 'Thất bại' },
  ],
  activeTab = 'shipping',
  onTabChange,
  searchValue = '',
  onSearchChange,
  onOrderClick,
  onUpdateStatus,
  loading = false,
  error,
  onRetry,
}) {
  if (error) {
    return <ErrorState message={error} onRetry={onRetry} />
  }

  return (
    <div className="space-y-4 animate-in fade-in duration-200">
      {/* ── Search Input ── */}
      <Input
        icon="search"
        placeholder="Tìm theo mã đơn hoặc SĐT khách..."
        value={searchValue}
        onChange={(e) => onSearchChange && onSearchChange(e.target.value)}
        onClear={searchValue ? () => onSearchChange && onSearchChange('') : undefined}
      />

      {/* ── Status Filter Tabs ── */}
      {tabs && onTabChange && (
        <Tabs
          tabs={tabs}
          activeKey={activeTab}
          onChange={onTabChange}
          variant="pills"
        />
      )}

      {/* ── Orders Stream ── */}
      {loading ? (
        <div className="space-y-3">
          <SkeletonCard />
          <SkeletonCard />
        </div>
      ) : orders.length === 0 ? (
        <EmptyState
          icon="inbox"
          title="Không có đơn hàng nào"
          description="Hiện tại danh sách đơn hàng trống cho trạng thái đã chọn."
        />
      ) : (
        <div className="space-y-3">
          {orders.map((order) => (
            <Card
              key={order.id}
              variant="interactive"
              className="p-4 space-y-3"
              onClick={() => onOrderClick && onOrderClick(order.id)}
            >
              {/* Order Header */}
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-mono font-bold text-primary">
                    {order.orderCode || `#${order.id}`}
                  </span>
                  {order.assignedAt && (
                    <span className="text-[10px] text-on-surface-variant">
                      {order.assignedAt}
                    </span>
                  )}
                </div>

                <Badge variant={order.statusVariant || 'neutral'} size="sm">
                  {order.statusLabel || order.status}
                </Badge>
              </div>

              {/* Customer info & COD */}
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h4 className="text-sm font-bold text-on-surface">
                    {order.customerName}
                  </h4>
                  {order.itemSummary && (
                    <p className="text-xs text-on-surface-variant mt-0.5 line-clamp-1">
                      {order.itemSummary}
                    </p>
                  )}
                </div>

                <div className="text-right shrink-0">
                  {order.isPaid ? (
                    <Badge variant="success" size="sm">Đã thanh toán</Badge>
                  ) : order.codAmount ? (
                    <div>
                      <span className="text-[10px] text-on-surface-variant block">Thu COD:</span>
                      <span className="text-xs font-extrabold text-secondary tabular-nums">
                        {order.codAmount}
                      </span>
                    </div>
                  ) : null}
                </div>
              </div>

              {/* Address */}
              <div className="p-2 rounded-xl bg-surface-container-low text-xs text-on-surface flex items-start gap-1.5 border border-outline-variant/15">
                <Icon name="location_on" size="xs" className="text-error shrink-0 mt-0.5" />
                <span className="line-clamp-2">{order.address}</span>
              </div>

              {/* Quick Actions Row */}
              <div className="flex items-center gap-2 pt-1" onClick={(e) => e.stopPropagation()}>
                <a
                  href={`tel:${order.customerPhone}`}
                  className="flex-1 inline-flex items-center justify-center gap-1 py-1.5 rounded-xl text-xs font-bold bg-surface-container-high hover:bg-surface-container-highest text-on-surface border border-outline-variant/30 active:scale-95 transition-all"
                >
                  <Icon name="call" size="xs" className="text-primary" />
                  <span>Gọi</span>
                </a>

                <a
                  href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(order.address)}`}
                  target="_blank"
                  rel="noreferrer"
                  className="flex-1 inline-flex items-center justify-center gap-1 py-1.5 rounded-xl text-xs font-bold bg-surface-container-high hover:bg-surface-container-highest text-on-surface border border-outline-variant/30 active:scale-95 transition-all"
                >
                  <Icon name="map" size="xs" className="text-secondary" />
                  <span>Đường đi</span>
                </a>

                {onUpdateStatus && (
                  <Button
                    variant="primary"
                    size="sm"
                    className="flex-1"
                    onClick={() => onUpdateStatus(order)}
                  >
                    Cập nhật
                  </Button>
                )}
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  )
}
