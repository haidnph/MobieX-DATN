// src/design-system/DataTable.jsx
// MobieX Standardized Data Table (TailAdmin Pro & Flowbite Pro inspired).

import Icon from './Icon'
import Checkbox from './Checkbox'
import { Skeleton } from './States'
import { Pagination } from './Navigation'

/**
 * @param {{
 *   columns: Array<{
 *     key: string,
 *     header: React.ReactNode,
 *     render?: (row: any, index: number) => React.ReactNode,
 *     sortable?: boolean,
 *     align?: 'left'|'center'|'right',
 *     width?: string,
 *     className?: string,
 *   }>,
 *   data: Array<any>,
 *   keyField?: string,
 *   loading?: boolean,
 *   // Selection
 *   selectedKeys?: Array<string|number>,
 *   onSelectRow?: (key: string|number) => void,
 *   onSelectAll?: () => void,
 *   selectable?: boolean,
 *   // Sorting
 *   sortKey?: string,
 *   sortOrder?: 'asc'|'desc',
 *   onSort?: (key: string) => void,
 *   // Pagination
 *   currentPage?: number,
 *   lastPage?: number,
 *   total?: number,
 *   onPageChange?: (page: number) => void,
 *   // Empty state
 *   emptyMessage?: string,
 *   emptyAction?: React.ReactNode,
 *   className?: string,
 * }} props
 */
export function computeRowStt(currentPage = 1, pageSize = 15, rowIdx = 0) {
  const safePage = Math.max(1, Number(currentPage) || 1)
  const safeSize = Math.max(1, Number(pageSize) || 15)
  return (safePage - 1) * safeSize + rowIdx + 1
}

