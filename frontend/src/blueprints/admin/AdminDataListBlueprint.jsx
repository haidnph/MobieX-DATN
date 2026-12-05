// src/blueprints/admin/AdminDataListBlueprint.jsx
// Standardized Admin Data List Page Blueprint (TailAdmin Pro Data Management pattern).

import { useState } from 'react'
import { Breadcrumb, Tabs } from '../../design-system/Navigation'
import Input from '../../design-system/Input'
import Button from '../../design-system/Button'
import Icon from '../../design-system/Icon'
import Drawer from '../../design-system/Drawer'
import DataTable from '../../design-system/DataTable'
import { ErrorState } from '../../design-system/States'

/**
 * @param {{
 *   title: string,
 *   subtitle?: string,
 *   breadcrumbItems?: Array<{ label: string, to?: string }>,
 *   primaryAction?: React.ReactNode, // e.g. <Button leftIcon="add">Thêm mới</Button>
 *   // Tabs
 *   tabs?: Array<{ key: string, label: string, count?: number }>,
 *   activeTab?: string,
 *   onTabChange?: (key: string) => void,
 *   // Search & Filters
 *   searchValue?: string,
 *   onSearchChange?: (val: string) => void,
 *   onSearchSubmit?: () => void,
 *   searchPlaceholder?: string,
 *   filterControls?: React.ReactNode,
 *   activeFilters?: Array<{ key: string, label: string, onRemove: () => void }>,
 *   onClearFilters?: () => void,
 *   // Bulk Actions
 *   selectedCount?: number,
 *   bulkActions?: React.ReactNode,
 *   onClearSelection?: () => void,
 *   selectionBanner?: React.ReactNode,
 *   // Data Table Props
 *   columns: Array<any>,
 *   data: Array<any>,
 *   keyField?: string,
 *   loading?: boolean,
 *   selectable?: boolean,
 *   selectedKeys?: Array<string|number>,
 *   onSelectRow?: (key: string|number) => void,
 *   onSelectAll?: () => void,
 *   sortKey?: string,
 *   sortOrder?: 'asc'|'desc',
 *   onSort?: (key: string) => void,
 *   // Pagination
 *   currentPage?: number,
 *   lastPage?: number,
 *   total?: number,
 *   onPageChange?: (page: number) => void,
 *   // Error & Retry
 *   error?: string,
 *   onRetry?: () => void,
 *   emptyMessage?: string,
 *   children?: React.ReactNode,
 * }} props
 */
