// src/blueprints/admin/AdminAnalyticsBlueprint.jsx
// Standardized Admin Analytics & Reports Page Blueprint.

import { StatCard } from '../../design-system/Card'
import Button from '../../design-system/Button'
import Icon from '../../design-system/Icon'
import { SkeletonCard, ErrorState } from '../../design-system/States'

/**
 * @param {{
 *   title?: string,
 *   subtitle?: string,
 *   dateRangePicker?: React.ReactNode,
 *   onExport?: () => void,
 *   metrics?: Array<{
 *     title: string,
 *     value: string|number,
 *     icon: string,
 *     iconColor?: 'primary'|'secondary'|'warning'|'error',
 *     change?: number,
 *     caption?: string,
 *   }>,
 *   revenueChart?: React.ReactNode,
 *   orderDistributionChart?: React.ReactNode,
 *   leaderboard?: React.ReactNode,
 *   secondaryAnalytics?: React.ReactNode,
 *   loading?: boolean,
 *   error?: string,
 *   onRetry?: () => void,
 *   children?: React.ReactNode,
 * }} props
 */
export default function AdminAnalyticsBlueprint({
  title = 'Báo cáo & Phân tích',
  subtitle = 'Thống kê doanh thu, tỷ lệ chuyển đổi và hành vi đơn hàng toàn diện',
  dateRangePicker,
  onExport,
  metrics = [],
  revenueChart,
  orderDistributionChart,
  leaderboard,
  secondaryAnalytics,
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
      {/* ── Top Header Bar ── */}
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

        <div className="flex items-center gap-3 flex-wrap">
          {dateRangePicker}

          {onExport && (
            <Button
              variant="outline"
              size="sm"
              leftIcon="download"
              onClick={onExport}
            >
              Xuất báo cáo
            </Button>
          )}
        </div>
      </div>

      {/* ── Metrics Grid ── */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-6">
        {loading
          ? Array.from({ length: 4 }).map((_, i) => (
              <SkeletonCard key={i} className="h-36" />
            ))
          : metrics.map((m, idx) => (
              <StatCard
                key={m.title || idx}
                title={m.title}
                value={m.value}
                icon={m.icon}
                iconColor={m.iconColor || 'primary'}
                change={m.change}
                caption={m.caption}
              />
            ))}
      </div>

      {/* ── Visual Charts Split ── */}
      {(revenueChart || orderDistributionChart) && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {revenueChart && (
            <div className="lg:col-span-2 space-y-6">
              {revenueChart}
            </div>
          )}
          {orderDistributionChart && (
            <div className="space-y-6">
              {orderDistributionChart}
            </div>
          )}
        </div>
      )}

      {/* ── Leaderboard & Secondary Reports ── */}
      {(leaderboard || secondaryAnalytics) && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {leaderboard}
          {secondaryAnalytics}
        </div>
      )}

      {children}
    </div>
  )
}
