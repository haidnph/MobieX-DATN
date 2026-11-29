// src/blueprints/shipper/ShipperStatusUpdateBlueprint.jsx
// Standardized Shipper Delivery Status Update Component / Modal Blueprint.

import { useState } from 'react'
import Modal from '../../design-system/Modal'
import Drawer from '../../design-system/Drawer'
import Button from '../../design-system/Button'
import Icon from '../../design-system/Icon'
import Textarea from '../../design-system/Textarea'
import Alert from '../../design-system/Alert'

const DELIVERY_STATUSES = [
  { key: 'delivered', label: 'Giao thành công', icon: 'check_circle', color: 'border-emerald-500/50 bg-emerald-500/10 text-emerald-400', requirePhoto: true },
  { key: 'rescheduled', label: 'Khách hẹn giao lại', icon: 'schedule', color: 'border-amber-500/50 bg-amber-500/10 text-amber-400' },
  { key: 'unreachable', label: 'Không nghe máy (3 cuộc)', icon: 'phone_missed', color: 'border-rose-500/50 bg-rose-500/10 text-rose-400' },
  { key: 'cancelled', label: 'Khách từ chối nhận / Hủy', icon: 'cancel', color: 'border-rose-500/50 bg-rose-500/10 text-rose-400' },
]

/**
 * @param {{
 *   open?: boolean,
 *   onClose?: () => void,
 *   orderId: string|number,
 *   orderCode?: string,
 *   onSubmit: (payload: { status: string, note: string, photo?: string }) => void|Promise<any>,
 *   submitting?: boolean,
 *   useDrawer?: boolean, // Bottom drawer for mobile
 * }} props
 */
export default function ShipperStatusUpdateBlueprint({
  open = true,
  onClose,
  orderId,
  orderCode,
  onSubmit,
  submitting = false,
  useDrawer = true,
}) {
  const [selectedStatus, setSelectedStatus] = useState('delivered')
  const [note, setNote] = useState('')
  const [photoPreview, setPhotoPreview] = useState(null)
  const [validationError, setValidationError] = useState('')

  const handlePhotoChange = (e) => {
    const file = e.target.files?.[0]
    if (file) {
      const reader = new FileReader()
      reader.onload = () => setPhotoPreview(reader.result)
      reader.readAsDataURL(file)
    }
  }

  const handleConfirm = () => {
    setValidationError('')
    if (!selectedStatus) {
      setValidationError('Vui lòng chọn 1 trạng thái giao hàng.')
      return
    }

    if (selectedStatus === 'unreachable' && !note.trim()) {
      setValidationError('Vui lòng nhập ghi chú (ví dụ: đã gọi 3 cuộc lúc 10h15, 10h30, 11h).')
      return
    }

    onSubmit({
      status: selectedStatus,
      note: note.trim(),
      photo: photoPreview || undefined,
    })
  }

  const content = (
    <div className="space-y-4">
      {validationError && (
        <Alert variant="error" title="Cần hoàn thiện thông tin">
          {validationError}
        </Alert>
      )}

      {/* Order info callout */}
      <div className="p-3 rounded-xl bg-surface-container-low text-xs text-on-surface flex items-center justify-between border border-outline-variant/15">
        <span className="text-on-surface-variant">Cập nhật đơn:</span>
        <span className="font-mono font-bold text-primary">
          {orderCode || `#${orderId}`}
        </span>
      </div>

      {/* Status Selection Grid */}
      <div className="space-y-2">
        <label className="text-xs font-semibold text-on-surface-variant block">
          Chọn kết quả giao hàng:
        </label>
        <div className="grid grid-cols-2 gap-2">
          {DELIVERY_STATUSES.map((st) => {
            const isSelected = selectedStatus === st.key

            return (
              <button
                key={st.key}
                type="button"
                onClick={() => setSelectedStatus(st.key)}
                className={[
                  'p-3 rounded-xl border text-left flex flex-col justify-between gap-2 transition-all cursor-pointer',
                  isSelected
                    ? `${st.color} ring-2 ring-primary/40 font-bold shadow-xs`
                    : 'bg-surface-container-low border-outline-variant/20 text-on-surface hover:bg-surface-container-high',
                ].join(' ')}
              >
                <Icon name={st.icon} size="md" />
                <span className="text-xs leading-tight">{st.label}</span>
              </button>
            )
          })}
        </div>
      </div>

      {/* Proof of Delivery (POD) Photo for delivered orders */}
      {selectedStatus === 'delivered' && (
        <div className="space-y-2 pt-2 border-t border-outline-variant/15">
          <label className="text-xs font-semibold text-on-surface-variant flex items-center justify-between">
            <span>Ảnh chụp giao hàng (POD)</span>
            <span className="text-[10px] text-outline">Khuyến nghị chụp rõ gói hàng</span>
          </label>

          {photoPreview ? (
            <div className="relative rounded-xl overflow-hidden border border-outline-variant/30 h-32 bg-black flex items-center justify-center">
              <img
                src={photoPreview}
                alt="Ảnh xác nhận giao hàng"
                className="h-full w-full object-contain"
              />
              <button
                type="button"
                onClick={() => setPhotoPreview(null)}
                className="absolute top-2 right-2 p-1.5 rounded-full bg-black/60 text-white hover:bg-black/80 transition-colors"
                aria-label="Xóa ảnh chụp"
              >
                <Icon name="close" size="xs" />
              </button>
            </div>
          ) : (
            <label className="flex flex-col items-center justify-center h-28 border-2 border-dashed border-outline-variant/40 rounded-xl bg-surface-container-low hover:bg-surface-container-high transition-colors cursor-pointer text-center p-3">
              <Icon name="add_a_photo" size="lg" className="text-primary mb-1" />
              <span className="text-xs font-semibold text-on-surface">Chụp ảnh hoặc tải ảnh lên</span>
              <span className="text-[10px] text-outline mt-0.5">JPG, PNG (Tối đa 5MB)</span>
              <input
                type="file"
                accept="image/*"
                capture="environment"
                onChange={handlePhotoChange}
                className="hidden"
              />
            </label>
          )}
        </div>
      )}

      {/* Note input */}
      <Textarea
        label="Ghi chú thêm của Shipper:"
        placeholder="Ví dụ: Đã gửi bảo vệ tòa nhà, khách thanh toán tiền mặt đủ..."
        rows={2}
        value={note}
        onChange={(e) => setNote(e.target.value)}
      />
    </div>
  )

  const footer = (
    <div className="w-full flex items-center gap-2">
      {onClose && (
        <Button
          variant="ghost"
          size="md"
          disabled={submitting}
          onClick={onClose}
        >
          Hủy
        </Button>
      )}
      <Button
        variant="primary"
        size="md"
        block
        loading={submitting}
        onClick={handleConfirm}
        leftIcon="check"
      >
        Xác nhận cập nhật
      </Button>
    </div>
  )

  if (useDrawer) {
    return (
      <Drawer
        open={open}
        onClose={onClose || (() => {})}
        title="Cập nhật trạng thái giao hàng"
        placement="bottom"
        size="lg"
        footer={footer}
      >
        {content}
      </Drawer>
    )
  }

  return (
    <Modal
      open={open}
      onClose={onClose || (() => {})}
      title="Cập nhật trạng thái giao hàng"
      size="md"
      footer={footer}
    >
      {content}
    </Modal>
  )
}
