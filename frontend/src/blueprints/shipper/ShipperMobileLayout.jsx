// src/blueprints/shipper/ShipperMobileLayout.jsx
// Dedicated Mobile-First Responsive Layout for MobieX Shipper Team.
// Reuses the MobieX Design System with specialized delivery telemetry.

import { useState } from 'react'
import { NavLink, Outlet, Link } from 'react-router-dom'
import Icon from '../../design-system/Icon'
import Switch from '../../design-system/Switch'
import { GlowBadge } from '../../design-system/Badge'

const SHIPPER_NAV_TABS = [
  { to: '/shipper', label: 'Tổng quan', icon: 'dashboard', end: true },
  { to: '/shipper/orders', label: 'Đơn hàng', icon: 'local_shipping', badgeKey: 'assignedCount' },
  { to: '/shipper/active', label: 'Đang giao', icon: 'navigation', badgeKey: 'activeCount' },
  { to: '/shipper/profile', label: 'Tài khoản', icon: 'person' },
]

/**
 * @param {{
 *   shipper?: { name: string, id: string|number, phone?: string, isOnline?: boolean },
 *   isOnline?: boolean,
 *   onToggleOnline?: (online: boolean) => void,
 *   assignedCount?: number,
 *   activeCount?: number,
 *   children?: React.ReactNode,
 * }} props
 */
export default function ShipperMobileLayout({
  shipper = { name: 'Nguyễn Văn Shipper', id: 'SP-108' },
  isOnline = true,
  onToggleOnline,
  assignedCount = 0,
  activeCount = 0,
  children,
}) {
  const [online, setOnline] = useState(isOnline)

  const handleToggleDuty = (val) => {
    setOnline(val)
    if (onToggleOnline) onToggleOnline(val)
  }

  const badgeCounts = {
    assignedCount,
    activeCount,
  }

  return (
    <div className="min-h-screen bg-slate-100 dark:bg-background text-on-surface flex justify-center selection:bg-primary-container selection:text-on-primary-container">
      {/* Mobile Frame Container (max-w-md on desktop for realistic app preview) */}
      <div className="w-full max-w-md min-h-screen bg-white dark:bg-surface-container-lowest flex flex-col shadow-2xl border-x border-slate-200 dark:border-outline-variant/20 relative">
        {/* ── Top Telemetry & Duty Bar ── */}
        <header className="sticky top-0 z-30 bg-surface-container/95 backdrop-blur-md border-b border-outline-variant/20 px-4 py-3 shrink-0">
          <div className="flex items-center justify-between gap-3">
            {/* Shipper info */}
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="h-9 w-9 rounded-full bg-primary-container text-on-primary-container flex items-center justify-center font-bold text-xs shrink-0 shadow-xs">
                {shipper.name?.charAt(0) || 'S'}
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className="text-xs font-bold text-on-surface truncate">
                    {shipper.name}
                  </span>
                  <span className="text-[10px] font-mono font-semibold px-1.5 py-0.2 rounded bg-surface-container-high text-primary">
                    #{shipper.id}
                  </span>
                </div>

                <div className="flex items-center gap-1.5 mt-0.5">
                  <span
                    className={[
                      'h-2 w-2 rounded-full',
                      online ? 'bg-secondary animate-pulse' : 'bg-outline',
                    ].join(' ')}
                  />
                  <span className="text-[10px] font-semibold text-on-surface-variant">
                    {online ? 'Đang trực tuyến' : 'Tạm nghỉ nhận đơn'}
                  </span>
                </div>
              </div>
            </div>

            {/* Quick Online Switch */}
            <div className="flex items-center gap-2 shrink-0">
              <Switch
                size="sm"
                checked={online}
                onChange={handleToggleDuty}
                aria-label="Chuyển trạng thái ca làm việc"
              />
            </div>
          </div>
        </header>

        {/* ── Main Scrollable Body ── */}
        <main className="flex-1 overflow-y-auto p-4 pb-24 space-y-4">
          {children || <Outlet />}
        </main>

        {/* ── Bottom App Dock Navigation ── */}
        <nav
          className="fixed bottom-0 w-full max-w-md z-40 bg-surface-container/95 backdrop-blur-md border-t border-outline-variant/20 px-2 py-1.5"
          aria-label="Thanh điều hướng Shipper"
        >
          <div className="grid grid-cols-4 gap-1">
            {SHIPPER_NAV_TABS.map((tab) => {
              const count = badgeCounts[tab.badgeKey] || 0

              return (
                <NavLink
                  key={tab.to}
                  to={tab.to}
                  end={tab.end}
                  className={({ isActive }) => [
                    'relative flex flex-col items-center justify-center py-1.5 px-1 rounded-xl text-center transition-all cursor-pointer select-none active:scale-95',
                    isActive
                      ? 'text-primary font-bold bg-primary-container/15'
                      : 'text-on-surface-variant hover:text-on-surface',
                  ].join(' ')}
                >
                  <div className="relative">
                    <Icon name={tab.icon} size="md" />
                    {count > 0 && (
                      <span className="absolute -top-1 -right-2 h-4 min-w-[16px] px-1 rounded-full bg-error text-on-error text-[9px] font-extrabold flex items-center justify-center">
                        {count > 99 ? '99+' : count}
                      </span>
                    )}
                  </div>
                  <span className="text-[10px] tracking-tight mt-0.5 truncate max-w-full">
                    {tab.label}
                  </span>
                </NavLink>
              )
            })}
          </div>
        </nav>
      </div>
    </div>
  )
}
