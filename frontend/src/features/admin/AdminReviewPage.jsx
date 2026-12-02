// src/features/admin/AdminReviewPage.jsx
// Standardized Admin Review Moderation Interface powered by AdminDataListBlueprint.
// Item 18: Approve, Hide with mandatory moderation note, Admin Reply, Rating filter, Search & Pagination.

import { useEffect, useState } from 'react'
import axiosClient from '../../api/axiosClient'
import EP from '../../api/endpoints'
import { formatDate } from '../../utils/formatDate'
import { useToast } from '../../contexts/ToastContext'
import { AdminDataListBlueprint } from '../../blueprints'
import { Badge, Button, Icon, Modal, Select } from '../../design-system'

const STATUS_CONFIG = {
  pending: { label: 'Chờ duyệt', variant: 'pending' },
  approved: { label: 'Đã duyệt (Hiện)', variant: 'success' },
  hidden: { label: 'Đã ẩn', variant: 'error' },
}

const STATUS_TABS = [
  { key: 'pending', label: 'Chờ duyệt' },
  { key: 'approved', label: 'Đã phê duyệt' },
  { key: 'hidden', label: 'Đã ẩn' },
  { key: '', label: 'Tất cả' },
]

export default function AdminReviewPage() {
  const { showToast } = useToast()

  const [reviews, setReviews] = useState([])
  const [filterStatus, setFilterStatus] = useState('pending')
  const [filterRating, setFilterRating] = useState('')
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)
  const [meta, setMeta] = useState({ current_page: 1, last_page: 1, total: 0 })
  const [loading, setLoading] = useState(true)
  const [actionId, setActionId] = useState(null)

  const [modModal, setModModal] = useState(null) // { review, targetStatus }
  const [modNote, setModNote] = useState('')
  const [adminReply, setAdminReply] = useState('')

  const fetchReviews = (targetPage = page) => {
    setLoading(true)
    axiosClient
      .get(EP.ADMIN_REVIEWS, {
        params: {
          page: targetPage,
          per_page: 15,
          status: filterStatus || undefined,
          rating: filterRating || undefined,
          search: search.trim() || undefined,
        },
      })
      .then(({ data }) => {
        const list = Array.isArray(data?.data) ? data.data : Array.isArray(data) ? data : []
        setReviews(list)
        setMeta({
          current_page: data?.current_page ?? 1,
          last_page: data?.last_page ?? 1,
          total: data?.total ?? list.length,
        })
      })
      .catch((err) => showToast(err.message || 'Không thể tải danh sách đánh giá', 'error'))
      .finally(() => setLoading(false))
  }

  useEffect(() => {
    fetchReviews(page)
  }, [page, filterStatus, filterRating])

  useEffect(() => {
    const t = setTimeout(() => {
      if (page === 1) fetchReviews(1)
      else setPage(1)
    }, 300)
    return () => clearTimeout(t)
  }, [search])

  const openModerationModal = (review, targetStatus) => {
    setModModal({ review, targetStatus })
    setModNote(review.moderation_note || '')
    setAdminReply(review.admin_reply || '')
  }

  const handleSubmitModeration = async (event) => {
    event.preventDefault()
    if (!modModal) return
    const { review, targetStatus } = modModal

    if (targetStatus === 'hidden' && modNote.trim().length < 3) {
      showToast('Vui lòng nhập lý do ẩn đánh giá (tối thiểu 3 ký tự).', 'warning')
      return
    }

    setActionId(review.id)
    try {
      await axiosClient.patch(EP.ADMIN_REVIEW_STATUS(review.id), {
        status: targetStatus,
        moderation_note: modNote.trim() || undefined,
        admin_reply: adminReply.trim() || undefined,
      })
      showToast(
        targetStatus === 'approved' ? 'Đã duyệt & cập nhật phản hồi đánh giá!' : 'Đã ẩn đánh giá thành công.',
        'success',
      )
      setModModal(null)
      fetchReviews(page)
    } catch (err) {
      showToast(err.response?.data?.message || err.message || 'Không thể cập nhật đánh giá', 'error')
    } finally {
      setActionId(null)
    }
  }

  const columns = [
    {
      key: 'product',
      header: 'Sản phẩm',
      render: (rev) => {
        const product = rev.product || {}
        return (
          <div className="max-w-[200px]">
            <p className="font-semibold text-on-surface truncate">{product.name || 'Sản phẩm'}</p>
            <p className="text-xs text-outline font-mono">ID: #{product.id || rev.product_id}</p>
          </div>
        )
      },
    },
    {
      key: 'user',
      header: 'Người đánh giá',
      render: (rev) => {
        const user = rev.user || {}
        return (
          <div className="whitespace-nowrap">
            <p className="font-medium text-on-surface">{user.name || 'Khách ẩn danh'}</p>
            <p className="text-xs text-outline">{user.email || '—'}</p>
          </div>
        )
      },
    },
    {
      key: 'content',
      header: 'Số sao & Nội dung',
      render: (rev) => (
        <div className="max-w-sm space-y-1">
          <div className="flex items-center gap-1 text-secondary text-xs">
            {Array.from({ length: 5 }).map((_, i) => (
              <Icon key={i} name={i < rev.rating ? 'star' : 'star_outline'} size="xs" />
            ))}
            <span className="ml-1 font-bold">({rev.rating}/5)</span>
          </div>
          {rev.title && <p className="text-xs font-bold text-on-surface">{rev.title}</p>}
          <p className="text-xs text-on-surface-variant line-clamp-2 leading-relaxed">{rev.content}</p>
          {rev.admin_reply && (
            <p className="text-[11px] text-primary">Phản hồi: {rev.admin_reply}</p>
          )}
          {rev.moderation_note && rev.status === 'hidden' && (
            <p className="text-[11px] text-error">Lý do ẩn: {rev.moderation_note}</p>
          )}
        </div>
      ),
    },
    {
      key: 'created_at',
      header: 'Ngày gửi',
      render: (rev) => (
        <span className="text-xs text-on-surface-variant whitespace-nowrap">
          {formatDate(rev.created_at)}
        </span>
      ),
    },
    {
      key: 'status',
      header: 'Trạng thái',
      align: 'center',
      render: (rev) => {
        const cfg = STATUS_CONFIG[rev.status] || { label: rev.status, variant: 'neutral' }
        return <Badge variant={cfg.variant}>{cfg.label}</Badge>
      },
    },
    {
      key: 'actions',
      header: 'Kiểm duyệt',
      align: 'right',
      render: (rev) => {
        const isBusy = actionId === rev.id
        return (
          <div className="flex items-center justify-end gap-1.5 whitespace-nowrap">
            {rev.status !== 'approved' && (
              <Button
                type="button"
                variant="outline"
                size="xs"
                disabled={isBusy}
                onClick={() => openModerationModal(rev, 'approved')}
              >
                Duyệt / Trả lời
              </Button>
            )}
            {rev.status === 'approved' && (
              <Button
                type="button"
                variant="ghost"
                size="xs"
                disabled={isBusy}
                onClick={() => openModerationModal(rev, 'approved')}
              >
                Trả lời
              </Button>
            )}
            {rev.status !== 'hidden' && (
              <Button
                type="button"
                variant="danger"
                size="xs"
                disabled={isBusy}
                onClick={() => openModerationModal(rev, 'hidden')}
              >
                Ẩn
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
        title="Kiểm duyệt đánh giá (Reviews)"
        subtitle="Kiểm tra phản hồi mua hàng xác thực, phản hồi khách hàng và cập nhật điểm đánh giá sản phẩm."
        breadcrumbItems={[
          { label: 'Admin', to: '/admin' },
          { label: 'Đánh giá' },
        ]}
        tabs={STATUS_TABS}
        activeTab={filterStatus}
        onTabChange={(k) => {
          setFilterStatus(k)
          setPage(1)
        }}
        searchValue={search}
        onSearchChange={setSearch}
        searchPlaceholder="Tìm theo sản phẩm, người đánh giá, nội dung..."
        filterControls={
          <div className="w-full md:w-44">
            <Select
              value={filterRating}
              onChange={(e) => {
                setFilterRating(e.target.value)
                setPage(1)
              }}
              options={[
                { value: '', label: 'Tất cả số sao' },
                { value: '5', label: '5 sao' },
                { value: '4', label: '4 sao' },
                { value: '3', label: '3 sao' },
                { value: '2', label: '2 sao' },
                { value: '1', label: '1 sao' },
              ]}
            />
          </div>
        }
        columns={columns}
        data={reviews}
        keyField="id"
        loading={loading}
        currentPage={meta.current_page}
        lastPage={meta.last_page}
        total={meta.total}
        onPageChange={(nextPage) => setPage(nextPage)}
        emptyMessage="Không có đánh giá nào trong danh mục này."
      />

      {modModal && (
        <Modal
          open={Boolean(modModal)}
          onClose={() => setModModal(null)}
          title={
            modModal.targetStatus === 'hidden'
              ? 'Ẩn đánh giá không phù hợp'
              : 'Phê duyệt & Phản hồi đánh giá'
          }
          size="md"
        >
          <form onSubmit={handleSubmitModeration} className="space-y-4">
            <div className="rounded-xl bg-surface-container-low p-3 text-xs space-y-1 border border-outline-variant/20">
              <p className="font-bold text-on-surface">
                {modModal.review.user?.name || 'Khách hàng'} · {modModal.review.rating}★
              </p>
              <p className="text-on-surface-variant">{modModal.review.content || modModal.review.title}</p>
            </div>

            {modModal.targetStatus === 'hidden' ? (
              <div>
                <label className="block text-xs font-semibold text-on-surface mb-1">
                  Lý do ẩn đánh giá *
                </label>
                <textarea
                  rows={3}
                  value={modNote}
                  onChange={(e) => setModNote(e.target.value)}
                  placeholder="Ví dụ: Ngôn từ không phù hợp / nội dung spam..."
                  className="w-full rounded-xl border border-outline-variant bg-surface px-3 py-2 text-xs"
                  required
                />
              </div>
            ) : (
              <>
                <div>
                  <label className="block text-xs font-semibold text-on-surface mb-1">
                    Phản hồi chính thức từ MobieX (hiển thị công khai)
                  </label>
                  <textarea
                    rows={3}
                    value={adminReply}
                    onChange={(e) => setAdminReply(e.target.value)}
                    placeholder="Cảm ơn bạn đã tin tưởng mua sắm tại MobieX..."
                    className="w-full rounded-xl border border-outline-variant bg-surface px-3 py-2 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-on-surface mb-1">
                    Ghi chú kiểm duyệt nội bộ (tùy chọn)
                  </label>
                  <input
                    type="text"
                    value={modNote}
                    onChange={(e) => setModNote(e.target.value)}
                    placeholder="Ghi chú nội bộ..."
                    className="w-full rounded-xl border border-outline-variant bg-surface px-3 py-2 text-xs"
                  />
                </div>
              </>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" size="sm" onClick={() => setModModal(null)}>
                Hủy
              </Button>
              <Button
                type="submit"
                variant={modModal.targetStatus === 'hidden' ? 'danger' : 'primary'}
                size="sm"
                loading={actionId === modModal.review.id}
              >
                {modModal.targetStatus === 'hidden' ? 'Xác nhận ẩn đánh giá' : 'Lưu phê duyệt'}
              </Button>
            </div>
          </form>
        </Modal>
      )}
    </>
  )
}
