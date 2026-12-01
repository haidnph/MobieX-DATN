// src/blueprints/client/ClientProductListBlueprint.jsx
// Standardized Client Product Listing & Catalog Page Blueprint (Flowbite Pro E-Commerce pattern).

import { useState } from 'react'
import { Breadcrumb, Pagination } from '../../design-system/Navigation'
import Button from '../../design-system/Button'
import Icon from '../../design-system/Icon'
import Drawer from '../../design-system/Drawer'
import { SkeletonCard, EmptyState, ErrorState } from '../../design-system/States'

/**
 * @param {{
 *   title: string,
 *   subtitle?: string,
 *   breadcrumbItems?: Array<{ label: string, to?: string }>,
 *   totalCount?: number,
 *   // Filter Sidebar
 *   filterSidebar: React.ReactNode,
 *   activeFilterCount?: number,
 *   activeFilterChips?: Array<{ key: string, label: string, onRemove: () => void }>,
 *   onClearFilters?: () => void,
 *   // Sort controls
 *   sortOptions?: Array<{ value: string, label: string }>,
 *   currentSort?: string,
 *   onSortChange?: (val: string) => void,
 *   // Products Grid
 *   products: Array<any>,
 *   renderProductCard: (product: any, idx: number) => React.ReactNode,
 *   loading?: boolean,
 *   // Pagination
 *   currentPage?: number,
 *   lastPage?: number,
 *   onPageChange?: (p: number) => void,
 *   // Error & Retry
 *   error?: string,
 *   onRetry?: () => void,
 *   emptyMessage?: string,
 *   children?: React.ReactNode,
 * }} props
 */
