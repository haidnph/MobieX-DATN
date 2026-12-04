// src/features/admin/AdminTrashPage.jsx
// Admin Recycle Bin powered by AdminDataListBlueprint & MobieX Design System.
// Provides automatic STT, multi-row checkboxes, single/bulk restore & force-delete with FK safety.

import { useCallback, useEffect, useMemo, useState } from 'react'
import axiosClient from '../../api/axiosClient'
import EP from '../../api/endpoints'
import { useToast } from '../../contexts/ToastContext'
import { useAuth } from '../../contexts/AuthContext'
import { formatCurrencyVND } from '../../utils/formatCurrencyVND'
import { AdminDataListBlueprint } from '../../blueprints'
import {
  Badge,
  Button,
  ConfirmModal,
  Icon,
} from '../../design-system'

const TRASH_TYPES = [
  { key: 'products',   label: 'Sản phẩm',     icon: 'inventory_2' },
  { key: 'categories', label: 'Danh mục',     icon: 'category' },
  { key: 'brands',     label: 'Thương hiệu',  icon: 'store' },
  { key: 'banners',    label: 'Banner',       icon: 'image' },
  { key: 'coupons',    label: 'Mã giảm giá',  icon: 'local_offer' },
]

export default function AdminTrashPage() {
  const { showToast } = useToast()
  const { hasPermission } = useAuth()
  const canManageTrash = hasPermission('trash.manage')

  const [activeType, setActiveType] = useState('products')
  const [items, setItems] = useState([])
  const [summary, setSummary] = useState({})
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [selectedIds, setSelectedIds] = useState([])

  // Dialog actions
  const [actionLoading, setActionLoading] = useState(false)
  const [restoreTarget, setRestoreTarget] = useState(null)
  const [deleteTarget, setDeleteTarget] = useState(null)
  const [confirmRestoreAll, setConfirmRestoreAll] = useState(false)
  const [confirmEmptyTrash, setConfirmEmptyTrash] = useState(false)
  const [confirmBulkRestore, setConfirmBulkRestore] = useState(false)
  const [confirmBulkDelete, setConfirmBulkDelete] = useState(false)

  const fetchSummary = useCallback(async () => {
    try {
      const { data } = await axiosClient.get(EP.ADMIN_TRASH_SUMMARY)
      setSummary(data.data ?? {})
    } catch {
      // Ignore background summary errors
    }
  }, [])

  const fetchItems = useCallback(async () => {
    setLoading(true)
    try {
      const { data } = await axiosClient.get(EP.ADMIN_TRASH_LIST(activeType))
      setItems(data.data ?? [])
      setSelectedIds([])
    } catch (err) {
      const msg = err.response?.data?.message || 'Không thể tải danh sách thùng rác.'
      showToast(msg, 'error')
    } finally {
      setLoading(false)
    }
  }, [activeType, showToast])

  useEffect(() => {
    fetchItems()
    fetchSummary()
  }, [fetchItems, fetchSummary])

  const filteredItems = useMemo(() => {
    if (!search.trim()) return items
    const q = search.toLowerCase()
    return items.filter((item) => {
      const name = item.name || item.title || item.code || ''
      const slug = item.slug || ''
      return name.toLowerCase().includes(q) || slug.toLowerCase().includes(q)
    })
  }, [items, search])

  const handleRestore = async (item) => {
    setActionLoading(true)
    try {
      const { data } = await axiosClient.post(EP.ADMIN_TRASH_RESTORE(activeType, item.id))
      showToast(data.message || 'Khôi phục thành công.', 'success')
      setRestoreTarget(null)
      fetchItems()
      fetchSummary()
    } catch (err) {
      showToast(err.response?.data?.message || 'Khôi phục thất bại.', 'error')
    } finally {
      setActionLoading(false)
    }
  }

  const handleRestoreAll = async () => {
    setActionLoading(true)
    try {
      const { data } = await axiosClient.post(EP.ADMIN_TRASH_RESTORE_ALL(activeType))
      showToast(data.message || 'Đã khôi phục tất cả.', 'success')
      setConfirmRestoreAll(false)
      fetchItems()
      fetchSummary()
    } catch (err) {
      showToast(err.response?.data?.message || 'Khôi phục tất cả thất bại.', 'error')
    } finally {
      setActionLoading(false)
    }
  }

  const handleForceDelete = async (item) => {
    setActionLoading(true)
    try {
      const { data } = await axiosClient.delete(EP.ADMIN_TRASH_FORCE_DELETE(activeType, item.id))
      showToast(data.message || 'Đã xóa vĩnh viễn.', 'success')
      setDeleteTarget(null)
      fetchItems()
      fetchSummary()
    } catch (err) {
      showToast(err.response?.data?.message || 'Không thể xóa vĩnh viễn.', 'error')
    } finally {
      setActionLoading(false)
    }
  }

  const handleEmptyTrash = async () => {
    setActionLoading(true)
    try {
      const { data } = await axiosClient.delete(EP.ADMIN_TRASH_EMPTY(activeType))
      showToast(data.message || 'Đã dọn sạch thùng rác.', 'success')
      setConfirmEmptyTrash(false)
      fetchItems()
      fetchSummary()
    } catch (err) {
      showToast(err.response?.data?.message || 'Dọn sạch thất bại.', 'error')
    } finally {
      setActionLoading(false)
    }
  }

  const handleBulkRestore = async () => {
    if (selectedIds.length === 0) return
    setActionLoading(true)
    let ok = 0
    for (const id of selectedIds) {
      try {
        await axiosClient.post(EP.ADMIN_TRASH_RESTORE(activeType, id))
        ok++
      } catch {
        // ignore single failures
      }
    }
    setActionLoading(false)
    setConfirmBulkRestore(false)
    setSelectedIds([])
    showToast(ok > 0 ? `Đã khôi phục ${ok} mục thành công.` : 'Khôi phục thất bại.', ok > 0 ? 'success' : 'error')
    fetchItems()
    fetchSummary()
  }

  const handleBulkForceDelete = async () => {
    if (selectedIds.length === 0) return
    setActionLoading(true)
    let ok = 0
    let lastErr = ''
    for (const id of selectedIds) {
      try {
        await axiosClient.delete(EP.ADMIN_TRASH_FORCE_DELETE(activeType, id))
        ok++
      } catch (err) {
        lastErr = err.response?.data?.message || lastErr
      }
    }
    setActionLoading(false)
    setConfirmBulkDelete(false)
    setSelectedIds([])
    if (ok > 0) {
      showToast(`Đã xóa vĩnh viễn ${ok} mục.${lastErr ? ` Một số mục bị chặn: ${lastErr}` : ''}`, ok === selectedIds.length ? 'success' : 'warning')
    } else {
      showToast(lastErr || 'Không thể xóa vĩnh viễn các mục đã chọn.', 'error')
    }
    fetchItems()
    fetchSummary()
  }

  const handleSelectRow = (id) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((k) => k !== id) : [...prev, id]))
  }

  const handleSelectAll = () => {
    const visibleIds = filteredItems.map((i) => i.id)
    const allSelected = visibleIds.length > 0 && visibleIds.every((id) => selectedIds.includes(id))
    setSelectedIds(allSelected ? [] : visibleIds)
  }

  const currentTypeConfig = TRASH_TYPES.find((t) => t.key === activeType) || TRASH_TYPES[0]
  const currentCount = items.length

  const tabs = TRASH_TYPES.map((type) => ({
    key: type.key,
    label: type.label,
    count: summary[type.key] ?? undefined,
  }))

  const columns = [
    {
      key: 'item',
      header: 'Mục',
      render: (item) => {
        const title = item.name || item.title || item.code || `#${item.id}`
        return (
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-surface-container-high flex items-center justify-center shrink-0 text-on-surface-variant">
              <Icon name={currentTypeConfig.icon} size="sm" />
            </div>
            <div className="min-w-0">
              <div className="font-semibold text-on-surface truncate max-w-xs sm:max-w-md">{title}</div>
              {item.slug && (
                <div className="text-xs text-on-surface-variant font-mono truncate max-w-xs">{item.slug}</div>
              )}
            </div>
          </div>
        )
      },
    },
    {
      key: 'details',
      header: 'Thông tin chi tiết',
      render: (item) => (
        <div className="text-xs text-on-surface-variant">
          {activeType === 'products' && (
            <div className="space-y-0.5">
              <div>
                Loại:{' '}
                <span className="font-medium text-on-surface">
                  {item.product_type === 'phone' ? 'Điện thoại' : 'Phụ kiện'}
                </span>
              </div>
              <div>
                Giá: <span className="font-semibold text-primary">{formatCurrencyVND(item.base_price || 0)}</span>
              </div>
            </div>
          )}
          {activeType === 'categories' && (
            <div>{item.parent_id ? `Danh mục con của #${item.parent_id}` : 'Danh mục gốc'}</div>
          )}
          {activeType === 'brands' && (
            <div>
              Trạng thái: <Badge variant={item.status ? 'success' : 'neutral'}>{item.status ? 'Hiện' : 'Ẩn'}</Badge>
            </div>
          )}
          {activeType === 'banners' && (
            <div className="space-y-0.5">
              <div>
                Vị trí: <span className="font-mono text-on-surface">{item.position}</span>
              </div>
              <div>Thứ tự: {item.sort_order ?? 0}</div>
            </div>
          )}
          {activeType === 'coupons' && (
            <div className="space-y-0.5">
              <div>Loại: {item.discount_type === 'percent' ? 'Giảm %' : 'Giảm tiền mặt'}</div>
              <div>
                Giá trị:{' '}
                <span className="font-semibold text-primary">
                  {item.discount_type === 'percent'
                    ? `${item.discount_value}%`
                    : formatCurrencyVND(item.discount_value)}
                </span>
              </div>
            </div>
          )}
        </div>
      ),
    },
    {
      key: 'deleted_at',
      header: 'Thời gian xóa',
      render: (item) => (
        <div className="flex items-center gap-1.5 text-xs text-on-surface-variant whitespace-nowrap">
          <Icon name="delete" size="xs" className="text-error/70" />
          <span>{item.deleted_at ? new Date(item.deleted_at).toLocaleString('vi-VN') : '—'}</span>
        </div>
      ),
    },
    ...(canManageTrash
      ? [
          {
            key: 'actions',
            header: 'Thao tác',
            align: 'right',
            render: (item) => {
              const title = item.name || item.title || item.code || `#${item.id}`
              return (
                <div className="flex items-center justify-end gap-1.5 whitespace-nowrap">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="text-primary hover:bg-primary-container/30 text-xs px-2.5"
                    leftIcon="restore"
                    onClick={() => setRestoreTarget(item)}
                    aria-label={`Khôi phục ${title}`}
                  >
                    Khôi phục
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="text-error hover:bg-error-container/30 text-xs px-2.5"
                    leftIcon="delete_forever"
                    onClick={() => setDeleteTarget(item)}
                    aria-label={`Xóa vĩnh viễn ${title}`}
                  >
                    Xóa vĩnh viễn
                  </Button>
                </div>
              )
            },
          },
        ]
      : []),
  ]

  return (
    <>
      <AdminDataListBlueprint
        title="Thùng rác hệ thống"
        subtitle="Quản lý và khôi phục dữ liệu đã xóa mềm hoặc xóa vĩnh viễn an toàn."
        breadcrumbItems={[
          { label: 'Admin', to: '/admin' },
          { label: 'Thùng rác' },
        ]}
        primaryAction={
          canManageTrash && currentCount > 0 ? (
            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                leftIcon="restore"
                onClick={() => setConfirmRestoreAll(true)}
              >
                Khôi phục tất cả ({currentCount})
              </Button>
              <Button
                variant="danger"
                size="sm"
                leftIcon="delete_forever"
                onClick={() => setConfirmEmptyTrash(true)}
              >
                Dọn sạch thùng rác
              </Button>
            </div>
          ) : null
        }
        tabs={tabs}
        activeTab={activeType}
        onTabChange={(nextType) => {
          setActiveType(nextType)
          setSearch('')
          setSelectedIds([])
        }}
        searchValue={search}
        onSearchChange={setSearch}
        searchPlaceholder={`Tìm trong thùng rác ${currentTypeConfig.label.toLowerCase()}...`}
        selectable={canManageTrash}
        selectedKeys={selectedIds}
        selectedCount={selectedIds.length}
        onSelectRow={handleSelectRow}
        onSelectAll={handleSelectAll}
        onClearSelection={() => setSelectedIds([])}
        bulkActions={
          canManageTrash ? (
            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant="primary"
                size="sm"
                leftIcon="restore"
                onClick={() => setConfirmBulkRestore(true)}
              >
                Khôi phục ({selectedIds.length})
              </Button>
              <Button
                variant="danger"
                size="sm"
                leftIcon="delete_forever"
                onClick={() => setConfirmBulkDelete(true)}
              >
                Xóa vĩnh viễn ({selectedIds.length})
              </Button>
            </div>
          ) : null
        }
        columns={columns}
        data={filteredItems}
        keyField="id"
        loading={loading}
        emptyMessage={`Không có ${currentTypeConfig.label.toLowerCase()} nào trong thùng rác.`}
      />

      {/* Confirm Restore Single */}
      <ConfirmModal
        open={Boolean(restoreTarget)}
        title="Khôi phục mục này?"
        message={`Bạn có chắc chắn muốn khôi phục "${restoreTarget?.name || restoreTarget?.title || restoreTarget?.code || 'mục này'}"? Mục sẽ xuất hiện trở lại trong danh sách hoạt động.`}
        confirmText="Khôi phục"
        cancelText="Hủy"
        variant="primary"
        loading={actionLoading}
        onConfirm={() => handleRestore(restoreTarget)}
        onClose={() => setRestoreTarget(null)}
      />

      {/* Confirm Force Delete Single */}
      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Xóa vĩnh viễn?"
        message={`CẢNH BÁO: Bạn đang chuẩn bị xóa vĩnh viễn "${deleteTarget?.name || deleteTarget?.title || deleteTarget?.code || 'mục này'}". Dữ liệu này sẽ KHÔNG THỂ KHÔI PHỤC được nữa.`}
        confirmText="Xóa vĩnh viễn"
        cancelText="Hủy"
        variant="danger"
        loading={actionLoading}
        onConfirm={() => handleForceDelete(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
      />

      {/* Confirm Restore All */}
      <ConfirmModal
        open={confirmRestoreAll}
        title={`Khôi phục toàn bộ ${currentTypeConfig.label.toLowerCase()}?`}
        message={`Hệ thống sẽ đưa tất cả ${currentCount} ${currentTypeConfig.label.toLowerCase()} trong thùng rác trở lại trạng thái hoạt động.`}
        confirmText="Khôi phục tất cả"
        cancelText="Hủy"
        variant="primary"
        loading={actionLoading}
        onConfirm={handleRestoreAll}
        onClose={() => setConfirmRestoreAll(false)}
      />

      {/* Confirm Empty Trash */}
      <ConfirmModal
        open={confirmEmptyTrash}
        title={`Dọn sạch thùng rác ${currentTypeConfig.label.toLowerCase()}?`}
        message={`NGUY HIỂM: Tất cả ${currentCount} ${currentTypeConfig.label.toLowerCase()} trong thùng rác sẽ bị xóa hoàn toàn khỏi cơ sở dữ liệu.`}
        confirmText="Dọn sạch thùng rác"
        cancelText="Hủy"
        variant="danger"
        loading={actionLoading}
        onConfirm={handleEmptyTrash}
        onClose={() => setConfirmEmptyTrash(false)}
      />

      {/* Confirm Bulk Restore */}
      <ConfirmModal
        open={confirmBulkRestore}
        title={`Khôi phục ${selectedIds.length} mục đã chọn?`}
        message={`Hệ thống sẽ khôi phục ${selectedIds.length} ${currentTypeConfig.label.toLowerCase()} trở lại danh sách hoạt động.`}
        confirmText="Khôi phục đã chọn"
        cancelText="Hủy"
        variant="primary"
        loading={actionLoading}
        onConfirm={handleBulkRestore}
        onClose={() => setConfirmBulkRestore(false)}
      />

      {/* Confirm Bulk Force Delete */}
      <ConfirmModal
        open={confirmBulkDelete}
        title={`Xóa vĩnh viễn ${selectedIds.length} mục đã chọn?`}
        message={`NGUY HIỂM: ${selectedIds.length} mục sẽ bị xóa vĩnh viễn (các mục đang có ràng buộc đơn hàng/sản phẩm sẽ được bảo vệ tự động).`}
        confirmText="Xóa vĩnh viễn"
        cancelText="Hủy"
        variant="danger"
        loading={actionLoading}
        onConfirm={handleBulkForceDelete}
        onClose={() => setConfirmBulkDelete(false)}
      />
    </>
  )
}
