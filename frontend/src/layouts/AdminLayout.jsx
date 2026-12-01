// src/layouts/AdminLayout.jsx
// Standardized MobieX Admin Layout (TailAdmin React Free Architecture + Cybernetic Vanguard Tokens).
// Features: Collapsible multi-level sidebar, dynamic submenus, breadcrumbs, responsive mobile drawer,
// dark/light mode toggle, omnisearch command palette, and strict RBAC permission preservation.

import { Suspense, useEffect, useState, useMemo } from 'react'
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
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
        icon: 'receipt_long',
        permission: 'orders.view',
        children: [
          {
            key: 'orders-list',
            label: 'Danh sách đơn hàng',
            to: '/admin/orders',
            permission: 'orders.view',
          },
          {
            key: 'orders-exemplar',
            label: 'Mẫu chuẩn Blueprint',
            to: '/admin/orders-exemplar',
            permission: 'orders.view',
          },
          {
            key: 'orders-returns',
            label: 'Đổi trả & Hoàn tiền',
            to: '/admin/returns',
            permission: 'orders.view',
          },
        ],
      },
      {
        key: 'catalog',
        label: 'Sản phẩm',
        icon: 'inventory_2',
        permission: 'products.view',
        children: [
          {
            key: 'products-list',
            label: 'Danh sách sản phẩm',
            to: '/admin/products',
            permission: 'products.view',
          },
          {
            key: 'products-create',
            label: 'Thêm sản phẩm mới',
            to: '/admin/products/create',
            permission: 'products.manage',
          },
          {
            key: 'categories',
            label: 'Danh mục sản phẩm',
            to: '/admin/categories',
            permission: 'categories.view',
          },
          {
            key: 'brands',
            label: 'Thương hiệu',
            to: '/admin/brands',
            permission: 'brands.view',
          },
        ],
      },
      {
        key: 'marketing',
        label: 'Khuyến mãi & Marketing',
        icon: 'local_offer',
        permission: 'coupons.view',
        children: [
          {
            key: 'coupons-list',
            label: 'Mã giảm giá',
            to: '/admin/coupons',
            permission: 'coupons.view',
          },
          {
            key: 'coupons-create',
            label: 'Tạo mã giảm giá',
            to: '/admin/coupons/create',
            aliases: ['/admin/coupons/new'],
            permission: 'coupons.manage',
          },
          {
            key: 'flash-sales',
            label: 'Chiến dịch Flash Sale',
            to: '/admin/flash-sales',
            permission: 'flash_sales.view',
          },
        ],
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
        key: 'cms',
        label: 'Quản trị nội dung',
        icon: 'web',
        permission: 'banners.view',
        children: [
          {
            key: 'homepage',
            label: 'Cấu hình Trang chủ',
            to: '/admin/homepage',
            permission: 'banners.view',
          },
          {
            key: 'banners',
            label: 'Quản lý Banner',
            to: '/admin/banners',
            permission: 'banners.view',
          },
          {
            key: 'reviews',
            label: 'Đánh giá sản phẩm',
            to: '/admin/reviews',
            permission: 'reviews.view',
          },
        ],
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
 * Determines whether a sidebar child link is active for the current pathname,
 * preventing sibling base routes (e.g. /admin/products) from double-highlighting
 * when on a more specific sibling child route (e.g. /admin/products/create).
 */
export function isChildRouteActive(pathname, child, siblings = []) {
  if (!child?.to) return false
  if (pathname === child.to || child.aliases?.includes(pathname)) {
    return true
  }
  if (!pathname.startsWith(`${child.to}/`)) {
    return false
  }
  const hasMoreSpecificSibling = siblings.some((sibling) => {
    if (!sibling?.to || sibling.to === child.to) return false
    if (pathname === sibling.to || sibling.aliases?.includes(pathname)) return true
    return sibling.to.length > child.to.length && pathname.startsWith(`${sibling.to}/`)
  })
  return !hasMoreSpecificSibling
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
  if (pathname.startsWith('/admin/orders/')) {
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
  const [expandedMenus, setExpandedMenus] = useState(() => {
    const initial = {}
    ADMIN_NAV_CONFIG.forEach((section) => {
      section.items.forEach((item) => {
        if (item.children?.some((child) => isChildRouteActive(window.location.pathname, child, item.children))) {
          initial[item.key] = true
        }
      })
    })
    return initial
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

  // Auto-expand any submenu group whose children include the current pathname
  useEffect(() => {
    setExpandedMenus((prev) => {
      let changed = false
      const next = { ...prev }
      ADMIN_NAV_CONFIG.forEach((section) => {
        section.items.forEach((item) => {
          if (item.children) {
            const isChildActive = item.children.some((child) =>
              isChildRouteActive(location.pathname, child, item.children),
            )
            if (isChildActive && !next[item.key]) {
              next[item.key] = true
              changed = true
            }
          }
        })
      })
      return changed ? next : prev
    })
  }, [location.pathname])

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

  const handleToggleMenu = (key) => {
    setExpandedMenus((prev) => ({
      ...prev,
      [key]: !prev[key],
    }))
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
    if (item.children) {
      return item.children.some((child) => !child.permission || hasPermission(child.permission))
    }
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

      {/* ── TailAdmin Standardized Sidebar ── */}
      <aside
        aria-label="Thanh điều hướng quản trị"
        className={[
          'fixed top-0 left-0 h-full z-50 flex flex-col bg-white dark:bg-surface-container-low border-r border-slate-200 dark:border-outline-variant/20 transition-all duration-300 ease-in-out',
          mobileNavOpen ? 'translate-x-0 w-[272px] shadow-2xl' : '-translate-x-full lg:translate-x-0',
          collapsed && !mobileNavOpen ? 'lg:w-[72px]' : 'lg:w-[268px]',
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

        {/* Scrollable Navigation Items */}
        <nav className="flex-1 overflow-y-auto overflow-x-hidden px-2.5 py-3 space-y-4 scrollbar-thin">
          {ADMIN_NAV_CONFIG.map((section) => {
            const accessibleItems = section.items.filter(canAccessItem)
            if (!accessibleItems.length) return null

            return (
              <div key={section.group} className="space-y-1">
                {(!collapsed || mobileNavOpen) ? (
                  <p className="px-3 pb-0.5 text-[10px] font-extrabold uppercase tracking-[0.14em] text-slate-400 dark:text-on-surface-variant/65 select-none">
                    {section.group}
                  </p>
                ) : (
                  <div className="mx-3 my-1.5 h-px bg-slate-200/70 dark:bg-outline-variant/20" aria-hidden="true" />
                )}

                <div className="space-y-0.5">
                  {accessibleItems.map((item) => {
                    const hasChildren = Boolean(item.children && item.children.length > 0)
                    const isGroupExpanded = Boolean(expandedMenus[item.key])
                    const isCollapsedDesktop = collapsed && !mobileNavOpen

                    // Check if current page is within this item or any of its children
                    const isParentActive = hasChildren
                      ? item.children.some((child) => isChildRouteActive(location.pathname, child, item.children))
                      : location.pathname === item.to || (item.exact ? false : location.pathname.startsWith(`${item.to}/`))

                    // Multi-level parent group
                    if (hasChildren) {
                      const visibleChildren = item.children.filter(canAccessItem)
                      if (!visibleChildren.length) return null

                      return (
                        <div key={item.key} className="space-y-0.5">
                          <button
                            type="button"
                            aria-expanded={isGroupExpanded}
                            onMouseEnter={(e) => {
                              if (isCollapsedDesktop) {
                                const rect = e.currentTarget.getBoundingClientRect()
                                setHoveredNavItem({ label: item.label, top: rect.top + rect.height / 2 })
                              }
                            }}
                            onMouseLeave={() => setHoveredNavItem(null)}
                            onClick={() => {
                              if (isCollapsedDesktop) {
                                setSidebarCollapsed(false)
                                setExpandedMenus((prev) => ({ ...prev, [item.key]: true }))
                                return
                              }
                              handleToggleMenu(item.key)
                            }}
                            className={[
                              'relative w-full flex items-center gap-3 rounded-xl text-[13px] font-medium transition-all duration-150 select-none cursor-pointer',
                              isCollapsedDesktop ? 'justify-center px-0 py-2.5' : 'justify-between px-3 py-2',
                              isParentActive
                                ? 'bg-primary/10 text-primary dark:bg-primary-container/20 font-semibold'
                                : isGroupExpanded && !isCollapsedDesktop
                                  ? 'bg-slate-100/80 text-slate-900 dark:bg-surface-container-high/55 dark:text-on-surface'
                                  : 'text-slate-600 dark:text-on-surface-variant hover:bg-slate-100 dark:hover:bg-surface-container-high hover:text-slate-950 dark:hover:text-on-surface',
                            ].join(' ')}
                            aria-label={item.label}
                          >
                            {isParentActive && !isCollapsedDesktop && (
                              <span className="absolute left-0 top-1.5 bottom-1.5 w-1 rounded-r-full bg-primary" aria-hidden="true" />
                            )}
                            <div className="flex items-center gap-3 min-w-0">
                              <Icon
                                name={item.icon}
                                size="sm"
                                className={isParentActive ? 'text-primary shrink-0' : 'text-slate-500 dark:text-on-surface-variant shrink-0'}
                              />
                              {!isCollapsedDesktop && (
                                <span className="truncate">{item.label}</span>
                              )}
                            </div>

                            {!isCollapsedDesktop && (
                              <Icon
                                name="expand_more"
                                size="xs"
                                className={[
                                  'text-slate-400 dark:text-on-surface-variant transition-transform duration-200 shrink-0',
                                  isGroupExpanded ? 'rotate-180 text-primary' : '',
                                ].join(' ')}
                              />
                            )}
                          </button>

                          {/* Submenu Children Links with hierarchy tree guide */}
                          {!isCollapsedDesktop && isGroupExpanded && (
                            <div className="ml-[22px] pl-3 border-l border-slate-200 dark:border-outline-variant/25 space-y-0.5 py-0.5">
                              {visibleChildren.map((child) => {
                                const childActive = isChildRouteActive(location.pathname, child, visibleChildren)
                                return (
                                  <Link
                                    key={child.key}
                                    to={child.to}
                                    aria-current={childActive ? 'page' : undefined}
                                    className={[
                                      'relative flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-[12.5px] transition-colors select-none',
                                      childActive
                                        ? 'text-primary bg-primary/10 dark:bg-primary/15 font-semibold'
                                        : 'text-slate-500 font-medium hover:text-slate-900 dark:text-on-surface-variant hover:bg-slate-50 dark:hover:bg-surface-container-high dark:hover:text-on-surface',
                                    ].join(' ')}
                                  >
                                    <div className="flex items-center gap-2 min-w-0">
                                      <span
                                        className={[
                                          'h-1.5 w-1.5 rounded-full shrink-0 transition-transform',
                                          childActive ? 'bg-primary scale-125' : 'bg-slate-300 dark:bg-outline-variant',
                                        ].join(' ')}
                                      />
                                      <span className="truncate">{child.label}</span>
                                    </div>
                                  </Link>
                                )
                              })}
                            </div>
                          )}
                        </div>
                      )
                    }

                    // Single level navigation link
                    return (
                      <NavLink
                        key={item.key}
                        to={item.to}
                        end={item.exact}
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
                        className={({ isActive }) => [
                          'relative group flex items-center gap-3 rounded-xl text-[13px] font-medium transition-all duration-150 select-none cursor-pointer',
                          isCollapsedDesktop ? 'justify-center px-0 py-2.5' : 'justify-between px-3 py-2',
                          isActive
                            ? 'bg-primary/10 text-primary dark:bg-primary-container/20 font-semibold'
                            : 'text-slate-600 dark:text-on-surface-variant hover:bg-slate-100 dark:hover:bg-surface-container-high hover:text-slate-950 dark:hover:text-on-surface',
                        ].join(' ')}
                        aria-label={item.label}
                      >
                        {({ isActive }) => (
                          <>
                            {isActive && !isCollapsedDesktop && (
                              <span className="absolute left-0 top-1.5 bottom-1.5 w-1 rounded-r-full bg-primary" aria-hidden="true" />
                            )}
                            <div className="flex items-center gap-3 min-w-0">
                              <span className="relative inline-flex shrink-0">
                                <Icon
                                  name={item.icon}
                                  size="sm"
                                  className={isActive ? 'text-primary' : 'text-slate-500 dark:text-on-surface-variant'}
                                />
                                {isCollapsedDesktop && item.badge === 'trash' && trashCount > 0 && (
                                  <span
                                    className="absolute -top-0.5 -right-0.5 h-2 w-2 rounded-full bg-error ring-2 ring-white dark:ring-surface-container-low"
                                    aria-hidden="true"
                                  />
                                )}
                              </span>
                              {!isCollapsedDesktop && (
                                <span className="truncate">{item.label}</span>
                              )}
                            </div>

                            {!isCollapsedDesktop && item.badge === 'trash' && trashCount > 0 && (
                              <Badge variant="error" size="xs">
                                {trashCount}
                              </Badge>
                            )}
                          </>
                        )}
                      </NavLink>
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
          collapsed ? 'lg:ml-[72px]' : 'lg:ml-[268px]',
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