export default function ClientProductListBlueprint({
  title = 'Danh sách điện thoại',
  subtitle,
  breadcrumbItems = [],
  totalCount,
  filterSidebar,
  activeFilterCount = 0,
  activeFilterChips = [],
  onClearFilters,
  sortOptions = [
    { value: 'popular', label: 'Phổ biến nhất' },
    { value: 'price_asc', label: 'Giá tăng dần' },
    { value: 'price_desc', label: 'Giá giảm dần' },
    { value: 'newest', label: 'Mới ra mắt' },
  ],
  currentSort = 'popular',
  onSortChange,
  products = [],
  renderProductCard,
  loading = false,
  currentPage = 1,
  lastPage = 1,
  onPageChange,
  error,
  onRetry,
  emptyMessage = 'Không tìm thấy sản phẩm nào phù hợp với bộ lọc.',
  children,
}) {
  const [mobileFilterOpen, setMobileFilterOpen] = useState(false)

  if (error) {
    return (
      <div className="max-w-[1440px] mx-auto px-4 py-16">
        <ErrorState message={error} onRetry={onRetry} />
      </div>
    )
  }

  return (
    <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6 animate-in fade-in duration-200">
      {/* ── Breadcrumb & Category Title ── */}
      <div className="space-y-2">
        {breadcrumbItems.length > 0 && <Breadcrumb items={breadcrumbItems} />}

        <div className="flex flex-col sm:flex-row sm:items-baseline sm:justify-between gap-2 pt-1">
          <div className="flex items-baseline gap-3">
            <h1 className="text-xl sm:text-2xl font-extrabold text-on-surface tracking-tight">
              {title}
            </h1>
            {totalCount !== undefined && (
              <span className="text-xs text-on-surface-variant font-medium">
                ({totalCount} sản phẩm)
              </span>
            )}
          </div>

          {subtitle && (
            <p className="text-xs text-on-surface-variant">
              {subtitle}
            </p>
          )}
        </div>
      </div>

      {/* ── Main Catalog Grid Layout (Left Filter + Right Products) ── */}
      <div className="grid grid-cols-1 lg:grid-cols-4 gap-8 items-start">
        {/* Desktop Left Filter Sidebar */}
        <aside className="hidden lg:block lg:col-span-1 sticky top-24 space-y-6 bg-surface-container rounded-2xl border border-outline-variant/20 p-5">
          <div className="flex items-center justify-between pb-3 border-b border-outline-variant/15">
            <h2 className="text-sm font-bold text-on-surface flex items-center gap-2">
              <Icon name="tune" size="sm" className="text-primary" />
              <span>Bộ lọc tìm kiếm</span>
            </h2>

            {activeFilterCount > 0 && onClearFilters && (
              <button
                type="button"
                onClick={onClearFilters}
                className="text-xs text-primary font-semibold hover:underline cursor-pointer"
              >
                Xóa tất cả
              </button>
            )}
          </div>

          <div className="space-y-5">
            {filterSidebar}
          </div>
        </aside>

        {/* Right Products Stream */}
        <section className="lg:col-span-3 space-y-5">
          {/* Top Sort & Mobile Filter Toggle Bar */}
          <div className="bg-surface-container rounded-2xl border border-outline-variant/20 p-3 sm:px-4 sm:py-3 flex items-center justify-between gap-3">
            {/* Mobile Filter Button */}
            <div className="lg:hidden">
              <Button
                variant="outline"
                size="sm"
                leftIcon="tune"
                onClick={() => setMobileFilterOpen(true)}
              >
                Bộ lọc
                {activeFilterCount > 0 && (
                  <span className="ml-1 px-1.5 py-0.2 rounded-full bg-primary text-on-primary text-[10px] font-bold">
                    {activeFilterCount}
                  </span>
                )}
              </Button>
            </div>

            <div className="hidden lg:flex items-center gap-2 text-xs text-on-surface-variant">
              <span>Sắp xếp theo:</span>
            </div>

            {/* Sort options */}
            <div className="flex items-center gap-2 ml-auto">
              <div className="relative">
                <select
                  value={currentSort}
                  onChange={(e) => onSortChange && onSortChange(e.target.value)}
                  className="bg-surface-container-low text-on-surface text-xs font-semibold rounded-xl px-3 py-2 pr-8 border border-outline-variant/30 focus:outline-none focus:ring-1 focus:ring-primary cursor-pointer appearance-none"
                  aria-label="Sắp xếp danh sách"
                >
                  {sortOptions.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
                <div className="absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none text-outline">
                  <Icon name="expand_more" size="xs" />
                </div>
              </div>
            </div>
          </div>

          {/* Active Filter Chips */}
          {activeFilterChips.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs text-on-surface-variant">Đang chọn:</span>
              {activeFilterChips.map((chip) => (
                <span
                  key={chip.key}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs bg-surface-container text-on-surface border border-outline-variant/30"
                >
                  <span>{chip.label}</span>
                  <button
                    type="button"
                    onClick={chip.onRemove}
                    className="hover:text-error active:scale-90 cursor-pointer transition-transform"
                    aria-label={`Xóa lọc ${chip.label}`}
                  >
                    <Icon name="close" size="xs" />
                  </button>
                </span>
              ))}
              {onClearFilters && (
                <button
                  type="button"
                  onClick={onClearFilters}
                  className="text-xs text-primary font-semibold hover:underline cursor-pointer ml-1"
                >
                  Đặt lại
                </button>
              )}
            </div>
          )}

          {/* Product Grid */}
          {loading ? (
            <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-3 gap-4 sm:gap-6">
              {Array.from({ length: 6 }).map((_, i) => (
                <SkeletonCard key={i} />
              ))}
            </div>
          ) : products.length === 0 ? (
            <div className="bg-surface-container rounded-2xl border border-outline-variant/20 p-8 sm:p-12">
              <EmptyState
                icon="search_off"
                title="Không có sản phẩm"
                description={emptyMessage}
                action={
                  onClearFilters ? (
                    <Button variant="outline" size="sm" onClick={onClearFilters}>
                      Xóa toàn bộ bộ lọc
                    </Button>
                  ) : null
                }
              />
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-3 gap-4 sm:gap-6">
              {products.map((p, idx) => renderProductCard(p, idx))}
            </div>
          )}

          {/* Pagination */}
          {!loading && lastPage > 1 && onPageChange && (
            <div className="pt-6 flex justify-center">
              <Pagination
                currentPage={currentPage}
                lastPage={lastPage}
                onPageChange={onPageChange}
              />
            </div>
          )}
        </section>
      </div>

      {/* ── Mobile Filter Drawer ── */}
      <Drawer
        open={mobileFilterOpen}
        onClose={() => setMobileFilterOpen(false)}
        title="Bộ lọc sản phẩm"
        placement="right"
        size="sm"
        footer={
          <div className="w-full flex items-center gap-2">
            {onClearFilters && (
              <Button
                variant="ghost"
                size="md"
                onClick={() => {
                  onClearFilters()
                  setMobileFilterOpen(false)
                }}
              >
                Đặt lại
              </Button>
            )}
            <Button
              variant="primary"
              size="md"
              block
              onClick={() => setMobileFilterOpen(false)}
            >
              Xem kết quả ({totalCount ?? products.length})
            </Button>
          </div>
        }
      >
        <div className="space-y-6">
          {filterSidebar}
        </div>
      </Drawer>

      {children}
    </div>
  )
}
