// src/features/admin/AdminFlashSalesPage.jsx
// Standardized Admin Flash Sale Management page powered by MobieX Design System.
// Preserves YC-09 (Slow-moving product suggestions) and YC-10 (Price sync & quota control).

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
  Modal,
  Spinner,
  Icon,
} from '../../design-system'

const EMPTY_FORM = {
  name: '',
  slug: '',
  description: '',
  start_at: '',
  end_at: '',
  status: 'draft',
  items: [],
}

const STATUS_CONFIG = {
  draft:     { label: 'Bản nháp',     variant: 'neutral' },
  scheduled: { label: 'Sắp diễn ra',  variant: 'info' },
  active:    { label: 'Đang diễn ra', variant: 'success' },
  ended:     { label: 'Đã kết thúc',  variant: 'neutral' },
  cancelled: { label: 'Đã hủy',       variant: 'error' },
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
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [form, setForm] = useState(EMPTY_FORM)
  const [editingId, setEditingId] = useState(null)
  const [originalItems, setOriginalItems] = useState('')
  const [variantSearch, setVariantSearch] = useState('')
  const [showSlowMovingModal, setShowSlowMovingModal] = useState(false)
  const [slowMovingProducts, setSlowMovingProducts] = useState([])
  const [slowMovingLoading, setSlowMovingLoading] = useState(false)
  const [slowDays, setSlowDays] = useState(30)
  const [slowMinStock, setSlowMinStock] = useState(10)

  const loadSlowMoving = async (days = slowDays, minStock = slowMinStock) => {
    setSlowMovingLoading(true)
    try {
      const { data } = await axiosClient.get(EP.ADMIN_SLOW_MOVING, {
        params: { days, min_stock: minStock, per_page: 50 },
      })
      setSlowMovingProducts(data?.data ?? [])
    } catch (err) {
      showToast(err.message || 'Không thể tải danh sách sản phẩm bán chậm.', 'error')
    } finally {
      setSlowMovingLoading(false)
    }
  }

  const handleOpenSlowMoving = () => {
    setShowSlowMovingModal(true)
    loadSlowMoving()
  }

  const handleAddSlowMovingToCampaign = (product) => {
    const newItems = (product.variants ?? []).map((v) => ({
      product_variant_id: String(v.id),
      sale_price: String(Math.floor(v.price * 0.8)), // Gợi ý giảm 20%
      quantity_limit: String(Math.min(v.available_stock || 1, 5)),
      max_per_customer: '1',
    }))

    setForm((current) => ({
      ...current,
      name: current.name || `Flash Sale xả kho ${product.name}`,
      slug: current.slug || slugify(`flash-sale-xa-kho-${product.name}`),
      items: [...current.items.filter((itm) => itm.product_variant_id), ...newItems],
    }))
    setShowSlowMovingModal(false)
    showToast(`Đã thêm ${newItems.length} phiên bản của “${product.name}” vào thiết lập.`, 'success')
  }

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

  useEffect(() => {
    loadSales()
    if (canManage) {
      axiosClient
        .get(EP.ADMIN_FLASH_SALE_VARIANTS, { params: { per_page: 100 } })
        .then(({ data }) => setVariants(data?.data?.data ?? []))
        .catch((error) => showToast(error.message || 'Không tải được danh sách phiên bản sản phẩm.', 'error'))
    }
  }, [])

  const filteredVariants = useMemo(() => {
    const needle = variantSearch.trim().toLowerCase()
    if (!needle) return variants
    return variants.filter((variant) =>
      `${variant.product?.name ?? ''} ${variant.sku ?? ''} ${variant.option_signature ?? ''}`
        .toLowerCase()
        .includes(needle),
    )
  }, [variantSearch, variants])

  const activeCount = sales.filter((sale) => sale.status === 'active').length
  const upcomingCount = sales.filter((sale) => sale.status === 'scheduled').length

  const startCreate = () => {
    setEditingId(null)
    setOriginalItems('')
    setForm({
      ...EMPTY_FORM,
      items: [{ product_variant_id: '', sale_price: '', quantity_limit: '', max_per_customer: '1' }],
    })
  }

  const startEdit = (sale) => {
    const items = (sale.items ?? []).map((item) => ({
      product_variant_id: String(item.product_variant_id),
      sale_price: String(item.sale_price),
      quantity_limit: item.quantity_limit == null ? '' : String(item.quantity_limit),
      max_per_customer: item.max_per_customer == null ? '' : String(item.max_per_customer),
    }))
    setEditingId(sale.id)
    setOriginalItems(JSON.stringify(items))
    setForm({
      name: sale.name,
      slug: sale.slug,
      description: sale.description ?? '',
      start_at: toDateTimeLocal(sale.start_at),
      end_at: toDateTimeLocal(sale.end_at),
      status: sale.status,
      items,
    })
  }

  const updateItem = (index, field, value) => {
    setForm((current) => ({
      ...current,
      items: current.items.map((item, itemIndex) => (itemIndex === index ? { ...item, [field]: value } : item)),
    }))
  }

  const save = async (event) => {
    event.preventDefault()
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
              variant="outline"
              size="sm"
              leftIcon="lightbulb"
              onClick={handleOpenSlowMoving}
            >
              Gợi ý xả kho bán chậm
            </Button>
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

            <div className="max-w-md">
              <Input
                placeholder="Lọc nhanh phiên bản theo tên sản phẩm hoặc SKU..."
                value={variantSearch}
                onChange={(e) => setVariantSearch(e.target.value)}
              />
            </div>

            <div className="space-y-3">
              {form.items.map((item, index) => (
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
                      <option value="">Chọn phiên bản</option>
                      {filteredVariants.map((v) => (
                        <option key={v.id} value={v.id}>
                          {v.product?.name} · {v.option_signature || v.sku} · {formatCurrencyVND(v.price)}
                        </option>
                      ))}
                    </select>
                  </div>

                  <Input
                    label="Giá Sale (VNĐ)"
                    type="number"
                    min="1"
                    required
                    value={item.sale_price}
                    onChange={(e) => updateItem(index, 'sale_price', e.target.value)}
                  />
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
              ))}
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
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold text-on-surface">Danh sách chiến dịch</h2>
          {!loading && (
            <span className="text-xs text-on-surface-variant font-medium">
              {sales.length} chiến dịch
            </span>
          )}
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
        ) : (
          <div className="grid gap-4 xl:grid-cols-2">
            {sales.map((sale) => {
              const cfg = STATUS_CONFIG[sale.status] || { label: sale.status, variant: 'neutral' }
              return (
                <div
                  key={sale.id}
                  className="rounded-2xl border border-outline-variant/20 bg-surface-container p-5 space-y-4 shadow-sm hover:border-primary/40 transition-colors"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <h3 className="font-bold text-on-surface text-base">{sale.name}</h3>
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

                  <p className="text-xs text-on-surface-variant">
                    {sale.items_count ?? sale.items?.length ?? 0} phiên bản tham gia
                  </p>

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

      {/* Slow Moving & Inventory Aging Suggestion Modal (YC-09) */}
      <Modal
        open={showSlowMovingModal}
        onClose={() => setShowSlowMovingModal(false)}
        title="Gợi ý sản phẩm bán chậm & Tồn lâu (YC-09)"
        subtitle="Hệ thống tự động phân tích dữ liệu tồn kho để đề xuất các sản phẩm cần xả kho"
        size="lg"
      >
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-3 p-3 rounded-xl bg-surface-container-low border border-outline-variant/20">
            <div className="flex items-center gap-2 text-xs">
              <span className="text-on-surface-variant font-medium">Số ngày không bán:</span>
              <input
                type="number"
                min="1"
                className="w-20 rounded-lg border border-outline-variant/30 bg-surface-container px-2 py-1 text-xs text-on-surface"
                value={slowDays}
                onChange={(e) => setSlowDays(Number(e.target.value))}
              />
            </div>
            <div className="flex items-center gap-2 text-xs">
              <span className="text-on-surface-variant font-medium">Tồn khả dụng tối thiểu:</span>
              <input
                type="number"
                min="1"
                className="w-20 rounded-lg border border-outline-variant/30 bg-surface-container px-2 py-1 text-xs text-on-surface"
                value={slowMinStock}
                onChange={(e) => setSlowMinStock(Number(e.target.value))}
              />
            </div>
            <Button
              variant="primary"
              size="sm"
              onClick={() => loadSlowMoving(slowDays, slowMinStock)}
            >
              Lọc
            </Button>
          </div>

          <div className="max-h-96 overflow-y-auto space-y-2">
            {slowMovingLoading ? (
              <div className="py-12 flex justify-center">
                <Spinner size="lg" />
              </div>
            ) : slowMovingProducts.length === 0 ? (
              <p className="py-12 text-center text-sm text-outline">
                Không có sản phẩm nào thỏa mãn tiêu chí bán chậm trong khoảng thời gian này.
              </p>
            ) : (
              slowMovingProducts.map((prod) => (
                <div
                  key={prod.id}
                  className="flex flex-wrap items-center justify-between gap-4 p-3.5 rounded-xl border border-outline-variant/15 hover:bg-surface-container-high/30 transition-colors"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <h4 className="font-semibold text-on-surface text-sm">{prod.name}</h4>
                      <Badge variant="warning" size="sm">Bán chậm</Badge>
                      {prod.is_long_inventory && (
                        <Badge variant="error" size="sm">
                          Tồn lâu ({prod.stock_age_days} ngày)
                        </Badge>
                      )}
                    </div>
                    <p className="text-xs text-outline mt-1">
                      {prod.category_name} · Tồn khả dụng:{' '}
                      <strong className="text-on-surface">{prod.available_stock}</strong> chiếc · Đã bán: 0
                    </p>
                  </div>
                  <Button
                    variant="outline"
                    size="sm"
                    leftIcon="add"
                    onClick={() => handleAddSlowMovingToCampaign(prod)}
                  >
                    Đưa vào Flash Sale
                  </Button>
                </div>
              ))
            )}
          </div>
        </div>
      </Modal>
    </div>
  )
}
