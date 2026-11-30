// src/features/catalog/ProductListPage.jsx
// Browse & filter product catalog with URL-synced multi-faceted filters, sorting, and categories.
// Standardized using ClientProductListBlueprint & MobieX Design System.

import { useEffect, useState, useCallback, useMemo } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import axiosClient from '../../api/axiosClient'
import EP from '../../api/endpoints'
import useDebounce from '../../hooks/useDebounce'
import { ClientProductListBlueprint } from '../../blueprints'
import { Checkbox, Button, Icon, Input } from '../../design-system'
import ProductCard from '../../components/common/ProductCard'

// ── Filter Presets ───────────────────────────────────────────────────────────
const PRICE_RANGES = [
  { label: 'Dưới 5 triệu', min: 0, max: 5000000, key: 'under5m' },
  { label: '5 – 10 triệu', min: 5000000, max: 10000000, key: '5to10m' },
  { label: '10 – 20 triệu', min: 10000000, max: 20000000, key: '10to20m' },
  { label: 'Trên 20 triệu', min: 20000000, max: null, key: 'over20m' },
]

const SORT_OPTIONS = [
  { value: 'relevance', label: 'Độ liên quan' },
  { value: 'newest', label: 'Mới nhất' },
  { value: 'popular', label: 'Phổ biến / Đánh giá' },
  { value: 'price_asc', label: 'Giá: Thấp đến Cao' },
  { value: 'price_desc', label: 'Giá: Cao đến Thấp' },
  { value: 'name_asc', label: 'Tên: A → Z' },
  { value: 'name_desc', label: 'Tên: Z → A' },
]

