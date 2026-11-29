// src/features/catalog/exemplar/ProductCatalogExemplarPage.jsx
// MobieX Foundation Exemplar: Client Catalog Page built with ClientProductListBlueprint.
// Demonstrates Flowbite Pro E-Commerce standard: faceted filters, responsive drawer, spec pills.

import { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import axiosClient from '../../../api/axiosClient'
import EP from '../../../api/endpoints'
import { ClientProductListBlueprint } from '../../../blueprints'
import { Checkbox, SpecPill, Button, Icon } from '../../../design-system'
import ProductCard from '../../../components/common/ProductCard'

export default function ProductCatalogExemplarPage() {
  const [searchParams, setSearchParams] = useSearchParams()

  const brandParam = searchParams.get('brand') || ''
  const sortParam = searchParams.get('sort') || 'popular'
  const pageParam = Number(searchParams.get('page')) || 1

  const [products, setProducts] = useState([])
  const [brands, setBrands] = useState([])
  const [meta, setMeta] = useState({ current_page: 1, last_page: 1, total: 0 })
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  // Selected specs in local state for fast interactive filtering
  const [selectedSpecs, setSelectedSpecs] = useState([])

  // Fetch brands
  useEffect(() => {
    axiosClient
      .get(EP.BRANDS)
      .then(({ data }) => {
        const payload = data.data ?? data
        setBrands(Array.isArray(payload) ? payload : [])
      })
      .catch(() => setBrands([]))
  }, [])

  // Fetch products
  const fetchProducts = () => {
    setLoading(true)
    setError('')

    const params = { page: pageParam }
    if (brandParam) params.brand = brandParam
    if (sortParam) params.sort = sortParam

    axiosClient
      .get(EP.PRODUCTS, { params })
      .then(({ data }) => {
        const payload = data.data ?? data
        const list = Array.isArray(payload) ? payload : payload.data ?? []
        setProducts(list)
        setMeta({
          current_page: payload.current_page || 1,
          last_page: payload.last_page || 1,
          total: payload.total || list.length,
        })
      })
      .catch((err) => {
        setError(err.response?.data?.message || err.message || 'Không thể tải danh sách sản phẩm.')
      })
      .finally(() => setLoading(false))
  }

  useEffect(() => {
    fetchProducts()
  }, [brandParam, sortParam, pageParam])

  const updateParam = (key, val) => {
    const next = new URLSearchParams(searchParams)
    if (val) next.set(key, val)
    else next.delete(key)
    next.set('page', '1')
    setSearchParams(next)
  }

  const handleToggleBrand = (brandSlug) => {
    if (brandParam === brandSlug) {
      updateParam('brand', '')
    } else {
      updateParam('brand', brandSlug)
    }
  }

  const handleToggleSpec = (spec) => {
    setSelectedSpecs((prev) =>
      prev.includes(spec) ? prev.filter((s) => s !== spec) : [...prev, spec]
    )
  }

  // Active filter chips
  const activeFilterChips = useMemo(() => {
    const chips = []
    if (brandParam) {
      const b = brands.find((br) => br.slug === brandParam || String(br.id) === brandParam)
      chips.push({
        key: 'brand',
        label: `Thương hiệu: ${b?.name || brandParam}`,
        onRemove: () => updateParam('brand', ''),
      })
    }
    selectedSpecs.forEach((spec) => {
      chips.push({
        key: `spec-${spec}`,
        label: `Cấu hình: ${spec}`,
        onRemove: () => handleToggleSpec(spec),
      })
    });
    return chips
  }, [brandParam, brands, selectedSpecs])

  // Faceted filter sidebar JSX
  const filterSidebar = (
    <div className="space-y-6">
      {/* Brand list */}
      <div>
        <h4 className="text-xs font-bold text-on-surface uppercase tracking-wider mb-3">
          Thương hiệu Flagship
        </h4>
        <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
          {brands.map((b) => {
            const isChecked = brandParam === b.slug || brandParam === String(b.id)
            return (
              <Checkbox
                key={b.id}
                label={b.name}
                checked={isChecked}
                onChange={() => handleToggleBrand(b.slug || String(b.id))}
              />
            )
          })}
        </div>
      </div>

      {/* Hardware Telemetry Specs */}
      <div className="pt-4 border-t border-outline-variant/15">
        <h4 className="text-xs font-bold text-on-surface uppercase tracking-wider mb-3">
          Công nghệ phần cứng
        </h4>
        <div className="flex flex-wrap gap-2">
          {['5G', '120Hz', 'Snapdragon 8 Gen 3', 'Apple A18 Pro', '256GB', '512GB', '1TB'].map((spec) => {
            const active = selectedSpecs.includes(spec)
            return (
              <button
                key={spec}
                type="button"
                onClick={() => handleToggleSpec(spec)}
                className="cursor-pointer"
              >
                <SpecPill label={spec} active={active} />
              </button>
            )
          })}
        </div>
      </div>

      {/* Price Range Presets */}
      <div className="pt-4 border-t border-outline-variant/15">
        <h4 className="text-xs font-bold text-on-surface uppercase tracking-wider mb-3">
          Mức giá
        </h4>
        <div className="space-y-2 text-xs">
          {['Dưới 10 triệu', '10 - 20 triệu', '20 - 30 triệu', 'Trên 30 triệu'].map((range, idx) => (
            <label key={idx} className="flex items-center gap-2 cursor-pointer text-on-surface-variant hover:text-on-surface">
              <input type="radio" name="price_range" className="text-primary focus:ring-primary" />
              <span>{range}</span>
            </label>
          ))}
        </div>
      </div>
    </div>
  )

  return (
    <ClientProductListBlueprint
      title="Điện thoại Flagship & Công nghệ MobieX (Exemplar Blueprint)"
      subtitle="Trang mẫu chuẩn hóa theo Flowbite Pro E-Commerce & MobieX Foundation"
      breadcrumbItems={[
        { label: 'Trang chủ', to: '/' },
        { label: 'Sản phẩm' },
      ]}
      totalCount={meta.total}
      filterSidebar={filterSidebar}
      activeFilterCount={activeFilterChips.length}
      activeFilterChips={activeFilterChips}
      onClearFilters={() => {
        setSelectedSpecs([])
        setSearchParams(new URLSearchParams())
      }}
      currentSort={sortParam}
      onSortChange={(val) => updateParam('sort', val)}
      products={products}
      renderProductCard={(product) => (
        <ProductCard key={product.id} product={product} />
      )}
      loading={loading}
      currentPage={meta.current_page}
      lastPage={meta.last_page}
      onPageChange={(page) => updateParam('page', String(page))}
      error={error}
      onRetry={fetchProducts}
    />
  )
}
