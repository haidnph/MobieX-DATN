// src/design-system/ConfirmModal.jsx
// MobieX Confirmation Dialog for destructive or important actions.

import Modal from './Modal'
import Button from './Button'
import Icon from './Icon'

/**
 * @param {{
 *   open: boolean,
 *   onClose: () => void,
 *   onConfirm: () => void|Promise<any>,
 *   title?: string,
 *   message?: React.ReactNode,
 *   confirmText?: string,
 *   cancelText?: string,
 *   variant?: 'danger'|'primary'|'warning',
 *   loading?: boolean,
 *   icon?: string,
 * }} props
 */
export default function ConfirmModal({
  open,
  onClose,
  onConfirm,
  title = 'Xác nhận hành động',
  message,
  confirmText = 'Xác nhận',
  cancelText = 'Hủy bỏ',
  variant = 'danger',
  loading = false,
  icon,
}) {
  const iconConfig = {
    danger: { name: icon || 'warning', color: 'text-error bg-error-container/20' },
    primary: { name: icon || 'info', color: 'text-primary bg-primary-container/20' },
    warning: { name: icon || 'priority_high', color: 'text-tertiary bg-tertiary-container/20' },
  }

  const cfg = iconConfig[variant] || iconConfig.danger

  return (
    <Modal
      open={open}
      onClose={loading ? () => {} : onClose}
      size="sm"
      footer={
        <>
          <Button
            variant="ghost"
            size="md"
            disabled={loading}
            onClick={onClose}
          >
            {cancelText}
          </Button>
          <Button
            variant={variant}
            size="md"
            loading={loading}
            onClick={onConfirm}
          >
            {confirmText}
          </Button>
        </>
      }
    >
      <div className="flex flex-col items-center text-center gap-3 py-2">
        <div className={['p-3 rounded-2xl flex items-center justify-center', cfg.color].join(' ')}>
          <Icon name={cfg.name} size="xl" />
        </div>

        <h3 className="text-base font-bold text-on-surface">
          {title}
        </h3>

        {message && (
          <p className="text-sm text-on-surface-variant max-w-xs leading-relaxed">
            {message}
          </p>
        )}
      </div>
    </Modal>
  )
}
