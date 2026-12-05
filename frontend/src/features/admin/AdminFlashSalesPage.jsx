// src/features/admin/AdminFlashSalesPage.jsx
// Standardized Admin Flash Sale Management page powered by MobieX Design System.
// Preserves YC-10 (Price sync & quota control).

import { useEffect, useMemo, useState } from 'react'
import axiosClient from '../../api/axiosClient'
import EP from '../../api/endpoints'
import { useAuth } from '../../contexts/AuthContext'
import { useToast } from '../../contexts/ToastContext'
import { formatCurrencyVND } from '../../utils/formatCurrencyVND'
import {
  Button,
  Input,
  Select,
  Badge,
  Card,
  StatCard,
  Spinner,
  Icon,
} from '../../design-system'

const EMPTY_FORM = {
  name: '',
  slug: '',
  campaign_type: 'flash_sale',
  golden_hour_slot: '',
  description: '',
  start_at: '',
  end_at: '',
  status: 'draft',
  items: [],
}

const GOLDEN_HOUR_SLOTS = [
  { key: '12:00-14:00', label: 'Giờ vàng trưa (12:00 - 14:00)', startHour: 12, endHour: 14 },
  { key: '20:00-22:00', label: 'Giờ vàng tối (20:00 - 22:00)', startHour: 20, endHour: 22 },
  { key: '22:00-23:59', label: 'Giờ vàng đêm (22:00 - 23:59)', startHour: 22, endHour: 23 },
]

const STATUS_CONFIG = {
  draft:     { label: 'Bản nháp',       variant: 'neutral' },
  scheduled: { label: 'Sắp diễn ra',    variant: 'info' },
  active:    { label: 'Đang diễn ra',   variant: 'success' },
  paused:    { label: 'Đang tạm dừng',  variant: 'warning' },
  ended:     { label: 'Đã kết thúc',    variant: 'neutral' },
  cancelled: { label: 'Đã hủy',         variant: 'error' },
}

function formatCampaignDate(value) {
  if (!value) return 'Chưa thiết lập'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  return new Intl.DateTimeFormat('vi-VN', { dateStyle: 'medium', timeStyle: 'short' }).format(date)
}

function toDateTimeLocal(value) {
  if (!value) return ''
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  const offsetDate = new Date(date.getTime() - date.getTimezoneOffset() * 60000)
  return offsetDate.toISOString().slice(0, 16)
}

function toIsoDate(value) {
  return value ? new Date(value).toISOString() : undefined
}

function slugify(value) {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
}

