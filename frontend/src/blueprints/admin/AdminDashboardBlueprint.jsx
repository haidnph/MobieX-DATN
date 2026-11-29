// src/blueprints/admin/AdminDashboardBlueprint.jsx
// Standardized Admin Dashboard Page Blueprint (TailAdmin React Pro inspired).

import Card, { CardHeader, CardBody, StatCard } from '../../design-system/Card'
import Button from '../../design-system/Button'
import Icon from '../../design-system/Icon'
import { Skeleton, SkeletonCard, ErrorState } from '../../design-system/States'

/**
 * @param {{
 *   title?: string,
 *   subtitle?: string,
 *   headerActions?: React.ReactNode,
 *   metrics?: Array<{
 *     title: string,
 *     value: string|number,
 *     icon: string,
 *     iconColor?: 'primary'|'secondary'|'warning'|'error',
 *     change?: number,
 *     caption?: string,
 *   }>,
 *   chartsSection?: React.ReactNode,
 *   leaderboardSection?: React.ReactNode,
 *   recentActivitySection?: React.ReactNode,
 *   recentOrdersSection?: React.ReactNode,
 *   loading?: boolean,
 *   error?: string,
 *   onRetry?: () => void,
 *   children?: React.ReactNode,
 * }} props
 */
export default function AdminDashboardBlueprint({
  title = 'Tổng quan hệ thống',
  subtitle = 'Số liệu vận hành, doanh thu và đơn hàng thời gian thực',
  headerActions,
  metrics = [],
  chartsSection,
  leaderboardSection,
  recentActivitySection,
  recentOrdersSection,
  loading = false,
  error,
  onRetry,
  children,
}) {
  if (error) {
    return (
      <div className="py-12">
        <ErrorState message={error} onRetry={onRetry} />
      </div>
    )
  }

  return (
    <div className="space-y-6 sm:space-y-8 animate-in fade-in duration-200">
      {/* ── Page Header ── */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-extrabold text-on-surface tracking-tight">
            {title}
          </h1>
          {subtitle && (
            <p className="text-xs sm:text-sm text-on-surface-variant mt-1">
              {subtitle}
            </p>
          )}
        </div>

        {headerActions ? (
          <div className="flex items-center gap-2.5 shrink-0">
            {headerActions}
          </div>
        ) : (
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              leftIcon="refresh"
              onClick={onRetry}
            >
              Làm mới
            </Button>
          </div>
        )}
      </div>

      {/* ── Top Metrics Grid ── */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-6">
        {loading
          ? Array.from({ length: 4 }).map((_, i) => (
              <SkeletonCard key={i} className="h-36" />
            ))
          : metrics.map((metric, idx) => (
              <StatCard
                key={metric.title || idx}
                title={metric.title}
                value={metric.value}
                icon={metric.icon}
                iconColor={metric.iconColor || 'primary'}
                change={metric.change}
                caption={metric.caption}
              />
            ))}
      </div>

      {/* ── Main Analytics & Activity Split ── */}
      {(chartsSection || leaderboardSection) && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {chartsSection && (
            <div className="lg:col-span-2 space-y-6">
              {chartsSection}
            </div>
          )}
          {leaderboardSection && (
            <div className="space-y-6">
              {leaderboardSection}
            </div>
          )}
        </div>
      )}

      {/* ── Recent Activity / Secondary Row ── */}
      {recentActivitySection && (
        <div>
          {recentActivitySection}
        </div>
      )}

      {/* ── Recent Orders Table Section ── */}
      {recentOrdersSection && (
        <div className="space-y-3">
          {recentOrdersSection}
        </div>
      )}

      {/* Custom Children Slots */}
      {children}
    </div>
  )
}
