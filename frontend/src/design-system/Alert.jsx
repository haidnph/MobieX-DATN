// src/design-system/Alert.jsx
// MobieX Standardized Alert Banner component.

import Icon from './Icon'

const ALERT_CONFIG = {
  info:    { border: 'border-primary/40',    bg: 'bg-primary-container/15',    text: 'text-primary',    icon: 'info' },
  success: { border: 'border-secondary/40',  bg: 'bg-secondary-container/15',  text: 'text-secondary',  icon: 'check_circle' },
  warning: { border: 'border-tertiary/40',   bg: 'bg-tertiary-container/15',   text: 'text-tertiary',   icon: 'warning' },
  error:   { border: 'border-error/40',      bg: 'bg-error-container/15',      text: 'text-error',      icon: 'error' },
}

/**
 * @param {{
 *   variant?: 'info'|'success'|'warning'|'error',
 *   title?: string,
 *   children: React.ReactNode,
 *   icon?: string,
 *   onClose?: () => void,
 *   className?: string,
 * }} props
 */
export default function Alert({
  variant = 'info',
  title,
  children,
  icon,
  onClose,
  className = '',
}) {
  const cfg = ALERT_CONFIG[variant] || ALERT_CONFIG.info

  return (
    <div
      role="alert"
      className={[
        'flex items-start gap-3 p-4 rounded-xl border transition-all duration-200',
        cfg.bg,
        cfg.border,
        className,
      ].join(' ')}
    >
      <div className={['shrink-0 pt-0.5', cfg.text].join(' ')}>
        <Icon name={icon || cfg.icon} size="md" />
      </div>

      <div className="flex-1 min-w-0 text-sm">
        {title && (
          <h4 className={['font-bold mb-0.5', cfg.text].join(' ')}>
            {title}
          </h4>
        )}
        <div className="text-on-surface leading-relaxed text-xs sm:text-sm">
          {children}
        </div>
      </div>

      {onClose && (
        <button
          type="button"
          onClick={onClose}
          className="shrink-0 p-1 text-on-surface-variant hover:text-on-surface rounded-lg transition-colors cursor-pointer"
          aria-label="Đóng thông báo"
        >
          <Icon name="close" size="sm" />
        </button>
      )}
    </div>
  )
}
