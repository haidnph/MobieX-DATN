// src/features/admin/AdminProductPage.jsx
// Standardized Admin Product Catalog Management powered by AdminDataListBlueprint & MobieX Design System.
// Preserves YC-01 (Product & Variant Management), Bulk Actions, Search, Category/Brand Filtering.

import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import axiosClient from '../../api/axiosClient'
import EP from '../../api/endpoints'
import { formatCurrencyVND } from '../../utils/formatCurrencyVND'
import { useToast } from '../../contexts/ToastContext'
import { AdminDataListBlueprint } from '../../blueprints'
import {
  Button,
  Select,
  Badge,
  ConfirmModal,
  Icon,
} from '../../design-system'
import { resolveImageUrl } from '../../utils/resolveImageUrl'

const STATUS_CONFIG = {
  active:       { label: 'Đang kinh doanh',   variant: 'success' },
  draft:        { label: 'Bản nháp',          variant: 'neutral' },
  inactive:     { label: 'Ngừng kinh doanh',  variant: 'warning' },
  out_of_stock: { label: 'Hết hàng',          variant: 'error' },
}

const STATUS_TABS = [
  { key: '',             label: 'Tất cả' },
  { key: 'active',       label: 'Đang kinh doanh' },
  { key: 'inactive',     label: 'Ngừng kinh doanh' },
  { key: 'draft',        label: 'Bản nháp' },
  { key: 'out_of_stock', label: 'Hết hàng' },
]

