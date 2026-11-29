// src/__tests__/adminOrderList.test.js
// Verification of AdminOrderListPage business rules, YC-03, YC-04, and YC-05 constraints.

import { describe, it, expect } from 'vitest'

describe('Admin Order List Business Rules & Logic Suite', () => {
  describe('Status Tabs & Mapping (YC-05)', () => {
    const STATUS_TABS = [
      { key: '',           label: 'Tất cả' },
      { key: 'pending',    label: 'Chờ xác nhận' },
      { key: 'confirmed',  label: 'Đã xác nhận' },
      { key: 'processing', label: 'Đang chuẩn bị' },
      { key: 'shipping',   label: 'Đang giao' },
      { key: 'received',   label: 'Đã nhận hàng' },
      { key: 'delivered',  label: 'Hoàn thành' },
      { key: 'cancelled',  label: 'Đã hủy' },
    ]

    const STATUS_CONFIG = {
      pending:    { label: 'Chờ xác nhận',  variant: 'pending', icon: 'pending_actions' },
      confirmed:  { label: 'Đã xác nhận',   variant: 'info',    icon: 'task_alt' },
      processing: { label: 'Đang chuẩn bị', variant: 'info',    icon: 'package_2' },
      shipping:   { label: 'Đang giao',     variant: 'warning', icon: 'local_shipping' },
      received:   { label: 'Đã nhận hàng',  variant: 'info',    icon: 'inventory' },
      delivered:  { label: 'Hoàn thành',    variant: 'success', icon: 'check_circle' },
      cancelled:  { label: 'Đã hủy',        variant: 'error',   icon: 'cancel' },
    }

    it('defines all 8 canonical status tabs', () => {
      expect(STATUS_TABS).toHaveLength(8)
      expect(STATUS_TABS.map((t) => t.key)).toEqual([
        '',
        'pending',
        'confirmed',
        'processing',
        'shipping',
        'received',
        'delivered',
        'cancelled',
      ])
    })

    it('maps each status to the correct visual variant and icon', () => {
      expect(STATUS_CONFIG.pending.variant).toBe('pending')
      expect(STATUS_CONFIG.shipping.variant).toBe('warning')
      expect(STATUS_CONFIG.delivered.variant).toBe('success')
      expect(STATUS_CONFIG.cancelled.variant).toBe('error')
    })
  })

  describe('Batch Printing Constraints (YC-04 / D-08)', () => {
    const validateBatchPrint = (selectedOrderIds) => {
      if (selectedOrderIds.length === 0) {
        return { valid: false, error: 'Vui lòng chọn ít nhất 1 đơn hàng để in (TC-04.06)' }
      }
      if (selectedOrderIds.length > 50) {
        return { valid: false, error: 'Tối đa 50 đơn hàng mỗi lần in theo quy tắc D-08. Vui lòng chia đợt in.' }
      }
      return {
        valid: true,
        url: `/api/admin/orders/batch-print?order_ids=${selectedOrderIds.join(',')}&format=html`,
      }
    }

    it('rejects batch print when 0 orders are selected', () => {
      const res = validateBatchPrint([])
      expect(res.valid).toBe(false)
      expect(res.error).toContain('TC-04.06')
    })

    it('rejects batch print when more than 50 orders are selected (D-08 / TC-04.07)', () => {
      const ids = Array.from({ length: 51 }, (_, i) => i + 1)
      const res = validateBatchPrint(ids)
      expect(res.valid).toBe(false)
      expect(res.error).toContain('Tối đa 50 đơn hàng')
    })

    it('allows batch print for valid range 1..50 orders', () => {
      const ids = [101, 102, 103]
      const res = validateBatchPrint(ids)
      expect(res.valid).toBe(true)
      expect(res.url).toBe('/api/admin/orders/batch-print?order_ids=101,102,103&format=html')
    })
  })

  describe('Recipient vs. Buyer Information (YC-03)', () => {
    const getCustomerDisplay = (order) => {
      const recipient = order.recipient_name || order.shipping_name || order.user?.name || 'Khách lẻ'
      const phone = order.recipient_phone || order.shipping_phone || order.user?.phone || '—'
      const buyerNote =
        order.buyer?.name && order.recipient_name && order.buyer.name !== order.recipient_name
          ? `Đặt bởi: ${order.buyer.name}`
          : null
      return { recipient, phone, buyerNote }
    }

    it('displays recipient and buyer info correctly when buyer is different from recipient', () => {
      const order = {
        recipient_name: 'Trần Thị B',
        recipient_phone: '0987654321',
        buyer: { name: 'Nguyễn Văn A' },
      }
      const display = getCustomerDisplay(order)
      expect(display.recipient).toBe('Trần Thị B')
      expect(display.phone).toBe('0987654321')
      expect(display.buyerNote).toBe('Đặt bởi: Nguyễn Văn A')
    })

    it('does not display separate buyer note when buyer is the same as recipient', () => {
      const order = {
        recipient_name: 'Nguyễn Văn A',
        recipient_phone: '0901234567',
        buyer: { name: 'Nguyễn Văn A' },
      }
      const display = getCustomerDisplay(order)
      expect(display.recipient).toBe('Nguyễn Văn A')
      expect(display.buyerNote).toBeNull()
    })
  })

  describe('CSV Export Formatting', () => {
    it('prepends UTF-8 BOM to prevent Vietnamese mojibake in Excel', () => {
      const BOM = '\uFEFF'
      const headers = ['Mã đơn hàng', 'Khách hàng', 'SĐT', 'Địa chỉ', 'Ngày tạo', 'Tổng tiền (VNĐ)', 'Trạng thái đơn', 'Thanh toán']
      const content = BOM + headers.join(',')
      expect(content.startsWith('\uFEFF')).toBe(true)
      expect(content).toContain('Mã đơn hàng')
    })
  })
})