export default function DataTable({
  columns = [],
  data = [],
  keyField = 'id',
  loading = false,
  selectedKeys = [],
  onSelectRow,
  onSelectAll,
  selectable = false,
  showRowIndex = true,
  pageSize = 15,
  sortKey,
  sortOrder = 'asc',
  onSort,
  currentPage = 1,
  lastPage = 1,
  total,
  onPageChange,
  emptyMessage = 'Không tìm thấy dữ liệu phù hợp.',
  emptyAction,
  className = '',
}) {
  const allCurrentKeys = data.map((d) => d[keyField])
  const isAllSelected =
    allCurrentKeys.length > 0 &&
    allCurrentKeys.every((k) => selectedKeys.includes(k))
  const isSomeSelected =
    allCurrentKeys.some((k) => selectedKeys.includes(k)) && !isAllSelected
  const extraCols = (selectable ? 1 : 0) + (showRowIndex ? 1 : 0)

  return (
    <div
      className={[
        'bg-surface-container rounded-2xl border border-outline-variant/20 overflow-hidden flex flex-col',
        className,
      ].join(' ')}
    >
      <div className="overflow-x-auto w-full">
        <table className="w-full text-left text-sm border-collapse">
          {/* Table Header */}
          <thead className="bg-surface-container-high/60 text-xs font-bold uppercase tracking-wider text-on-surface-variant border-b border-outline-variant/20 select-none">
            <tr>
              {selectable && (
                <th className="w-12 px-4 py-3.5 text-center">
                  <Checkbox
                    checked={isAllSelected}
                    indeterminate={isSomeSelected}
                    onChange={onSelectAll}
                    aria-label="Chọn tất cả mục trang này"
                  />
                </th>
              )}

              {showRowIndex && (
                <th className="w-14 px-3 py-3.5 text-center whitespace-nowrap">STT</th>
              )}

              {columns.map((col) => {
                const alignClass =
                  col.align === 'center'
                    ? 'text-center'
                    : col.align === 'right'
                    ? 'text-right'
                    : 'text-left'

                return (
                  <th
                    key={col.key}
                    style={{ width: col.width }}
                    className={[
                      'px-4 py-3.5 whitespace-nowrap',
                      alignClass,
                      col.sortable ? 'cursor-pointer hover:text-on-surface' : '',
                      col.className || '',
                    ].join(' ')}
                    onClick={() => col.sortable && onSort && onSort(col.key)}
                  >
                    <div
                      className={[
                        'inline-flex items-center gap-1.5',
                        col.align === 'center'
                          ? 'justify-center'
                          : col.align === 'right'
                          ? 'justify-end'
                          : 'justify-start',
                      ].join(' ')}
                    >
                      <span>{col.header}</span>
                      {col.sortable && (
                        <span className="text-outline">
                          {sortKey === col.key ? (
                            <Icon
                              name={sortOrder === 'asc' ? 'arrow_upward' : 'arrow_downward'}
                              size="xs"
                              className="text-primary"
                            />
                          ) : (
                            <Icon name="unfold_more" size="xs" />
                          )}
                        </span>
                      )}
                    </div>
                  </th>
                )
              })}
            </tr>
          </thead>

          {/* Table Body */}
          <tbody className="divide-y divide-outline-variant/10 text-on-surface text-xs sm:text-sm">
              {loading ? (
              Array.from({ length: 5 }).map((_, rIdx) => (
                <tr key={`loading-${rIdx}`} className="animate-pulse">
                  {selectable && (
                    <td className="px-4 py-4 text-center">
                      <Skeleton className="h-4 w-4 mx-auto rounded" />
                    </td>
                  )}
                  {showRowIndex && (
                    <td className="px-3 py-4 text-center">
                      <Skeleton className="h-4 w-6 mx-auto rounded" />
                    </td>
                  )}
                  {columns.map((col) => (
                    <td key={col.key} className="px-4 py-4">
                      <Skeleton className="h-4.5 w-3/4 rounded-md" />
                    </td>
                  ))}
                </tr>
              ))
            ) : data.length === 0 ? (
              <tr>
                <td
                  colSpan={columns.length + extraCols}
                  className="px-6 py-16 text-center text-on-surface-variant"
                >
                  <div className="flex flex-col items-center justify-center gap-2">
                    <Icon name="inbox" size="xl" className="text-outline opacity-60 mb-1" />
                    <p className="text-sm font-semibold">{emptyMessage}</p>
                    {emptyAction && <div className="mt-2">{emptyAction}</div>}
                  </div>
                </td>
              </tr>
            ) : (
              data.map((row, rowIdx) => {
                const rowKey = row[keyField] ?? rowIdx
                const isSelected = selectedKeys.includes(rowKey)
                const stt = computeRowStt(currentPage, pageSize, rowIdx)

                return (
                  <tr
                    key={rowKey}
                    className={[
                      'transition-colors duration-150',
                      isSelected
                        ? 'bg-primary-container/10 hover:bg-primary-container/15'
                        : 'hover:bg-surface-container-high/40',
                    ].join(' ')}
                  >
                    {selectable && (
                      <td className="px-4 py-3.5 text-center">
                        <Checkbox
                          checked={isSelected}
                          onChange={() => onSelectRow && onSelectRow(rowKey)}
                          aria-label={`Chọn hàng ${rowKey}`}
                        />
                      </td>
                    )}

                    {showRowIndex && (
                      <td className="px-3 py-3.5 text-center font-mono text-xs text-outline whitespace-nowrap">
                        {stt}
                      </td>
                    )}

                    {columns.map((col) => {
                      const alignClass =
                        col.align === 'center'
                          ? 'text-center'
                          : col.align === 'right'
                          ? 'text-right'
                          : 'text-left'

                      return (
                        <td
                          key={col.key}
                          className={[
                            'px-4 py-3.5 align-middle',
                            alignClass,
                            col.className || '',
                          ].join(' ')}
                        >
                          {col.render
                            ? col.render(row, rowIdx)
                            : row[col.key] ?? '—'}
                        </td>
                      )
                    })}
                  </tr>
                )
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Table Footer with Pagination */}
      {(!loading && (total !== undefined || lastPage > 1)) && (
        <div className="px-6 py-4 border-t border-outline-variant/15 bg-surface-container-low/40 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs">
          <div className="text-on-surface-variant">
            {total !== undefined ? (
              <span>
                Hiển thị <span className="font-semibold text-on-surface">{data.length}</span> trên{' '}
                <span className="font-semibold text-on-surface">{total}</span> kết quả
              </span>
            ) : (
              <span>Trang {currentPage} / {lastPage}</span>
            )}
          </div>

          {onPageChange && (
            <Pagination
              currentPage={currentPage}
              lastPage={lastPage}
              onPageChange={onPageChange}
            />
          )}
        </div>
      )}
    </div>
  )
}
