// src/blueprints/shipper/ShipperDeliveryDetailBlueprint.jsx
// Standardized Shipper Delivery Detail Page Blueprint.

import { Link } from 'react-router-dom'
import Card, { CardHeader, CardBody } from '../../design-system/Card'
import Button from '../../design-system/Button'
import Icon from '../../design-system/Icon'
import Badge from '../../design-system/Badge'
import { Skeleton, ErrorState } from '../../design-system/States'

/**
 * @param {{
 *   orderId: string|number,
 *   orderCode?: string,
 *   status: string,
 *   statusLabel?: string,
 *   statusVariant?: string,
 *   customer: {
 *     name: string,
 *     phone: string,
 *     address: string,
 *     note?: string,
 *   },
 *   items: Array<{
 *     id: string|number,
 *     name: string,
 *     variant?: string,
 *     quantity: number,
 *     price: string|number,
 *     image?: string,
 *   }>,
 *   payment: {
 *     method: string,
 *     isPaid: boolean,
 *     codAmount?: string|number,
 *     totalAmount: string|number,
 *   },
 *   backTo?: string,
 *   onOpenStatusModal?: () => void,
 *   loading?: boolean,
 *   error?: string,
 *   onRetry?: () => void,
 *   children?: React.ReactNode,
 * }} props
 */
