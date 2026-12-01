// src/__tests__/adminLayoutNavigation.test.js
// Verification of MobieX Admin Flat Grouped Navigation, route-to-active mapping, and RBAC guards.

import { describe, it, expect } from 'vitest'
import { ADMIN_NAV_CONFIG, isFlatNavItemActive } from '../layouts/AdminLayout'

describe('AdminLayout Flat Grouped Navigation Suite', () => {
  it('defines the canonical 3 flat navigation groups', () => {
    const groups = ADMIN_NAV_CONFIG.map((g) => g.group)
    expect(groups).toEqual([
      'TỔNG QUAN',
      'VẬN HÀNH & KINH DOANH',
      'HỆ THỐNG & NỘI DUNG',
    ])
  })

  it('renders all navigation items flat at a single level without nested accordions', () => {
    ADMIN_NAV_CONFIG.forEach((section) => {
      section.items.forEach((item) => {
        expect(item.children).toBeUndefined()
        expect(item.to).toBeDefined()
        expect(item.icon).toBeDefined()
        expect(item.permission).toBeDefined()
        expect(item.permission.length).toBeGreaterThan(0)
      })
    })
  })

  it('includes all required management destinations across the 3 groups', () => {
    const overview = ADMIN_NAV_CONFIG.find((g) => g.group === 'TỔNG QUAN')
    const business = ADMIN_NAV_CONFIG.find((g) => g.group === 'VẬN HÀNH & KINH DOANH')
    const system = ADMIN_NAV_CONFIG.find((g) => g.group === 'HỆ THỐNG & NỘI DUNG')

    expect(overview.items.map((i) => i.to)).toEqual(['/admin'])
    expect(overview.items[0].exact).toBe(true)

    expect(business.items.map((i) => i.to)).toEqual([
      '/admin/orders',
      '/admin/returns',
      '/admin/products',
      '/admin/categories',
      '/admin/brands',
      '/admin/coupons',
      '/admin/flash-sales',
    ])

    expect(system.items.map((i) => i.to)).toEqual([
      '/admin/users',
      '/admin/homepage',
      '/admin/banners',
      '/admin/reviews',
      '/admin/trash',
    ])
    expect(system.items.find((i) => i.key === 'trash')?.badge).toBe('trash')
  })

  it('highlights exactly one flat sidebar item for every Admin URL including create/edit/detail sub-routes', () => {
    const allItems = ADMIN_NAV_CONFIG.flatMap((section) => section.items)

    const cases = [
      ['/admin', '/admin'],
      ['/admin/orders', '/admin/orders'],
      ['/admin/orders/42', '/admin/orders'],
      ['/admin/orders-exemplar', '/admin/orders'],
      ['/admin/returns', '/admin/returns'],
      ['/admin/products', '/admin/products'],
      ['/admin/products/create', '/admin/products'],
      ['/admin/products/186/edit', '/admin/products'],
      ['/admin/categories', '/admin/categories'],
      ['/admin/brands', '/admin/brands'],
      ['/admin/coupons', '/admin/coupons'],
      ['/admin/coupons/create', '/admin/coupons'],
      ['/admin/coupons/new', '/admin/coupons'],
      ['/admin/coupons/9/edit', '/admin/coupons'],
      ['/admin/flash-sales', '/admin/flash-sales'],
      ['/admin/users', '/admin/users'],
      ['/admin/homepage', '/admin/homepage'],
      ['/admin/banners', '/admin/banners'],
      ['/admin/banners/create', '/admin/banners'],
      ['/admin/banners/3/edit', '/admin/banners'],
      ['/admin/reviews', '/admin/reviews'],
      ['/admin/trash', '/admin/trash'],
    ]

    cases.forEach(([pathname, expectedTo]) => {
      const matched = allItems.filter((item) => isFlatNavItemActive(pathname, item))
      expect(matched.map((m) => m.to)).toEqual([expectedTo])
    })
  })
})