export default function AdminProductPage() {
  const navigate = useNavigate()
  const { showToast } = useToast()
  const [searchParams, setSearchParams] = useSearchParams()

  const qParam = searchParams.get('q') || ''
  const actionParam = searchParams.get('action') || ''

  const [products, setProducts] = useState([])
  const [brands, setBrands] = useState([])
  const [categories, setCategories] = useState([])
  const [meta, setMeta] = useState({ current_page: 1, last_page: 1, total: 0 })
  const [loading, setLoading] = useState(true)

  // Filters
  const [search, setSearch] = useState(qParam)
  const [statusFilter, setStatusFilter] = useState('')
  const [brandFilter, setBrandFilter] = useState('')
  const [categoryFilter, setCategoryFilter] = useState('')
  const [page, setPage] = useState(1)

  // Bulk actions selection
  const [selectedIds, setSelectedIds] = useState([])
  const [bulkLoading, setBulkLoading] = useState(false)
  const [bulkDeleteConfirmOpen, setBulkDeleteConfirmOpen] = useState(false)

  // Single delete dialog
  const [deleteTarget, setDeleteTarget] = useState(null)
  const [deleting, setDeleting] = useState(false)

  // If query action=create, redirect to dedicated create page
  useEffect(() => {
    if (actionParam === 'create') {
      navigate('/admin/products/create', { replace: true })
    }
  }, [actionParam, navigate])

  // Fetch brands & categories for filter dropdowns
  useEffect(() => {
    Promise.allSettled([
      axiosClient.get(EP.BRANDS),
      axiosClient.get(EP.CATEGORIES),
    ]).then(([bRes, cRes]) => {
      if (bRes.status === 'fulfilled') {
        const bData = bRes.value.data.data ?? bRes.value.data
        setBrands(Array.isArray(bData) ? bData : bData?.data ?? [])
      }
      if (cRes.status === 'fulfilled') {
        const cData = cRes.value.data.data ?? cRes.value.data
        setCategories(Array.isArray(cData) ? cData : cData?.data ?? [])
      }
    })
  }, [])

  const fetchProducts = () => {
    setLoading(true)
    const params = { page, per_page: 10 }
    if (search.trim()) params.search = search.trim()
    if (statusFilter) params.status = statusFilter
    if (brandFilter) params.brand_id = brandFilter
    if (categoryFilter) params.category_id = categoryFilter

    axiosClient
      .get(EP.PRODUCTS, { params })
      .then(({ data }) => {
        let items = []
        let current_page = 1
        let last_page = 1
        let total = 0

        const payload = data.data ?? data
        if (Array.isArray(payload)) {
          items = payload
          total = payload.length
        } else if (payload && Array.isArray(payload.data)) {
          items = payload.data
          current_page = payload.current_page ?? 1
          last_page = payload.last_page ?? 1
          total = payload.total ?? items.length
        }

        setProducts(items)
        setMeta({ current_page, last_page, total })
      })
      .catch((err) => showToast(err.message || 'Không thể tải danh sách sản phẩm', 'error'))
      .finally(() => setLoading(false))
  }

  useEffect(() => {
    fetchProducts()
  }, [page, statusFilter, brandFilter, categoryFilter])

  const handleSearchSubmit = () => {
    setPage(1)
    fetchProducts()
  }

  const activeFilters = useMemo(() => {
    const list = []
    if (statusFilter) {
      list.push({
        key: 'status',
        label: `Trạng thái: ${STATUS_CONFIG[statusFilter]?.label || statusFilter}`,
        onRemove: () => {
          setStatusFilter('')
          setPage(1)
        },
      })
    }
    if (search.trim()) {
      list.push({
        key: 'search',
        label: `Tìm: "${search.trim()}"`,
        onRemove: () => {
          setSearch('')
          setPage(1)
        },
      })
    }
    if (categoryFilter) {
      const cat = categories.find((c) => String(c.id) === String(categoryFilter))
      list.push({
        key: 'category',
        label: `Danh mục: ${cat?.name || categoryFilter}`,
        onRemove: () => {
          setCategoryFilter('')
          setPage(1)
        },
      })
    }
    if (brandFilter) {
      const br = brands.find((b) => String(b.id) === String(brandFilter))
      list.push({
        key: 'brand',
        label: `Thương hiệu: ${br?.name || brandFilter}`,
        onRemove: () => {
          setBrandFilter('')
          setPage(1)
        },
      })
    }
    return list
  }, [statusFilter, search, categoryFilter, brandFilter, categories, brands])

  const handleClearFilters = () => {
    setSearch('')
    setStatusFilter('')
    setCategoryFilter('')
    setBrandFilter('')
    setPage(1)
  }

  // Selection handlers
  const handleToggleRow = (id) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    )
  }

  const handleToggleAll = () => {
    const currentIds = products.map((p) => p.id)
    const isAll = currentIds.every((id) => selectedIds.includes(id))
    if (isAll) {
      setSelectedIds((prev) => prev.filter((id) => !currentIds.includes(id)))
    } else {
      setSelectedIds((prev) => Array.from(new Set([...prev, ...currentIds])))
    }
  }

  // Single discontinue handler (soft-discontinue preserving orders & inventory history)
  const handleDelete = async () => {
    if (!deleteTarget) return
    setDeleting(true)
    try {
      const res = await axiosClient.delete(EP.ADMIN_PRODUCT_DETAIL(deleteTarget.id))
      const warnings = res.data?.warnings ?? []
      const msg = res.data?.message || 'Đã ngừng kinh doanh sản phẩm thành công!'
      showToast(msg, warnings.length > 0 ? 'warning' : 'success')
      setDeleteTarget(null)
      fetchProducts()
    } catch (err) {
      showToast(err.response?.data?.message || err.message || 'Không thể ngừng kinh doanh sản phẩm', 'error')
    } finally {
      setDeleting(false)
    }
  }

  // Single restore handler (validates brand, category, variants, price & stock)
  const [restoringId, setRestoringId] = useState(null)
  const handleRestore = async (product) => {
    setRestoringId(product.id)
    try {
      const { data } = await axiosClient.post(EP.ADMIN_PRODUCT_RESTORE(product.id))
      showToast(data.message || `Đã khôi phục kinh doanh "${product.name}"`, 'success')
      fetchProducts()
    } catch (err) {
      showToast(err.response?.data?.message || err.message || 'Sản phẩm chưa đủ điều kiện khôi phục kinh doanh', 'error')
    } finally {
      setRestoringId(null)
    }
  }

  // Bulk status update
  const handleBulkStatus = async (status) => {
    if (selectedIds.length === 0) return
    setBulkLoading(true)
    try {
      const { data } = await axiosClient.post(EP.ADMIN_PRODUCTS_BULK_STATUS, {
        ids: selectedIds,
        status,
      })
      const failedCount = Number(data.failed_count ?? 0)
      if (failedCount > 0) {
        const firstReasons = (data.failed || []).slice(0, 2).map((f) => `${f.name}: ${f.reason}`).join(' | ')
        showToast(`${data.message} (${firstReasons})`, 'warning')
      } else {
        showToast(data.message || `Đã cập nhật trạng thái cho ${selectedIds.length} sản phẩm thành công!`, 'success')
      }
      setSelectedIds([])
      fetchProducts()
    } catch (err) {
      showToast(err.response?.data?.message || 'Lỗi khi cập nhật hàng loạt', 'error')
    } finally {
      setBulkLoading(false)
    }
  }

  // Bulk discontinue
  const handleBulkDelete = async () => {
    if (selectedIds.length === 0) return
    setBulkLoading(true)
    try {
      const { data } = await axiosClient.post(EP.ADMIN_PRODUCTS_BULK_DELETE, {
        ids: selectedIds,
      })
      const warnings = data.warnings ?? []
      showToast(
        warnings.length > 0 ? `${data.message} Lưu ý: ${warnings[0]}` : (data.message || `Đã ngừng kinh doanh ${selectedIds.length} sản phẩm!`),
        warnings.length > 0 ? 'warning' : 'success',
      )
      setSelectedIds([])
      setBulkDeleteConfirmOpen(false)
      fetchProducts()
    } catch (err) {
      showToast(err.response?.data?.message || 'Lỗi khi ngừng kinh doanh hàng loạt', 'error')
    } finally {
      setBulkLoading(false)
    }
  }

  const columns = [
    {
      key: 'product',
      header: 'Sản phẩm',
      render: (p) => {
        const primaryImg = p.images?.find((img) => img.is_primary) || p.images?.[0]
        const rawImg = primaryImg?.image_url || primaryImg?.image_path || p.thumbnail || p.image_url
        const displayImg = resolveImageUrl(rawImg)

        return (
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-xl bg-surface-container-low flex items-center justify-center overflow-hidden shrink-0 border border-outline-variant/20">
              {displayImg ? (
                <img
                  src={displayImg}
                  alt={p.name}
                  className="w-full h-full object-cover"
                  onError={(e) => {
                    e.target.onerror = null
                    e.target.style.display = 'none'
                  }}
                />
              ) : (
                <Icon name="image" size="sm" className="text-outline" />
              )}
            </div>
            <div className="min-w-0">
              <Link
                to={`/products/${p.slug || p.id}`}
                target="_blank"
                className="font-semibold text-on-surface hover:text-primary transition-colors line-clamp-1 block"
              >
                {p.name}
              </Link>
              <p className="text-xs text-outline font-mono truncate">{p.slug}</p>
            </div>
          </div>
        )
      },
    },
    {
      key: 'taxonomy',
      header: 'Phân loại',
      render: (p) => (
        <div>
          <p className="text-xs font-semibold text-primary">{p.brand?.name || '—'}</p>
          <p className="text-xs text-on-surface-variant">{p.category?.name || '—'}</p>
        </div>
      ),
    },
    {
      key: 'price',
      header: 'Giá bán',
      align: 'right',
      render: (p) => {
        const variants = p.variants ?? []
        const firstVar = variants[0]
        const price = firstVar?.price ?? p.min_price ?? p.price ?? 0
        return (
          <span className="font-extrabold text-on-surface tabular-nums">
            {formatCurrencyVND(price)}
          </span>
        )
      },
    },
    {
      key: 'variants',
      header: 'Biến thể',
      align: 'center',
      render: (p) => (
        <span className="px-2 py-0.5 rounded-full bg-surface-container-high text-xs font-mono font-bold text-on-surface">
          {(p.variants ?? []).length}
        </span>
      ),
    },
    {
      key: 'status',
      header: 'Trạng thái',
      align: 'center',
      render: (p) => {
        const cfg = STATUS_CONFIG[p.status] || { label: p.status, variant: 'neutral' }
        return (
          <Badge variant={cfg.variant} size="sm">
            {cfg.label}
          </Badge>
        )
      },
    },
    {
      key: 'actions',
      header: 'Thao tác',
      align: 'right',
      render: (p) => (
        <div className="flex items-center justify-end gap-1.5 whitespace-nowrap">
          <Link
            to={`/admin/products/${p.id}/edit`}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-surface-container-high hover:bg-primary hover:text-on-primary transition-all text-xs font-semibold text-on-surface border border-outline-variant/30"
          >
            <Icon name="edit" size="xs" />
            <span>Sửa</span>
          </Link>
          {p.status === 'inactive' ? (
            <Button
              variant="ghost"
              size="sm"
              className="text-secondary hover:bg-secondary/15 px-2 py-1.5 text-xs font-semibold"
              onClick={() => handleRestore(p)}
              loading={restoringId === p.id}
              title="Khôi phục kinh doanh"
            >
              <Icon name="play_circle" size="xs" />
              <span className="ml-1">Khôi phục</span>
            </Button>
          ) : (
            <Button
              variant="ghost"
              size="sm"
              className="text-warning hover:bg-warning/15 p-1.5"
              onClick={() => setDeleteTarget(p)}
              title="Ngừng kinh doanh"
            >
              <Icon name="pause_circle" size="xs" />
            </Button>
          )}
        </div>
      ),
    },
  ]

  // Filter controls JSX
  const filterControls = (
    <div className="flex flex-col md:flex-row items-stretch md:items-center gap-2.5">
      <div className="w-full md:w-48">
        <Select
          value={categoryFilter}
          onChange={(e) => {
            setCategoryFilter(e.target.value)
            setPage(1)
          }}
          options={[
            { value: '', label: 'Tất cả danh mục' },
            ...categories.map((c) => ({ value: String(c.id), label: c.name })),
          ]}
        />
      </div>

      <div className="w-full md:w-48">
        <Select
          value={brandFilter}
          onChange={(e) => {
            setBrandFilter(e.target.value)
            setPage(1)
          }}
          options={[
            { value: '', label: 'Tất cả thương hiệu' },
            ...brands.map((b) => ({ value: String(b.id), label: b.name })),
          ]}
        />
      </div>
    </div>
  )

  return (
    <>
      <AdminDataListBlueprint
        title="Quản lý sản phẩm"
        subtitle={loading ? 'Đang tải danh sách sản phẩm...' : `Danh mục sản phẩm, biến thể và phân loại thiết bị (${meta.total} sản phẩm)`}
        breadcrumbItems={[
          { label: 'Admin', to: '/admin' },
          { label: 'Sản phẩm' },
        ]}
        primaryAction={
          <Button as={Link} to="/admin/products/create" variant="primary" size="sm" leftIcon="add">
            Thêm sản phẩm
          </Button>
        }
        tabs={STATUS_TABS}
        activeTab={statusFilter}
        onTabChange={(key) => {
          setStatusFilter(key)
          setPage(1)
        }}
        searchValue={search}
        onSearchChange={setSearch}
        onSearchSubmit={handleSearchSubmit}
        searchPlaceholder="Tìm kiếm theo tên sản phẩm, slug..."
        filterControls={filterControls}
        activeFilters={activeFilters}
        onClearFilters={handleClearFilters}
        // Selection & Bulk Actions
        selectable
        selectedKeys={selectedIds}
        selectedCount={selectedIds.length}
        onSelectRow={handleToggleRow}
        onSelectAll={handleToggleAll}
        onClearSelection={() => setSelectedIds([])}
        bulkActions={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="primary"
              size="sm"
              leftIcon="visibility"
              onClick={() => handleBulkStatus('active')}
              disabled={bulkLoading}
            >
              Khôi phục kinh doanh
            </Button>
            <Button
              variant="outline"
              size="sm"
              leftIcon="visibility_off"
              className="text-amber-700 dark:text-amber-300 border-amber-500/40 hover:bg-amber-500/10"
              onClick={() => setBulkDeleteConfirmOpen(true)}
              disabled={bulkLoading}
            >
              Ngừng kinh doanh ({selectedIds.length})
            </Button>
          </div>
        }
        // Table Data
        columns={columns}
        data={products}
        keyField="id"
        loading={loading}
        currentPage={meta.current_page}
        lastPage={meta.last_page}
        total={meta.total}
        onPageChange={setPage}
        emptyMessage="Không tìm thấy sản phẩm nào phù hợp với bộ lọc."
      />

      {/* Single Discontinue Confirmation */}
      <ConfirmModal
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
        title="Ngừng kinh doanh sản phẩm"
        message={`Bạn có chắc muốn ngừng kinh doanh sản phẩm "${deleteTarget?.name}" không? Sản phẩm sẽ bị ẩn khỏi cửa hàng và chương trình khuyến mãi mới, nhưng toàn bộ lịch sử đơn hàng, đánh giá và tồn kho vẫn được giữ nguyên.`}
        confirmText="Xác nhận ngừng kinh doanh"
        variant="warning"
        loading={deleting}
      />

      {/* Bulk Discontinue Confirmation */}
      <ConfirmModal
        open={bulkDeleteConfirmOpen}
        onClose={() => setBulkDeleteConfirmOpen(false)}
        onConfirm={handleBulkDelete}
        title="Ngừng kinh doanh hàng loạt"
        message={`Bạn có chắc muốn chuyển ${selectedIds.length} sản phẩm đã chọn sang trạng thái Ngừng kinh doanh không? Lịch sử đơn hàng và tồn kho sẽ được bảo toàn.`}
        confirmText={`Ngừng kinh doanh ${selectedIds.length} sản phẩm`}
        variant="warning"
        loading={bulkLoading}
      />
    </>
  )
}
