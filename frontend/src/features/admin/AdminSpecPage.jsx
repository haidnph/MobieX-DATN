// src/features/admin/AdminSpecPage.jsx
// Standardized Admin Product Specification & Attributes Management powered by AdminDataListBlueprint & MobieX Design System.

import { useCallback, useEffect, useMemo, useState } from 'react'
import axiosClient from '../../api/axiosClient'
import EP from '../../api/endpoints'
import { useToast } from '../../contexts/ToastContext'
import { AdminDataListBlueprint } from '../../blueprints'
import {
  Button,
  Input,
  Select,
  Badge,
  Modal,
  ConfirmModal,
  Icon,
} from '../../design-system'

const VALUE_TYPE_LABELS = {
  text: 'Văn bản (text)',
  number: 'Số (number)',
  boolean: 'Có / Không (boolean)',
}

const APPLIES_TO_LABELS = {
  all: 'Tất cả sản phẩm',
  phone: 'Điện thoại',
  accessory: 'Phụ kiện',
}

const APPLIES_TO_VARIANTS = {
  all: 'neutral',
  phone: 'primary',
  accessory: 'secondary',
}

const TABS = [
  { key: '', label: 'Tất cả' },
  { key: 'phone', label: 'Điện thoại' },
  { key: 'accessory', label: 'Phụ kiện' },
]

const EMPTY_FORM = {
  name: '',
  unit: '',
  value_type: 'text',
  applies_to: 'all',
  sort_order: '0',
  is_active: true,
}