export default function ShipperDeliveryDetailBlueprint({
  orderId,
  orderCode,
  status,
  statusLabel,
  statusVariant = 'info',
  customer,
  items = [],
  payment,
  backTo = '/shipper/orders',
  onBack,
  onOpenStatusModal,
  loading = false,
  error,
  onRetry,
  children,
}) {
  if (error) {
    return <ErrorState message={error} onRetry={onRetry} />
  }

  if (loading) {
    return (
      <div className="space-y-4 animate-pulse">
        <Skeleton className="h-20 w-full rounded-2xl" />
        <Skeleton className="h-40 w-full rounded-2xl" />
        <Skeleton className="h-40 w-full rounded-2xl" />
      </div>
    )
  }

  return (
    <div className="space-y-4 pb-20 animate-in fade-in duration-200">
      {/* ── Top Header Bar ── */}
      <div className="flex items-center justify-between">
        {onBack ? (
          <button
            type="button"
            onClick={onBack}
            className="p-1.5 rounded-xl bg-surface-container-high hover:bg-surface-container-highest text-on-surface transition-colors flex items-center gap-1 text-xs font-semibold cursor-pointer"
          >
            <Icon name="arrow_back" size="xs" />
            <span>Quay lại</span>
          </button>
        ) : (
          <Link
            to={backTo}
            className="p-1.5 rounded-xl bg-surface-container-high hover:bg-surface-container-highest text-on-surface transition-colors flex items-center gap-1 text-xs font-semibold"
          >
            <Icon name="arrow_back" size="xs" />
            <span>Quay lại</span>
          </Link>
        )}

        <Badge variant={statusVariant} size="md">
          {statusLabel || status}
        </Badge>
      </div>

      {/* ── Order Code & COD Callout ── */}
      <div className="bg-surface-container rounded-2xl p-4 border border-outline-variant/20 flex items-center justify-between">
        <div>
          <span className="text-[10px] font-bold text-on-surface-variant uppercase tracking-wider block">
            Mã đơn hàng
          </span>
          <span className="text-base font-extrabold text-on-surface font-mono">
            {orderCode || `#${orderId}`}
          </span>
        </div>

        <div className="text-right">
          <span className="text-[10px] font-bold text-on-surface-variant uppercase tracking-wider block">
            {payment.isPaid ? 'Đã thanh toán' : 'Cần thu COD'}
          </span>
          <span className="text-lg font-extrabold text-secondary tabular-nums">
            {payment.isPaid ? '0đ' : payment.codAmount || payment.totalAmount}
          </span>
        </div>
      </div>

      {/* ── Customer Info & Quick Communication ── */}
      <Card className="p-4 space-y-3.5">
        <div className="flex items-center justify-between border-b border-outline-variant/15 pb-2.5">
          <h3 className="text-xs font-bold text-on-surface uppercase tracking-wider flex items-center gap-1.5">
            <Icon name="person" size="xs" className="text-primary" />
            <span>Thông tin người nhận</span>
          </h3>

          <span className="text-xs font-semibold text-on-surface">{customer.name}</span>
        </div>

        {/* Address */}
        <div className="p-3 rounded-xl bg-surface-container-low text-xs text-on-surface flex items-start gap-2 border border-outline-variant/15">
          <Icon name="location_on" size="sm" className="text-error shrink-0 mt-0.5" />
          <div className="space-y-1">
            <p className="font-semibold leading-relaxed">{customer.address}</p>
            {customer.note && (
              <p className="text-[11px] text-tertiary">
                Ghi chú: {customer.note}
              </p>
            )}
          </div>
        </div>

        {/* 1-click Contact Bar */}
        <div className="grid grid-cols-2 gap-2">
          <a
            href={`tel:${customer.phone}`}
            className="w-full inline-flex items-center justify-center gap-1.5 py-2.5 rounded-xl text-xs font-bold bg-primary text-on-primary shadow-xs active:scale-95 transition-all"
          >
            <Icon name="call" size="sm" />
            <span>Gọi {customer.phone}</span>
          </a>

          <a
            href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(customer.address)}`}
            target="_blank"
            rel="noreferrer"
            className="w-full inline-flex items-center justify-center gap-1.5 py-2.5 rounded-xl text-xs font-bold bg-surface-container-high hover:bg-surface-container-highest text-on-surface border border-outline-variant/30 active:scale-95 transition-all"
          >
            <Icon name="directions" size="sm" className="text-secondary" />
            <span>Mở Google Maps</span>
          </a>
        </div>
      </Card>

      {/* ── Package Items List ── */}
      <Card className="p-4 space-y-3">
        <h3 className="text-xs font-bold text-on-surface uppercase tracking-wider border-b border-outline-variant/15 pb-2.5 flex items-center gap-1.5">
          <Icon name="inventory_2" size="xs" className="text-primary" />
          <span>Kiện hàng cần giao ({items.length} món)</span>
        </h3>

        <div className="divide-y divide-outline-variant/10">
          {items.map((item, idx) => (
            <div key={item.id || idx} className="py-2.5 first:pt-0 last:pb-0 flex items-center gap-3">
              {item.image && (
                <img
                  src={item.image}
                  alt={item.name}
                  className="w-12 h-12 rounded-xl object-contain bg-surface-container-low p-1 border border-outline-variant/20 shrink-0"
                />
              )}
              <div className="min-w-0 flex-1">
                <h4 className="text-xs font-bold text-on-surface line-clamp-1">
                  {item.name}
                </h4>
                {item.variant && (
                  <p className="text-[11px] text-on-surface-variant mt-0.5">
                    Phân loại: {item.variant}
                  </p>
                )}
                <span className="text-[11px] text-outline">
                  SL: x{item.quantity}
                </span>
              </div>
              <div className="text-xs font-bold text-on-surface tabular-nums">
                {item.price}
              </div>
            </div>
          ))}
        </div>
      </Card>

      {/* ── Payment Summary ── */}
      <Card className="p-4 space-y-2 text-xs">
        <div className="flex justify-between text-on-surface-variant">
          <span>Phương thức thanh toán:</span>
          <span className="font-semibold text-on-surface">{payment.method}</span>
        </div>
        <div className="flex justify-between text-on-surface-variant">
          <span>Tổng giá trị đơn:</span>
          <span className="font-semibold text-on-surface">{payment.totalAmount}</span>
        </div>
        <div className="flex justify-between text-sm font-bold text-on-surface pt-2 border-t border-outline-variant/15">
          <span>Tiền shipper cần thu:</span>
          <span className="text-secondary font-extrabold">{payment.isPaid ? '0đ' : payment.codAmount || payment.totalAmount}</span>
        </div>
      </Card>

      {children}

      {/* ── Floating Sticky Update Status CTA ── */}
      {onOpenStatusModal && (
        <div className="fixed bottom-0 left-0 right-0 max-w-md mx-auto z-40 p-4 bg-surface-container/95 backdrop-blur-md border-t border-outline-variant/20 shadow-2xl">
          <Button
            variant="primary"
            size="lg"
            block
            leftIcon="update"
            onClick={onOpenStatusModal}
          >
            Cập nhật trạng thái đơn
          </Button>
        </div>
      )}
    </div>
  )
}
