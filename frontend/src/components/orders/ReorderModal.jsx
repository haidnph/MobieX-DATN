import { useCallback, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import axiosClient from '../../api/axiosClient'
import EP from '../../api/endpoints'
import { useCart } from '../../contexts/CartContext'
import { useToast } from '../../contexts/ToastContext'
import { Button, Modal, Badge, Icon } from '../../design-system'
import { formatCurrencyVND } from '../../utils/formatCurrencyVND'

/**
 * Shared hook encapsulating Reorder preview + confirmation + execution across OrderHistoryPage & OrderDetailPage.
 */
export function useReorderFlow() {
  const { fetchCart } = useCart()
  const { showToast } = useToast()
  const navigate = useNavigate()

  const [reorderingOrderId, setReorderingOrderId] = useState(null)
  const [confirming, setConfirming] = useState(false)
  const [previewData, setPreviewData] = useState(null)

  const executeReorder = useCallback(async (orderId) => {
    const { data } = await axiosClient.post(EP.ORDER_REORDER(orderId), { preview: false })
    const resPayload = data.data ?? data
    await fetchCart().catch(() => {})
    if ((resPayload.added_count ?? 0) > 0) {
      showToast(data.message || `Đã thêm ${resPayload.added_count} sản phẩm vào giỏ hàng!`, 'success')
      setPreviewData(null)
      navigate('/cart')
    } else {
      showToast(data.message || 'Không có sản phẩm nào khả dụng để mua lại.', 'warning')
    }
  }, [fetchCart, navigate, showToast])

  const startReorder = useCallback(async (order) => {
    if (!order?.id) return
    setReorderingOrderId(order.id)
    try {
      const { data } = await axiosClient.post(EP.ORDER_REORDER(order.id), { preview: true })
      const preview = data.data ?? data
      if (!preview.requires_confirmation && preview.can_proceed) {
        await executeReorder(order.id)
        return
      }
      setPreviewData(preview)
    } catch (err) {
      showToast(err.response?.data?.message || err.message || 'Không thể kiểm tra sản phẩm mua lại.', 'error')
    } finally {
      setReorderingOrderId(null)
    }
  }, [executeReorder, showToast])

  const confirmAddAvailable = useCallback(async () => {
    if (!previewData?.order_id) return
    setConfirming(true)
    try {
      await executeReorder(previewData.order_id)
    } catch (err) {
      showToast(err.response?.data?.message || err.message || 'Không thể thêm sản phẩm vào giỏ hàng.', 'error')
    } finally {
      setConfirming(false)
    }
  }, [previewData, executeReorder, showToast])

  const closeModal = useCallback(() => setPreviewData(null), [])

  return {
    reorderingOrderId,
    confirming,
    previewData,
    startReorder,
    confirmAddAvailable,
    closeModal,
  }
}

/**
 * Shared Reorder Preview / Confirmation Modal used by OrderHistoryPage & OrderDetailPage.
 * Displays real-time product availability, discontinued warnings, stock caps, price changes, and variant updates.
 */
export default function ReorderModal({
  open,
  onClose,
  previewData,
  confirming = false,
  onConfirmAdd,
}) {
  const eligibleItems = previewData?.eligible_items || []
  const unavailableItems = previewData?.unavailable_items || []
  const canProceed = eligibleItems.length > 0

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`Kiểm tra sản phẩm khi mua lại${previewData?.order_code ? ` (#${previewData.order_code})` : ''}`}
      size="lg"
    >
      <div className="space-y-4 text-xs">
        <div className="rounded-xl border border-primary/25 bg-primary/5 p-3 text-on-surface-variant flex items-start gap-2">
          <Icon name="info" size="xs" className="text-primary shrink-0 mt-0.5" />
          <span>
            Hệ thống luôn tính lại theo <strong>giá bán và tồn kho hiện tại</strong> (không áp dụng lại giá hoặc mã giảm giá của đơn hàng cũ). Đơn hàng mới chỉ được tạo sau khi bạn xác nhận tại bước thanh toán.
          </span>
        </div>

        {unavailableItems.length > 0 && (
          <div className="space-y-2">
            <h4 className="font-bold text-error flex items-center gap-1.5">
              <Icon name="block" size="xs" />
              Sản phẩm không thể thêm hoặc thiếu tồn kho ({unavailableItems.length})
            </h4>
            <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
              {unavailableItems.map((item, idx) => (
                <div
                  key={`${item.order_item_id || idx}-unavail`}
                  className="rounded-xl border border-error/25 bg-error/5 p-3 flex items-start justify-between gap-3"
                >
                  <div className="min-w-0 space-y-0.5">
                    <p className="font-bold text-on-surface">{item.product_name}</p>
                    {item.variant_label && (
                      <p className="text-on-surface-variant">Phiên bản cũ: {item.variant_label}</p>
                    )}
                    <p className="text-error font-semibold">{item.reason}</p>
                  </div>
                  <Badge variant="error" size="xs">
                    Không khả dụng
                  </Badge>
                </div>
              ))}
            </div>
          </div>
        )}

        {eligibleItems.length > 0 && (
          <div className="space-y-2">
            <h4 className="font-bold text-secondary flex items-center gap-1.5">
              <Icon name="check_circle" size="xs" />
              Sản phẩm sẵn sàng thêm vào giỏ ({eligibleItems.length})
            </h4>
            <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
              {eligibleItems.map((item) => (
                <div
                  key={item.variant_id}
                  className="rounded-xl border border-outline-variant/25 bg-surface-container-low p-3 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0 space-y-1">
                    <p className="font-bold text-on-surface">{item.product_name}</p>
                    <div className="flex flex-wrap items-center gap-2 text-on-surface-variant">
                      <span>Phiên bản hiện tại: <strong className="text-on-surface">{item.variant_label}</strong></span>
                      {item.variant_changed && (
                        <Badge variant="warning" size="xs">
                          Đã đổi từ: {item.old_variant_name}
                        </Badge>
                      )}
                      <span>× {item.addable_quantity}</span>
                      {item.addable_quantity < item.requested_quantity && (
                        <span className="text-amber-500 font-semibold">
                          (Đơn cũ đặt {item.requested_quantity}, chỉ thêm được {item.addable_quantity})
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="text-right shrink-0 space-y-0.5">
                    <div className="font-mono font-extrabold text-primary">
                      {formatCurrencyVND(item.current_price)}
                    </div>
                    {item.price_changed && (
                      <div className="text-[11px] text-outline line-through font-mono">
                        Đơn cũ: {formatCurrencyVND(item.old_price)}
                      </div>
                    )}
                    {item.is_flash_sale && (
                      <Badge variant="error" size="xs">Flash Sale hiện tại</Badge>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="flex flex-wrap justify-end gap-2 pt-3 border-t border-outline-variant/15">
          <Button type="button" variant="ghost" size="sm" onClick={onClose}>
            Đóng
          </Button>
          {canProceed && (
            <Button
              type="button"
              variant="primary"
              size="sm"
              loading={confirming}
              disabled={confirming}
              onClick={onConfirmAdd}
              leftIcon="shopping_cart"
            >
              Thêm {eligibleItems.length} sản phẩm khả dụng vào giỏ
            </Button>
          )}
        </div>
      </div>
    </Modal>
  )
}
