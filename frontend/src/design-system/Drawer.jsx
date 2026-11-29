// src/design-system/Drawer.jsx
// MobieX Standardized Slide-over Drawer / Sheet (Supports right, left, bottom placements).

import { useEffect, useRef } from 'react'
import Icon from './Icon'

/**
 * @param {{
 *   open: boolean,
 *   onClose: () => void,
 *   title?: string,
 *   subtitle?: string,
 *   placement?: 'right'|'left'|'bottom',
 *   size?: 'sm'|'md'|'lg'|'xl',
 *   footer?: React.ReactNode,
 *   children: React.ReactNode,
 *   className?: string,
 * }} props
 */
export default function Drawer({
  open,
  onClose,
  title,
  subtitle,
  placement = 'right',
  size = 'md',
  footer = null,
  children,
  className = '',
}) {
  const contentRef = useRef(null)

  useEffect(() => {
    if (!open) return
    const handler = (e) => {
      if (e.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', handler)
    return () => document.removeEventListener('keydown', handler)
  }, [open, onClose])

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

  const sizes = {
    right: {
      sm: 'w-full max-w-sm',
      md: 'w-full max-w-md',
      lg: 'w-full max-w-lg',
      xl: 'w-full max-w-2xl',
    },
    left: {
      sm: 'w-full max-w-sm',
      md: 'w-full max-w-md',
      lg: 'w-full max-w-lg',
      xl: 'w-full max-w-2xl',
    },
    bottom: {
      sm: 'max-h-[40vh]',
      md: 'max-h-[60vh]',
      lg: 'max-h-[80vh]',
      xl: 'max-h-[92vh]',
    },
  }

  const placementStyles = {
    right: 'fixed inset-y-0 right-0 h-full border-l border-outline-variant/20 animate-in slide-in-from-right duration-300',
    left: 'fixed inset-y-0 left-0 h-full border-r border-outline-variant/20 animate-in slide-in-from-left duration-300',
    bottom: 'fixed inset-x-0 bottom-0 w-full rounded-t-3xl border-t border-outline-variant/20 animate-in slide-in-from-bottom duration-300',
  }

  return (
    <div
      className="fixed inset-0 z-50 overflow-hidden"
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

      {/* Drawer content */}
      <div
        className={[
          'relative z-10 flex flex-col bg-surface-container shadow-2xl',
          placementStyles[placement] || placementStyles.right,
          sizes[placement]?.[size] ?? sizes[placement]?.md,
          className,
        ].join(' ')}
      >
        {/* Handle bar for bottom drawer (mobile) */}
        {placement === 'bottom' && (
          <div className="pt-3 pb-1 flex justify-center shrink-0">
            <div className="w-12 h-1.5 rounded-full bg-outline-variant" />
          </div>
        )}

        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4.5 border-b border-outline-variant/15 shrink-0 bg-surface-container">
          <div>
            {title && (
              <h2 className="text-base font-bold text-on-surface line-clamp-1">
                {title}
              </h2>
            )}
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
            aria-label="Đóng bảng trượt"
          >
            <Icon name="close" size="md" />
          </button>
        </div>

        {/* Scrollable body */}
        <div
          ref={contentRef}
          className="p-6 overflow-y-auto flex-1 min-h-0 overscroll-contain"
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