export default function AdminFlashSalesPage() {
  const { hasPermission, isAdmin } = useAuth()
  const canManage = isAdmin() || hasPermission('flash_sales.manage')
  const { showToast } = useToast()

  const [sales, setSales] = useState([])
  const [variants, setVariants] = useState([])
  const [variantsLoading, setVariantsLoading] = useState(false)
  const [variantsError, setVariantsError] = useState('')
  const [editingVariantMap, setEditingVariantMap] = useState({})
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [form, setForm] = useState(EMPTY_FORM)
  const [editingId, setEditingId] = useState(null)
  const [originalItems, setOriginalItems] = useState('')
  const [variantSearch, setVariantSearch] = useState('')
  const [viewMode, setViewMode] = useState('list')

  const pauseSale = async (sale) => {
    if (!window.confirm(`Tạm dừng chiến dịch “${sale.name}”?`)) return
    try {
      await axiosClient.patch(EP.ADMIN_FLASH_SALE_PAUSE(sale.id))
      showToast('Đã tạm dừng chiến dịch Flash Sale.', 'success')
      await loadSales()
    } catch (error) {
      showToast(error.message || 'Không thể tạm dừng chiến dịch.', 'error')
    }
  }

  const resumeSale = async (sale) => {
    try {
      await axiosClient.patch(EP.ADMIN_FLASH_SALE_RESUME(sale.id))
      showToast('Đã kích hoạt lại chiến dịch Flash Sale.', 'success')
      await loadSales()
    } catch (error) {
      showToast(error.message || 'Không thể kích hoạt lại chiến dịch.', 'error')
    }
  }

  const endSale = async (sale) => {
    if (!window.confirm(`Kết thúc ngay chiến dịch “${sale.name}”? Giá thường sẽ áp dụng ngay.`)) return
    try {
      await axiosClient.patch(EP.ADMIN_FLASH_SALE_END(sale.id))
      showToast('Đã kết thúc chiến dịch Flash Sale.', 'success')
      await loadSales()
    } catch (error) {
      showToast(error.message || 'Không thể kết thúc chiến dịch.', 'error')
    }
  }

  const loadSales = () =>
    axiosClient
      .get(EP.ADMIN_FLASH_SALES)
      .then(({ data }) => setSales(data?.data?.data ?? data?.data ?? []))
      .catch((error) => showToast(error.message || 'Không tải được chiến dịch Flash Sale.', 'error'))
      .finally(() => setLoading(false))

  const loadVariants = async (search = '') => {
    setVariantsLoading(true)
    setVariantsError('')
    try {
      const { data } = await axiosClient.get(EP.ADMIN_FLASH_SALE_VARIANTS, {
        params: {
          per_page: 100,
          search: search.trim() || undefined,
        },
      })
      const rows = Array.isArray(data?.data) ? data.data : (data?.data?.data ?? [])
      setVariants(rows)
    } catch (error) {
      const msg = error.message || 'Không tải được danh sách phiên bản sản phẩm.'
      setVariantsError(msg)
      showToast(msg, 'error')
    } finally {
      setVariantsLoading(false)
    }
  }

  useEffect(() => {
    loadSales()
  }, [])

  useEffect(() => {
    if (!canManage) return undefined
    const timer = setTimeout(() => {
      loadVariants(variantSearch)
    }, variantSearch ? 250 : 0)
    return () => clearTimeout(timer)
  }, [canManage, variantSearch])

  const allKnownVariants = useMemo(() => {
    const map = new Map()
    Object.values(editingVariantMap).forEach((v) => {
      if (v?.id) map.set(String(v.id), v)
    })
    variants.forEach((v) => {
      if (v?.id) map.set(String(v.id), v)
    })
    return Array.from(map.values())
  }, [variants, editingVariantMap])

  const filteredVariants = useMemo(() => {
    const needle = variantSearch.trim().toLowerCase()
    if (!needle) return allKnownVariants
    return allKnownVariants.filter((variant) =>
      `${variant.product?.name ?? ''} ${variant.sku ?? ''} ${variant.option_signature ?? ''}`
        .toLowerCase()
        .includes(needle),
    )
  }, [variantSearch, allKnownVariants])

  const activeCount = sales.filter((sale) => sale.status === 'active').length
  const upcomingCount = sales.filter((sale) => sale.status === 'scheduled').length

  const startCreate = () => {
    setEditingId(null)
    setOriginalItems('')
    setEditingVariantMap({})
    setForm({
      ...EMPTY_FORM,
      items: [{ product_variant_id: '', sale_price: '', quantity_limit: '', max_per_customer: '1' }],
    })
  }

  const startEdit = (sale) => {
    const vMap = {}
    const items = (sale.items ?? []).map((item) => {
      if (item.variant) {
        vMap[String(item.product_variant_id)] = item.variant
      }
      return {
        product_variant_id: String(item.product_variant_id),
        sale_price: String(item.sale_price),
        quantity_limit: item.quantity_limit == null ? '' : String(item.quantity_limit),
        max_per_customer: item.max_per_customer == null ? '' : String(item.max_per_customer),
      }
    })
    setEditingId(sale.id)
    setEditingVariantMap(vMap)
    setOriginalItems(JSON.stringify(items))
    setForm({
      name: sale.name,
      slug: sale.slug,
      campaign_type: sale.campaign_type || 'flash_sale',
      golden_hour_slot: sale.golden_hour_slot ?? '',
      description: sale.description ?? '',
      start_at: toDateTimeLocal(sale.start_at),
      end_at: toDateTimeLocal(sale.end_at),
      status: sale.status,
      items,
    })
  }

  const applyGoldenSlot = (slotKey) => {
    const slot = GOLDEN_HOUR_SLOTS.find((s) => s.key === slotKey)
    if (!slot) {
      setForm((cur) => ({ ...cur, golden_hour_slot: '' }))
      return
    }
    const base = form.start_at ? new Date(form.start_at) : new Date()
    if (Number.isNaN(base.getTime())) return
    const start = new Date(base)
    start.setHours(slot.startHour, 0, 0, 0)
    const end = new Date(base)
    end.setHours(slot.endHour, slot.endHour === 23 ? 59 : 0, 0, 0)
    if (start.getTime() < Date.now() && !editingId) {
      start.setDate(start.getDate() + 1)
      end.setDate(end.getDate() + 1)
    }
    setForm((cur) => ({
      ...cur,
      campaign_type: 'golden_hour',
      golden_hour_slot: slot.key,
      start_at: toDateTimeLocal(start.toISOString()),
      end_at: toDateTimeLocal(end.toISOString()),
    }))
  }

  const updateItem = (index, field, value) => {
    if (field === 'product_variant_id' && value) {
      const duplicate = form.items.some(
        (other, idx) => idx !== index && String(other.product_variant_id) === String(value),
      )
      if (duplicate) {
        showToast('Phiên bản này đã được thêm trong chiến dịch. Không thể chọn trùng.', 'warning')
        return
      }
    }
    setForm((current) => ({
      ...current,
      items: current.items.map((item, itemIndex) => (itemIndex === index ? { ...item, [field]: value } : item)),
    }))
  }

  const save = async (event) => {
    event.preventDefault()

    if (form.start_at && form.end_at && new Date(form.end_at).getTime() <= new Date(form.start_at).getTime()) {
      showToast('Thời điểm kết thúc phải sau thời điểm bắt đầu.', 'warning')
      return
    }
    if (!form.items.length) {
      showToast('Vui lòng thêm ít nhất 1 phiên bản sản phẩm.', 'warning')
      return
    }

    const seenVariantIds = new Set()
    for (let i = 0; i < form.items.length; i += 1) {
      const row = form.items[i]
      if (!row.product_variant_id) {
        showToast(`Dòng #${i + 1}: Vui lòng chọn phiên bản sản phẩm.`, 'warning')
        return
      }
      if (seenVariantIds.has(String(row.product_variant_id))) {
        showToast('Không được thêm trùng cùng một phiên bản trong chiến dịch.', 'warning')
        return
      }
      seenVariantIds.add(String(row.product_variant_id))

      const salePrice = Number(row.sale_price)
      if (!Number.isFinite(salePrice) || salePrice <= 0 || !Number.isInteger(salePrice)) {
        showToast(`Dòng #${i + 1}: Giá Flash Sale phải là số nguyên dương hợp lệ.`, 'warning')
        return
      }
      const matchedVariant = allKnownVariants.find((v) => String(v.id) === String(row.product_variant_id))
      if (matchedVariant && salePrice >= Number(matchedVariant.price)) {
        showToast(
          `Dòng #${i + 1}: Giá Flash Sale (${formatCurrencyVND(salePrice)}) phải thấp hơn giá gốc (${formatCurrencyVND(matchedVariant.price)}).`,
          'warning',
        )
        return
      }
      if (row.quantity_limit !== '') {
        const qtyLimit = Number(row.quantity_limit)
        if (!Number.isInteger(qtyLimit) || qtyLimit < 1) {
          showToast(`Dòng #${i + 1}: Quota tổng phải là số nguyên >= 1 hoặc để trống.`, 'warning')
          return
        }
        const avail = matchedVariant?.inventory?.available_quantity
        if (avail !== undefined && qtyLimit > Number(avail)) {
          showToast(`Dòng #${i + 1}: Quota tổng (${qtyLimit}) không được vượt quá tồn khả dụng (${avail}).`, 'warning')
          return
        }
      }
      if (row.max_per_customer !== '') {
        const maxCust = Number(row.max_per_customer)
        if (!Number.isInteger(maxCust) || maxCust < 1) {
          showToast(`Dòng #${i + 1}: Max / khách phải là số nguyên >= 1 hoặc để trống.`, 'warning')
          return
        }
        if (row.quantity_limit !== '' && maxCust > Number(row.quantity_limit)) {
          showToast(`Dòng #${i + 1}: Giới hạn mỗi khách (${maxCust}) không được vượt quá quota tổng (${row.quantity_limit}).`, 'warning')
          return
        }
      }
    }

    setSaving(true)
    try {
      const normalizedItems = form.items.map((item) => ({
        product_variant_id: Number(item.product_variant_id),
        sale_price: Number(item.sale_price),
        quantity_limit: item.quantity_limit === '' ? null : Number(item.quantity_limit),
        max_per_customer: item.max_per_customer === '' ? null : Number(item.max_per_customer),
      }))
      const payload = {
        name: form.name,
        slug: form.slug || slugify(form.name),
        campaign_type: form.campaign_type || 'flash_sale',
        golden_hour_slot: form.campaign_type === 'golden_hour' ? (form.golden_hour_slot || null) : null,
        description: form.description || null,
        start_at: toIsoDate(form.start_at),
        end_at: toIsoDate(form.end_at),
        status: form.status,
      }
      if (!editingId || JSON.stringify(form.items) !== originalItems) payload.items = normalizedItems

      if (editingId) {
        await axiosClient.patch(EP.ADMIN_FLASH_SALE_DETAIL(editingId), payload)
        showToast('Đã cập nhật chiến dịch Flash Sale.', 'success')
      } else {
        await axiosClient.post(EP.ADMIN_FLASH_SALES, payload)
        showToast('Đã tạo chiến dịch Flash Sale.', 'success')
      }
      setForm(EMPTY_FORM)
      setEditingId(null)
      await loadSales()
    } catch (error) {
      showToast(error.message || 'Không thể lưu chiến dịch Flash Sale.', 'error')
    } finally {
      setSaving(false)
    }
  }

  const removeSale = async (sale) => {
    if (!window.confirm(`Xóa hoặc hủy chiến dịch “${sale.name}”?`)) return
    try {
      await axiosClient.delete(EP.ADMIN_FLASH_SALE_DETAIL(sale.id))
      showToast('Đã xử lý chiến dịch Flash Sale.', 'success')
      await loadSales()
    } catch (error) {
      showToast(error.message || 'Không thể xóa chiến dịch.', 'error')
    }
  }

  return (
    <div className="space-y-6 pb-8">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-on-surface">Flash Sale & Khuyến mãi</h1>
          <p className="text-sm text-on-surface-variant">
            Lên lịch chương trình Flash Sale, chọn phiên bản sản phẩm và kiểm soát quota số lượng bán.
          </p>
        </div>
        {canManage && (
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="primary"
              size="sm"
              leftIcon="add"
              onClick={startCreate}
            >
              Tạo chiến dịch mới
            </Button>
          </div>
        )}
      </div>

      {/* KPI StatCards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4">
        <StatCard
          title="Tổng chiến dịch"
          value={loading ? '—' : sales.length}
          icon="bolt"
        />
        <StatCard
          title="Đang diễn ra"
          value={loading ? '—' : activeCount}
          icon="timer"
        />
        <StatCard
          title="Sắp diễn ra"
          value={loading ? '—' : upcomingCount}
          icon="event"
        />
      </div>

      {/* Campaign Create/Edit Form */}
      {canManage && form.items.length > 0 && (
        <form
          onSubmit={save}
          className="space-y-5 rounded-2xl border border-outline-variant/20 bg-surface-container p-5 shadow-sm sm:p-6 animate-in fade-in"
        >
          <div className="flex items-center justify-between border-b border-outline-variant/20 pb-4">
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-primary">Thiết lập chiến dịch</p>
              <h2 className="mt-0.5 text-lg font-bold text-on-surface">
                {editingId ? 'Chỉnh sửa chiến dịch' : 'Tạo chiến dịch mới'}
              </h2>
            </div>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                setForm(EMPTY_FORM)
                setEditingId(null)
              }}
            >
              Đóng
            </Button>
          </div>

          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            <Input
              label="Tên chiến dịch"
              required
              value={form.name}
              onChange={(e) =>
                setForm((current) => ({
                  ...current,
                  name: e.target.value,
                  slug: current.slug || slugify(e.target.value),
                }))
              }
            />
            <Input
              label="Slug"
              required
              value={form.slug}
              onChange={(e) => setForm((current) => ({ ...current, slug: slugify(e.target.value) }))}
            />
            <Input
              label="Bắt đầu"
              type="datetime-local"
              required
              value={form.start_at}
              onChange={(e) => setForm((current) => ({ ...current, start_at: e.target.value }))}
            />
            <Input
              label="Kết thúc"
              type="datetime-local"
              required
              value={form.end_at}
              onChange={(e) => setForm((current) => ({ ...current, end_at: e.target.value }))}
            />
            <div>
              <label className="text-xs font-semibold text-on-surface-variant block mb-1.5">Loại chương trình</label>
              <select
                className="w-full rounded-xl border border-outline-variant/40 bg-surface-container-low text-on-surface px-3 py-2.5 text-sm"
                value={form.campaign_type}
                onChange={(e) => setForm((current) => ({ ...current, campaign_type: e.target.value }))}
              >
                <option value="flash_sale">Flash Sale tiêu chuẩn</option>
                <option value="golden_hour">Flash Sale Giờ vàng</option>
              </select>
            </div>
            {form.campaign_type === 'golden_hour' && (
              <div>
                <label className="text-xs font-semibold text-on-surface-variant block mb-1.5">Khung Giờ vàng nhanh</label>
                <select
                  className="w-full rounded-xl border border-outline-variant/40 bg-surface-container-low text-on-surface px-3 py-2.5 text-sm"
                  value={form.golden_hour_slot}
                  onChange={(e) => applyGoldenSlot(e.target.value)}
                >
                  <option value="">-- Tùy chỉnh giờ --</option>
                  {GOLDEN_HOUR_SLOTS.map((slot) => (
                    <option key={slot.key} value={slot.key}>
                      {slot.label}
                    </option>
                  ))}
                </select>
              </div>
            )}
            <div>
              <label className="text-xs font-semibold text-on-surface-variant block mb-1.5">Trạng thái</label>
              <select
                className="w-full rounded-xl border border-outline-variant/40 bg-surface-container-low text-on-surface px-3 py-2.5 text-sm"
                value={form.status}
                onChange={(e) => setForm((current) => ({ ...current, status: e.target.value }))}
              >
                {Object.entries(STATUS_CONFIG).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v.label}
                  </option>
                ))}
              </select>
            </div>
            <Input
              label="Mô tả chiến dịch"
              value={form.description}
              onChange={(e) => setForm((current) => ({ ...current, description: e.target.value }))}
            />
          </div>

          {/* Product Items Setup */}
          <div className="space-y-3 pt-2 border-t border-outline-variant/15">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-on-surface">Sản phẩm & Biến thể tham gia (YC-10)</h3>
                <p className="text-xs text-on-surface-variant">
                  Cấu hình giá bán khuyến mãi, giới hạn quota tổng và quota mỗi khách hàng.
                </p>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                leftIcon="add"
                onClick={() =>
                  setForm((current) => ({
                    ...current,
                    items: [
                      ...current.items,
                      { product_variant_id: '', sale_price: '', quantity_limit: '', max_per_customer: '1' },
                    ],
                  }))
                }
              >
                Thêm phiên bản
              </Button>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <div className="max-w-md flex-1 min-w-[260px]">
                <Input
                  placeholder="Lọc nhanh phiên bản theo tên sản phẩm hoặc SKU..."
                  value={variantSearch}
                  onChange={(e) => setVariantSearch(e.target.value)}
                />
              </div>
              {variantsLoading && (
                <span className="text-xs text-on-surface-variant flex items-center gap-1.5">
                  <Spinner size="sm" /> Đang tải phiên bản...
                </span>
              )}
              {!variantsLoading && variantsError && (
                <div className="flex items-center gap-2 text-xs text-error">
                  <span>{variantsError}</span>
                  <button
                    type="button"
                    onClick={() => loadVariants(variantSearch)}
                    className="underline font-semibold cursor-pointer"
                  >
                    Thử lại
                  </button>
                </div>
              )}
              {!variantsLoading && !variantsError && filteredVariants.length === 0 && (
                <span className="text-xs text-on-surface-variant">
                  Không tìm thấy phiên bản sản phẩm phù hợp.
                </span>
              )}
            </div>

            <div className="space-y-3">
              {form.items.map((item, index) => {
                const selectedVariant = allKnownVariants.find((v) => String(v.id) === String(item.product_variant_id))
                const otherSelectedIds = new Set(
                  form.items
                    .filter((_, idx) => idx !== index)
                    .map((other) => String(other.product_variant_id))
                    .filter(Boolean),
                )
                return (
                <div
                  key={index}
                  className="grid gap-3 rounded-xl border border-outline-variant/20 bg-surface-container-low p-4 md:grid-cols-[2fr_1fr_1fr_1fr_auto] items-end"
                >
                  <div>
                    <label className="text-xs font-semibold text-on-surface-variant block mb-1">
                      Phiên bản sản phẩm <span className="text-error">*</span>
                    </label>
                    <select
                      required
                      className="w-full rounded-xl border border-outline-variant/40 bg-surface-container text-on-surface px-3 py-2 text-xs"
                      value={item.product_variant_id}
                      onChange={(e) => updateItem(index, 'product_variant_id', e.target.value)}
                    >
                      <option value="">
                        {variantsLoading
                          ? 'Đang tải danh sách phiên bản...'
                          : filteredVariants.length === 0
                          ? 'Không có phiên bản khả dụng'
                          : 'Chọn phiên bản'}
                      </option>
                      {filteredVariants.map((v) => {
                        const isTaken = otherSelectedIds.has(String(v.id))
                        const stockQty = v.inventory?.available_quantity
                        const stockText = stockQty !== undefined ? ` · Tồn: ${stockQty}` : ''
                        return (
                          <option key={v.id} value={v.id} disabled={isTaken}>
                            {v.product?.name} · {v.option_signature || v.sku} · {formatCurrencyVND(v.price)}{stockText}{isTaken ? ' (Đã chọn)' : ''}
                          </option>
                        )
                      })}
                    </select>
                  </div>

                  <div>
                    <Input
                      label="Giá Sale (VNĐ)"
                      type="number"
                      min="1"
                      required
                      value={item.sale_price}
                      onChange={(e) => updateItem(index, 'sale_price', e.target.value)}
                    />
                    {selectedVariant && Number(item.sale_price) > 0 && (
                      <p className={`text-[11px] mt-1 ${Number(item.sale_price) >= Number(selectedVariant.price) ? 'text-error font-semibold' : 'text-secondary'}`}>
                        {Number(item.sale_price) >= Number(selectedVariant.price)
                          ? `Phải nhỏ hơn giá gốc ${formatCurrencyVND(selectedVariant.price)}`
                          : `Giảm ${Math.round(((Number(selectedVariant.price) - Number(item.sale_price)) / Number(selectedVariant.price)) * 100)}% so với ${formatCurrencyVND(selectedVariant.price)}`}
                      </p>
                    )}
                  </div>
                  <Input
                    label="Quota tổng (trống = vô hạn)"
                    type="number"
                    min="1"
                    value={item.quantity_limit}
                    onChange={(e) => updateItem(index, 'quantity_limit', e.target.value)}
                  />
                  <Input
                    label="Max / khách (trống = vô hạn)"
                    type="number"
                    min="1"
                    value={item.max_per_customer}
                    onChange={(e) => updateItem(index, 'max_per_customer', e.target.value)}
                  />
                  <button
                    type="button"
                    className="p-2 text-error hover:bg-error-container/20 rounded-lg cursor-pointer transition-colors"
                    aria-label="Xóa phiên bản này"
                    onClick={() =>
                      setForm((current) => ({
                        ...current,
                        items: current.items.filter((_, itemIndex) => itemIndex !== index),
                      }))
                    }
                  >
                    <Icon name="delete" size="sm" />
                  </button>
                </div>
                )
              })}
            </div>
          </div>

          <div className="flex justify-end border-t border-outline-variant/20 pt-4">
            <Button type="submit" variant="primary" loading={saving}>
              {editingId ? 'Lưu thay đổi' : 'Tạo chiến dịch'}
            </Button>
          </div>
        </form>
      )}

      {/* Campaigns Listing */}
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <h2 className="text-lg font-bold text-on-surface">Danh sách chiến dịch</h2>
            {!loading && (
              <span className="text-xs text-on-surface-variant font-medium">
                {sales.length} chiến dịch
              </span>
            )}
          </div>
          <div className="inline-flex rounded-xl border border-outline-variant/30 bg-surface-container p-1 text-xs font-semibold">
            <button
              type="button"
              onClick={() => setViewMode('list')}
              className={`px-3 py-1.5 rounded-lg cursor-pointer ${viewMode === 'list' ? 'bg-primary text-on-primary' : 'text-on-surface-variant'}`}
            >
              Thẻ chiến dịch
            </button>
            <button
              type="button"
              onClick={() => setViewMode('timeline')}
              className={`px-3 py-1.5 rounded-lg cursor-pointer ${viewMode === 'timeline' ? 'bg-primary text-on-primary' : 'text-on-surface-variant'}`}
            >
              Timeline lịch chạy
            </button>
          </div>
        </div>

        {loading ? (
          <div className="flex justify-center py-16">
            <Spinner size="lg" />
          </div>
        ) : sales.length === 0 ? (
          <div className="rounded-2xl border border-outline-variant/20 bg-surface-container p-12 text-center space-y-3">
            <Icon name="bolt" size="xl" className="text-outline mx-auto" />
            <h3 className="text-base font-bold text-on-surface">Chưa có chiến dịch Flash Sale</h3>
            <p className="text-xs text-on-surface-variant max-w-sm mx-auto">
              Tạo chiến dịch đầu tiên để thiết lập thời gian, sản phẩm và mức giá ưu đãi giờ vàng.
            </p>
            {canManage && (
              <Button variant="primary" size="sm" onClick={startCreate}>
                Tạo chiến dịch ngay
              </Button>
            )}
          </div>
        ) : viewMode === 'timeline' ? (
          <div className="rounded-2xl border border-outline-variant/20 bg-surface-container p-5 space-y-4">
            {[...sales]
              .sort((a, b) => new Date(a.start_at).getTime() - new Date(b.start_at).getTime())
              .map((sale) => {
                const cfg = STATUS_CONFIG[sale.status] || { label: sale.status, variant: 'neutral' }
                const soldSum = (sale.items ?? []).reduce((s, it) => s + Number(it.quantity_sold ?? 0), 0)
                const limitSum = (sale.items ?? []).reduce((s, it) => s + Number(it.quantity_limit ?? 0), 0)
                return (
                  <div key={sale.id} className="relative pl-6 border-l-2 border-primary/30 pb-4 last:pb-0">
                    <span className="absolute -left-[7px] top-1 w-3 h-3 rounded-full bg-primary" />
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <strong className="text-sm text-on-surface">{sale.name}</strong>
                        {sale.campaign_type === 'golden_hour' && (
                          <Badge variant="warning" size="sm">
                            Giờ vàng {sale.golden_hour_slot || ''}
                          </Badge>
                        )}
                        <Badge variant={cfg.variant} size="sm">{cfg.label}</Badge>
                      </div>
                      <span className="text-xs font-mono text-on-surface-variant">
                        {formatCampaignDate(sale.start_at)} → {formatCampaignDate(sale.end_at)}
                      </span>
                    </div>
                    <p className="text-xs text-on-surface-variant mt-1">
                      {sale.items_count ?? sale.items?.length ?? 0} phiên bản · Đã bán: <strong>{soldSum}</strong>{limitSum > 0 ? ` / ${limitSum} suất` : ''}
                    </p>
                  </div>
                )
              })}
          </div>
        ) : (
          <div className="grid gap-4 xl:grid-cols-2">
            {sales.map((sale) => {
              const cfg = STATUS_CONFIG[sale.status] || { label: sale.status, variant: 'neutral' }
              const soldTotal = (sale.items ?? []).reduce((s, it) => s + Number(it.quantity_sold ?? 0), 0)
              const reservedTotal = (sale.items ?? []).reduce((s, it) => s + Number(it.quantity_reserved ?? 0), 0)
              const limitTotal = (sale.items ?? []).reduce((s, it) => s + Number(it.quantity_limit ?? 0), 0)
              return (
                <div
                  key={sale.id}
                  className="rounded-2xl border border-outline-variant/20 bg-surface-container p-5 space-y-4 shadow-sm hover:border-primary/40 transition-colors"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <h3 className="font-bold text-on-surface text-base">{sale.name}</h3>
                        {sale.campaign_type === 'golden_hour' && (
                          <Badge variant="warning" size="sm">
                            Giờ vàng {sale.golden_hour_slot || ''}
                          </Badge>
                        )}
                      </div>
                      <p className="text-xs text-outline font-mono mt-0.5">{sale.slug}</p>
                    </div>
                    <Badge variant={cfg.variant} size="sm">
                      {cfg.label}
                    </Badge>
                  </div>

                  <div className="grid grid-cols-2 gap-2 p-3 rounded-xl bg-surface-container-low text-xs text-on-surface-variant">
                    <div>
                      <span className="text-outline block">Bắt đầu:</span>
                      <strong className="text-on-surface">{formatCampaignDate(sale.start_at)}</strong>
                    </div>
                    <div>
                      <span className="text-outline block">Kết thúc:</span>
                      <strong className="text-on-surface">{formatCampaignDate(sale.end_at)}</strong>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-on-surface-variant">
                    <span>{sale.items_count ?? sale.items?.length ?? 0} phiên bản tham gia</span>
                    <span>
                      Đã bán: <strong className="text-on-surface">{soldTotal}</strong>
                      {reservedTotal > 0 ? ` · Đang giữ: ${reservedTotal}` : ''}
                      {limitTotal > 0 ? ` / ${limitTotal} suất` : ''}
                    </span>
                  </div>

                  {(sale.items ?? []).length > 0 && (
                    <div className="space-y-1.5 border-t border-outline-variant/15 pt-3">
                      {(sale.items ?? []).slice(0, 3).map((item) => (
                        <div
                          key={item.id ?? item.product_variant_id}
                          className="flex items-center justify-between text-xs"
                        >
                          <span className="truncate text-on-surface-variant">
                            {item.variant?.product?.name ?? item.variant?.sku ?? 'Phiên bản'}
                          </span>
                          <span className="font-semibold text-primary shrink-0 ml-2">
                            {formatCurrencyVND(item.sale_price)}
                          </span>
                        </div>
                      ))}
                      {(sale.items ?? []).length > 3 && (
                        <p className="text-[11px] text-outline italic">
                          và {(sale.items ?? []).length - 3} phiên bản khác
                        </p>
                      )}
                    </div>
                  )}

                  {canManage && (
                    <div className="flex flex-wrap items-center gap-2 border-t border-outline-variant/15 pt-3">
                      <Button variant="outline" size="sm" onClick={() => startEdit(sale)}>
                        Chỉnh sửa
                      </Button>
                      {sale.status === 'active' && (
                        <Button
                          variant="outline"
                          size="sm"
                          className="text-amber-600 border-amber-600/30 hover:bg-amber-500/10"
                          onClick={() => pauseSale(sale)}
                        >
                          Tạm dừng
                        </Button>
                      )}
                      {sale.status === 'paused' && (
                        <Button
                          variant="outline"
                          size="sm"
                          className="text-emerald-600 border-emerald-600/30 hover:bg-emerald-500/10"
                          onClick={() => resumeSale(sale)}
                        >
                          Tiếp tục chạy
                        </Button>
                      )}
                      {['scheduled', 'active', 'paused'].includes(sale.status) && (
                        <Button
                          variant="outline"
                          size="sm"
                          className="text-error border-error/30 hover:bg-error/10"
                          onClick={() => endSale(sale)}
                        >
                          Kết thúc
                        </Button>
                      )}
                      <Button
                        variant="ghost"
                        size="sm"
                        className="text-error hover:bg-error/10 ml-auto"
                        onClick={() => removeSale(sale)}
                      >
                        Xóa
                      </Button>
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        )}
      </div>

    </div>
  )
}
