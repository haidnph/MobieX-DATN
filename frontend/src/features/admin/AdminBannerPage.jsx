// src/features/admin/AdminBannerPage.jsx
// Enterprise banner list management powered by AdminDataListBlueprint & MobieX Design System.
// Includes automatic STT, multi-row checkbox selection, bulk move-to-trash, CTR metrics, and responsive preview.

import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import axiosClient from '../../api/axiosClient'
import EP from '../../api/endpoints'
import { formatDate } from '../../utils/formatDate'
import { resolveImageUrl } from '../../utils/resolveImageUrl'
import { useToast } from '../../contexts/ToastContext'
import { AdminDataListBlueprint } from '../../blueprints'
import {
  Badge,
  Button,
  ConfirmModal,
  Icon,
  Modal,
} from '../../design-system'

function BannerThumbnail({ banner, onPreview }) {
  const [imgFailed, setImgFailed] = useState(false)
  const previewUrl = resolveImageUrl(banner.image_path || banner.image_url)

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={() => onPreview(banner)}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault()
          onPreview(banner)
        }
      }}
      className="w-32 h-18 rounded-xl overflow-hidden bg-surface-container-low border border-outline-variant/30 flex items-center justify-center cursor-pointer relative group/img shrink-0"
    >
      {previewUrl && !imgFailed ? (
        <img
          src={previewUrl}
          alt={banner.title}
          onError={() => setImgFailed(true)}
          className="w-full h-full object-cover group-hover/img:scale-105 transition-transform"
        />
      ) : (
        <Icon name="image" size="md" className="text-outline" />
      )}
      <div className="absolute inset-0 bg-black/40 opacity-0 group-hover/img:opacity-100 transition-opacity flex items-center justify-center text-white">
        <Icon name="visibility" size="sm" />
      </div>
    </div>
  )
}

const STATUS_TABS = [
  { key: '', label: 'Tất cả' },
  { key: 'published', label: 'Đang xuất bản' },
  { key: 'draft', label: 'Bản nháp' },
  { key: 'inactive', label: 'Tạm ngừng' },
]