// ── Main Page Component ──────────────────────────────────────────────────────
export default function ProductListPage() {
  const [searchParams, setSearchParams] = useSearchParams()

  // Filter state from URL
  const categoryIdParam = searchParams.get('category_id') || ''
  const brandIdParam = searchParams.get('brand_id') || ''
  const qParam = searchParams.get('q') || ''
  const defaultSort = qParam ? 'relevance' : 'newest'
  const sortByParam = searchParams.get('sort_by') || defaultSort
  const priceKeyParam = searchParams.get('price_key') || ''
  const pageParam = parseInt(searchParams.get('page') || '1', 10)

  const [searchInput, setSearchInput] = useState(qParam)
  const debouncedSearch = useDebounce(searchInput, 400)

  const [selectedBrands, setSelectedBrands] = useState(() =>
    brandIdParam ? brandIdParam.split(',').filter(Boolean) : []
  )
  const [selectedPrice, setSelectedPrice] = useState(priceKeyParam)
  const [selectedSort, setSelectedSort] = useState(sortByParam)
  const [selectedCategory, setSelectedCategory] = useState(categoryIdParam)
  const [detectedIntent, setDetectedIntent] = useState(null)

  const [brands, setBrands] = useState([])
  const [categories, setCategories] = useState([])
  const [products, setProducts] = useState([])
  const [meta, setMeta] = useState({ total: 0, last_page: 1 })
  const [loading, setLoading] = useState(true)
  const [productsError, setProductsError] = useState('')
  const [reloadKey, setReloadKey] = useState(0)
  const [brandsLoading, setBrandsLoading] = useState(true)
  const [catsLoading, setCatsLoading] = useState(true)
  const [brandSearch, setBrandSearch] = useState('')

  // Sync state if URL changes externally
  useEffect(() => {
    setSelectedCategory(categoryIdParam)
  }, [categoryIdParam])

  useEffect(() => {
    setSelectedBrands(brandIdParam ? brandIdParam.split(',').filter(Boolean) : [])
  }, [brandIdParam])

  useEffect(() => {
    setSelectedPrice(priceKeyParam)
  }, [priceKeyParam])

  useEffect(() => {
    setSelectedSort(sortByParam)
  }, [sortByParam])

  useEffect(() => {
    setSearchInput(qParam)
  }, [qParam])

  // Fetch Categories
  useEffect(() => {
    let mounted = true
    const controller = new AbortController()
    setCatsLoading(true)
    axiosClient
      .get(EP.CATEGORIES, { signal: controller.signal })
      .then(({ data }) => {
        if (!mounted) return
        const list = Array.isArray(data.data) ? data.data : Array.isArray(data) ? data : []
        setCategories(list)
      })
      .catch((err) => {
        if (err?.code !== 'ERR_CANCELED' && err?.name !== 'CanceledError') {
          console.error('Lỗi tải danh mục:', err)
        }
      })
      .finally(() => {
        if (mounted) setCatsLoading(false)
      })
    return () => {
      mounted = false
      controller.abort()
    }
  }, [])

  // Fetch Brands
  useEffect(() => {
    let mounted = true
    const controller = new AbortController()
    setBrandsLoading(true)
    axiosClient
      .get(EP.BRANDS, { signal: controller.signal })
      .then(({ data }) => {
        if (!mounted) return
        const list = Array.isArray(data.data) ? data.data : Array.isArray(data) ? data : []
        setBrands(list)
      })
      .catch((err) => {
        if (err?.code !== 'ERR_CANCELED' && err?.name !== 'CanceledError') {
          console.error('Lỗi tải thương hiệu:', err)
        }
      })
      .finally(() => {
        if (mounted) setBrandsLoading(false)
      })
    return () => {
      mounted = false
      controller.abort()
    }
  }, [])

  // Update URL helper
  const updateUrl = useCallback(
    (overrides = {}) => {
      const nextParams = new URLSearchParams(searchParams)

      const merged = {
        category_id: selectedCategory,
        brand_id: selectedBrands.join(','),
        sort_by: selectedSort,
        price_key: selectedPrice,
        q: searchInput,
        page: pageParam,
        ...overrides,
      }

      Object.entries(merged).forEach(([k, v]) => {
        if (v === '' || v === null || v === undefined) {
          nextParams.delete(k)
        } else {
          nextParams.set(k, String(v))
        }
      })

      if (overrides.page === undefined && !('page' in overrides)) {
        nextParams.set('page', '1')
      }

      setSearchParams(nextParams)
    },
    [searchParams, setSearchParams, selectedCategory, selectedBrands, selectedSort, selectedPrice, searchInput, pageParam]
  )

  // Fetch Products based on URL query
  useEffect(() => {
    let mounted = true
    const controller = new AbortController()
    setLoading(true)
    setProductsError('')

    const params = {
      page: pageParam,
      per_page: 12,
    }

    if (categoryIdParam) params.category_id = categoryIdParam
    if (brandIdParam) params.brand_id = brandIdParam
    if (sortByParam) params.sort_by = sortByParam
    if (qParam) params.q = qParam

    if (priceKeyParam) {
      const range = PRICE_RANGES.find((r) => r.key === priceKeyParam)
      if (range) {
        if (range.min !== null) params.min_price = range.min
        if (range.max !== null) params.max_price = range.max
      }
    }

    axiosClient
      .get(EP.PRODUCTS, { params, signal: controller.signal })
      .then(({ data }) => {
        if (!mounted) return
        const productList = data.data?.data ?? data.data ?? data ?? []
        setProducts(Array.isArray(productList) ? productList : [])

        if (data.detected_intent) {
          setDetectedIntent(data.detected_intent)
        } else {
          setDetectedIntent(null)
        }

        const total = data.data?.total ?? data.total ?? (Array.isArray(productList) ? productList.length : 0)
        const last_page = data.data?.last_page ?? data.last_page ?? 1
        setMeta({ total, last_page })
      })
      .catch((err) => {
        if (!mounted || err?.code === 'ERR_CANCELED' || err?.name === 'CanceledError') return
        console.error('Lỗi tải sản phẩm:', err)
        setProducts([])
        setMeta({ total: 0, last_page: 1 })
        setProductsError(err.message || 'Không thể tải danh sách sản phẩm.')
      })
      .finally(() => {
        if (mounted) setLoading(false)
      })

    return () => {
      mounted = false
      controller.abort()
    }
  }, [categoryIdParam, brandIdParam, sortByParam, priceKeyParam, qParam, pageParam, reloadKey])

  // Filter Handlers
  const handleCategorySelect = (catId) => {
    const next = String(catId) === selectedCategory ? '' : String(catId)
    setSelectedCategory(next)
    updateUrl({ category_id: next, page: 1 })
  }

  const handleBrandToggle = (brandId) => {
    const strId = String(brandId)
    const next = selectedBrands.includes(strId)
      ? selectedBrands.filter((id) => id !== strId)
      : [...selectedBrands, strId]
    setSelectedBrands(next)
    updateUrl({ brand_id: next.join(','), page: 1 })
  }

  const handlePriceToggle = (key) => {
    const next = selectedPrice === key ? '' : key
    setSelectedPrice(next)
    updateUrl({ price_key: next, page: 1 })
  }

  const handleSortChange = (val) => {
    setSelectedSort(val)
    updateUrl({ sort_by: val, page: 1 })
  }

  const clearAllFilters = () => {
    setSelectedCategory('')
    setSelectedBrands([])
    setSelectedPrice('')
    setSearchInput('')
    setSearchParams({})
  }

  // Active Category Name
  const activeCategoryName = useMemo(() => {
    if (!selectedCategory) return null
    for (const cat of categories) {
      if (String(cat.id) === selectedCategory) return cat.name
      if (cat.children) {
        const found = cat.children.find((ch) => String(ch.id) === selectedCategory)
        if (found) return found.name
      }
    }
    return null
  }, [categories, selectedCategory])

  // Active Filter Chips
  const activeFilterChips = useMemo(() => {
    const chips = []

    if (activeCategoryName) {
      chips.push({
        key: 'cat',
        label: `Danh mục: ${activeCategoryName}`,
        onRemove: () => handleCategorySelect(selectedCategory),
      })
    }

    selectedBrands.forEach((bId) => {
      const br = brands.find((b) => String(b.id) === bId)
      if (br) {
        chips.push({
          key: `brand-${bId}`,
          label: `Thương hiệu: ${br.name}`,
          onRemove: () => handleBrandToggle(bId),
        })
      }
    })

    if (selectedPrice) {
      const r = PRICE_RANGES.find((p) => p.key === selectedPrice)
      if (r) {
        chips.push({
          key: 'price',
          label: `Mức giá: ${r.label}`,
          onRemove: () => handlePriceToggle(selectedPrice),
        })
      }
    }

    if (debouncedSearch) {
      chips.push({
        key: 'q',
        label: `Từ khóa: "${debouncedSearch}"`,
        onRemove: () => {
          setSearchInput('')
          updateUrl({ q: '', page: 1 })
        },
      })
    }

    return chips
  }, [activeCategoryName, selectedCategory, selectedBrands, brands, selectedPrice, debouncedSearch, updateUrl])

  const activeFilterCount = activeFilterChips.length

  const filteredBrands = useMemo(() => {
    if (!brandSearch.trim()) return brands
    const q = brandSearch.trim().toLowerCase()
    return brands.filter((b) => (b.name || '').toLowerCase().includes(q))
  }, [brands, brandSearch])

  // ── Filter Sidebar Slot ──────────────────────────────────────────────────────
  const filterSidebar = (
    <div className="space-y-5">
      {/* Search Term Filter */}
      <div className="p-4 rounded-2xl bg-surface-container border border-outline-variant/15 space-y-2">
        <label className="text-xs font-bold text-on-surface flex items-center gap-1.5">
          <Icon name="search" size="xs" className="text-primary" />
          <span>Tìm kiếm nhanh</span>
        </label>
        <Input
          value={searchInput}
          onChange={(e) => setSearchInput(e.target.value)}
          placeholder="Tên máy, hãng, SKU..."
          icon="search"
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              updateUrl({ q: searchInput, page: 1 })
            }
          }}
          onClear={searchInput ? () => { setSearchInput(''); updateUrl({ q: '', page: 1 }) } : undefined}
        />
      </div>

      {/* Categories Selector */}
      <div className="p-4 rounded-2xl bg-surface-container border border-outline-variant/15 space-y-3">
        <div className="flex items-center justify-between">
          <span className="text-xs font-bold text-on-surface flex items-center gap-1.5 uppercase tracking-wider">
            <Icon name="category" size="xs" className="text-primary" />
            <span>Danh mục</span>
          </span>
          {selectedCategory && (
            <button
              type="button"
              onClick={() => handleCategorySelect(selectedCategory)}
              className="text-[10px] text-error hover:underline cursor-pointer font-semibold"
            >
              Bỏ chọn
            </button>
          )}
        </div>

        {catsLoading ? (
          <div className="space-y-2 animate-pulse">
            <div className="h-4 bg-surface-container-high rounded" />
            <div className="h-4 bg-surface-container-high rounded" />
          </div>
        ) : (
          <div className="space-y-1.5">
            <button
              type="button"
              onClick={() => {
                setSelectedCategory('')
                updateUrl({ category_id: '', page: 1 })
              }}
              className={[
                'w-full text-left px-3 py-1.5 rounded-xl text-xs font-medium transition-all flex items-center justify-between cursor-pointer',
                !selectedCategory
                  ? 'bg-primary text-on-primary font-bold shadow-xs'
                  : 'text-on-surface-variant hover:bg-surface-container-high hover:text-on-surface',
              ].join(' ')}
            >
              <span>Tất cả danh mục</span>
              {!selectedCategory && <Icon name="check" size="xs" />}
            </button>

            {categories.map((cat) => {
              const isParentActive = selectedCategory === String(cat.id)
              return (
                <div key={cat.id} className="rounded-xl overflow-hidden">
                  <button
                    type="button"
                    onClick={() => handleCategorySelect(cat.id)}
                    className={[
                      'w-full text-left px-3 py-1.5 rounded-xl text-xs font-semibold transition-all flex items-center justify-between cursor-pointer',
                      isParentActive
                        ? 'bg-primary-container text-on-primary-container font-bold shadow-xs'
                        : 'text-on-surface hover:bg-surface-container-high',
                    ].join(' ')}
                  >
                    <span className="truncate">{cat.name}</span>
                    {isParentActive && <Icon name="check" size="xs" />}
                  </button>

                  {cat.children && cat.children.length > 0 && (
                    <div className="pl-3 py-1 space-y-0.5">
                      {cat.children.map((child) => {
                        const active = selectedCategory === String(child.id)
                        return (
                          <button
                            key={child.id}
                            type="button"
                            onClick={() => handleCategorySelect(child.id)}
                            className={[
                              'w-full text-left px-2.5 py-1 rounded-lg text-[11px] transition-all flex items-center justify-between cursor-pointer',
                              active
                                ? 'bg-primary text-on-primary font-bold'
                                : 'text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high',
                            ].join(' ')}
                          >
                            <span className="truncate">• {child.name}</span>
                            {active && <Icon name="check" size="xs" />}
                          </button>
                        )
                      })}
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        )}
      </div>

      {/* Brands Selector */}
      <div className="p-4 rounded-2xl bg-surface-container border border-outline-variant/15 space-y-3">
        <div className="flex items-center justify-between">
          <span className="text-xs font-bold text-on-surface flex items-center gap-1.5 uppercase tracking-wider">
            <Icon name="verified" size="xs" className="text-primary" />
            <span>Thương hiệu</span>
          </span>
          {selectedBrands.length > 0 && (
            <button
              type="button"
              onClick={() => {
                setSelectedBrands([])
                updateUrl({ brand_id: '', page: 1 })
              }}
              className="text-[10px] text-error hover:underline cursor-pointer font-semibold"
            >
              Bỏ chọn ({selectedBrands.length})
            </button>
          )}
        </div>

        {brands.length > 8 && (
          <Input
            value={brandSearch}
            onChange={(e) => setBrandSearch(e.target.value)}
            placeholder="Lọc hãng..."
            icon="search"
            size="sm"
          />
        )}

        {brandsLoading ? (
          <div className="space-y-2 animate-pulse">
            <div className="h-4 bg-surface-container-high rounded" />
            <div className="h-4 bg-surface-container-high rounded" />
          </div>
        ) : (
          <div className="space-y-1.5 max-h-56 overflow-y-auto pr-1">
            {filteredBrands.map((brand) => {
              const isChecked = selectedBrands.includes(String(brand.id))
              return (
                <div
                  key={brand.id}
                  onClick={() => handleBrandToggle(brand.id)}
                  className="flex items-center gap-2 py-1 px-1.5 rounded-lg hover:bg-surface-container-high cursor-pointer select-none"
                >
                  <Checkbox
                    checked={isChecked}
                    onChange={() => handleBrandToggle(brand.id)}
                  />
                  <span className={`text-xs ${isChecked ? 'font-bold text-primary' : 'text-on-surface-variant'}`}>
                    {brand.name}
                  </span>
                </div>
              )
            })}
          </div>
        )}
      </div>

      {/* Price Ranges */}
      <div className="p-4 rounded-2xl bg-surface-container border border-outline-variant/15 space-y-3">
        <div className="flex items-center justify-between">
          <span className="text-xs font-bold text-on-surface flex items-center gap-1.5 uppercase tracking-wider">
            <Icon name="payments" size="xs" className="text-primary" />
            <span>Mức giá</span>
          </span>
          {selectedPrice && (
            <button
              type="button"
              onClick={() => handlePriceToggle(selectedPrice)}
              className="text-[10px] text-error hover:underline cursor-pointer font-semibold"
            >
              Bỏ chọn
            </button>
          )}
        </div>

        <div className="space-y-1">
          {PRICE_RANGES.map((range) => {
            const isSelected = selectedPrice === range.key
            return (
              <button
                key={range.key}
                type="button"
                onClick={() => handlePriceToggle(range.key)}
                className={[
                  'w-full text-left px-3 py-2 rounded-xl text-xs font-medium transition-all flex items-center justify-between cursor-pointer',
                  isSelected
                    ? 'bg-secondary-container text-on-secondary-container font-bold shadow-xs'
                    : 'text-on-surface-variant hover:bg-surface-container-high hover:text-on-surface',
                ].join(' ')}
              >
                <span>{range.label}</span>
                {isSelected && <Icon name="check" size="xs" className="text-secondary" />}
              </button>
            )
          })}
        </div>
      </div>
    </div>
  )

  return (
    <ClientProductListBlueprint
      title={debouncedSearch ? `Kết quả tìm kiếm cho "${debouncedSearch}"` : (activeCategoryName || 'Khám phá điện thoại & thiết bị')}
      subtitle={`Tìm thấy ${meta.total} sản phẩm công nghệ chính hãng`}
      breadcrumbItems={[
        { label: 'Trang chủ', to: '/' },
        { label: 'Sản phẩm', to: '/products' },
        ...(activeCategoryName ? [{ label: activeCategoryName }] : []),
      ]}
      totalCount={meta.total}
      filterSidebar={filterSidebar}
      activeFilterCount={activeFilterCount}
      activeFilterChips={activeFilterChips}
      onClearFilters={clearAllFilters}
      sortOptions={SORT_OPTIONS}
      currentSort={selectedSort}
      onSortChange={handleSortChange}
      products={products}
      renderProductCard={(p) => (
        <ProductCard
          key={p.id}
          product={p}
          imagePriority={products[0]?.id === p.id}
        />
      )}
      loading={loading}
      error={productsError}
      onRetry={() => setReloadKey((current) => current + 1)}
      currentPage={pageParam}
      lastPage={meta.last_page}
      onPageChange={(p) => updateUrl({ page: p })}
    />
  )
}
