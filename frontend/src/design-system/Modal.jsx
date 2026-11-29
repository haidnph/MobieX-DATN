// src/design-system/Modal.jsx
// MobieX Standardized Modal Dialog with backdrop blur, scroll-lock, and ESC dismiss.

import { useEffect, useRef } from 'react'
import Icon from './Icon'

/**
 * @param {{
 *   open: boolean,
 *   onClose: () => void,
 *   title?: string,
 *   subtitle?: string,
 *   size?: 'sm'|'md'|'lg'|'xl'|'2xl'|'full',
 *   footer?: React.ReactNode,
 *   children: React.ReactNode,
 *   className?: string,
 *   bodyClassName?: string,
 * }} props
 */
export default function Modal({
  open,
  onClose,
  title,
  subtitle,
  size = 'md',
  footer = null,
  children,
  className = '',
  bodyClassName = '',
}) {
  const contentRef = useRef(null)

  // Close on ESC
  useEffect(() => {
    if (!open) return
    const handler = (e) => {
      if (e.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', handler)
    return () => document.removeEventListener('keydown', handler)
  }, [open, onClose])

  // Prevent background scroll
  useEffect(() => {
    if (open) {
      const originalOverflow = document.body.style.overflow
      document.body.style.overflow = 'hidden'
      return () => {
        document.body.style.overflow = originalOverflow
      }
    }
  }, [open])

  if (!open) return null

  const widths = {
    sm: 'max-w-sm',
    md: 'max-w-md',
    lg: 'max-w-lg',
    xl: 'max-w-2xl',
    '2xl': 'max-w-4xl',
    full: 'max-w-[95vw]',
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 md:p-6"
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      {/* Backdrop */}
      <div
        className="fixed inset-0 bg-black/60 backdrop-blur-xs transition-opacity cursor-pointer animate-in fade-in duration-200"
        onClick={onClose}
        aria-hidden="true"
      />

      {/* Dialog container */}
      <div
        className={[
          'relative z-10 w-full bg-surface-container rounded-2xl shadow-2xl border border-outline-variant/30 flex flex-col',
          'max-h-[90dvh] overflow-hidden animate-in zoom-in-95 duration-200',
          widths[size] ?? widths.md,
          className,
        ].join(' ')}
      >
        {/* Header */}
        {title && (
          <div className="flex items-center justify-between px-6 py-4.5 border-b border-outline-variant/15 shrink-0 bg-surface-container">
            <div>
              <h2 className="text-base font-bold text-on-surface line-clamp-1">
                {title}
              </h2>
              {subtitle && (
                <p className="text-xs text-on-surface-variant line-clamp-1 mt-0.5">
                  {subtitle}
                </p>
              )}
            </div>

            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-xl text-on-surface-variant hover:bg-surface-container-high hover:text-on-surface transition-all active:scale-95 cursor-pointer"
              aria-label="Đóng"
            >
              <Icon name="close" size="md" />
            </button>
          </div>
        )}

        {/* Body */}
        <div
          ref={contentRef}
          className={[
            'p-6 overflow-y-auto flex-1 min-h-0 overscroll-contain',
            bodyClassName,
          ].join(' ')}
        >
          {children}
        </div>

        {/* Footer */}
        {footer && (
          <div className="px-6 py-4 border-t border-outline-variant/15 bg-surface-container-low/60 shrink-0 flex items-center justify-end gap-3 z-10">
            {footer}
          </div>
        )}
      </div>
    </div>
  )
}
