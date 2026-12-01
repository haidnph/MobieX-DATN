// src/blueprints/client/ClientAccountBlueprint.jsx
// Standardized Client Account Dashboard & Order History Page Blueprint.

import { NavLink } from 'react-router-dom'
import Card, { CardBody } from '../../design-system/Card'
import Icon from '../../design-system/Icon'
import { Breadcrumb } from '../../design-system/Navigation'

const ACCOUNT_NAV_ITEMS = [
  { to: '/account/profile', label: 'Thông tin tài khoản', icon: 'person' },
  { to: '/account/addresses', label: 'Sổ địa chỉ', icon: 'location_on' },
  { to: '/orders', label: 'Đơn hàng của tôi', icon: 'package_2' },
  { to: '/returns', label: 'Đổi trả & Hoàn tiền', icon: 'assignment_return' },
  { to: '/wishlist', label: 'Sản phẩm yêu thích', icon: 'favorite' },
]

/**
 * @param {{
 *   user?: { name: string, email: string, avatar?: string, role?: string },
 *   breadcrumbItems?: Array<{ label: string, to?: string }>,
 *   title: string,
 *   subtitle?: string,
 *   headerActions?: React.ReactNode,
 *   children: React.ReactNode,
 * }} props
 */
export default function ClientAccountBlueprint({
  user,
  breadcrumbItems = [],
  title,
  subtitle,
  headerActions,
  children,
}) {
  return (
    <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6 animate-in fade-in duration-200">
      {breadcrumbItems.length > 0 && <Breadcrumb items={breadcrumbItems} />}

      <div className="grid grid-cols-1 lg:grid-cols-4 gap-8 items-start">
        {/* ── Left Sidebar Navigation ── */}
        <aside className="lg:col-span-1 space-y-4">
          {/* User profile card */}
          {user && (
            <Card className="p-4 sm:p-5 flex items-center gap-3.5">
              <div className="h-12 w-12 rounded-2xl bg-primary-container text-on-primary-container flex items-center justify-center font-bold text-base shadow-sm shrink-0">
                {user.avatar ? (
                  <img
                    src={user.avatar}
                    alt={user.name}
                    className="h-full w-full rounded-2xl object-cover"
                  />
                ) : (
                  user.name?.charAt(0).toUpperCase() || 'U'
                )}
              </div>
              <div className="min-w-0">
                <h3 className="text-sm font-bold text-on-surface truncate">
                  {user.name}
                </h3>
                <p className="text-xs text-on-surface-variant truncate">
                  {user.email}
                </p>
              </div>
            </Card>
          )}

          {/* Navigation Menu */}
          <nav className="bg-surface-container rounded-2xl border border-outline-variant/20 p-2 space-y-1">
            {ACCOUNT_NAV_ITEMS.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                className={({ isActive }) => [
                  'flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-xs font-semibold transition-all cursor-pointer',
                  isActive
                    ? 'bg-primary-container text-on-primary-container shadow-xs'
                    : 'text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high',
                ].join(' ')}
              >
                <Icon name={item.icon} size="sm" />
                <span className="truncate">{item.label}</span>
              </NavLink>
            ))}
          </nav>
        </aside>

        {/* ── Right Content Area ── */}
        <section className="lg:col-span-3 space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-outline-variant/15 pb-4">
            <div>
              <h1 className="text-xl sm:text-2xl font-extrabold text-on-surface tracking-tight">
                {title}
              </h1>
              {subtitle && (
                <p className="text-xs text-on-surface-variant mt-1">
                  {subtitle}
                </p>
              )}
            </div>

            {headerActions && (
              <div className="shrink-0">
                {headerActions}
              </div>
            )}
          </div>

          <div>{children}</div>
        </section>
      </div>
    </div>
  )
}
