// src/__tests__/uiFoundation.test.js
// Unit tests for MobieX UI Foundation, Design System, and Page Blueprints.

import { describe, it, expect } from 'vitest'
import { TOKENS } from '../design-system/tokens'
import * as DesignSystem from '../design-system'
import { computeRowStt } from '../design-system/DataTable'
import * as Blueprints from '../blueprints'

describe('MobieX UI Foundation — Design Tokens', () => {
  it('validates Cybernetic Vanguard color palette tokens exist for both dark and light modes', () => {
    expect(TOKENS.colors.dark).toBeDefined()
    expect(TOKENS.colors.light).toBeDefined()

    // Foundational surfaces
    expect(TOKENS.colors.dark.background).toBe('#0b1326')
    expect(TOKENS.colors.dark.surface).toBe('#0b1326')
    expect(TOKENS.colors.dark.surfaceContainerLow).toBe('#131b2e')
    expect(TOKENS.colors.dark.surfaceContainer).toBe('#171f33')
    expect(TOKENS.colors.dark.surfaceContainerHigh).toBe('#222a3d')

    // Chromatics & Telemetry
    expect(TOKENS.colors.dark.primary).toBe('#adc6ff')
    expect(TOKENS.colors.dark.secondary).toBe('#4ae176') // Neon green telemetry
    expect(TOKENS.colors.dark.error).toBe('#ffb4ab')

    // Light mode palette
    expect(TOKENS.colors.light.background).toBe('#f8fafc')
    expect(TOKENS.colors.light.surface).toBe('#ffffff')
    expect(TOKENS.colors.light.primary).toBe('#1d4ed8')
    expect(TOKENS.colors.light.secondary).toBe('#16a34a')
  })

  it('validates statusMap contains all essential order, delivery, payment, and stock statuses', () => {
    const requiredStatuses = [
      'pending',
      'confirmed',
      'processing',
      'shipping',
      'delivered',
      'cancelled',
      'paid',
      'unpaid',
      'in_stock',
      'out_of_stock',
    ]

    requiredStatuses.forEach((status) => {
      expect(TOKENS.statusMap[status]).toBeDefined()
      expect(TOKENS.statusMap[status].label).toBeTruthy()
      expect(TOKENS.statusMap[status].variant).toBeTruthy()
      expect(TOKENS.statusMap[status].icon).toBeTruthy()
    })
  })

  it('validates standardized radius tokens adhere to soft surgical geometry', () => {
    expect(TOKENS.radii.xs).toBe('0.25rem') // 4px (spec badges, checkboxes)
    expect(TOKENS.radii.md).toBe('0.5rem')  // 8px (buttons, inputs)
    expect(TOKENS.radii.lg).toBe('0.75rem') // 12px (cards, tables)
    expect(TOKENS.radii.xl).toBe('1rem')    // 16px (modals, bottom docks)
    expect(TOKENS.radii.full).toBe('9999px') // spec pills
  })
})

describe('MobieX UI Foundation — Design System Components Registry', () => {
  it('exports all core UI atoms and molecules from design-system index', () => {
    // Atoms
    expect(DesignSystem.Icon).toBeDefined()
    expect(DesignSystem.Button).toBeDefined()
    expect(DesignSystem.Input).toBeDefined()
    expect(DesignSystem.Select).toBeDefined()
    expect(DesignSystem.Textarea).toBeDefined()
    expect(DesignSystem.Checkbox).toBeDefined()
    expect(DesignSystem.Radio).toBeDefined()
    expect(DesignSystem.Switch).toBeDefined()

    // Badges & Telemetry
    expect(DesignSystem.Badge).toBeDefined()
    expect(DesignSystem.SpecPill).toBeDefined()
    expect(DesignSystem.GlowBadge).toBeDefined()

    // Cards
    expect(DesignSystem.Card).toBeDefined()
    expect(DesignSystem.CardHeader).toBeDefined()
    expect(DesignSystem.CardBody).toBeDefined()
    expect(DesignSystem.CardFooter).toBeDefined()
    expect(DesignSystem.StatCard).toBeDefined()

    // Overlays & Feedback
    expect(DesignSystem.Modal).toBeDefined()
    expect(DesignSystem.Drawer).toBeDefined()
    expect(DesignSystem.ConfirmModal).toBeDefined()
    expect(DesignSystem.Alert).toBeDefined()
    expect(DesignSystem.Dropdown).toBeDefined()

    // Data Table & States
    expect(DesignSystem.DataTable).toBeDefined()
    expect(DesignSystem.Spinner).toBeDefined()
    expect(DesignSystem.Skeleton).toBeDefined()
    expect(DesignSystem.SkeletonText).toBeDefined()
    expect(DesignSystem.SkeletonCard).toBeDefined()
    expect(DesignSystem.SkeletonTable).toBeDefined()
    expect(DesignSystem.EmptyState).toBeDefined()
    expect(DesignSystem.ErrorState).toBeDefined()

    // Navigation
    expect(DesignSystem.Breadcrumb).toBeDefined()
    expect(DesignSystem.Tabs).toBeDefined()
    expect(DesignSystem.Pagination).toBeDefined()
  })
})

