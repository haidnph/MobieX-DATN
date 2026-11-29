// src/features/admin/AdminDashboard.jsx
// Enterprise-grade Business Intelligence Dashboard:
// Executive KPI ribbon, interactive area/bar charts, donut status breakdown,
// best-selling leaderboard, payment method share, low-stock telemetry,
// and single unified time filter synced to URL search parameters (YC-11, YC-12).

import { useEffect, useState, useCallback, useRef } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import axiosClient from '../../api/axiosClient'
import EP from '../../api/endpoints'
import { formatCurrencyVND } from '../../utils/formatCurrencyVND'
import Spinner from '../../components/common/Spinner'
import RevenueAreaChart from '../../components/charts/RevenueAreaChart'
import OrderStatusDonutChart from '../../components/charts/OrderStatusDonutChart'
import TopSellingLeaderboard from '../../components/dashboard/TopSellingLeaderboard'
import PaymentMethodCard from '../../components/dashboard/PaymentMethodCard'
import DateRangePicker from '../../components/charts/DateRangePicker'

export default function AdminDashboard() {
  const [searchParams, setSearchParams] = useSearchParams()

  // Parse URL search params for time filter (TC-12.06)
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

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh] gap-3">
        <Spinner size="lg" />
        <span className="text-xs text-on-surface-variant font-medium">Đang tải dữ liệu kinh doanh thời gian thực...</span>
      </div>
    )
  }

  const isDefaultRange = !urlFrom && !urlTo && (!urlDays || urlDays === '7')

  return (
    <div className="space-y-6 pb-8">
      {/* Page Header with Telemetry & Actions */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-surface-container rounded-2xl p-5 border border-outline-variant/20 shadow-xs">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-xl md:text-2xl font-bold text-on-surface">
              Trung tâm Điều hành & Thống kê Kinh doanh
            </h1>
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-secondary-container/30 border border-secondary/40 text-secondary text-[11px] font-semibold">
              <span className="w-2 h-2 rounded-full bg-secondary animate-pulse" />
              Live Telemetry
            </span>
          </div>
          <p className="text-xs text-on-surface-variant mt-1">
            Tổng hợp dữ liệu doanh số, sản lượng đơn và cảnh báo vận hành toàn diện
          </p>
        </div>

        <div className="flex items-center gap-2">
          {/* Refresh Button */}
          <button
            type="button"
            onClick={handleRefresh}
            disabled={refreshing || chartLoading}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-surface-container-high hover:bg-surface-bright text-on-surface text-xs font-semibold border border-outline-variant/20 transition-all active:scale-95 disabled:opacity-60 cursor-pointer"
            title="Làm mới số liệu"
          >
            <span className={`material-symbols-outlined text-base ${refreshing || chartLoading ? 'animate-spin text-primary' : ''}`}>
              refresh
            </span>
            <span>{refreshing || chartLoading ? 'Đang cập nhật...' : 'Làm mới'}</span>
          </button>

          {/* Print/Export Button */}
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-primary-container text-on-primary-container hover:bg-primary hover:text-on-primary text-xs font-semibold transition-all cursor-pointer"
            title="In / Xuất báo cáo"
          >
            <span className="material-symbols-outlined text-base">print</span>
            <span>In báo cáo</span>
          </button>
        </div>
      </div>

      {/* UNIFIED TIME FILTER BAR (YC-12: TC-12.01, TC-12.02, TC-12.06) */}
      <div className="bg-surface-container rounded-2xl p-4 border border-outline-variant/20 shadow-xs flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <span className="material-symbols-outlined text-primary text-xl">tune</span>
          <span className="text-xs font-bold uppercase tracking-wider text-on-surface">Bộ lọc thời gian chung:</span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Preset Buttons */}
          <div className="flex items-center bg-surface-container-high rounded-xl p-1 border border-outline-variant/20 text-xs shadow-2xs">
            {[7, 14, 30, 90].map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => handleDaysChange(d)}
                className={`px-3 py-1.5 rounded-lg font-medium whitespace-nowrap cursor-pointer active:scale-95 transition-all focus:outline-none ${
                  activeRangeType === String(d) && !isCustomFromUrl
                    ? 'bg-primary text-on-primary font-bold shadow-xs'
                    : 'text-on-surface-variant hover:text-on-surface'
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
                ? 'opacity-40 border-outline-variant/20 bg-surface-container text-on-surface-variant cursor-not-allowed'
                : 'border-secondary/40 bg-secondary/10 text-secondary hover:bg-secondary/20 cursor-pointer active:scale-95'
            }`}
            title="Khôi phục về mặc định 7 ngày gần nhất"
          >
            <span className="material-symbols-outlined text-sm">restart_alt</span>
            <span>Mặc định</span>
          </button>
        </div>

        {/* Active Range & Skew Indicator */}
        <div className="w-full sm:w-auto flex items-center gap-2 text-xs text-on-surface-variant">
          {metaRange && (
            <span className="px-2.5 py-1 rounded-lg bg-surface-container-high font-mono text-[11px] font-semibold border border-outline-variant/10">
              Đang xem: {metaRange.from} → {metaRange.to} ({metaRange.days} ngày)
            </span>
          )}
          {chartLoading && (
            <span className="inline-flex items-center gap-1 text-primary text-xs font-semibold">
              <span className="inline-block w-3.5 h-3.5 border-2 border-primary border-t-transparent rounded-full animate-spin" />
              Đang cập nhật...
            </span>
          )}
        </div>
      </div>

      {error && <p role="alert" className="text-red-400 text-sm">{error}</p>}

      {/* Point-in-time Telemetry Banner (TC-11.07) */}
      <div className="bg-surface-container-low rounded-2xl p-4 border border-outline-variant/20 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="p-2 rounded-xl bg-amber-500/10 text-amber-500 material-symbols-outlined text-lg">
            inventory_2
          </span>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold text-on-surface">Chỉ số thời điểm hiện tại</span>
              <span className="text-[10px] font-semibold uppercase px-2 py-0.5 rounded-full bg-surface-bright text-on-surface-variant border border-outline-variant/20">
                Point-in-time
              </span>
            </div>
            <p className="text-[11px] text-on-surface-variant">
              Tồn kho thực tế: <strong className="text-on-surface">{stats?.current_stock ?? 0}</strong> sản phẩm | Đang hoạt động: <strong className="text-on-surface">{stats?.active_products_count ?? 0}</strong> mặt hàng | Tồn thấp cảnh báo: <strong className="text-amber-500">{stats?.low_stock_count ?? 0}</strong>
            </p>
          </div>
        </div>

        {stats?.as_of && (
          <span className="text-[11px] text-outline font-mono">
            Tính tại: {new Date(stats.as_of).toLocaleTimeString('vi-VN')} {new Date(stats.as_of).toLocaleDateString('vi-VN')}
          </span>
        )}
      </div>

      {/* Executive KPI Ribbon */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Total Settled Revenue (TC-11.06: Subtotal - Discount, Excludes Shipping) */}
        <div className="bg-surface-container rounded-2xl p-4 md:p-5 border border-outline-variant/20 flex flex-col justify-between shadow-xs hover:border-primary/40 transition-colors">
          <div className="flex items-center justify-between text-on-surface-variant">
            <span className="text-[11px] font-bold uppercase tracking-wider">Doanh thu thuần</span>
            <span className="p-2 rounded-xl bg-primary/10 text-primary material-symbols-outlined text-xl">
              payments
            </span>
          </div>
          <div className="mt-3">
            <h2 className="text-xl md:text-2xl font-black text-on-surface font-mono tracking-tight">
              {formatCurrencyVND(stats?.total_revenue ?? 0)}
            </h2>
            <p className="text-[11px] text-secondary font-medium mt-1 flex items-center gap-1">
              <span className="material-symbols-outlined text-xs">verified</span>
              Tiền hàng hoàn tất (không gồm ship)
            </p>
          </div>
        </div>

        {/* Today's Revenue */}
        <div className="bg-surface-container rounded-2xl p-4 md:p-5 border border-outline-variant/20 flex flex-col justify-between shadow-xs hover:border-secondary/40 transition-colors">
          <div className="flex items-center justify-between text-on-surface-variant">
            <span className="text-[11px] font-bold uppercase tracking-wider">Doanh thu hôm nay</span>
            <span className="p-2 rounded-xl bg-secondary/10 text-secondary material-symbols-outlined text-xl">
              trending_up
            </span>
          </div>
          <div className="mt-3">
            <h2 className="text-xl md:text-2xl font-black text-secondary font-mono tracking-tight">
              {formatCurrencyVND(stats?.today_revenue ?? 0)}
            </h2>
            <p className="text-[11px] text-on-surface-variant mt-1">Theo múi giờ Asia/Ho_Chi_Minh</p>
          </div>
        </div>

        {/* Orders Telemetry (TC-11.03) */}
        <div className="bg-surface-container rounded-2xl p-4 md:p-5 border border-outline-variant/20 flex flex-col justify-between shadow-xs hover:border-blue-400/40 transition-colors">
          <div className="flex items-center justify-between text-on-surface-variant">
            <span className="text-[11px] font-bold uppercase tracking-wider">Đơn hàng (Hoàn tất / Tổng tạo)</span>
            <span className="p-2 rounded-xl bg-blue-500/10 text-blue-500 material-symbols-outlined text-xl">
              shopping_bag
            </span>
          </div>
          <div className="mt-3">
            <h2 className="text-xl md:text-2xl font-black text-on-surface font-mono tracking-tight">
              {stats?.completed_orders_count ?? 0} <span className="text-xs font-normal text-outline">/ {stats?.total_orders_count ?? stats?.total_orders ?? 0}</span>
            </h2>
            <Link to="/admin/orders" className="text-[11px] text-primary hover:underline font-semibold mt-1 block">
              Quản lý đơn hàng ({stats?.cancelled_orders_count ?? 0} đã hủy) →
            </Link>
          </div>
        </div>

        {/* Average Order Value (AOV) */}
        <div className="bg-surface-container rounded-2xl p-4 md:p-5 border border-outline-variant/20 flex flex-col justify-between shadow-xs hover:border-purple-400/40 transition-colors">
          <div className="flex items-center justify-between text-on-surface-variant">
            <span className="text-[11px] font-bold uppercase tracking-wider">Giá trị đơn TB (AOV)</span>
            <span className="p-2 rounded-xl bg-purple-500/10 text-purple-500 material-symbols-outlined text-xl">
              insights
            </span>
          </div>
          <div className="mt-3">
            <h2 className="text-xl md:text-2xl font-black text-purple-400 font-mono tracking-tight">
              {formatCurrencyVND(stats?.average_order_value ?? 0)}
            </h2>
            <p className="text-[11px] text-on-surface-variant mt-1">Doanh thu / đơn hoàn tất</p>
          </div>
        </div>
      </div>

      {/* Primary Analytics Section (Area/Bar Chart + Donut Status Breakdown) */}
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

      {/* Secondary Analytics Section (Top Sellers Leaderboard + Payment Gateways) */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Top 5 Best Selling Products (TC-11.08: No customer PII) */}
        <TopSellingLeaderboard items={stats?.top_selling_products} />

        {/* Payment Gateways Breakdown */}
        <PaymentMethodCard distribution={stats?.payment_method_distribution} />
      </div>
    </div>
  )
}
