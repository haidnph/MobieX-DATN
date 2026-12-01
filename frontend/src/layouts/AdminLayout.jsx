// src/layouts/AdminLayout.jsx
// Standardized MobieX Admin Layout with Flat Grouped Navigation & Cybernetic Vanguard Tokens.
// Features: Flat 3-group sidebar, collapsible icon rail with tooltips, breadcrumbs, responsive mobile drawer,
// dark/light mode toggle, omnisearch command palette, route-isolated ErrorBoundary & Suspense, and strict RBAC.

import { Suspense, useEffect, useState, useMemo } from 'react'
import { Link, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../contexts/AuthContext'
import { useTheme } from '../contexts/ThemeContext'
import axiosClient from '../api/axiosClient'
import EP from '../api/endpoints'
import AdminOmnisearchModal from '../components/admin/AdminOmnisearchModal'
import ErrorBoundary from '../components/feedback/ErrorBoundary'
import { Icon, Breadcrumb, Badge, Spinner } from '../design-system'

export const ADMIN_NAV_CONFIG = [
  {
    group: 'TỔNG QUAN',
    items: [
      {
        key: 'dashboard',
        label: 'Bảng điều khiển',
        to: '/admin',
        icon: 'dashboard',
        exact: true,
        permission: 'dashboard.view',
      },
    ],
  },
  {
    group: 'VẬN HÀNH & KINH DOANH',
    items: [
      {
        key: 'orders',
        label: 'Quản lý đơn hàng',
        to: '/admin/orders',
        matchPrefixes: ['/admin/orders', '/admin/orders-exemplar'],
        icon: 'receipt_long',
        permission: 'orders.view',
      },
      {
        key: 'returns',
        label: 'Đổi trả & Hoàn tiền',
        to: '/admin/returns',
        icon: 'assignment_return',
        permission: 'orders.view',
      },
      {
        key: 'products',
        label: 'Sản phẩm',
        to: '/admin/products',
        icon: 'inventory_2',
        permission: 'products.view',
      },
      {
        key: 'categories',
        label: 'Danh mục sản phẩm',
        to: '/admin/categories',
        icon: 'category',
        permission: 'categories.view',
      },
      {
        key: 'brands',
        label: 'Thương hiệu',
        to: '/admin/brands',
        icon: 'verified',
        permission: 'brands.view',
      },
      {
        key: 'coupons',
        label: 'Mã giảm giá',
        to: '/admin/coupons',
        icon: 'confirmation_number',
        permission: 'coupons.view',
      },
      {
        key: 'flash-sales',
        label: 'Chiến dịch Flash Sale',
        to: '/admin/flash-sales',
        icon: 'bolt',
        permission: 'flash_sales.view',
      },
    ],
  },
  {
    group: 'HỆ THỐNG & NỘI DUNG',
    items: [
      {
        key: 'users',
        label: 'Người dùng & Phân quyền',
        to: '/admin/users',
        icon: 'manage_accounts',
        permission: 'users.view',
      },
      {
        key: 'homepage',
        label: 'Cấu hình Trang chủ',
        to: '/admin/homepage',
        icon: 'web',
        permission: 'banners.view',
      },
      {
        key: 'banners',
        label: 'Quản lý Banner',
        to: '/admin/banners',
        icon: 'view_carousel',
        permission: 'banners.view',
      },
      {
        key: 'reviews',
        label: 'Đánh giá sản phẩm',
        to: '/admin/reviews',
        icon: 'reviews',
        permission: 'reviews.view',
      },
      {
        key: 'trash',
        label: 'Thùng rác hệ thống',
        to: '/admin/trash',
        icon: 'delete_outline',
        permission: 'products.view',
        badge: 'trash',
      },
    ],
  },
]

/**
 * Determines whether a flat sidebar nav item is active for the current URL,
 * including nested detail/create/edit sub-routes (e.g. /admin/products/:id/edit).
 */
export function isFlatNavItemActive(pathname, item) {
  if (!item?.to) return false
  if (item.exact) {
    return pathname === item.to || pathname === `${item.to}/`
  }
  const prefixes = item.matchPrefixes?.length ? item.matchPrefixes : [item.to]
  return prefixes.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`))
}

function AdminContentLoader() {
  return (
    <div className="flex flex-col items-center justify-center min-h-[55vh] gap-3">
      <Spinner size="lg" />
      <p className="text-xs font-medium text-on-surface-variant">Đang tải nội dung trang...</p>
    </div>
  )
}

function getBreadcrumbsForPath(pathname) {
  const crumbs = [{ label: 'Admin', to: '/admin', icon: 'dashboard' }]
  if (pathname === '/admin' || pathname === '/admin/') return crumbs

  const pathMap = {
    '/admin/orders': 'Đơn hàng',
    '/admin/orders-exemplar': 'Đơn hàng (Blueprint)',
    '/admin/returns': 'Đổi trả & Hoàn tiền',
    '/admin/products': 'Sản phẩm',
    '/admin/products/create': 'Thêm sản phẩm',
    '/admin/categories': 'Danh mục',
    '/admin/brands': 'Thương hiệu',
    '/admin/users': 'Người dùng & Phân quyền',
    '/admin/coupons': 'Mã giảm giá',
    '/admin/coupons/create': 'Tạo mã giảm giá',
    '/admin/coupons/new': 'Tạo mã giảm giá',
    '/admin/flash-sales': 'Flash Sale',
    '/admin/homepage': 'Trang chủ CMS',
    '/admin/banners': 'Banner',
    '/admin/banners/create': 'Thêm Banner',
    '/admin/reviews': 'Đánh giá',
    '/admin/trash': 'Thùng rác',
  }

  if (pathMap[pathname]) {
    crumbs.push({ label: pathMap[pathname] })
    return crumbs
  }

  // Dynamic parameterized sub-routes
  if (pathname === '/admin/orders/operations') {
    crumbs.push({ label: 'Đơn hàng', to: '/admin/orders' })
    crumbs.push({ label: 'Vận hành & Tự động hóa' })
  } else if (pathname.startsWith('/admin/orders/')) {
    crumbs.push({ label: 'Đơn hàng', to: '/admin/orders' })
    crumbs.push({ label: `Chi tiết đơn #${pathname.split('/')[3]}` })
  } else if (pathname.startsWith('/admin/products/') && pathname.endsWith('/edit')) {
    crumbs.push({ label: 'Sản phẩm', to: '/admin/products' })
    crumbs.push({ label: 'Chỉnh sửa sản phẩm' })
  } else if (pathname.startsWith('/admin/coupons/') && pathname.endsWith('/edit')) {
    crumbs.push({ label: 'Mã giảm giá', to: '/admin/coupons' })
    crumbs.push({ label: 'Chỉnh sửa mã' })
  } else if (pathname.startsWith('/admin/banners/') && pathname.endsWith('/edit')) {
    crumbs.push({ label: 'Banner', to: '/admin/banners' })
    crumbs.push({ label: 'Chỉnh sửa banner' })
  } else {
    const segments = pathname.replace('/admin/', '').split('/')
    segments.forEach((seg) => {
      crumbs.push({ label: seg })
    })
  }

  return crumbs
}