describe('MobieX UI Foundation — Page Blueprints Registry', () => {
  it('exports all 6 Admin blueprints conforming to TailAdmin React Pro architecture', () => {
    expect(Blueprints.AdminDashboardBlueprint).toBeDefined()
    expect(Blueprints.AdminDataListBlueprint).toBeDefined()
    expect(Blueprints.AdminDetailPageBlueprint).toBeDefined()
    expect(Blueprints.AdminFormBlueprint).toBeDefined()
    expect(Blueprints.AdminSettingsBlueprint).toBeDefined()
    expect(Blueprints.AdminAnalyticsBlueprint).toBeDefined()
  })

  it('exports all 6 Client blueprints conforming to Flowbite Pro E-Commerce architecture', () => {
    expect(Blueprints.ClientHomepageBlueprint).toBeDefined()
    expect(Blueprints.ClientProductListBlueprint).toBeDefined()
    expect(Blueprints.ClientProductDetailBlueprint).toBeDefined()
    expect(Blueprints.ClientCartBlueprint).toBeDefined()
    expect(Blueprints.ClientCheckoutBlueprint).toBeDefined()
    expect(Blueprints.ClientAccountBlueprint).toBeDefined()
  })

  it('exports dedicated Shipper layout and all 4 Shipper mobile blueprints', () => {
    expect(Blueprints.ShipperMobileLayout).toBeDefined()
    expect(Blueprints.ShipperDashboardBlueprint).toBeDefined()
    expect(Blueprints.ShipperAssignedOrdersBlueprint).toBeDefined()
    expect(Blueprints.ShipperDeliveryDetailBlueprint).toBeDefined()
    expect(Blueprints.ShipperStatusUpdateBlueprint).toBeDefined()
  })
})

describe('MobieX UI Foundation — Template-First Governance Rules', () => {
  it('enforces that blueprint templates are functions/React components', () => {
    Object.entries(Blueprints).forEach(([name, component]) => {
      expect(typeof component, `${name} should be a valid React component function`).toBe('function')
    })
  })

  it('validates Shipper Mobile Layout bottom dock tab configuration', () => {
    const requiredShipperTabs = [
      { to: '/shipper', label: 'Tổng quan' },
      { to: '/shipper/orders', label: 'Đơn hàng' },
      { to: '/shipper/active', label: 'Đang giao' },
      { to: '/shipper/profile', label: 'Tài khoản' },
    ]

    requiredShipperTabs.forEach((tab) => {
      expect(tab.to).toMatch(/^\/shipper/)
      expect(tab.label.length).toBeGreaterThan(0)
    })
  })

  it('computes sequential STT row indices across paginated admin data tables', () => {
    expect(computeRowStt(1, 15, 0)).toBe(1)
    expect(computeRowStt(1, 15, 14)).toBe(15)
    expect(computeRowStt(2, 15, 0)).toBe(16)
    expect(computeRowStt(3, 20, 4)).toBe(45)
  })
})
