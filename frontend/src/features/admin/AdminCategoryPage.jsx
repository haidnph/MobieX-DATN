// src/features/admin/AdminCategoryPage.jsx
// Admin category hierarchy management: tree view with collapse/expand, cycle-safe parent selection,
// product count warnings, and status visibility toggles via AdminDataListBlueprint.

import { useCallback, useEffect, useMemo, useState } from 'react'
import axiosClient from '../../api/axiosClient'
import EP from '../../api/endpoints'
import { useToast } from '../../contexts/ToastContext'
import { AdminDataListBlueprint } from '../../blueprints'
import {
  Alert,
  Badge,
  Button,
  ConfirmModal,
  Icon,
  Input,
  Modal,
} from '../../design-system'

function slugify(text) {
  return text
    .toString()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[đĐ]/g, 'd')
    .replace(/[^a-z0-9\s-]/g, '')
    .trim()
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
}

const STATUS_TABS = [
  { key: 'all', label: 'Tất cả' },
  { key: 'active', label: 'Hoạt động' },
  { key: 'inactive', label: 'Tạm ẩn' },
]

export default function AdminCategoryPage() {
  const { showToast } = useToast()

  const [categories, setCategories] = useState([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('all')
  const [collapsedIds, setCollapsedIds] = useState(() => new Set())

  // Create / Edit modal
  const [modalOpen, setModalOpen] = useState(false)
  const [editingCategory, setEditingCategory] = useState(null)
  const [submitting, setSubmitting] = useState(false)
  const [errors, setErrors] = useState({})

  const [form, setForm] = useState({
    name: '',
    slug: '',
    parent_id: '',
    description: '',
    image: '',
    sort_order: '0',
    status: true,
  })

  // Delete & Status toggle confirmations
  const [deleteTarget, setDeleteTarget] = useState(null)
  const [deleting, setDeleting] = useState(false)
  const [statusActionTarget, setStatusActionTarget] = useState(null)
  const [togglingStatus, setTogglingStatus] = useState(false)

  // ── Fetch Categories (Admin endpoint includes hidden categories & products_count) ─
  const fetchCategories = useCallback(async () => {
    setLoading(true)
    try {
      const { data } = await axiosClient.get(EP.ADMIN_CATEGORIES, {
        params: { per_page: 500 },
      })
      const list = data.data ?? data
      setCategories(Array.isArray(list) ? list : [])
    } catch {
      showToast('Không thể tải danh sách danh mục.', 'error')
    } finally {
      setLoading(false)
    }
  }, [showToast])

  useEffect(() => {
    fetchCategories()
  }, [fetchCategories])

  // ── Hierarchy Maps & Cycle-Safe Helpers ──────────────────────────────────
  const { categoryMap, childrenMap, flatTreeOrder } = useMemo(() => {
    const map = {}
    const cMap = {}

    categories.forEach((cat) => {
      map[cat.id] = cat
      const pKey = cat.parent_id ?? 'root'
      if (!cMap[pKey]) cMap[pKey] = []
      cMap[pKey].push(cat)
    })

    Object.values(cMap).forEach((list) => {
      list.sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0) || a.id - b.id)
    })

    const ordered = []
    const visited = new Set()

    const walk = (node, depth = 0) => {
      if (visited.has(node.id)) return
      visited.add(node.id)
      const kids = cMap[node.id] || []
      ordered.push({
        ...node,
        _depth: depth,
        _hasChildren: kids.length > 0,
        _childrenCount: kids.length,
      })
      kids.forEach((child) => walk(child, depth + 1))
    }

    ;(cMap.root || []).forEach((rootNode) => walk(rootNode, 0))
    categories.forEach((cat) => {
      if (!visited.has(cat.id)) walk(cat, cat.parent_id ? 1 : 0)
    })

    return { categoryMap: map, childrenMap: cMap, flatTreeOrder: ordered }
  }, [categories])

  const getDescendantIds = useCallback(
    (rootId) => {
      const result = new Set()
      const stack = [rootId]
      while (stack.length > 0) {
        const current = stack.pop()
        const kids = childrenMap[current] || []
        kids.forEach((kid) => {
          if (!result.has(kid.id)) {
            result.add(kid.id)
            stack.push(kid.id)
          }
        })
      }
      return result
    },
    [childrenMap],
  )

  const blockedParentIds = useMemo(() => {
    if (!editingCategory) return new Set()
    const blocked = getDescendantIds(editingCategory.id)
    blocked.add(editingCategory.id)
    return blocked
  }, [editingCategory, getDescendantIds])

  const isTreeMode = !search.trim() && statusFilter === 'all'

  const visibleRows = useMemo(() => {
    if (!isTreeMode) {
      const q = search.toLowerCase().trim()
      return flatTreeOrder.filter((cat) => {
        const isActive = Boolean(cat.status ?? cat.is_active ?? true)
        if (statusFilter === 'active' && !isActive) return false
        if (statusFilter === 'inactive' && isActive) return false
        if (!q) return true
        return (
          cat.name?.toLowerCase().includes(q) ||
          cat.slug?.toLowerCase().includes(q) ||
          cat.description?.toLowerCase().includes(q)
        )
      })
    }

    // In full tree mode, skip descendants whose ancestor is collapsed
    const visible = []
    const hiddenSubtree = new Set()

    flatTreeOrder.forEach((cat) => {
      if (cat.parent_id && (collapsedIds.has(cat.parent_id) || hiddenSubtree.has(cat.parent_id))) {
        hiddenSubtree.add(cat.id)
        return
      }
      visible.push(cat)
    })

    return visible
  }, [isTreeMode, flatTreeOrder, search, statusFilter, collapsedIds])

  const toggleExpand = (id) => {
    setCollapsedIds((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const handleToggleAllCollapse = () => {
    const parentIds = Object.keys(childrenMap)
      .filter((k) => k !== 'root' && childrenMap[k].length > 0)
      .map(Number)
    if (collapsedIds.size >= parentIds.length && parentIds.length > 0) {
      setCollapsedIds(new Set())
    } else {
      setCollapsedIds(new Set(parentIds))
    }
  }

  // ── Modal Handlers ────────────────────────────────────────────────────────
  const handleOpenCreate = (parentId = '') => {
    setEditingCategory(null)
    setForm({
      name: '',
      slug: '',
      parent_id: parentId ? String(parentId) : '',
      description: '',
      image: '',
      sort_order: '0',
      status: true,
    })
    setErrors({})
    setModalOpen(true)
  }

  const handleOpenEdit = (cat) => {
    setEditingCategory(cat)
    setForm({
      name: cat.name ?? '',
      slug: cat.slug ?? '',
      parent_id: cat.parent_id ? String(cat.parent_id) : '',
      description: cat.description ?? '',
      image: cat.image ?? cat.image_path ?? '',
      sort_order: String(cat.sort_order ?? 0),
      status: Boolean(cat.status ?? cat.is_active ?? true),
    })
    setErrors({})
    setModalOpen(true)
  }

  const handleNameChange = (val) => {
    setForm((prev) => ({
      ...prev,
      name: val,
      slug: editingCategory ? prev.slug : slugify(val),
    }))
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    setSubmitting(true)
    setErrors({})

    const payload = {
      name: form.name.trim(),
      slug: form.slug.trim(),
      parent_id: form.parent_id ? Number(form.parent_id) : null,
      description: form.description ? form.description.trim() : null,
      image: form.image ? form.image.trim() : null,
      sort_order: Number(form.sort_order) || 0,
      status: Boolean(form.status),
    }

    try {
      if (editingCategory) {
        await axiosClient.patch(`${EP.CATEGORIES}/${editingCategory.id}`, payload)
        showToast('Cập nhật danh mục thành công!', 'success')
      } else {
        await axiosClient.post(EP.CATEGORIES, payload)
        showToast('Tạo danh mục mới thành công!', 'success')
      }
      setModalOpen(false)
      fetchCategories()
    } catch (err) {
      if (err.response?.status === 422) {
        setErrors(err.response.data?.errors ?? {})
      } else {
        const msg = err.response?.data?.message ?? 'Đã có lỗi xảy ra khi lưu danh mục.'
        showToast(msg, 'error')
      }
    } finally {
      setSubmitting(false)
    }
  }

  // ── Quick Toggle Visibility ───────────────────────────────────────────────
  const handleConfirmStatusToggle = async () => {
    if (!statusActionTarget) return
    const nextStatus = !Boolean(statusActionTarget.status ?? statusActionTarget.is_active ?? true)
    setTogglingStatus(true)
    try {
      await axiosClient.patch(`${EP.CATEGORIES}/${statusActionTarget.id}`, {
        status: nextStatus,
      })
      showToast(
        nextStatus ? 'Đã hiển thị lại danh mục.' : 'Đã tạm ẩn danh mục và sản phẩm liên quan khỏi storefront.',
        'success',
      )
      setStatusActionTarget(null)
      fetchCategories()
    } catch (err) {
      const msg = err.response?.data?.message ?? 'Không thể cập nhật trạng thái danh mục.'
      showToast(msg, 'error')
    } finally {
      setTogglingStatus(false)
    }
  }

  // ── Delete Handler (Safe Deletion with 409 Conflict guard) ─────────────────
  const handleDelete = async () => {
    if (!deleteTarget) return
    setDeleting(true)
    try {
      await axiosClient.delete(`${EP.CATEGORIES}/${deleteTarget.id}`)
      showToast('Đã xóa danh mục thành công!', 'success')
      setDeleteTarget(null)
      fetchCategories()
    } catch (err) {
      const msg = err.response?.data?.message || err.response?.data?.error || 'Không thể xóa danh mục này.'
      showToast(msg, 'error')
    } finally {
      setDeleting(false)
    }
  }

  // Modal impact warning
  const editingProductCount = Number(editingCategory?.products_count ?? 0)
  const isParentChanged =
    Boolean(editingCategory) &&
    String(form.parent_id || '') !== String(editingCategory.parent_id || '')
  const isHidingCategory =
    Boolean(editingCategory) &&
    Boolean(editingCategory.status ?? editingCategory.is_active ?? true) &&
    !form.status

  const columns = [
    {
      key: 'name',
      header: 'Tên danh mục',
      render: (cat) => {
        const depth = isTreeMode ? cat._depth : 0
        const isCollapsed = collapsedIds.has(cat.id)
        return (
          <div className="flex items-center gap-2" style={{ paddingLeft: `${depth * 24}px` }}>
            {isTreeMode && cat._hasChildren ? (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="p-0.5 min-w-0 h-6 w-6 rounded-md text-outline hover:text-primary"
                onClick={() => toggleExpand(cat.id)}
                title={isCollapsed ? 'Mở rộng nhánh' : 'Thu gọn nhánh'}
              >
                <Icon name={isCollapsed ? 'chevron_right' : 'expand_more'} size="sm" />
              </Button>
            ) : (
              <span className="w-6 text-center text-outline text-xs select-none">
                {depth > 0 ? '↳' : ''}
              </span>
            )}
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className={cat.parent_id ? 'font-medium text-on-surface-variant' : 'font-semibold text-on-surface'}>
                  {cat.name}
                </span>
                {cat._childrenCount > 0 && (
                  <span className="text-[11px] font-mono text-outline bg-surface-container-high px-1.5 py-0.5 rounded">
                    {cat._childrenCount} con
                  </span>
                )}
              </div>
              <p className="text-xs font-mono text-outline">#{cat.id} • {cat.slug}</p>
            </div>
          </div>
        )
      },
    },
    {
      key: 'parent',
      header: 'Cấp danh mục',
      render: (cat) => {
        if (!cat.parent_id) {
          return (
            <span className="text-xs text-outline bg-surface-container-high px-2 py-0.5 rounded-md font-medium">
              Danh mục gốc
            </span>
          )
        }
        const parent = categoryMap[cat.parent_id]
        return (
          <span className="text-xs text-primary bg-primary/10 px-2 py-0.5 rounded-md">
            Thuộc: {parent?.name || `#${cat.parent_id}`}
          </span>
        )
      },
    },
    {
      key: 'products_count',
      header: 'Sản phẩm',
      align: 'center',
      render: (cat) => (
        <span className="px-2.5 py-0.5 rounded-full bg-surface-container-high text-xs font-mono font-bold text-on-surface">
          {Number(cat.products_count ?? 0)}
        </span>
      ),
    },
    {
      key: 'sort_order',
      header: 'Thứ tự',
      align: 'center',
      render: (cat) => <span className="text-xs font-mono text-outline">{cat.sort_order ?? 0}</span>,
    },
    {
      key: 'status',
      header: 'Trạng thái',
      align: 'center',
      render: (cat) => {
        const isActive = Boolean(cat.status ?? cat.is_active ?? true)
        return (
          <Badge variant={isActive ? 'success' : 'warning'} size="sm">
            {isActive ? 'Hoạt động' : 'Tạm ẩn'}
          </Badge>
        )
      },
    },
    {
      key: 'actions',
      header: 'Thao tác',
      align: 'right',
      render: (cat) => {
        const isActive = Boolean(cat.status ?? cat.is_active ?? true)
        const hasBlockers = Number(cat.products_count ?? 0) > 0 || (cat._childrenCount ?? 0) > 0
        return (
          <div className="flex items-center justify-end gap-1 whitespace-nowrap">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="p-1.5"
              onClick={() => handleOpenCreate(cat.id)}
              title="Thêm danh mục con"
              aria-label={`Thêm danh mục con cho ${cat.name}`}
            >
              <Icon name="add_circle" size="xs" />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="p-1.5"
              onClick={() => handleOpenEdit(cat)}
              title="Chỉnh sửa"
              aria-label={`Chỉnh sửa danh mục ${cat.name}`}
            >
              <Icon name="edit" size="xs" />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className={
                isActive
                  ? 'text-warning hover:bg-warning/15 px-2 text-xs'
                  : 'text-secondary hover:bg-secondary/15 px-2 text-xs font-semibold'
              }
              onClick={() => setStatusActionTarget(cat)}
              title={isActive ? 'Tạm ẩn danh mục' : 'Hiển thị lại danh mục'}
            >
              <Icon name={isActive ? 'visibility_off' : 'visibility'} size="xs" />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="text-error hover:bg-error/15 p-1.5"
              onClick={() => setDeleteTarget(cat)}
              title={
                hasBlockers
                  ? 'Danh mục đang có con hoặc sản phẩm — hệ thống sẽ chặn xóa trực tiếp'
                  : 'Xóa danh mục'
              }
              aria-label={`Xóa danh mục ${cat.name}`}
            >
              <Icon name="delete" size="xs" />
            </Button>
          </div>
        )
      },
    },
  ]

  return (
    <>
      <AdminDataListBlueprint
        title="Quản lý Danh mục"
        subtitle={`Phân cấp danh mục sản phẩm (${visibleRows.length}/${categories.length} danh mục)`}
        breadcrumbItems={[
          { label: 'Admin', to: '/admin' },
          { label: 'Danh mục' },
        ]}
        primaryAction={
          <Button onClick={() => handleOpenCreate()} variant="primary" size="sm" leftIcon="add">
            Thêm danh mục
          </Button>
        }
        tabs={STATUS_TABS}
        activeTab={statusFilter}
        onTabChange={setStatusFilter}
        searchValue={search}
        onSearchChange={setSearch}
        searchPlaceholder="Tìm theo tên, đường dẫn slug..."
        filterControls={
          isTreeMode && categories.length > 0 ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              leftIcon={collapsedIds.size > 0 ? 'unfold_more' : 'unfold_less'}
              onClick={handleToggleAllCollapse}
            >
              {collapsedIds.size > 0 ? 'Mở rộng cây' : 'Thu gọn cây'}
            </Button>
          ) : null
        }
        columns={columns}
        data={visibleRows}
        keyField="id"
        loading={loading}
        emptyMessage="Không tìm thấy danh mục nào phù hợp."
      />

      {/* Create / Edit Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editingCategory ? `Chỉnh sửa: ${editingCategory.name}` : 'Thêm danh mục mới'}
        size="md"
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          {editingCategory && editingProductCount > 0 && (isParentChanged || isHidingCategory) && (
            <Alert variant="warning">
              Danh mục này hiện có <strong>{editingProductCount}</strong> sản phẩm liên kết.
              {isHidingCategory &&
                ' Khi chuyển sang Tạm ẩn, các sản phẩm thuộc danh mục này sẽ không còn hiển thị trên storefront và không thể gán cho sản phẩm mới.'}
              {isParentChanged &&
                ' Khi thay đổi danh mục cha, bộ lọc theo danh mục cha cũ/mới trên storefront sẽ tự động cập nhật theo cây mới.'}
            </Alert>
          )}

          <Input
            label="Tên danh mục"
            value={form.name}
            onChange={(e) => handleNameChange(e.target.value)}
            placeholder="Ví dụ: Điện thoại di động, Phụ kiện..."
            error={errors.name?.[0]}
            required
          />

          <Input
            label="Đường dẫn tĩnh (Slug)"
            value={form.slug}
            onChange={(e) => setForm({ ...form, slug: e.target.value })}
            placeholder="dien-thoai-di-dong"
            error={errors.slug?.[0]}
            required
          />

          <div className="flex flex-col gap-1">
            <label className="text-sm font-medium text-on-surface-variant">Danh mục cha</label>
            <select
              value={form.parent_id}
              onChange={(e) => setForm({ ...form, parent_id: e.target.value })}
              className="w-full bg-surface-container-low text-on-surface rounded-xl px-3 py-2 text-sm border border-outline-variant/50 focus:outline-none focus:ring-2 focus:ring-primary"
            >
              <option value="">(Không có - Danh mục gốc)</option>
              {flatTreeOrder
                .filter((c) => !blockedParentIds.has(c.id))
                .map((c) => {
                  const isHidden = !Boolean(c.status ?? c.is_active ?? true)
                  return (
                    <option key={c.id} value={c.id}>
                      {`${'— '.repeat(c._depth)}${c.name}${isHidden ? ' (Tạm ẩn)' : ''}`}
                    </option>
                  )
                })}
            </select>
            {editingCategory && (
              <p className="text-[11px] text-outline">
                Các danh mục con/cháu của "{editingCategory.name}" đã được ẩn khỏi danh sách để tránh vòng lặp phân cấp.
              </p>
            )}
            {errors.parent_id && <p className="text-xs text-error">{errors.parent_id[0]}</p>}
          </div>

          <div className="grid grid-cols-2 gap-4">
            <Input
              label="Thứ tự hiển thị"
              type="number"
              min="0"
              value={form.sort_order}
              onChange={(e) => setForm({ ...form, sort_order: e.target.value })}
              error={errors.sort_order?.[0]}
            />

            <div className="flex flex-col gap-1">
              <label className="text-sm font-medium text-on-surface-variant">Trạng thái</label>
              <select
                value={form.status ? '1' : '0'}
                onChange={(e) => setForm({ ...form, status: e.target.value === '1' })}
                className="w-full bg-surface-container-low text-on-surface rounded-xl px-3 py-2 text-sm border border-outline-variant/50 focus:outline-none focus:ring-2 focus:ring-primary"
              >
                <option value="1">Hoạt động (Hiển thị)</option>
                <option value="0">Tạm ẩn</option>
              </select>
            </div>
          </div>

          <Input
            label="Đường dẫn ảnh biểu trưng (URL)"
            value={form.image}
            onChange={(e) => setForm({ ...form, image: e.target.value })}
            placeholder="https://example.com/icon.png hoặc để trống"
            error={errors.image?.[0]}
          />

          <div className="flex flex-col gap-1">
            <label className="text-sm font-medium text-on-surface-variant">Mô tả ngắn</label>
            <textarea
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              rows={3}
              placeholder="Mô tả danh mục hỗ trợ SEO..."
              className="w-full bg-surface-container-low text-on-surface placeholder:text-outline rounded-xl px-3 py-2 text-sm border border-outline-variant/50 focus:outline-none focus:ring-2 focus:ring-primary resize-none"
            />
            {errors.description && <p className="text-xs text-error">{errors.description[0]}</p>}
          </div>

          <div className="flex justify-end gap-3 pt-3 border-t border-outline-variant/10">
            <Button type="button" variant="ghost" onClick={() => setModalOpen(false)} disabled={submitting}>
              Hủy
            </Button>
            <Button type="submit" variant="primary" loading={submitting}>
              {editingCategory ? 'Lưu thay đổi' : 'Tạo mới'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Status Toggle Confirmation */}
      <ConfirmModal
        open={Boolean(statusActionTarget)}
        onClose={() => setStatusActionTarget(null)}
        onConfirm={handleConfirmStatusToggle}
        title={
          Boolean(statusActionTarget?.status ?? statusActionTarget?.is_active ?? true)
            ? 'Tạm ẩn danh mục'
            : 'Hiển thị lại danh mục'
        }
        message={
          Boolean(statusActionTarget?.status ?? statusActionTarget?.is_active ?? true)
            ? `Danh mục "${statusActionTarget?.name}" hiện có ${statusActionTarget?.products_count ?? 0} sản phẩm và ${statusActionTarget?._childrenCount ?? 0} danh mục con. Khi tạm ẩn, sản phẩm thuộc danh mục này sẽ không còn hiển thị trên storefront.`
            : `Hiển thị lại danh mục "${statusActionTarget?.name}" trên storefront và cho phép gán sản phẩm mới?`
        }
        confirmText={
          Boolean(statusActionTarget?.status ?? statusActionTarget?.is_active ?? true)
            ? 'Tạm ẩn'
            : 'Hiển thị lại'
        }
        variant={
          Boolean(statusActionTarget?.status ?? statusActionTarget?.is_active ?? true)
            ? 'warning'
            : 'primary'
        }
        loading={togglingStatus}
      />

      {/* Delete Confirmation */}
      <ConfirmModal
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
        title="Xác nhận xóa danh mục"
        message={
          Number(deleteTarget?.products_count ?? 0) > 0 || (deleteTarget?._childrenCount ?? 0) > 0
            ? `Danh mục "${deleteTarget?.name}" hiện có ${deleteTarget?.products_count ?? 0} sản phẩm và ${deleteTarget?._childrenCount ?? 0} danh mục con nên hệ thống sẽ chặn xóa trực tiếp. Hãy tạm ẩn danh mục nếu muốn ngừng hiển thị.`
            : `Bạn có chắc chắn muốn xóa danh mục "${deleteTarget?.name}" khỏi hệ thống?`
        }
        confirmText="Xóa danh mục"
        variant="danger"
        loading={deleting}
      />
    </>
  )
}