export default function AdminLayout() {
  const { user, logout, hasPermission, isAdmin, loading } = useAuth()
  const { theme, toggleTheme, isDark } = useTheme()
  const navigate = useNavigate()
  const location = useLocation()

  const [mobileNavOpen, setMobileNavOpen] = useState(false)
  const [collapsed, setCollapsed] = useState(() => {
    return localStorage.getItem('mobiex_admin_sidebar_collapsed') === 'true'
  })
  const [trashCount, setTrashCount] = useState(0)
  const [omnisearchOpen, setOmnisearchOpen] = useState(false)
  const [userDropdownOpen, setUserDropdownOpen] = useState(false)
  const [hoveredNavItem, setHoveredNavItem] = useState(null)

  // Auto-close mobile drawer & tooltips on route navigation
  useEffect(() => {
    setMobileNavOpen(false)
    setUserDropdownOpen(false)
    setHoveredNavItem(null)
  }, [location.pathname])

  // Lock body scroll & handle Escape when mobile navigation drawer is open
  useEffect(() => {
    if (!mobileNavOpen) return undefined
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const onEsc = (e) => {
      if (e.key === 'Escape') setMobileNavOpen(false)
    }
    window.addEventListener('keydown', onEsc)
    return () => {
      document.body.style.overflow = prevOverflow
      window.removeEventListener('keydown', onEsc)
    }
  }, [mobileNavOpen])

  // Global Ctrl+K / Cmd+K listener
  useEffect(() => {
    const handleKeyDown = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setOmnisearchOpen((prev) => !prev)
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [])

  // Fetch trash summary badge count
  useEffect(() => {
    let mounted = true
    axiosClient.get(EP.ADMIN_TRASH_SUMMARY)
      .then(({ data }) => {
        if (mounted && data?.data?.total) {
          setTrashCount(data.data.total)
        }
      })
      .catch(() => {})

    return () => { mounted = false }
  }, [])

  const setSidebarCollapsed = (next) => {
    setCollapsed(next)
    localStorage.setItem('mobiex_admin_sidebar_collapsed', String(next))
    setHoveredNavItem(null)
  }

  const handleToggleCollapse = () => {
    setSidebarCollapsed(!collapsed)
  }

  const handleLogout = async () => {
    await logout()
    navigate('/admin/login', { replace: true })
  }

  // Permission access checker
  // Note: During initial loading hydration, we keep items visible so the sidebar NEVER disappears on F5
  const canAccessItem = (item) => {
    if (loading) return true
    if (isAdmin()) return true
    return !item.permission || hasPermission(item.permission)
  }

  const breadcrumbs = useMemo(() => getBreadcrumbsForPath(location.pathname), [location.pathname])

  return (
    <div className="min-h-screen flex bg-slate-50 text-slate-900 dark:bg-background dark:text-on-background font-sans">
      {/* Mobile Backdrop Overlay */}
      {mobileNavOpen && (
        <div
          className="fixed inset-0 bg-black/60 backdrop-blur-xs z-40 lg:hidden transition-opacity"
          onClick={() => setMobileNavOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* ── Flat Grouped Navigation Sidebar ── */}
      <aside
        aria-label="Thanh điều hướng quản trị"
        className={[
          'fixed top-0 left-0 h-full z-50 flex flex-col bg-white dark:bg-surface-container-low border-r border-slate-200 dark:border-outline-variant/20 transition-all duration-300 ease-in-out',
          mobileNavOpen ? 'translate-x-0 w-[264px] shadow-2xl' : '-translate-x-full lg:translate-x-0',
          collapsed && !mobileNavOpen ? 'lg:w-[72px]' : 'lg:w-[260px]',
        ].join(' ')}
      >
        {/* Brand Logo & Title */}
        <div
          className={[
            'h-[68px] flex items-center border-b border-slate-100 dark:border-outline-variant/20 shrink-0 transition-all',
            collapsed && !mobileNavOpen ? 'justify-center px-2' : 'justify-between px-4 sm:px-5',
          ].join(' ')}
        >
          <Link to="/admin" className="flex items-center gap-3 overflow-hidden group">
            <div className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-gradient-to-tr from-primary to-primary-container text-xs font-extrabold text-on-primary shadow-sm group-hover:scale-105 transition-transform">
              MX
            </div>
            {(!collapsed || mobileNavOpen) && (
              <div className="min-w-0 flex flex-col transition-opacity duration-200">
                <span className="text-[15px] font-extrabold tracking-tight text-slate-900 dark:text-on-surface leading-tight">
                  MobieX<span className="text-primary text-[11px] ml-1 font-semibold">ADMIN</span>
                </span>
                <span className="text-[10px] font-bold tracking-wider text-slate-500 dark:text-on-surface-variant uppercase truncate">
                  Quản trị hệ thống
                </span>
              </div>
            )}
          </Link>

          {/* Close button for mobile drawer */}
          <button
            type="button"
            onClick={() => setMobileNavOpen(false)}
            className="lg:hidden p-1.5 rounded-xl text-slate-500 hover:text-slate-900 hover:bg-slate-100 dark:text-on-surface-variant dark:hover:text-on-surface dark:hover:bg-surface-container-high transition-colors cursor-pointer"
            aria-label="Đóng thanh điều hướng"
          >
            <Icon name="close" size="sm" />
          </button>
        </div>

        {/* Independently Scrollable Flat Grouped Navigation */}
        <nav className="flex-1 overflow-y-auto overflow-x-hidden px-3 py-3.5 space-y-4 scrollbar-thin">
          {ADMIN_NAV_CONFIG.map((section) => {
            const accessibleItems = section.items.filter(canAccessItem)
            if (!accessibleItems.length) return null
            const isCollapsedDesktop = collapsed && !mobileNavOpen

            return (
              <div key={section.group} className="space-y-1">
                {!isCollapsedDesktop ? (
                  <p className="px-3 pb-1 text-[10.5px] font-extrabold uppercase tracking-[0.12em] text-slate-400 dark:text-on-surface-variant/65 select-none">
                    {section.group}
                  </p>
                ) : (
                  <div className="mx-3 my-1.5 h-px bg-slate-200/80 dark:bg-outline-variant/20" aria-hidden="true" />
                )}

                <div className="space-y-0.5">
                  {accessibleItems.map((item) => {
                    const isActive = isFlatNavItemActive(location.pathname, item)

                    return (
                      <Link
                        key={item.key}
                        to={item.to}
                        aria-current={isActive ? 'page' : undefined}
                        aria-label={item.label}
                        onMouseEnter={(e) => {
                          if (isCollapsedDesktop) {
                            const rect = e.currentTarget.getBoundingClientRect()
                            setHoveredNavItem({
                              label: item.label,
                              top: rect.top + rect.height / 2,
                              badge: item.badge === 'trash' ? trashCount : 0,
                            })
                          }
                        }}
                        onMouseLeave={() => setHoveredNavItem(null)}
                        className={[
                          'relative group flex items-center rounded-xl text-[13px] transition-all duration-150 select-none cursor-pointer',
                          isCollapsedDesktop ? 'justify-center px-0 py-2.5' : 'justify-between gap-3 px-3 py-2',
                          isActive
                            ? 'bg-blue-50 text-blue-700 dark:bg-primary/15 dark:text-primary font-semibold'
                            : 'text-slate-600 dark:text-on-surface-variant font-medium hover:bg-slate-100/80 hover:text-slate-900 dark:hover:bg-surface-container-high/70 dark:hover:text-on-surface',
                        ].join(' ')}
                      >
                        {isActive && !isCollapsedDesktop && (
                          <span
                            className="absolute left-0 top-1.5 bottom-1.5 w-1 rounded-r-full bg-blue-600 dark:bg-primary"
                            aria-hidden="true"
                          />
                        )}

                        <div className="flex items-center gap-3 min-w-0">
                          <span className="relative inline-flex shrink-0">
                            <Icon
                              name={item.icon}
                              size="sm"
                              className={
                                isActive
                                  ? 'text-blue-600 dark:text-primary'
                                  : 'text-slate-400 dark:text-on-surface-variant/80 group-hover:text-slate-700 dark:group-hover:text-on-surface'
                              }
                            />
                            {isCollapsedDesktop && item.badge === 'trash' && trashCount > 0 && (
                              <span
                                className="absolute -top-0.5 -right-0.5 h-2 w-2 rounded-full bg-error ring-2 ring-white dark:ring-surface-container-low"
                                aria-hidden="true"
                              />
                            )}
                          </span>
                          {!isCollapsedDesktop && (
                            <span className="truncate leading-snug">{item.label}</span>
                          )}
                        </div>

                        {!isCollapsedDesktop && item.badge === 'trash' && trashCount > 0 && (
                          <Badge variant="error" size="xs">
                            {trashCount}
                          </Badge>
                        )}
                      </Link>
                    )
                  })}
                </div>
              </div>
            )
          })}
        </nav>

        {/* Desktop Collapse / Expand Control at bottom */}
        <div className="hidden lg:block border-t border-slate-100 dark:border-outline-variant/20 p-2.5 shrink-0">
          <button
            type="button"
            onClick={handleToggleCollapse}
            onMouseEnter={(e) => {
              if (collapsed && !mobileNavOpen) {
                const rect = e.currentTarget.getBoundingClientRect()
                setHoveredNavItem({ label: 'Mở rộng sidebar', top: rect.top + rect.height / 2 })
              }
            }}
            onMouseLeave={() => setHoveredNavItem(null)}
            className="w-full flex items-center justify-center gap-2 rounded-xl px-3 py-2 text-slate-500 hover:text-slate-900 dark:text-on-surface-variant dark:hover:text-on-surface hover:bg-slate-100 dark:hover:bg-surface-container-high transition-colors cursor-pointer text-xs font-semibold"
            aria-label={collapsed ? 'Mở rộng sidebar' : 'Thu gọn sidebar'}
          >
            <Icon name={collapsed ? 'chevron_right' : 'chevron_left'} size="sm" />
            {!collapsed && <span>Thu gọn Sidebar</span>}
          </button>
        </div>
      </aside>

      {/* Unclipped Floating Tooltip for Collapsed Desktop Sidebar */}
      {collapsed && !mobileNavOpen && hoveredNavItem && (
        <div
          role="tooltip"
          style={{ top: `${hoveredNavItem.top}px` }}
          className="hidden lg:flex items-center gap-2 fixed left-[80px] -translate-y-1/2 z-[60] pointer-events-none px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-surface-container-highest text-white dark:text-on-surface text-xs font-semibold shadow-lg border border-white/10 dark:border-outline-variant/30 whitespace-nowrap"
        >
          <span>{hoveredNavItem.label}</span>
          {hoveredNavItem.badge > 0 && (
            <Badge variant="error" size="xs">{hoveredNavItem.badge}</Badge>
          )}
        </div>
      )}

      {/* ── Main Content Area ── */}
      <div
        className={[
          'ml-0 flex min-w-0 flex-1 flex-col transition-all duration-300 ease-in-out',
          collapsed ? 'lg:ml-[72px]' : 'lg:ml-[260px]',
        ].join(' ')}
      >
        {/* ── Standardized Header Bar ── */}
        <header className="sticky top-0 z-30 flex h-[68px] items-center justify-between gap-3 border-b border-slate-200 bg-white/90 px-3 backdrop-blur-md dark:border-outline-variant/20 dark:bg-surface-container-low/90 sm:px-6">
          <div className="flex items-center gap-2 sm:gap-4 min-w-0">
            {/* Hamburger / Toggle Control */}
            <button
              type="button"
              onClick={() => {
                if (window.innerWidth < 1024) {
                  setMobileNavOpen(true)
                } else {
                  handleToggleCollapse()
                }
              }}
              className="p-2 rounded-xl text-slate-600 dark:text-on-surface-variant hover:bg-slate-100 dark:hover:bg-surface-container-high active:scale-95 transition-all cursor-pointer flex items-center justify-center -ml-1 shrink-0"
              aria-label="Điều khiển sidebar"
            >
              <Icon name="menu" size="md" />
            </button>

            {/* Breadcrumb Navigation */}
            <div className="hidden md:block min-w-0">
              <Breadcrumb items={breadcrumbs} />
            </div>
          </div>

          {/* Omnisearch Command Palette Trigger */}
          <button
            type="button"
            onClick={() => setOmnisearchOpen(true)}
            className="flex max-w-[180px] sm:max-w-xs md:max-w-md flex-1 items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-100/80 px-3 py-2 text-xs text-slate-500 transition-colors hover:border-primary hover:bg-slate-100 dark:border-outline-variant/30 dark:bg-surface-container-high/60 dark:text-on-surface-variant dark:hover:bg-surface-container-high cursor-pointer"
          >
            <div className="flex items-center gap-2 truncate">
              <Icon name="search" size="xs" className="text-primary shrink-0" />
              <span className="truncate">Tìm kiếm lệnh & trang...</span>
            </div>
            <kbd className="hidden sm:inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-white dark:bg-surface-container-highest text-[10px] font-mono border border-slate-200 dark:border-outline-variant/40 text-slate-600 dark:text-on-surface-variant shadow-2xs shrink-0">
              Ctrl K
            </kbd>
          </button>

          {/* Right Header Controls */}
          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            {/* Storefront Link */}
            <Link
              to="/"
              target="_blank"
              rel="noreferrer"
              className="hidden sm:flex items-center gap-1.5 rounded-xl px-2.5 py-2 text-xs font-semibold text-slate-600 hover:text-slate-900 hover:bg-slate-100 dark:text-on-surface-variant dark:hover:text-on-surface dark:hover:bg-surface-container-high transition-colors"
              title="Mở trang chủ cửa hàng trong tab mới"
            >
              <Icon name="open_in_new" size="xs" />
              <span className="hidden md:inline">Cửa hàng</span>
            </Link>

            {/* Dark/Light Mode Toggle */}
            <button
              type="button"
              onClick={toggleTheme}
              className="p-2 rounded-xl text-slate-600 hover:text-slate-900 hover:bg-slate-100 dark:text-on-surface-variant dark:hover:text-on-surface dark:hover:bg-surface-container-high transition-colors cursor-pointer"
              title={isDark ? 'Chuyển sang chế độ sáng' : 'Chuyển sang chế độ tối'}
              aria-label="Chuyển đổi giao diện Sáng / Tối"
            >
              <Icon name={isDark ? 'light_mode' : 'dark_mode'} size="sm" />
            </button>

            {/* User Profile & Actions Dropdown */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setUserDropdownOpen((v) => !v)}
                className="flex items-center gap-2 p-1.5 rounded-xl hover:bg-slate-100 dark:hover:bg-surface-container-high transition-colors cursor-pointer"
              >
                <div className="w-8 h-8 rounded-xl bg-primary/20 text-primary font-bold text-xs flex items-center justify-center shrink-0 border border-primary/30">
                  {user?.name ? user.name.charAt(0).toUpperCase() : 'A'}
                </div>
                <div className="hidden lg:block text-left leading-tight max-w-[120px]">
                  <span className="block text-xs font-bold text-slate-900 dark:text-on-surface truncate">
                    {user?.name || 'Quản trị viên'}
                  </span>
                  <span className="text-[10px] font-semibold text-primary uppercase truncate">
                    {user?.roles?.[0] || 'Admin'}
                  </span>
                </div>
                <Icon name="arrow_drop_down" size="xs" className="text-slate-400 hidden lg:block" />
              </button>

              {userDropdownOpen && (
                <div className="absolute right-0 mt-2 w-56 rounded-2xl bg-white dark:bg-surface-container-high border border-slate-200 dark:border-outline-variant/30 shadow-xl py-2 z-50 animate-in fade-in zoom-in-95 duration-150">
                  <div className="px-4 py-2 border-b border-slate-100 dark:border-outline-variant/20">
                    <p className="text-xs font-bold text-slate-900 dark:text-on-surface truncate">
                      {user?.name}
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-on-surface-variant truncate">
                      {user?.email}
                    </p>
                    <div className="mt-1">
                      <Badge variant="primary" size="xs">
                        {user?.roles?.[0] || 'Quản trị viên'}
                      </Badge>
                    </div>
                  </div>

                  <div className="p-1.5 space-y-0.5">
                    <Link
                      to="/"
                      target="_blank"
                      className="flex items-center gap-2 px-3 py-2 rounded-xl text-xs text-slate-700 dark:text-on-surface-variant hover:bg-slate-50 dark:hover:bg-surface-container-highest transition-colors"
                      onClick={() => setUserDropdownOpen(false)}
                    >
                      <Icon name="storefront" size="xs" />
                      <span>Xem cửa hàng MobieX</span>
                    </Link>

                    <button
                      type="button"
                      onClick={handleLogout}
                      className="w-full flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-semibold text-error hover:bg-error-container/20 transition-colors cursor-pointer"
                    >
                      <Icon name="logout" size="xs" />
                      <span>Đăng xuất</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </header>

        {/* ── Main Content Viewport ── */}
        <main className="flex-1 overflow-auto p-4 sm:p-6 lg:p-8">
          <div className="mx-auto w-full max-w-[1440px]">
            <ErrorBoundary resetKey={location.pathname}>
              <Suspense fallback={<AdminContentLoader />}>
                <Outlet />
              </Suspense>
            </ErrorBoundary>
          </div>
        </main>
      </div>

      {/* Omnisearch Command Palette Modal */}
      <AdminOmnisearchModal
        open={omnisearchOpen}
        onClose={() => setOmnisearchOpen(false)}
      />
    </div>
  )
}
