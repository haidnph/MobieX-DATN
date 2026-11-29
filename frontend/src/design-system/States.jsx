// src/design-system/States.jsx
// MobieX Standardized Loading, Skeleton, Empty State, and Error State components.

import Icon from './Icon'
import Button from './Button'

/**
 * Standard Spinner
 */
export function Spinner({ size = 'md', className = '' }) {
  const sizes = {
    xs: 'h-3.5 w-3.5 border-2',
    sm: 'h-4 w-4 border-2',
    md: 'h-6 w-6 border-2',
    lg: 'h-8 w-8 border-3',
    xl: 'h-12 w-12 border-4',
  }

  return (
    <div
      role="status"
      className={[
        'inline-block rounded-full border-primary border-t-transparent animate-spin shrink-0',
        sizes[size] ?? sizes.md,
        className,
      ].join(' ')}
      aria-label="Đang tải dữ liệu"
    />
  )
}

/**
 * Skeleton Primitive
 */
export function Skeleton({ className = '' }) {
  return (
    <div
      className={['bg-surface-container-high rounded-xl animate-pulse', className].join(' ')}
      aria-hidden="true"
    />
  )
}

export function SkeletonText({ lines = 3, className = '' }) {
  return (
    <div className={['space-y-2', className].join(' ')}>
      {Array.from({ length: lines }).map((_, i) => (
        <Skeleton
          key={i}
          className={`h-4 ${i === lines - 1 ? 'w-3/5' : 'w-full'}`}
        />
      ))}
    </div>
  )
}

export function SkeletonCard({ className = '' }) {
  return (
    <div
      className={[
        'bg-surface-container rounded-2xl border border-outline-variant/20 p-5 space-y-4',
        className,
      ].join(' ')}
    >
      <Skeleton className="h-40 w-full rounded-xl" />
      <Skeleton className="h-5 w-3/4 rounded-lg" />
      <Skeleton className="h-4 w-1/2 rounded-lg" />
      <div className="flex items-center justify-between pt-2">
        <Skeleton className="h-6 w-24 rounded-lg" />
        <Skeleton className="h-8 w-20 rounded-xl" />
      </div>
    </div>
  )
}

export function SkeletonTable({ rows = 5, cols = 4, className = '' }) {
  return (
    <div className={['w-full space-y-3', className].join(' ')}>
      <div className="flex gap-4 p-4 border-b border-outline-variant/20">
        {Array.from({ length: cols }).map((_, i) => (
          <Skeleton key={i} className="h-4 flex-1 rounded" />
        ))}
      </div>
      {Array.from({ length: rows }).map((_, r) => (
        <div key={r} className="flex gap-4 p-4 items-center border-b border-outline-variant/10">
          {Array.from({ length: cols }).map((_, c) => (
            <Skeleton key={c} className="h-5 flex-1 rounded" />
          ))}
        </div>
      ))}
    </div>
  )
}

/**
 * Standard Empty State Component
 * @param {{
 *   icon?: string,
 *   title?: string,
 *   description?: string,
 *   action?: React.ReactNode,
 *   className?: string,
 * }} props
 */
export function EmptyState({
  icon = 'inbox',
  title = 'Không có dữ liệu',
  description = 'Hiện tại chưa có bản ghi hoặc thông tin nào để hiển thị.',
  action,
  className = '',
}) {
  return (
    <div
      className={[
        'flex flex-col items-center justify-center text-center p-8 sm:p-12',
        className,
      ].join(' ')}
    >
      <div className="h-16 w-16 rounded-2xl bg-surface-container-high text-outline flex items-center justify-center mb-4 border border-outline-variant/20">
        <Icon name={icon} size="xl" />
      </div>

      <h3 className="text-base font-bold text-on-surface mb-1">
        {title}
      </h3>

      {description && (
        <p className="text-xs sm:text-sm text-on-surface-variant max-w-sm mb-6 leading-relaxed">
          {description}
        </p>
      )}

      {action && <div>{action}</div>}
    </div>
  )
}

/**
 * Standard Error State Component
 * @param {{
 *   title?: string,
 *   message?: string,
 *   onRetry?: () => void,
 *   className?: string,
 * }} props
 */
export function ErrorState({
  title = 'Đã xảy ra lỗi tải dữ liệu',
  message = 'Không thể kết nối đến máy chủ hoặc phiên làm việc đã hết hạn. Vui lòng thử lại.',
  onRetry,
  className = '',
}) {
  return (
    <div
      className={[
        'flex flex-col items-center justify-center text-center p-8 sm:p-12',
        className,
      ].join(' ')}
    >
      <div className="h-16 w-16 rounded-2xl bg-error-container/20 text-error flex items-center justify-center mb-4 border border-error/30">
        <Icon name="error" size="xl" />
      </div>

      <h3 className="text-base font-bold text-on-surface mb-1">
        {title}
      </h3>

      {message && (
        <p className="text-xs sm:text-sm text-on-surface-variant max-w-sm mb-6 leading-relaxed">
          {message}
        </p>
      )}

      {onRetry && (
        <Button
          variant="outline"
          size="sm"
          leftIcon="refresh"
          onClick={onRetry}
        >
          Thử lại
        </Button>
      )}
    </div>
  )
}
