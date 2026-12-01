// src/features/admin/AdminDashboard.jsx
// Standardized Business Intelligence Dashboard (TailAdmin React Free + Cybernetic Vanguard Tokens).
// Features: Executive KPI StatCards, interactive area/bar charts, donut status breakdown,
// best-selling leaderboard, payment method share, point-in-time telemetry,
// and single unified time filter synced to URL search parameters (YC-11, YC-12).

import { useEffect, useState, useCallback, useRef } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import axiosClient from '../../api/axiosClient'
import EP from '../../api/endpoints'
import { formatCurrencyVND } from '../../utils/formatCurrencyVND'
import RevenueAreaChart from '../../components/charts/RevenueAreaChart'
import OrderStatusDonutChart from '../../components/charts/OrderStatusDonutChart'
import TopSellingLeaderboard from '../../components/dashboard/TopSellingLeaderboard'
import PaymentMethodCard from '../../components/dashboard/PaymentMethodCard'
import DateRangePicker from '../../components/charts/DateRangePicker'
import Card, { StatCard } from '../../design-system/Card'
import Badge, { GlowBadge } from '../../design-system/Badge'
import Button from '../../design-system/Button'
import Icon from '../../design-system/Icon'
import { SkeletonCard, ErrorState } from '../../design-system/States'

