// src/features/admin/AdminBrandPage.jsx
// Admin brand catalog management powered by AdminDataListBlueprint & MobieX Design System.

import { useCallback, useEffect, useMemo, useState } from 'react'
import axiosClient from '../../api/axiosClient'
import EP from '../../api/endpoints'
import { useToast } from '../../contexts/ToastContext'
import { AdminDataListBlueprint } from '../../blueprints'
import {
  Button,
  Input,
  Badge,
  Modal,
  ConfirmModal,
  Icon,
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
  { key: 'inactive', label: 'Ngừng hoạt động' },
]

export default function AdminBrandPage() {
  const { showToast } = useToast()

  const [brands, setBrands] = useState([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('all')

  // Create / Edit modal
  const [modalOpen, setModalOpen] = useState(false)
  const [editingBrand, setEditingBrand] = useState(null)
  const [submitting, setSubmitting] = useState(false)
  const [errors, setErrors] = useState({})

  const [form, setForm] = useState({
    name: '',
    slug: '',
    logo: '',
    description: '',
    status: true,
  })

  // Delete / Disable confirm dialogs
  const [deleteTarget, setDeleteTarget] = useState(null)
  const [deleting, setDeleting] = useState(false)
  const [statusActionTarget, setStatusActionTarget] = useState(null)
  const [togglingStatus, setTogglingStatus] = useState(false)

  // ── Fetch Brands (Admin endpoint shows active + inactive + products_count) ─
  const fetchBrands = useCallback(async () => {
    setLoading(true)
    try {
      const params = { per_page: 100 }
      if (statusFilter !== 'all') params.status = statusFilter
      if (search.trim()) params.search = search.trim()

      const { data } = await axiosClient.get(EP.ADMIN_BRANDS, { params })
      const list = data.data ?? data
      setBrands(Array.isArray(list) ? list : [])
    } catch {
      showToast('Không thể tải danh sách thương hiệu.', 'error')
    } finally {
      setLoading(false)
    }
  }, [search, statusFilter, showToast])

  useEffect(() => {
    fetchBrands()
  }, [fetchBrands])

  // ── Modal Handlers ────────────────────────────────────────────────────────
  const handleOpenCreate = () => {
    setEditingBrand(null)
    setForm({
      name: '',
      slug: '',
      logo: '',
      description: '',
      status: true,
    })
    setErrors({})
    setModalOpen(true)
  }

  const handleOpenEdit = (b) => {
    setEditingBrand(b)
    setForm({
      name: b.name ?? '',
      slug: b.slug ?? '',
      logo: b.logo ?? b.logo_url ?? '',
      description: b.description ?? '',
      status: Boolean(b.status ?? b.is_active ?? true),
    })
    setErrors({})
    setModalOpen(true)
  }

  const handleNameChange = (val) => {
    setForm((prev) => ({
      ...prev,
      name: val,
      slug: editingBrand ? prev.slug : slugify(val),
    }))
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    setSubmitting(true)
    setErrors({})

    const payload = {
      name: form.name.trim(),
      slug: form.slug.trim(),
      logo: form.logo ? form.logo.trim() : null,
      description: form.description ? form.description.trim() : null,
      status: Boolean(form.status),
    }

    try {
      if (editingBrand) {
        const { data } = await axiosClient.patch(`${EP.BRANDS}/${editingBrand.id}`, payload)
        showToast(data.warning || 'Cập nhật thương hiệu thành công!', data.warning ? 'warning' : 'success')
      } else {
        await axiosClient.post(EP.BRANDS, payload)
        showToast('Tạo thương hiệu mới thành công!', 'success')
      }
      setModalOpen(false)
      fetchBrands()
    } catch (err) {
      if (err.response?.status === 422) {
        setErrors(err.response.data?.errors ?? {})
      } else {
        const msg = err.response?.data?.message ?? 'Đã có lỗi xảy ra khi lưu thương hiệu.'
        showToast(msg, 'error')
      }
    } finally {
      setSubmitting(false)
    }
  }

  // ── Deactivate / Restore Handler ──────────────────────────────────────────
  const handleConfirmStatusToggle = async () => {
    if (!statusActionTarget) return
    const isActive = Boolean(statusActionTarget.status ?? statusActionTarget.is_active ?? true)
    setTogglingStatus(true)
    try {
      if (isActive) {
        const { data } = await axiosClient.post(EP.ADMIN_BRAND_DEACTIVATE(statusActionTarget.id))
        showToast(data.message || 'Đã ngừng hoạt động thương hiệu.', 'warning')
      } else {
        const { data } = await axiosClient.post(EP.ADMIN_BRAND_RESTORE(statusActionTarget.id))
        showToast(data.message || 'Đã khôi phục thương hiệu thành công!', 'success')
      }
      setStatusActionTarget(null)
      fetchBrands()
    } catch (err) {
      showToast(err.response?.data?.message || 'Không thể cập nhật trạng thái thương hiệu.', 'error')
    } finally {
      setTogglingStatus(false)
    }
  }

  // ── Safe Delete Handler (Only when no products/references exist) ──────────
  const handleDelete = async () => {
    if (!deleteTarget) return
    setDeleting(true)
    try {
      await axiosClient.delete(`${EP.BRANDS}/${deleteTarget.id}`)
      showToast('Đã xóa thương hiệu chưa phát sinh liên kết thành công!', 'success')
      setDeleteTarget(null)
      fetchBrands()
    } catch (err) {
      const msg = err.response?.data?.message || err.response?.data?.error || 'Không thể xóa thương hiệu này.'
      showToast(msg, 'error')
    } finally {
      setDeleting(false)
    }
  }

  const filteredBrands = useMemo(() => {
    const q = search.toLowerCase().trim()
    return brands.filter((b) => {
      if (!q) return true
      return (
        b.name?.toLowerCase().includes(q) ||
        b.slug?.toLowerCase().includes(q) ||
        b.description?.toLowerCase().includes(q)
      )
    })
  }, [brands, search])

  const columns = [
    {
      key: 'brand',
      header: 'Thương hiệu',
      render: (b) => {
        const logoUrl = b.logo ?? b.logo_url
        return (
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-surface-container-high border border-outline-variant/20 overflow-hidden flex items-center justify-center shrink-0 p-1">
              {logoUrl ? (
                <img
                  src={logoUrl}
                  alt={b.name}
                  className="w-full h-full object-contain"
                  onError={(e) => {
                    e.target.onerror = null
                    e.target.style.display = 'none'
                  }}
                />
              ) : (
                <Icon name="branding_watermark" size="sm" className="text-outline" />
              )}
            </div>
            <div>
              <p className="font-semibold text-on-surface">{b.name}</p>
              <p className="text-xs text-outline font-mono">#{b.id} • {b.slug}</p>
            </div>
          </div>
        )
      },
    },
    {
      key: 'products_count',
      header: 'Sản phẩm liên kết',
      align: 'center',
      render: (b) => (
        <span className="px-2.5 py-0.5 rounded-full bg-surface-container-high text-xs font-mono font-bold text-on-surface">
          {Number(b.products_count ?? 0)}
        </span>
      ),
    },
    {
      key: 'description',
      header: 'Mô tả',
      render: (b) => (
        <span className="text-xs text-on-surface-variant line-clamp-2 max-w-xs">
          {b.description || '—'}
        </span>
      ),
    },
    {
      key: 'status',
      header: 'Trạng thái',
      align: 'center',
      render: (b) => {
        const isActive = Boolean(b.status ?? b.is_active ?? true)
        return (
          <Badge variant={isActive ? 'success' : 'warning'} size="sm">
            {isActive ? 'Hoạt động' : 'Ngừng hoạt động'}
          </Badge>
        )
      },
    },
    {
      key: 'actions',
      header: 'Thao tác',
      align: 'right',
      render: (b) => {
        const isActive = Boolean(b.status ?? b.is_active ?? true)
        const hasProducts = Number(b.products_count ?? 0) > 0
        return (
          <div className="flex items-center justify-end gap-1.5 whitespace-nowrap">
            <Button
              variant="ghost"
              size="sm"
              className="p-1.5"
              onClick={() => handleOpenEdit(b)}
              title="Chỉnh sửa"
            >
              <Icon name="edit" size="xs" />
            </Button>
            <Button
              variant="ghost"
              size="sm"
              className={isActive ? 'text-warning hover:bg-warning/15 px-2 text-xs' : 'text-secondary hover:bg-secondary/15 px-2 text-xs font-semibold'}
              onClick={() => setStatusActionTarget(b)}
              title={isActive ? 'Ngừng hoạt động' : 'Khôi phục hoạt động'}
            >
              <Icon name={isActive ? 'pause_circle' : 'play_circle'} size="xs" />
              <span className="ml-1">{isActive ? 'Ngừng' : 'Khôi phục'}</span>
            </Button>
            {!hasProducts && (
              <Button
                variant="ghost"
                size="sm"
                className="text-error hover:bg-error/15 p-1.5"
                onClick={() => setDeleteTarget(b)}
                title="Xóa thương hiệu (chưa có sản phẩm liên kết)"
              >
                <Icon name="delete" size="xs" />
              </Button>
            )}
          </div>
        )
      },
    },
  ]

  return (
    <>
      <AdminDataListBlueprint
        title="Quản lý Thương hiệu"
        subtitle={`Danh sách thương hiệu hoạt động & ngừng hoạt động (${filteredBrands.length} thương hiệu)`}
        breadcrumbItems={[
          { label: 'Admin', to: '/admin' },
          { label: 'Thương hiệu' },
        ]}
        primaryAction={
          <Button onClick={handleOpenCreate} variant="primary" size="sm" leftIcon="add">
            Thêm thương hiệu
          </Button>
        }
        tabs={STATUS_TABS}
        activeTab={statusFilter}
        onTabChange={setStatusFilter}
        searchValue={search}
        onSearchChange={setSearch}
        searchPlaceholder="Tìm theo tên thương hiệu, slug..."
        columns={columns}
        data={filteredBrands}
        keyField="id"
        loading={loading}
        emptyMessage="Không tìm thấy thương hiệu nào phù hợp."
      />

      {/* Create / Edit Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editingBrand ? `Chỉnh sửa: ${editingBrand.name}` : 'Thêm thương hiệu mới'}
        size="md"
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          <Input
            label="Tên thương hiệu"
            value={form.name}
            onChange={(e) => handleNameChange(e.target.value)}
            placeholder="Ví dụ: Apple, Samsung, Xiaomi..."
            error={errors.name?.[0]}
            required
          />

          <Input
            label="Đường dẫn tĩnh (Slug)"
            value={form.slug}
            onChange={(e) => setForm({ ...form, slug: e.target.value })}
            placeholder="apple, samsung..."
            error={errors.slug?.[0]}
            required
          />

          <Input
            label="Đường dẫn Logo (URL)"
            value={form.logo}
            onChange={(e) => setForm({ ...form, logo: e.target.value })}
            placeholder="https://example.com/logo.png hoặc để trống"
            error={errors.logo?.[0]}
          />

          <div className="flex flex-col gap-1">
            <label className="text-sm font-medium text-on-surface-variant">Trạng thái kinh doanh</label>
            <select
              value={form.status ? '1' : '0'}
              onChange={(e) => setForm({ ...form, status: e.target.value === '1' })}
              className="px-3 py-2 bg-surface-container-low border border-outline-variant/40 rounded-xl text-on-surface text-sm focus:outline-none focus:ring-2 focus:ring-primary"
            >
              <option value="1">Hoạt động (Cho phép gán sản phẩm mới)</option>
              <option value="0">Ngừng hoạt động (Không cho gán sản phẩm mới)</option>
            </select>
            {editingBrand && Number(editingBrand.products_count ?? 0) > 0 && !form.status && (
              <p className="text-xs text-warning mt-1">
                Cảnh báo: Hiện có {editingBrand.products_count} sản phẩm thuộc thương hiệu này (dữ liệu lịch sử vẫn được giữ nguyên).
              </p>
            )}
          </div>

          <div className="flex flex-col gap-1">
            <label className="text-sm font-medium text-on-surface-variant">Mô tả</label>
            <textarea
              rows={3}
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              placeholder="Thông tin giới thiệu ngắn về thương hiệu..."
              className="px-3 py-2 bg-surface-container-low border border-outline-variant/40 rounded-xl text-on-surface text-sm focus:outline-none focus:ring-2 focus:ring-primary resize-none"
            />
          </div>

          <div className="flex justify-end gap-3 pt-2">
            <Button type="button" variant="ghost" onClick={() => setModalOpen(false)}>
              Hủy
            </Button>
            <Button type="submit" variant="primary" loading={submitting}>
              {editingBrand ? 'Lưu thay đổi' : 'Tạo thương hiệu'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Deactivate / Restore Confirmation */}
      <ConfirmModal
        open={Boolean(statusActionTarget)}
        onClose={() => setStatusActionTarget(null)}
        onConfirm={handleConfirmStatusToggle}
        title={
          (statusActionTarget?.status ?? true)
            ? 'Ngừng hoạt động thương hiệu'
            : 'Khôi phục hoạt động thương hiệu'
        }
        message={
          (statusActionTarget?.status ?? true)
            ? `Thương hiệu "${statusActionTarget?.name}" hiện có ${statusActionTarget?.products_count ?? 0} sản phẩm liên kết. Khi ngừng hoạt động, không thể gán thương hiệu này cho sản phẩm mới nhưng lịch sử sản phẩm và đơn hàng vẫn được bảo toàn.`
            : `Khôi phục thương hiệu "${statusActionTarget?.name}" về trạng thái Hoạt động?`
        }
        confirmText={(statusActionTarget?.status ?? true) ? 'Ngừng hoạt động' : 'Khôi phục'}
        variant={(statusActionTarget?.status ?? true) ? 'warning' : 'primary'}
        loading={togglingStatus}
      />

      {/* Delete Confirmation (only shown when products_count === 0) */}
      <ConfirmModal
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
        title="Xác nhận xóa thương hiệu"
        message={`Thương hiệu "${deleteTarget?.name}" chưa có sản phẩm liên kết. Bạn có chắc muốn xóa thương hiệu này?`}
        confirmText="Xóa"
        variant="danger"
        loading={deleting}
      />
    </>
  )
}
