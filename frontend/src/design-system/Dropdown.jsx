// src/design-system/Dropdown.jsx
// MobieX Standardized Dropdown Menu with click-outside and keydown dismiss.

import { useState, useRef, useEffect } from 'react'
import Icon from './Icon'

/**
 * @param {{
 *   trigger: React.ReactNode,
 *   items?: Array<{
 *     label: string,
 *     icon?: string,
 *     onClick?: () => void,
 *     danger?: boolean,
 *     disabled?: boolean,
 *     divider?: boolean,
 *   }>,
 *   placement?: 'left'|'right',
 *   className?: string,
 *   children?: React.ReactNode,
 * }} props
 */
export default function Dropdown({
  trigger,
  items,
  placement = 'right',
  className = '',
  children,
}) {
  const [open, setOpen] = useState(false)
  const containerRef = useRef(null)

  useEffect(() => {
    if (!open) return
    const handleClickOutside = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setOpen(false)
      }
    }
    const handleEscape = (e) => {
      if (e.key === 'Escape') setOpen(false)
    }

    document.addEventListener('mousedown', handleClickOutside)
    document.addEventListener('keydown', handleEscape)
    return () => {
      document.removeEventListener('mousedown', handleClickOutside)
      document.removeEventListener('keydown', handleEscape)
    }
  }, [open])

  return (
    <div ref={containerRef} className={['relative inline-block text-left', className].join(' ')}>
      <div onClick={() => setOpen((prev) => !prev)} className="cursor-pointer">
        {trigger}
      </div>

      {open && (
        <div
          className={[
            'absolute z-40 mt-2 min-w-[200px] rounded-xl bg-surface-container border border-outline-variant/30 shadow-xl py-1.5 focus:outline-none animate-in fade-in zoom-in-95 duration-150',
            placement === 'right' ? 'right-0 origin-top-right' : 'left-0 origin-top-left',
          ].join(' ')}
          role="menu"
        >
          {items
            ? items.map((item, idx) => {
                if (item.divider) {
                  return (
                    <div
                      key={`div-${idx}`}
                      className="my-1 border-t border-outline-variant/15"
                    />
                  )
                }

                return (
                  <button
                    key={item.label || idx}
                    type="button"
                    disabled={item.disabled}
                    onClick={() => {
                      if (!item.disabled && item.onClick) {
                        item.onClick()
                        setOpen(false)
                      }
                    }}
                    className={[
                      'w-full flex items-center gap-2.5 px-3.5 py-2 text-xs font-semibold transition-colors text-left cursor-pointer',
                      item.danger
                        ? 'text-error hover:bg-error-container/20'
                        : 'text-on-surface hover:bg-surface-container-high',
                      item.disabled
                        ? 'opacity-40 cursor-not-allowed pointer-events-none'
                        : '',
                    ].join(' ')}
                    role="menuitem"
                  >
                    {item.icon && <Icon name={item.icon} size="sm" />}
                    <span className="truncate">{item.label}</span>
                  </button>
                )
              })
            : children}
        </div>
      )}
    </div>
  )
}