export default function AdminBannerPage() {
  const navigate = useNavigate()
  const { showToast } = useToast()

  const [banners, setBanners] = useState([])
  const [loading, setLoading] = useState(true)
  const [pagination, setPagination] = useState({
    currentPage: 1,
    lastPage: 1,
    total: 0,
    perPage: 15,
  })

  // Filters & Selection
  const [search, setSearch] = useState('')
  const [positionFilter, setPositionFilter] = useState('')
  const [statusFilter, setStatusFilter] = useState('')
  const [selectedIds, setSelectedIds] = useState([])

  // Delete / Bulk Delete targets
  const [deleteTarget, setDeleteTarget] = useState(null)
  const [confirmBulkDelete, setConfirmBulkDelete] = useState(false)
  const [deleting, setDeleting] = useState(false)

  // Preview target modal
  const [previewBanner, setPreviewBanner] = useState(null)
  const [previewDevice, setPreviewDevice] = useState('desktop')

  const fetchBanners = useCallback(
    (page = 1) => {
      setLoading(true)
      const params = { page, per_page: 15 }
      if (search.trim()) params.search = search.trim()
      if (positionFilter) params.position = positionFilter
      if (statusFilter) params.status = statusFilter

      axiosClient
        .get(EP.ADMIN_BANNERS, { params })
        .then(({ data }) => {
          if (data.data && Array.isArray(data.data)) {
            setBanners(data.data)
            setPagination({
              currentPage: data.current_page || 1,
              lastPage: data.last_page || 1,
              total: data.total || data.data.length,
              perPage: data.per_page || 15,
            })
          } else {
            const list = Array.isArray(data) ? data : []
            setBanners(list)
            setPagination({ currentPage: 1, lastPage: 1, total: list.length, perPage: 15 })
          }
          setSelectedIds([])
        })
        .catch((err) => showToast(err.message || 'Không thể tải danh sách banner', 'error'))
        .finally(() => setLoading(false))
    },
    [search, positionFilter, statusFilter, showToast],
  )

  useEffect(() => {
    const timer = setTimeout(() => {
      fetchBanners(1)
    }, 250)
    return () => clearTimeout(timer)
  }, [fetchBanners])

  const handleDelete = async () => {
    if (!deleteTarget) return
    setDeleting(true)
    try {
      await axiosClient.delete(EP.ADMIN_BANNER_DETAIL(deleteTarget.id))
      showToast('Đã chuyển banner vào thùng rác!', 'info')
      setDeleteTarget(null)
      fetchBanners(pagination.currentPage)
    } catch (err) {
      showToast(err.message || 'Không thể xóa banner', 'error')
    } finally {
      setDeleting(false)
    }
  }

  const handleBulkDelete = async () => {
    if (selectedIds.length === 0) return
    setDeleting(true)
    let successCount = 0
    for (const id of selectedIds) {
      try {
        await axiosClient.delete(EP.ADMIN_BANNER_DETAIL(id))
        successCount++
      } catch {
        // continue remaining
      }
    }
    setDeleting(false)
    setConfirmBulkDelete(false)
    setSelectedIds([])
    if (successCount > 0) {
      showToast(`Đã chuyển ${successCount} banner vào thùng rác.`, 'success')
    } else {
      showToast('Không thể xóa các banner đã chọn.', 'error')
    }
    fetchBanners(pagination.currentPage)
  }

  const handleSelectRow = (id) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((k) => k !== id) : [...prev, id]))
  }

  const handleSelectAll = () => {
    const pageIds = banners.map((b) => b.id)
    const allChecked = pageIds.length > 0 && pageIds.every((id) => selectedIds.includes(id))
    setSelectedIds(allChecked ? [] : pageIds)
  }

  const renderStatusBadge = (banner) => {
    const status = banner.status || (banner.is_active ? 'published' : 'inactive')
    if (status === 'published' && banner.is_active) {
      return <Badge variant="success">Đang hiển thị</Badge>
    }
    if (status === 'draft') {
      return <Badge variant="warning">Bản nháp</Badge>
    }
    return <Badge variant="neutral">Tạm ngừng</Badge>
  }

  const renderSchedule = (banner) => {
    if (!banner.start_at && !banner.end_at) {
      return <span className="text-xs text-on-surface-variant font-medium">Vĩnh viễn</span>
    }
    return (
      <div className="text-xs space-y-0.5">
        {banner.start_at && <div className="text-on-surface">Từ: {formatDate(banner.start_at)}</div>}
        {banner.end_at && <div className="text-on-surface-variant">Đến: {formatDate(banner.end_at)}</div>}
      </div>
    )
  }

  const activeFilters = useMemo(() => {
    const list = []
    if (positionFilter) {
      list.push({
        key: 'position',
        label: `Vị trí: ${positionFilter}`,
        onRemove: () => setPositionFilter(''),
      })
    }
    return list
  }, [positionFilter])

  const columns = [
    {
      key: 'sort_order',
      header: 'Thứ tự',
      align: 'center',
      render: (b) => <span className="font-mono text-xs font-bold text-on-surface-variant">#{b.sort_order ?? 0}</span>,
    },
    {
      key: 'preview',
      header: 'Ảnh xem trước',
      render: (b) => <BannerThumbnail banner={b} onPreview={setPreviewBanner} />,
    },
    {
      key: 'title',
      header: 'Tiêu đề & Hiệu suất',
      render: (b) => {
        const impressions = Number(b.impressions_count ?? 0)
        const clicks = Number(b.clicks_count ?? 0)
        const ctr = impressions > 0 ? `${((clicks / impressions) * 100).toFixed(1)}%` : '0%'
        return (
          <div className="min-w-0 max-w-xs">
            <div className="font-bold text-on-surface line-clamp-1">{b.title}</div>
            {b.name && b.name !== b.title && (
              <div className="text-xs text-on-surface-variant mt-0.5 line-clamp-1">Quản trị: {b.name}</div>
            )}
            {b.target_url && (
              <div className="text-[11px] text-outline font-mono mt-1 flex items-center gap-1 line-clamp-1">
                <Icon name="link" size="xs" />
                {b.target_url}
              </div>
            )}
            <div className="flex items-center gap-3 mt-1.5 text-[11px] text-on-surface-variant">
              <span>
                Hiển thị: <strong className="text-on-surface">{impressions.toLocaleString('vi-VN')}</strong>
              </span>
              <span>
                Nhấp: <strong className="text-primary">{clicks.toLocaleString('vi-VN')}</strong>
              </span>
              <span>
                CTR: <strong>{ctr}</strong>
              </span>
            </div>
          </div>
        )
      },
    },
    {
      key: 'position',
      header: 'Vị trí',
      render: (b) => (
        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-surface-container-high text-xs font-medium text-on-surface whitespace-nowrap">
          <Icon name="view_carousel" size="xs" className="text-primary" />
          {b.position === 'home' ? 'Trang chủ' : b.position}
        </span>
      ),
    },
    {
      key: 'schedule',
      header: 'Lịch hiển thị',
      render: (b) => renderSchedule(b),
    },
    {
      key: 'status',
      header: 'Trạng thái',
      align: 'center',
      render: (b) => renderStatusBadge(b),
    },
    {
      key: 'actions',
      header: 'Thao tác',
      align: 'right',
      render: (b) => (
        <div className="flex items-center justify-end gap-1">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="p-1.5"
            title="Xem trước"
            onClick={() => setPreviewBanner(b)}
          >
            <Icon name="visibility" size="xs" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="p-1.5"
            title="Chỉnh sửa"
            onClick={() => navigate(`/admin/banners/${b.id}/edit`)}
          >
            <Icon name="edit" size="xs" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="p-1.5 text-error hover:bg-error/15"
            title="Xóa vào thùng rác"
            onClick={() => setDeleteTarget(b)}
          >
            <Icon name="delete" size="xs" />
          </Button>
        </div>
      ),
    },
  ]

  return (
    <>
      <AdminDataListBlueprint
        title="Quản lý Banner quảng cáo"
        subtitle="Điều chỉnh hình ảnh hero slider, banner phụ và theo dõi tỷ lệ nhấp (CTR) ngoài storefront."
        breadcrumbItems={[
          { label: 'Admin', to: '/admin' },
          { label: 'Banner' },
        ]}
        primaryAction={
          <div className="flex items-center gap-2">
            <Button as={Link} to="/admin/homepage" variant="outline" size="sm" leftIcon="view_quilt">
              Trang chủ CMS
            </Button>
            <Button
              variant="primary"
              size="sm"
              leftIcon="add"
              onClick={() => navigate('/admin/banners/create')}
            >
              Thêm banner mới
            </Button>
          </div>
        }
        tabs={STATUS_TABS}
        activeTab={statusFilter}
        onTabChange={setStatusFilter}
        searchValue={search}
        onSearchChange={setSearch}
        searchPlaceholder="Tìm theo tiêu đề hoặc tên..."
        filterControls={
          <select
            value={positionFilter}
            onChange={(e) => setPositionFilter(e.target.value)}
            className="bg-surface-container-low text-on-surface rounded-xl px-3 py-2 text-xs border border-outline-variant/30 focus:outline-none focus:ring-2 focus:ring-primary"
          >
            <option value="">Tất cả vị trí</option>
            <option value="home">Trang chủ (Hero Slider)</option>
            <option value="catalog">Trang danh mục</option>
            <option value="sidebar">Thanh bên</option>
          </select>
        }
        activeFilters={activeFilters}
        onClearFilters={() => {
          setSearch('')
          setPositionFilter('')
          setStatusFilter('')
        }}
        selectable
        selectedKeys={selectedIds}
        selectedCount={selectedIds.length}
        onSelectRow={handleSelectRow}
        onSelectAll={handleSelectAll}
        onClearSelection={() => setSelectedIds([])}
        bulkActions={
          <Button
            variant="danger"
            size="sm"
            leftIcon="delete"
            onClick={() => setConfirmBulkDelete(true)}
          >
            Chuyển vào thùng rác ({selectedIds.length})
          </Button>
        }
        columns={columns}
        data={banners}
        keyField="id"
        loading={loading}
        currentPage={pagination.currentPage}
        lastPage={pagination.lastPage}
        total={pagination.total}
        pageSize={pagination.perPage}
        onPageChange={(page) => fetchBanners(page)}
        emptyMessage="Không tìm thấy banner nào phù hợp."
      />

      {/* Preview Modal */}
      {previewBanner && (
        <Modal
          open={!!previewBanner}
          onClose={() => setPreviewBanner(null)}
          title={`Xem trước Banner: ${previewBanner.title}`}
          size="lg"
        >
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <span className="text-xs text-on-surface-variant">
                Chế độ hiển thị mô phỏng thiết bị thực tế
              </span>
              <div className="flex items-center gap-1 bg-surface-container-low p-1 rounded-xl border border-outline-variant/30">
                <Button
                  type="button"
                  size="sm"
                  variant={previewDevice === 'desktop' ? 'primary' : 'ghost'}
                  onClick={() => setPreviewDevice('desktop')}
                >
                  Desktop
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant={previewDevice === 'mobile' ? 'primary' : 'ghost'}
                  onClick={() => setPreviewDevice('mobile')}
                >
                  Mobile
                </Button>
              </div>
            </div>

            <div className="flex justify-center bg-surface-container-lowest p-4 rounded-2xl border border-outline-variant/20">
              <div
                className={`relative overflow-hidden rounded-2xl shadow-md transition-all ${
                  previewDevice === 'desktop' ? 'w-full max-w-3xl h-64 md:h-80' : 'w-72 h-96'
                }`}
              >
                <img
                  src={
                    previewDevice === 'mobile' && previewBanner.mobile_image_path
                      ? resolveImageUrl(previewBanner.mobile_image_path)
                      : resolveImageUrl(previewBanner.image_path || previewBanner.image_url)
                  }
                  alt={previewBanner.title}
                  onError={(e) => {
                    e.currentTarget.style.display = 'none'
                  }}
                  className="w-full h-full object-cover"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/30 to-transparent p-6 flex flex-col justify-end text-white">
                  <span className="text-xs uppercase font-bold text-primary-container tracking-wider mb-1">
                    {previewBanner.position === 'home' ? 'Hero Banner' : previewBanner.position}
                  </span>
                  <h3 className="text-xl md:text-2xl font-black">{previewBanner.title}</h3>
                  {previewBanner.description && (
                    <p className="text-sm text-white/80 line-clamp-2 mt-1">{previewBanner.description}</p>
                  )}
                  {previewBanner.cta_label && (
                    <div className="mt-3">
                      <span className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-primary text-on-primary text-xs font-bold shadow-md">
                        {previewBanner.cta_label}
                        <Icon name="arrow_forward" size="xs" />
                      </span>
                    </div>
                  )}
                </div>
              </div>
            </div>

            <div className="flex justify-between items-center pt-2">
              <span className="text-xs text-on-surface-variant">
                Liên kết: <code className="font-mono text-primary">{previewBanner.target_url || 'Chưa thiết lập'}</code>
              </span>
              <Button
                variant="primary"
                onClick={() => {
                  const bId = previewBanner.id
                  setPreviewBanner(null)
                  navigate(`/admin/banners/${bId}/edit`)
                }}
              >
                Chỉnh sửa Banner này
              </Button>
            </div>
          </div>
        </Modal>
      )}

      {/* Single Delete Confirmation */}
      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Chuyển vào Thùng rác"
        message={`Bạn có chắc chắn muốn chuyển banner "${deleteTarget?.title}" vào Thùng rác? Bạn có thể khôi phục lại bất kỳ lúc nào từ mục Thùng rác.`}
        confirmText="Chuyển vào Thùng rác"
        onConfirm={handleDelete}
        onClose={() => setDeleteTarget(null)}
        variant="danger"
        loading={deleting}
      />

      {/* Bulk Delete Confirmation */}
      <ConfirmModal
        open={confirmBulkDelete}
        title="Chuyển nhiều Banner vào Thùng rác?"
        message={`Bạn có chắc chắn muốn chuyển ${selectedIds.length} banner đã chọn vào Thùng rác?`}
        confirmText={`Chuyển ${selectedIds.length} mục`}
        onConfirm={handleBulkDelete}
        onClose={() => setConfirmBulkDelete(false)}
        variant="danger"
        loading={deleting}
      />
    </>
  )
}
