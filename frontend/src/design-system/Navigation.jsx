// src/design-system/Navigation.jsx
// MobieX Standardized Navigation components (Breadcrumb, Tabs, Pagination).

import { Link } from 'react-router-dom'
import Icon from './Icon'

/**
 * Breadcrumb Component
 * @param {{
 *   items: Array<{ label: string, to?: string, icon?: string }>,
 *   className?: string,
 * }} props
 */
export function Breadcrumb({ items = [], className = '' }) {
  if (!items.length) return null

  return (
    <nav aria-label="Breadcrumb" className={['flex items-center text-xs', className].join(' ')}>
      <ol className="flex items-center flex-wrap gap-1.5 text-on-surface-variant">
        {items.map((item, index) => {
          const isLast = index === items.length - 1

          return (
            <li key={index} className="flex items-center gap-1.5">
              {index > 0 && (
                <Icon name="chevron_right" size="xs" className="text-outline" />
              )}

              {item.to && !isLast ? (
                <Link
                  to={item.to}
                  className="flex items-center gap-1 hover:text-primary transition-colors font-medium"
                >
                  {item.icon && <Icon name={item.icon} size="xs" />}
                  <span>{item.label}</span>
                </Link>
              ) : (
                <span
                  className={[
                    'flex items-center gap-1 font-semibold truncate',
                    isLast ? 'text-on-surface' : 'text-on-surface-variant',
                  ].join(' ')}
                  aria-current={isLast ? 'page' : undefined}
                >
                  {item.icon && <Icon name={item.icon} size="xs" />}
                  <span>{item.label}</span>
                </span>
              )}
            </li>
          )
        })}
      </ol>
    </nav>
  )
}

/**
 * Tabs Component
 * @param {{
 *   tabs: Array<{ key: string, label: string, count?: number, icon?: string }>,
 *   activeKey: string,
 *   onChange: (key: string) => void,
 *   variant?: 'underline'|'pills',
 *   className?: string,
 * }} props
 */
export function Tabs({
  tabs = [],
  activeKey,
  onChange,
  variant = 'underline',
  className = '',
}) {
  return (
    <div
      className={[
        'flex items-center overflow-x-auto no-scrollbar',
        variant === 'underline'
          ? 'border-b border-outline-variant/20 gap-6'
          : 'bg-surface-container-low p-1 rounded-xl border border-outline-variant/30 gap-1',
        className,
      ].join(' ')}
      role="tablist"
    >
      {tabs.map((tab) => {
        const isActive = tab.key === activeKey

        if (variant === 'pills') {
          return (
            <button
              key={tab.key}
              role="tab"
              type="button"
              aria-selected={isActive}
              onClick={() => onChange(tab.key)}
              className={[
                'flex items-center gap-2 px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-all cursor-pointer whitespace-nowrap select-none',
                isActive
                  ? 'bg-surface-container text-primary shadow-xs'
                  : 'text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high/50',
              ].join(' ')}
            >
              {tab.icon && <Icon name={tab.icon} size="xs" />}
              <span>{tab.label}</span>
              {tab.count !== undefined && (
                <span
                  className={[
                    'px-1.5 py-0.2 rounded-md text-[10px] font-bold tabular-nums',
                    isActive
                      ? 'bg-primary-container/20 text-primary'
                      : 'bg-surface-container-high text-on-surface-variant',
                  ].join(' ')}
                >
                  {tab.count}
                </span>
              )}
            </button>
          )
        }

        // Underline variant
        return (
          <button
            key={tab.key}
            role="tab"
            type="button"
            aria-selected={isActive}
            onClick={() => onChange(tab.key)}
            className={[
              'relative flex items-center gap-2 py-3 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap select-none',
              isActive
                ? 'text-primary'
                : 'text-on-surface-variant hover:text-on-surface',
            ].join(' ')}
          >
            {tab.icon && <Icon name={tab.icon} size="xs" />}
            <span>{tab.label}</span>

            {tab.count !== undefined && (
              <span
                className={[
                  'px-1.5 py-0.2 rounded-md text-[10px] font-bold tabular-nums',
                  isActive
                    ? 'bg-primary-container/20 text-primary'
                    : 'bg-surface-container-high text-on-surface-variant',
                ].join(' ')}
              >
                {tab.count}
              </span>
            )}

            {isActive && (
              <span className="absolute bottom-0 left-0 right-0 h-0.5 bg-primary rounded-full animate-in fade-in" />
            )}
          </button>
        )
      })}
    </div>
  )
}

/**
 * Standard Pagination Component
 * @param {{
 *   currentPage: number,
 *   lastPage: number,
 *   onPageChange: (page: number) => void,
 *   className?: string,
 * }} props
 */
export function Pagination({
  currentPage = 1,
  lastPage = 1,
  totalPages,
  onPageChange,
  className = '',
}) {
  const total = lastPage || totalPages || 1
  if (total <= 1) return null

  const pages = Array.from({ length: total }, (_, i) => i + 1)
  const visible = pages.filter(
    (p) => p === 1 || p === total || Math.abs(p - currentPage) <= 1
  )

  const btnBase =
    'h-8.5 w-8.5 flex items-center justify-center rounded-xl text-xs font-semibold transition-all duration-150 cursor-pointer select-none active:scale-95 disabled:opacity-30 disabled:cursor-not-allowed disabled:active:scale-100'

  return (
    <nav
      className={['flex items-center gap-1.5', className].join(' ')}
      aria-label="Phân trang"
    >
      <button
        type="button"
        disabled={currentPage <= 1}
        onClick={() => onPageChange(currentPage - 1)}
        className={[
          btnBase,
          'bg-surface-container-low text-on-surface-variant hover:bg-surface-container-high border border-outline-variant/30',
        ].join(' ')}
        aria-label="Trang trước"
      >
        <Icon name="chevron_left" size="xs" />
      </button>

      {visible.map((p, idx) => {
        const prev = visible[idx - 1]
        const showEllipsis = prev !== undefined && p - prev > 1

        return (
          <span key={p} className="flex items-center gap-1.5">
            {showEllipsis && (
              <span className="w-5 text-center text-xs text-outline select-none">
                …
              </span>
            )}
            <button
              type="button"
              onClick={() => onPageChange(p)}
              className={[
                btnBase,
                p === currentPage
                  ? 'bg-primary-container text-on-primary-container border border-primary-container font-bold shadow-xs'
                  : 'bg-surface-container-low text-on-surface-variant hover:bg-surface-container-high border border-outline-variant/30',
              ].join(' ')}
              aria-current={p === currentPage ? 'page' : undefined}
            >
              {p}
            </button>
          </span>
        )
      })}

      <button
        type="button"
        disabled={currentPage >= total}
        onClick={() => onPageChange(currentPage + 1)}
        className={[
          btnBase,
          'bg-surface-container-low text-on-surface-variant hover:bg-surface-container-high border border-outline-variant/30',
        ].join(' ')}
        aria-label="Trang sau"
      >
        <Icon name="chevron_right" size="xs" />
      </button>
    </nav>
  )
}