export default function AdminSpecPage() {
  const { showToast } = useToast()

  const [defs, setDefs] = useState([])
  const [loading, setLoading] = useState(true)
  const [filterAppliesTo, setFilterAppliesTo] = useState('')
  const [search, setSearch] = useState('')

  // Modal create/edit
  const [modalOpen, setModalOpen] = useState(false)
  const [editing, setEditing] = useState(null)
  const [submitting, setSubmitting] = useState(false)
  const [errors, setErrors] = useState({})
  const [form, setForm] = useState({ ...EMPTY_FORM })

  // Delete
  const [deleteTarget, setDeleteTarget] = useState(null)
  const [deleting, setDeleting] = useState(false)

  // ── Fetch ─────────────────────────────────────────────────────────────────
  const fetchDefs = useCallback(async () => {
    setLoading(true)
    try {
      const params = {}
      if (filterAppliesTo) params.applies_to = filterAppliesTo
      const { data } = await axiosClient.get(EP.SPEC_DEFINITIONS, { params })
      setDefs(Array.isArray(data) ? data : (data.data ?? []))
    } catch {
      showToast('Không thể tải danh sách thông số kỹ thuật.', 'error')
    } finally {
      setLoading(false)
    }
  }, [showToast, filterAppliesTo])

  useEffect(() => {
    fetchDefs()
  }, [fetchDefs])

  // Filter by search
  const filteredDefs = useMemo(() => {
    if (!search.trim()) return defs
    const q = search.toLowerCase().trim()
    return defs.filter(
      (d) =>
        (d.name && d.name.toLowerCase().includes(q)) ||
        (d.unit && d.unit.toLowerCase().includes(q)),
    )
  }, [defs, search])

  // ── Modal handlers ─────────────────────────────────────────────────────────
  const handleOpenCreate = () => {
    setEditing(null)
    setForm({ ...EMPTY_FORM })
    setErrors({})
    setModalOpen(true)
  }

  const handleOpenEdit = (def) => {
    setEditing(def)
    setForm({
      name: def.name || '',
      unit: def.unit || '',
      value_type: def.value_type || 'text',
      applies_to: def.applies_to || 'all',
      sort_order: def.sort_order != null ? String(def.sort_order) : '0',
      is_active: def.is_active !== false,
    })
    setErrors({})
    setModalOpen(true)
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    setSubmitting(true)
    setErrors({})

    const payload = {
      name: form.name.trim(),
      unit: form.unit.trim() || null,
      value_type: form.value_type,
      applies_to: form.applies_to,
      sort_order: parseInt(form.sort_order, 10) || 0,
      is_active: form.is_active,
    }

    try {
      if (editing) {
        await axiosClient.put(EP.SPEC_DEFINITIONS_BY_ID(editing.id), payload)
        showToast('Cập nhật thông số kỹ thuật thành công!', 'success')
      } else {
        await axiosClient.post(EP.SPEC_DEFINITIONS, payload)
        showToast('Thêm thông số kỹ thuật thành công!', 'success')
      }
      setModalOpen(false)
      fetchDefs()
    } catch (err) {
      if (err.validationErrors) setErrors(err.validationErrors)
      showToast(err.message || 'Lỗi khi lưu thông số kỹ thuật', 'error')
    } finally {
      setSubmitting(false)
    }
  }

  const handleDelete = async () => {
    if (!deleteTarget) return
    setDeleting(true)
    try {
      await axiosClient.delete(EP.SPEC_DEFINITIONS_BY_ID(deleteTarget.id))
      showToast('Đã xóa thông số kỹ thuật.', 'success')
      setDeleteTarget(null)
      fetchDefs()
    } catch (err) {
      showToast(err.message || 'Không thể xóa thông số kỹ thuật', 'error')
    } finally {
      setDeleting(false)
    }
  }

  const columns = [
    {
      key: 'name',
      header: 'Tên thông số',
      render: (def) => <span className="font-semibold text-on-surface">{def.name}</span>,
    },
    {
      key: 'unit',
      header: 'Đơn vị',
      render: (def) => (
        <span className="font-mono text-xs text-on-surface-variant">
          {def.unit || <span className="text-outline italic">—</span>}
        </span>
      ),
    },
    {
      key: 'value_type',
      header: 'Kiểu dữ liệu',
      render: (def) => (
        <span className="px-2.5 py-0.5 bg-surface-container-high rounded-full text-xs font-medium text-on-surface">
          {VALUE_TYPE_LABELS[def.value_type] || def.value_type}
        </span>
      ),
    },
    {
      key: 'applies_to',
      header: 'Áp dụng cho',
      render: (def) => (
        <Badge variant={APPLIES_TO_VARIANTS[def.applies_to] || 'neutral'} size="sm">
          {APPLIES_TO_LABELS[def.applies_to] || def.applies_to}
        </Badge>
      ),
    },
    {
      key: 'sort_order',
      header: 'Thứ tự',
      align: 'center',
      render: (def) => (
        <span className="font-mono text-xs text-on-surface-variant">{def.sort_order ?? 0}</span>
      ),
    },
    {
      key: 'is_active',
      header: 'Trạng thái',
      align: 'center',
      render: (def) => (
        <Badge variant={def.is_active !== false ? 'success' : 'neutral'} size="sm">
          {def.is_active !== false ? 'Hoạt động' : 'Ẩn'}
        </Badge>
      ),
    },
    {
      key: 'actions',
      header: 'Thao tác',
      align: 'right',
      render: (def) => (
        <div className="flex items-center justify-end gap-1.5">
          <Button
            variant="outline"
            size="sm"
            leftIcon="edit"
            onClick={() => handleOpenEdit(def)}
          >
            Sửa
          </Button>
          <Button
            variant="ghost"
            size="sm"
            className="text-error hover:bg-error-container/20"
            leftIcon="delete"
            onClick={() => setDeleteTarget(def)}
          >
            Xóa
          </Button>
        </div>
      ),
    },
  ]

  return (
    <>
      <AdminDataListBlueprint
        title="Thông số kỹ thuật (Specifications)"
        subtitle="Quản lý định nghĩa thông số tiêu chuẩn áp dụng cho sản phẩm và biến thể."
        breadcrumbItems={[
          { label: 'Admin', to: '/admin' },
          { label: 'Thông số kỹ thuật' },
        ]}
        primaryAction={
          <Button variant="primary" size="sm" leftIcon="add" onClick={handleOpenCreate}>
            Thêm thông số
          </Button>
        }
        tabs={TABS}
        activeTab={filterAppliesTo}
        onTabChange={setFilterAppliesTo}
        searchValue={search}
        onSearchChange={setSearch}
        searchPlaceholder="Tìm kiếm theo tên thông số, đơn vị..."
        columns={columns}
        data={filteredDefs}
        keyField="id"
        loading={loading}
        emptyMessage="Chưa có thông số kỹ thuật nào."
      />

      {/* Create / Edit Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? `Chỉnh sửa: ${editing.name}` : 'Thêm thông số kỹ thuật mới'}
        size="md"
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          <Input
            label="Tên thông số *"
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
            placeholder="Ví dụ: Dung lượng RAM, Màn hình..."
            error={errors.name?.[0]}
            required
          />

          <Input
            label="Đơn vị đo lường (nếu có)"
            value={form.unit}
            onChange={(e) => setForm({ ...form, unit: e.target.value })}
            placeholder="Ví dụ: GB, inch, mAh..."
            error={errors.unit?.[0]}
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="text-xs font-semibold text-on-surface-variant block mb-1">
                Kiểu dữ liệu *
              </label>
              <select
                value={form.value_type}
                onChange={(e) => setForm({ ...form, value_type: e.target.value })}
                className="w-full bg-surface-container-low text-on-surface rounded-xl px-3 py-2 text-sm border border-outline-variant/40 focus:outline-none focus:ring-2 focus:ring-primary"
              >
                <option value="text">Văn bản (text)</option>
                <option value="number">Số (number)</option>
                <option value="boolean">Có / Không (boolean)</option>
              </select>
            </div>

            <div>
              <label className="text-xs font-semibold text-on-surface-variant block mb-1">
                Áp dụng cho *
              </label>
              <select
                value={form.applies_to}
                onChange={(e) => setForm({ ...form, applies_to: e.target.value })}
                className="w-full bg-surface-container-low text-on-surface rounded-xl px-3 py-2 text-sm border border-outline-variant/40 focus:outline-none focus:ring-2 focus:ring-primary"
              >
                <option value="all">Tất cả sản phẩm</option>
                <option value="phone">Điện thoại</option>
                <option value="accessory">Phụ kiện</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-center">
            <Input
              label="Thứ tự hiển thị"
              type="number"
              min="0"
              value={form.sort_order}
              onChange={(e) => setForm({ ...form, sort_order: e.target.value })}
              placeholder="0"
              error={errors.sort_order?.[0]}
            />

            <div className="pt-4">
              <label className="flex items-center gap-2 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={form.is_active}
                  onChange={(e) => setForm({ ...form, is_active: e.target.checked })}
                  className="w-4 h-4 rounded accent-primary cursor-pointer"
                />
                <span className="text-sm font-medium text-on-surface">Kích hoạt hoạt động</span>
              </label>
            </div>
          </div>

          <div className="flex justify-end gap-3 pt-3 border-t border-outline-variant/15">
            <Button type="button" variant="ghost" onClick={() => setModalOpen(false)} disabled={submitting}>
              Hủy
            </Button>
            <Button type="submit" variant="primary" loading={submitting}>
              {editing ? 'Lưu thay đổi' : 'Tạo mới'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Delete Confirmation */}
      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Xóa thông số kỹ thuật"
        message={`Bạn có chắc chắn muốn xóa thông số "${deleteTarget?.name}"? Dữ liệu thông số của các sản phẩm liên quan cũng sẽ bị ảnh hưởng.`}
        confirmText="Xác nhận xóa"
        variant="danger"
        onConfirm={handleDelete}
        onClose={() => setDeleteTarget(null)}
        loading={deleting}
      />
    </>
  )
}