export default function AdminDataListBlueprint({
  title,
  subtitle,
  breadcrumbItems = [],
  primaryAction,
  tabs,
  activeTab,
  onTabChange,
  searchValue = '',
  onSearchChange,
  onSearchSubmit,
  searchPlaceholder = 'Tìm kiếm dữ liệu...',
  filterControls,
  activeFilters = [],
  onClearFilters,
  selectedCount = 0,
  bulkActions,
  onClearSelection,
  selectionBanner,
  columns = [],
  data = [],
  keyField = 'id',
  loading = false,
  selectable = false,
  selectedKeys = [],
  onSelectRow,
  onSelectAll,
  sortKey,
  sortOrder = 'asc',
  onSort,
  showRowIndex = true,
  pageSize = 15,
  currentPage = 1,
  lastPage = 1,
  total,
  onPageChange,
  error,
  onRetry,
  emptyMessage = 'Không tìm thấy kết quả nào phù hợp.',
  children,
}) {
  const [mobileFilterOpen, setMobileFilterOpen] = useState(false)

  if (error) {
    return (
      <div className="py-12">
        <ErrorState message={error} onRetry={onRetry} />
      </div>
    )
  }

  return (
    <div className="space-y-5 animate-in fade-in duration-200">
      {/* ── Breadcrumb & Top Bar ── */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          {breadcrumbItems.length > 0 && (
            <div className="mb-1.5 md:hidden">
              <Breadcrumb items={breadcrumbItems} />
            </div>
          )}
          <h1 className="text-xl sm:text-2xl font-extrabold text-on-surface tracking-tight">
            {title}
          </h1>
          {subtitle && (
            <p className="text-xs text-on-surface-variant mt-0.5">
              {subtitle}
            </p>
          )}
        </div>

        {primaryAction && (
          <div className="shrink-0">
            {primaryAction}
          </div>
        )}
      </div>

      {/* ── Status Tabs (if any) ── */}
      {tabs && tabs.length > 0 && onTabChange && (
        <div className="border-b border-outline-variant/20">
          <Tabs
            tabs={tabs}
            activeKey={activeTab || tabs[0].key}
            onChange={onTabChange}
            variant="underline"
          />
        </div>
      )}

      {/* ── Search & Filter Controls ── */}
      <div className="bg-surface-container rounded-2xl border border-outline-variant/20 p-4 space-y-3">
        <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3">
          {/* Search bar */}
          <div className="flex-1 max-w-md">
            <Input
              icon="search"
              placeholder={searchPlaceholder}
              value={searchValue}
              onChange={(e) => onSearchChange && onSearchChange(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && onSearchSubmit && onSearchSubmit()}
              onClear={searchValue ? () => onSearchChange && onSearchChange('') : undefined}
            />
          </div>

          {/* Desktop Filter slot */}
          <div className="hidden md:flex items-center gap-2.5 shrink-0">
            {filterControls}
          </div>

          {/* Mobile Filter toggle button */}
          {filterControls && (
            <div className="md:hidden flex items-center justify-end">
              <Button
                variant="outline"
                size="sm"
                leftIcon="tune"
                onClick={() => setMobileFilterOpen(true)}
              >
                Bộ lọc nâng cao
                {activeFilters.length > 0 && (
                  <span className="ml-1 px-1.5 py-0.2 rounded-full bg-primary text-on-primary text-[10px] font-bold">
                    {activeFilters.length}
                  </span>
                )}
              </Button>
            </div>
          )}
        </div>

        {/* Active Filter Chips */}
        {activeFilters.length > 0 && (
          <div className="pt-2 border-t border-outline-variant/15 flex flex-wrap items-center gap-2">
            <span className="text-xs text-on-surface-variant font-medium">Đang lọc:</span>
            {activeFilters.map((f) => (
              <span
                key={f.key}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs bg-surface-container-high text-on-surface border border-outline-variant/30"
              >
                <span>{f.label}</span>
                <button
                  type="button"
                  onClick={f.onRemove}
                  className="hover:text-error active:scale-90 cursor-pointer transition-transform"
                  aria-label={`Xóa bộ lọc ${f.label}`}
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
                Xóa tất cả
              </button>
            )}
          </div>
        )}
      </div>

      {/* ── Bulk Action Floating Bar (when rows are checked) ── */}
      {selectedCount > 0 && (
        <div
          role="region"
          aria-label="Thanh thao tác hàng loạt"
          className="sticky top-20 z-20 bg-surface-container-high text-on-surface border border-primary/30 p-3 sm:px-5 sm:py-3 rounded-2xl shadow-lg flex flex-wrap items-center justify-between gap-3 animate-in slide-in-from-top-4 duration-200"
        >
          <div className="flex items-center gap-2.5 text-xs sm:text-sm font-semibold">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-primary/10 text-primary border border-primary/20 font-bold">
              <Icon name="check_circle" size="xs" />
              <span>Đã chọn {selectedCount} mục</span>
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {bulkActions}

            {onClearSelection && (
              <>
                <span className="h-5 w-px bg-outline-variant/40 hidden sm:inline-block" aria-hidden="true" />
                <Button
                  variant="outline"
                  size="sm"
                  leftIcon="close"
                  className="bg-surface text-on-surface border-outline-variant/70 hover:bg-surface-container-highest shadow-sm"
                  onClick={onClearSelection}
                >
                  Bỏ chọn
                </Button>
              </>
            )}
          </div>
        </div>
      )}

      {selectionBanner}

      {/* ── Data Table ── */}
      <DataTable
        columns={columns}
        data={data}
        keyField={keyField}
        loading={loading}
        selectable={selectable}
        selectedKeys={selectedKeys}
        onSelectRow={onSelectRow}
        onSelectAll={onSelectAll}
        showRowIndex={showRowIndex}
        pageSize={pageSize}
        sortKey={sortKey}
        sortOrder={sortOrder}
        onSort={onSort}
        currentPage={currentPage}
        lastPage={lastPage}
        total={total}
        onPageChange={onPageChange}
        emptyMessage={emptyMessage}
      />

      {/* ── Mobile Filters Drawer ── */}
      {filterControls && (
        <Drawer
          open={mobileFilterOpen}
          onClose={() => setMobileFilterOpen(false)}
          title="Bộ lọc nâng cao"
          placement="right"
          size="sm"
          footer={
            <Button
              variant="primary"
              size="md"
              block
              onClick={() => setMobileFilterOpen(false)}
            >
              Áp dụng bộ lọc
            </Button>
          }
        >
          <div className="space-y-4">
            {filterControls}
          </div>
        </Drawer>
      )}

      {children}
    </div>
  )
}
