// src/__tests__/adminLayoutNavigation.test.js
// Verification of TailAdmin Standardized AdminLayout navigation, submenus, breadcrumbs, and RBAC mapping.

import { describe, it, expect } from 'vitest'
import { ADMIN_NAV_CONFIG, isChildRouteActive } from '../layouts/AdminLayout'

describe('AdminLayout Navigation & Structure Suite', () => {
  it('defines the canonical 3 navigation groups', () => {
    const groups = ADMIN_NAV_CONFIG.map((g) => g.group)
    expect(groups).toEqual([
      'TỔNG QUAN',
      'VẬN HÀNH & KINH DOANH',
      'HỆ THỐNG & NỘI DUNG',
    ])
  })

  it('includes dashboard as the primary entry point', () => {
    const overviewGroup = ADMIN_NAV_CONFIG.find((g) => g.group === 'TỔNG QUAN')
    expect(overviewGroup).toBeDefined()
    expect(overviewGroup.items[0].to).toBe('/admin')
    expect(overviewGroup.items[0].exact).toBe(true)
    expect(overviewGroup.items[0].icon).toBe('dashboard')
  })

  it('provides multi-level dropdowns for Orders, Catalog, Marketing, and CMS', () => {
    const businessGroup = ADMIN_NAV_CONFIG.find((g) => g.group === 'VẬN HÀNH & KINH DOANH')
    const ordersItem = businessGroup.items.find((i) => i.key === 'orders')
    const catalogItem = businessGroup.items.find((i) => i.key === 'catalog')
    const marketingItem = businessGroup.items.find((i) => i.key === 'marketing')

    expect(ordersItem.children).toHaveLength(3)
    expect(ordersItem.children.map((c) => c.to)).toContain('/admin/orders')
    expect(ordersItem.children.map((c) => c.to)).toContain('/admin/returns')

    expect(catalogItem.children).toHaveLength(4)
    expect(catalogItem.children.map((c) => c.to)).toContain('/admin/products')
    expect(catalogItem.children.map((c) => c.to)).toContain('/admin/categories')
    expect(catalogItem.children.map((c) => c.to)).toContain('/admin/brands')

    expect(marketingItem.children).toHaveLength(3)
    expect(marketingItem.children.map((c) => c.to)).toContain('/admin/coupons')
    expect(marketingItem.children.map((c) => c.to)).toContain('/admin/flash-sales')
  })

  it('includes users, cms, and trash in system group', () => {
    const systemGroup = ADMIN_NAV_CONFIG.find((g) => g.group === 'HỆ THỐNG & NỘI DUNG')
    const userItem = systemGroup.items.find((i) => i.key === 'users')
    const cmsItem = systemGroup.items.find((i) => i.key === 'cms')
    const trashItem = systemGroup.items.find((i) => i.key === 'trash')

    expect(userItem.to).toBe('/admin/users')
    expect(trashItem.to).toBe('/admin/trash')
    expect(trashItem.badge).toBe('trash')
    expect(cmsItem.children.map((c) => c.to)).toContain('/admin/homepage')
    expect(cmsItem.children.map((c) => c.to)).toContain('/admin/banners')
    expect(cmsItem.children.map((c) => c.to)).toContain('/admin/reviews')
  })

  it('every navigation leaf has a valid permission guard or explicit permission defined', () => {
    ADMIN_NAV_CONFIG.forEach((section) => {
      section.items.forEach((item) => {
        if (item.children) {
          item.children.forEach((child) => {
            expect(child.permission).toBeDefined()
            expect(child.permission.length).toBeGreaterThan(0)
          })
        } else {
          expect(item.permission).toBeDefined()
          expect(item.permission.length).toBeGreaterThan(0)
        }
      })
    })
  })

  it('highlights only the exact matching child route when sibling routes share a prefix', () => {
    const businessGroup = ADMIN_NAV_CONFIG.find((g) => g.group === 'VẬN HÀNH & KINH DOANH')
    const catalogChildren = businessGroup.items.find((i) => i.key === 'catalog').children
    const productsList = catalogChildren.find((c) => c.key === 'products-list')
    const productsCreate = catalogChildren.find((c) => c.key === 'products-create')

    expect(isChildRouteActive('/admin/products', productsList, catalogChildren)).toBe(true)
    expect(isChildRouteActive('/admin/products', productsCreate, catalogChildren)).toBe(false)

    // On /admin/products/create, ONLY products-create should be active
    expect(isChildRouteActive('/admin/products/create', productsList, catalogChildren)).toBe(false)
    expect(isChildRouteActive('/admin/products/create', productsCreate, catalogChildren)).toBe(true)

    // On parameterized edit sub-route, products-list stays active
    expect(isChildRouteActive('/admin/products/186/edit', productsList, catalogChildren)).toBe(true)
    expect(isChildRouteActive('/admin/products/186/edit', productsCreate, catalogChildren)).toBe(false)

    const marketingChildren = businessGroup.items.find((i) => i.key === 'marketing').children
    const couponsList = marketingChildren.find((c) => c.key === 'coupons-list')
    const couponsCreate = marketingChildren.find((c) => c.key === 'coupons-create')
    expect(isChildRouteActive('/admin/coupons/create', couponsList, marketingChildren)).toBe(false)
    expect(isChildRouteActive('/admin/coupons/create', couponsCreate, marketingChildren)).toBe(true)
    expect(isChildRouteActive('/admin/coupons/new', couponsCreate, marketingChildren)).toBe(true)
  })
})