export default function AdminDashboard() {
  const [searchParams, setSearchParams] = useSearchParams()

  // Parse URL search params for unified time filter (TC-12.06)
  const urlFrom = searchParams.get('from')
  const urlTo = searchParams.get('to')
  const urlDays = searchParams.get('days')

  const isCustomFromUrl = Boolean(urlFrom && urlTo)
  const activeRangeType = isCustomFromUrl ? 'custom' : (urlDays || '7')
  const activeCustomRange = isCustomFromUrl ? { start_date: urlFrom, end_date: urlTo, from: urlFrom, to: urlTo } : null

  const [stats, setStats] = useState(null)
  const [revenueChart, setRevenueChart] = useState([])
  const [chartSummary, setChartSummary] = useState(null)
  const [metaRange, setMetaRange] = useState(null)

  const requestId = useRef(0)
  const activeQuerySignature = useRef('')
  const [error, setError] = useState(null)
  const [loading, setLoading] = useState(true)
  const [chartLoading, setChartLoading] = useState(false)
  const [refreshing, setRefreshing] = useState(false)

  // Fetch all dashboard data using unified time filter (TC-12.01, TC-12.02)
  const loadDashboard = useCallback(async (isRefresh = false) => {
    const id = ++requestId.current

    // Build query params
    let params = {}
    let querySig = ''
    if (isCustomFromUrl) {
      params = { from: urlFrom, to: urlTo }
      querySig = `custom:${urlFrom}_${urlTo}`
    } else {
      const daysNum = Number(urlDays || 7)
      params = { days: daysNum }
      querySig = `days:${daysNum}`
    }
    activeQuerySignature.current = querySig

    setError(null)
    if (isRefresh) {
      setRefreshing(true)
    } else {
      setChartLoading(true)
    }

    try {
      const [statsRes, chartRes] = await Promise.allSettled([
        axiosClient.get(EP.ADMIN_DASHBOARD_STATS, { params }),
        axiosClient.get(EP.ADMIN_DASHBOARD_REVENUE_CHART, { params }),
      ])

      // TC-12.02: Discard stale out-of-order response
      if (id !== requestId.current || querySig !== activeQuerySignature.current) {
        return
      }

      if (statsRes.status !== 'fulfilled' || chartRes.status !== 'fulfilled') {
        throw new Error('Không thể tải dữ liệu thống kê')
      }

      const statsData = statsRes.value.data.data ?? statsRes.value.data
      const statsMeta = statsRes.value.data.meta ?? null
      setStats(statsData)
      setMetaRange(statsMeta?.range ?? null)

      const chartRaw = chartRes.value.data.data ?? chartRes.value.data
      const chartItems = chartRaw.items ?? (Array.isArray(chartRaw) ? chartRaw : [])
      setRevenueChart(chartItems)
      setChartSummary(chartRaw.summary ?? null)
    } catch {
      if (id === requestId.current) {
        setError('Không thể tải dữ liệu thống kê. Vui lòng kiểm tra bộ lọc hoặc bấm Làm mới.')
        setStats(null)
        setRevenueChart([])
        setChartSummary(null)
      }
    } finally {
      if (id === requestId.current) {
        setLoading(false)
        setChartLoading(false)
        setRefreshing(false)
      }
    }
  }, [isCustomFromUrl, urlFrom, urlTo, urlDays])

  // Trigger load when URL query parameters change (TC-12.06)
  useEffect(() => {
    loadDashboard(false)
  }, [loadDashboard])

  // Handlers for Unified Filter (TC-12.01, TC-12.06)
  const handleDaysChange = (newDays) => {
    if (String(newDays) === '7' && !urlFrom && !urlTo && !urlDays) {
      return // already default
    }
    setSearchParams({ days: String(newDays) })
  }

  const handleCustomRange = (rangeObj) => {
    const s = rangeObj?.start_date || rangeObj?.from || ''
    const e = rangeObj?.end_date || rangeObj?.to || ''
    if (s && e) {
      setSearchParams({ from: s, to: e })
    }
  }

  const handleResetDefault = () => {
    // Reset to default 7 days (TC-12.06)
    setSearchParams({})
  }

  const handleRefresh = () => {
    loadDashboard(true)
  }

  const isDefaultRange = !urlFrom && !urlTo && (!urlDays || urlDays === '7')

  // Skeleton loading view
  if (loading) {
    return (
      <div className="space-y-6 pb-8 animate-in fade-in duration-200">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white dark:bg-surface-container rounded-2xl p-5 border border-slate-200 dark:border-outline-variant/20 shadow-xs">
          <div className="space-y-2">
            <div className="h-6 w-64 bg-slate-200 dark:bg-surface-container-high rounded animate-pulse" />
            <div className="h-4 w-96 bg-slate-100 dark:bg-surface-container-high/60 rounded animate-pulse" />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <SkeletonCard />
          <SkeletonCard />
          <SkeletonCard />
          <SkeletonCard />
        </div>

        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
          <div className="xl:col-span-8 h-96 bg-white dark:bg-surface-container rounded-2xl border border-slate-200 dark:border-outline-variant/20 p-6 animate-pulse" />
          <div className="xl:col-span-4 h-96 bg-white dark:bg-surface-container rounded-2xl border border-slate-200 dark:border-outline-variant/20 p-6 animate-pulse" />
        </div>
      </div>
    )
  }

  if (error && !stats) {
    return (
      <div className="py-12">
        <ErrorState message={error} onRetry={() => loadDashboard(true)} />
      </div>
    )
  }

  return (
    <div className="space-y-6 pb-8 animate-in fade-in duration-200">
      {/* ── Page Header with Live Telemetry ── */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white dark:bg-surface-container rounded-2xl p-5 border border-slate-200 dark:border-outline-variant/20 shadow-xs">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-xl md:text-2xl font-black text-slate-900 dark:text-on-surface tracking-tight">
              Trung tâm Điều hành & Thống kê Kinh doanh
            </h1>
            <GlowBadge variant="secondary">
              Live Telemetry
            </GlowBadge>
          </div>
          <p className="text-xs text-slate-500 dark:text-on-surface-variant mt-1">
            Tổng hợp dữ liệu doanh số, sản lượng đơn và cảnh báo vận hành toàn diện
          </p>
        </div>

        <div className="flex items-center gap-2 self-start sm:self-auto">
          {/* Refresh Button */}
          <Button
            variant="secondary"
            size="sm"
            onClick={handleRefresh}
            loading={refreshing || chartLoading}
            leftIcon="refresh"
          >
            Làm mới
          </Button>

          {/* Print/Export Button */}
          <Button
            variant="primary"
            size="sm"
            onClick={() => window.print()}
            leftIcon="print"
          >
            In báo cáo
          </Button>
        </div>
      </div>

      {/* ── UNIFIED TIME FILTER BAR (YC-12: TC-12.01, TC-12.02, TC-12.06) ── */}
      <div className="bg-white dark:bg-surface-container rounded-2xl p-4 border border-slate-200 dark:border-outline-variant/20 shadow-xs flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Icon name="tune" size="sm" className="text-primary" />
          <span className="text-xs font-bold uppercase tracking-wider text-slate-900 dark:text-on-surface">
            Bộ lọc thời gian chung:
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Preset Buttons */}
          <div className="flex items-center bg-slate-100 dark:bg-surface-container-high rounded-xl p-1 border border-slate-200 dark:border-outline-variant/20 text-xs shadow-2xs">
            {[7, 14, 30, 90].map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => handleDaysChange(d)}
                className={`px-3 py-1.5 rounded-lg font-medium whitespace-nowrap cursor-pointer active:scale-95 transition-all focus:outline-none ${
                  activeRangeType === String(d) && !isCustomFromUrl
                    ? 'bg-primary text-on-primary font-bold shadow-xs'
                    : 'text-slate-600 dark:text-on-surface-variant hover:text-slate-900 dark:hover:text-on-surface'
                }`}
              >
                {d} ngày
              </button>
            ))}
          </div>

          {/* Custom Date Range Picker */}
          <DateRangePicker
            value={activeCustomRange}
            onApply={handleCustomRange}
          />

          {/* Reset to Default Button (TC-12.06) */}
          <button
            type="button"
            onClick={handleResetDefault}
            disabled={isDefaultRange}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-semibold transition-all ${
              isDefaultRange
                ? 'opacity-40 border-slate-200 dark:border-outline-variant/20 bg-slate-50 dark:bg-surface-container text-slate-400 dark:text-on-surface-variant cursor-not-allowed'
                : 'border-secondary/40 bg-secondary/10 text-secondary hover:bg-secondary/20 cursor-pointer active:scale-95'
            }`}
            title="Khôi phục về mặc định 7 ngày gần nhất"
          >
            <Icon name="restart_alt" size="xs" />
            <span>Mặc định</span>
          </button>
        </div>

        {/* Active Range & Real-time Indicator */}
        <div className="w-full sm:w-auto flex items-center gap-2 text-xs text-slate-500 dark:text-on-surface-variant">
          {metaRange && (
            <span className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-surface-container-high font-mono text-[11px] font-semibold border border-slate-200 dark:border-outline-variant/20">
              Đang xem: {metaRange.from} → {metaRange.to} ({metaRange.days} ngày)
            </span>
          )}
          {chartLoading && (
            <span className="inline-flex items-center gap-1.5 text-primary text-xs font-semibold">
              <span className="inline-block w-3.5 h-3.5 border-2 border-primary border-t-transparent rounded-full animate-spin" />
              Đang cập nhật...
            </span>
          )}
        </div>
      </div>

      {error && <p role="alert" className="text-error text-sm font-medium">{error}</p>}

      {/* ── Point-in-time Telemetry Banner (TC-11.07) ── */}
      <Card variant="outlined" className="p-4 flex flex-wrap items-center justify-between gap-3 bg-slate-50/80 dark:bg-surface-container-low">
        <div className="flex items-center gap-3">
          <div className="p-2.5 rounded-xl bg-amber-500/10 text-amber-500 flex items-center justify-center shrink-0">
            <Icon name="inventory_2" size="sm" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold text-slate-900 dark:text-on-surface">Chỉ số kho thời điểm hiện tại</span>
              <Badge variant="neutral" size="xs">Point-in-time</Badge>
            </div>
            <p className="text-[11px] text-slate-600 dark:text-on-surface-variant mt-0.5">
              Tồn kho thực tế: <strong className="text-slate-900 dark:text-on-surface">{stats?.current_stock ?? 0}</strong> sản phẩm | Đang hoạt động: <strong className="text-slate-900 dark:text-on-surface">{stats?.active_products_count ?? 0}</strong> mặt hàng | Tồn thấp cảnh báo: <strong className="text-amber-500 font-bold">{stats?.low_stock_count ?? 0}</strong>
            </p>
          </div>
        </div>

        {stats?.as_of && (
          <span className="text-[11px] text-slate-400 dark:text-outline font-mono">
            Tính tại: {new Date(stats.as_of).toLocaleTimeString('vi-VN')} {new Date(stats.as_of).toLocaleDateString('vi-VN')}
          </span>
        )}
      </Card>

      {/* ── Executive KPI Ribbon (Standardized StatCards) ── */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Total Settled Revenue (TC-11.06: Subtotal - Discount, Excludes Shipping) */}
        <StatCard
          title="Doanh thu thuần"
          value={formatCurrencyVND(stats?.total_revenue ?? 0)}
          icon="payments"
          iconColor="primary"
          caption="Tiền hàng hoàn tất (không gồm ship)"
        />

        {/* Today's Revenue */}
        <StatCard
          title="Doanh thu hôm nay"
          value={formatCurrencyVND(stats?.today_revenue ?? 0)}
          icon="trending_up"
          iconColor="secondary"
          caption="Theo múi giờ Việt Nam (GMT+7)"
        />

        {/* Orders Telemetry (TC-11.03) */}
        <div className="bg-white dark:bg-surface-container rounded-2xl p-5 border border-slate-200 dark:border-outline-variant/20 flex flex-col justify-between shadow-xs hover:border-primary/40 transition-colors overflow-hidden">
          <div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-semibold text-slate-500 dark:text-on-surface-variant uppercase tracking-wider leading-tight">
                Đơn hoàn tất / Tổng tạo
              </span>
              <div className="p-2 rounded-xl flex items-center justify-center shrink-0 bg-primary/10 text-primary">
                <Icon name="shopping_bag" size="sm" />
              </div>
            </div>
            <div className="mt-2.5 text-xl xl:text-[22px] font-black text-slate-900 dark:text-on-surface font-mono tracking-tight">
              {stats?.completed_orders_count ?? 0}{' '}
              <span className="text-sm font-normal text-slate-400 dark:text-outline">
                / {stats?.total_orders_count ?? stats?.total_orders ?? 0}
              </span>
            </div>
          </div>
          <div className="mt-4 pt-3 border-t border-slate-100 dark:border-outline-variant/20 flex items-center justify-between gap-2">
            <Link to="/admin/orders" className="text-xs text-primary hover:underline font-semibold flex items-center gap-1 whitespace-nowrap">
              <span>Quản lý đơn hàng</span>
              <Icon name="arrow_forward" size="xs" />
            </Link>
            <span className="text-[11px] text-slate-400 dark:text-outline whitespace-nowrap">
              ({stats?.cancelled_orders_count ?? 0} đã hủy)
            </span>
          </div>
        </div>

        {/* Average Order Value (AOV) */}
        <StatCard
          title="Giá trị đơn TB (AOV)"
          value={formatCurrencyVND(stats?.average_order_value ?? 0)}
          icon="insights"
          iconColor="warning"
          caption="Doanh thu / đơn hoàn tất"
        />
      </div>

      {/* ── Primary Analytics Section (Area/Bar Chart + Donut Status Breakdown) ── */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-stretch">
        {/* Revenue & Volume Area Chart */}
        <div className="xl:col-span-8 flex flex-col">
          <RevenueAreaChart
            data={revenueChart}
            days={isCustomFromUrl ? null : Number(activeRangeType)}
            customRange={activeCustomRange}
            onCustomRange={handleCustomRange}
            onDaysChange={handleDaysChange}
            summary={chartSummary}
            loading={chartLoading}
          />
        </div>

        {/* Order Status Donut Chart */}
        <div className="xl:col-span-4 flex flex-col">
          <OrderStatusDonutChart
            distribution={stats?.order_status_distribution}
            totalOrders={stats?.total_orders_count ?? stats?.total_orders ?? 0}
            successRate={stats?.success_rate ?? 0}
          />
        </div>
      </div>

      {/* ── Secondary Analytics Section (Top Sellers Leaderboard + Payment Gateways) ── */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Top 5 Best Selling Products (TC-11.08: No customer PII) */}
        <TopSellingLeaderboard items={stats?.top_selling_products} />

        {/* Payment Gateways Breakdown */}
        <PaymentMethodCard distribution={stats?.payment_method_distribution} />
      </div>
    </div>
  )
}
