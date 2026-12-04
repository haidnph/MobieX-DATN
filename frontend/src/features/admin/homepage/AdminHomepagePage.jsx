// src/features/admin/homepage/AdminHomepagePage.jsx
// Central Admin Homepage CMS manager: Section layout, smooth pointer/touch/keyboard Drag & Drop,
// configuration, preview & publish.
// URL: /admin/homepage

import { useEffect, useState, useCallback, useRef } from 'react'
import { Link } from 'react-router-dom'
import axiosClient from '../../../api/axiosClient'
import EP from '../../../api/endpoints'
import { useToast } from '../../../contexts/ToastContext'
import { Button, Spinner, Badge, ConfirmModal, Switch } from '../../../design-system'
import SectionEditModal from './SectionEditModal'
import HomepagePreviewModal from './HomepagePreviewModal'
import HomepageAuditLogsModal from './HomepageAuditLogsModal'

const SECTION_TYPE_META = {
  banner_slider:   { label: 'Hero Banner Slider', icon: 'view_carousel', color: 'text-primary' },
  categories:      { label: 'Danh mục sản phẩm', icon: 'category', color: 'text-secondary' },
  flash_sale:      { label: 'Flash Sale Giờ Vàng', icon: 'local_fire_department', color: 'text-error' },
  vouchers:        { label: 'Săn Voucher Ưu Đãi', icon: 'confirmation_number', color: 'text-primary' },
  products:        { label: 'Sản phẩm nổi bật / Mới về', icon: 'inventory_2', color: 'text-tertiary' },
  banner_promo:    { label: 'Banner quảng bá / CTA', icon: 'featured_play_list', color: 'text-primary' },
  brands:          { label: 'Thương hiệu đối tác', icon: 'store', color: 'text-secondary' },
  trust_services:  { label: 'Cam kết & Dịch vụ', icon: 'verified', color: 'text-success' },
  recently_viewed: { label: 'Sản phẩm vừa xem', icon: 'history', color: 'text-outline' },
}

const CARD_GAP_PX = 12 // space-y-3 = 0.75rem = 12px

function formatOrderNumber(idx) {
  return String(idx + 1).padStart(2, '0')
}

export default function AdminHomepagePage() {
  const { showToast } = useToast()

  const [sections, setSections] = useState([])
  const [loading, setLoading] = useState(true)
  const [publishing, setPublishing] = useState(false)
  const [saveState, setSaveState] = useState('idle') // 'idle' | 'saving' | 'saved' | 'error'
  const [saveErrorMsg, setSaveErrorMsg] = useState('')
  const [justDroppedId, setJustDroppedId] = useState(null)

  // Metas for section pickers
  const [allCategories, setAllCategories] = useState([])
  const [allBrands, setAllBrands] = useState([])

  // Modals
  const [editingSection, setEditingSection] = useState(null)
  const [previewOpen, setPreviewOpen] = useState(false)
  const [auditLogsOpen, setAuditLogsOpen] = useState(false)
  const [resetConfirmOpen, setResetConfirmOpen] = useState(false)
  const [revertConfirmOpen, setRevertConfirmOpen] = useState(false)

  // Dirty state tracking (draft vs published)
  const [hasPendingChanges, setHasPendingChanges] = useState(false)

  // Smooth Pointer Drag & Drop state
  const [dragState, setDragState] = useState({
    active: false,
    dragIndex: null,
    targetIndex: null,
    deltaY: 0,
    stepHeight: 0,
    slotTop: 0,
    slotHeight: 0,
  })

  const listRef = useRef(null)
  const itemRefs = useRef([])
  const dragSessionRef = useRef(null)
  const sectionsRef = useRef(sections)
  sectionsRef.current = sections
  const savedTimerRef = useRef(null)
  const droppedTimerRef = useRef(null)

  const fetchSections = useCallback(() => {
    setLoading(true)
    axiosClient
      .get(EP.ADMIN_HOMEPAGE)
      .then(({ data }) => {
        const list = Array.isArray(data?.data) ? data.data : (Array.isArray(data) ? data : [])
        list.sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0))
        setSections(list)
      })
      .catch((err) => showToast(err.message || 'Không thể tải cấu hình trang chủ', 'error'))
      .finally(() => setLoading(false))
  }, [showToast])

  useEffect(() => {
    fetchSections()

    Promise.allSettled([
      axiosClient.get(EP.CATEGORIES),
      axiosClient.get(EP.BRANDS),
    ]).then(([catRes, brandRes]) => {
      if (catRes.status === 'fulfilled') {
        const cData = catRes.value.data?.data ?? catRes.value.data ?? []
        setAllCategories(Array.isArray(cData) ? cData : [])
      }
      if (brandRes.status === 'fulfilled') {
        const bData = brandRes.value.data?.data ?? brandRes.value.data ?? []
        setAllBrands(Array.isArray(bData) ? bData : [])
      }
    })

    return () => {
      if (savedTimerRef.current) clearTimeout(savedTimerRef.current)
      if (droppedTimerRef.current) clearTimeout(droppedTimerRef.current)
    }
  }, [fetchSections])

  // Persist new order & active states with automatic rollback on failure
  const persistOrder = useCallback(async (nextSections, previousSections, successNotice) => {
    setSaveState('saving')
    setSaveErrorMsg('')
    if (savedTimerRef.current) clearTimeout(savedTimerRef.current)

    try {
      const orders = nextSections.map((s, idx) => ({
        id: s.id,
        sort_order: idx + 1,
        is_active: Boolean(s.is_active),
      }))

      const { data } = await axiosClient.post(EP.ADMIN_HOMEPAGE_REORDER, { orders })
      const serverList = Array.isArray(data?.data) ? data.data : null
      if (serverList) {
        serverList.sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0))
        setSections(serverList)
      }
      setHasPendingChanges(true)
      setSaveState('saved')
      if (successNotice) {
        showToast(successNotice, 'success')
      }
      savedTimerRef.current = setTimeout(() => {
        setSaveState('idle')
      }, 2500)
      return true
    } catch (err) {
      // Rollback UI order if server save failed
      if (previousSections) {
        setSections(previousSections)
      }
      const errMsg = err.response?.data?.message || err.message || 'Không thể lưu thứ tự khối. Đã khôi phục thứ tự trước đó.'
      setSaveState('error')
      setSaveErrorMsg(errMsg)
      showToast(errMsg, 'error')
      return false
    }
  }, [showToast])

  const markJustDropped = useCallback((sectionId) => {
    if (droppedTimerRef.current) clearTimeout(droppedTimerRef.current)
    setJustDroppedId(sectionId)
    droppedTimerRef.current = setTimeout(() => {
      setJustDroppedId(null)
    }, 1200)
  }, [])

  // Move section Up or Down (buttons or keyboard ArrowUp/ArrowDown)
  const moveSection = useCallback((index, direction) => {
    const currentList = sectionsRef.current
    const targetIndex = index + direction
    if (targetIndex < 0 || targetIndex >= currentList.length) return

    const previous = currentList
    const next = [...currentList]
    const [moved] = next.splice(index, 1)
    next.splice(targetIndex, 0, moved)

    const updated = next.map((sec, idx) => ({
      ...sec,
      sort_order: idx + 1,
    }))

    setSections(updated)
    markJustDropped(moved.id)
    persistOrder(
      updated,
      previous,
      `Đã chuyển "${moved.title || moved.section_key}" sang vị trí ${formatOrderNumber(targetIndex)}.`,
    )
  }, [markJustDropped, persistOrder])

  // Pointer-based Drag & Drop (Mouse + Touch + Auto-scroll + Smooth Card Shifts)
  const handlePointerDragStart = (event, index) => {
    if (event.button !== undefined && event.button !== 0) return
    if (saveState === 'saving') return
    event.preventDefault()

    const listEl = listRef.current
    if (!listEl) return

    const listRect = listEl.getBoundingClientRect()
    const rects = sections.map((_, i) => {
      const el = itemRefs.current[i]
      if (!el) return { top: 0, height: 80, midY: 40, relTop: 0 }
      const r = el.getBoundingClientRect()
      return {
        top: r.top,
        height: r.height,
        midY: r.top + r.height / 2,
        relTop: r.top - listRect.top,
      }
    })

    const draggedRect = rects[index]
    const stepHeight = draggedRect.height + CARD_GAP_PX

    dragSessionRef.current = {
      dragIndex: index,
      targetIndex: index,
      startClientY: event.clientY,
      startScrollY: window.scrollY,
      rects,
      stepHeight,
      draggedHeight: draggedRect.height,
      draggedMidY: draggedRect.midY,
    }

    setDragState({
      active: true,
      dragIndex: index,
      targetIndex: index,
      deltaY: 0,
      stepHeight,
      slotTop: draggedRect.relTop,
      slotHeight: draggedRect.height,
    })
  }

  useEffect(() => {
    if (!dragState.active) return undefined

    const computeTargetIndex = (session, deltaY) => {
      const currentCenterY = session.draggedMidY + deltaY
      let nextTarget = session.dragIndex

      if (deltaY > 0) {
        for (let i = session.dragIndex + 1; i < session.rects.length; i += 1) {
          if (currentCenterY > session.rects[i].midY) {
            nextTarget = i
          }
        }
      } else if (deltaY < 0) {
        for (let i = session.dragIndex - 1; i >= 0; i -= 1) {
          if (currentCenterY < session.rects[i].midY) {
            nextTarget = i
          }
        }
      }

      return nextTarget
    }

    const handlePointerMove = (event) => {
      const session = dragSessionRef.current
      if (!session) return

      // Auto-scroll near top or bottom of viewport
      const edgeThreshold = 84
      if (event.clientY < edgeThreshold) {
        window.scrollBy(0, -10)
      } else if (event.clientY > window.innerHeight - edgeThreshold) {
        window.scrollBy(0, 10)
      }

      const scrollDelta = window.scrollY - session.startScrollY
      const deltaY = event.clientY - session.startClientY + scrollDelta
      const targetIndex = computeTargetIndex(session, deltaY)
      session.targetIndex = targetIndex

      // Compute visual slot position for Drop Indicator
      const targetRect = session.rects[targetIndex]
      const slotTop = targetRect ? targetRect.relTop : 0

      setDragState({
        active: true,
        dragIndex: session.dragIndex,
        targetIndex,
        deltaY,
        stepHeight: session.stepHeight,
        slotTop,
        slotHeight: session.draggedHeight,
      })
    }

    const finishDrag = () => {
      const session = dragSessionRef.current
      dragSessionRef.current = null

      setDragState({
        active: false,
        dragIndex: null,
        targetIndex: null,
        deltaY: 0,
        stepHeight: 0,
        slotTop: 0,
        slotHeight: 0,
      })

      if (!session || session.dragIndex === session.targetIndex) return

      const currentList = sectionsRef.current
      const previous = currentList
      const reordered = [...currentList]
      const [moved] = reordered.splice(session.dragIndex, 1)
      reordered.splice(session.targetIndex, 0, moved)

      const updated = reordered.map((sec, idx) => ({
        ...sec,
        sort_order: idx + 1,
      }))

      setSections(updated)
      markJustDropped(moved.id)
      persistOrder(
        updated,
        previous,
        `Đã di chuyển "${moved.title || moved.section_key}" từ vị trí ${formatOrderNumber(session.dragIndex)} sang ${formatOrderNumber(session.targetIndex)}.`,
      )
    }

    window.addEventListener('pointermove', handlePointerMove)
    window.addEventListener('pointerup', finishDrag)
    window.addEventListener('pointercancel', finishDrag)

    return () => {
      window.removeEventListener('pointermove', handlePointerMove)
      window.removeEventListener('pointerup', finishDrag)
      window.removeEventListener('pointercancel', finishDrag)
    }
  }, [dragState.active, markJustDropped, persistOrder])

  // Toggle is_active and auto-save
  const toggleSectionActive = (id) => {
    const previous = sections
    const updated = sections.map((s) => (s.id === id ? { ...s, is_active: !s.is_active } : s))
    const target = updated.find((s) => s.id === id)
    setSections(updated)
    persistOrder(
      updated,
      previous,
      target?.is_active
        ? `Đã bật hiển thị "${target.title || target.section_key}".`
        : `Đã tắt hiển thị "${target?.title || target?.section_key}".`,
    )
  }

  // Manual retry save if needed
  const handleManualRetrySave = () => {
    persistOrder(sections, null, 'Đã lưu lại thứ tự các khối!')
  }

  // Save updated section content
  const handleSaveSection = async (id, updatedPayload) => {
    try {
      await axiosClient.put(EP.ADMIN_HOMEPAGE_SECTION(id), updatedPayload)
      showToast('Cập nhật nội dung khối thành công!', 'success')
      setHasPendingChanges(true)
      fetchSections()
    } catch (err) {
      showToast(err.message || 'Lỗi khi cập nhật khối', 'error')
    }
  }

  // Publish all draft changes to live storefront
  const handlePublish = async () => {
    setPublishing(true)
    try {
      const orders = sections.map((s, idx) => ({
        id: s.id,
        sort_order: idx + 1,
        is_active: Boolean(s.is_active),
      }))
      await axiosClient.post(EP.ADMIN_HOMEPAGE_REORDER, { orders })
      await axiosClient.post(EP.ADMIN_HOMEPAGE_PUBLISH)
      showToast('Xuất bản thành công! Storefront đã cập nhật bố cục mới.', 'success')
      setHasPendingChanges(false)
      setSaveState('idle')
      fetchSections()
    } catch (err) {
      showToast(err.message || 'Lỗi khi xuất bản trang chủ', 'error')
    } finally {
      setPublishing(false)
    }
  }

  // Discard draft changes and revert to last published
  const handleRevert = async () => {
    try {
      await axiosClient.post(EP.ADMIN_HOMEPAGE_REVERT)
      showToast('Đã khôi phục về bản xuất bản gần nhất.', 'info')
      setRevertConfirmOpen(false)
      setHasPendingChanges(false)
      setSaveState('idle')
      fetchSections()
    } catch (err) {
      showToast(err.message || 'Lỗi khi khôi phục cấu hình', 'error')
    }
  }

  // Reset to default
  const handleResetDefaults = async () => {
    try {
      await axiosClient.post(EP.ADMIN_HOMEPAGE_RESET_DEFAULTS)
      showToast('Đã khôi phục toàn bộ khối về mặc định MobieX.', 'success')
      setResetConfirmOpen(false)
      setHasPendingChanges(false)
      setSaveState('idle')
      fetchSections()
    } catch (err) {
      showToast(err.message || 'Lỗi khi đặt lại mặc định', 'error')
    }
  }

  // Compute drop target preview label
  const getDropSlotLabel = () => {
    if (!dragState.active || dragState.targetIndex === null || dragState.dragIndex === null) return ''
    const pos = formatOrderNumber(dragState.targetIndex)
    if (dragState.targetIndex === 0 && dragState.dragIndex !== 0) {
      return `Thả lên đầu trang chủ · Vị trí ${pos}`
    }
    if (dragState.targetIndex === sections.length - 1 && dragState.dragIndex !== sections.length - 1) {
      return `Thả xuống cuối trang chủ · Vị trí ${pos}`
    }
    if (dragState.targetIndex === dragState.dragIndex) {
      return `Vị trí hiện tại · ${pos}`
    }
    return `Thả vào vị trí ${pos}`
  }

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      {/* Top Breadcrumb & Title */}
      <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-xs text-on-surface-variant">
        <Link to="/admin" className="hover:text-primary transition-colors flex items-center gap-1">
          <span className="material-symbols-outlined text-sm">home</span>
          Tổng quan
        </Link>
        <span className="text-outline">/</span>
        <span className="text-on-surface font-semibold">Cấu hình Trang chủ</span>
      </nav>

      {/* Header Bar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-on-surface">Cấu hình bố cục Trang chủ</h1>
          <p className="text-sm text-on-surface-variant">
            Kéo thả tay cầm ở bên trái để sắp xếp thứ tự hiển thị từ trên xuống dưới, bật/tắt hoặc cấu hình nội dung từng khối.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button variant="ghost" size="sm" onClick={() => setAuditLogsOpen(true)}>
            <span className="material-symbols-outlined text-base">history</span>
            Lịch sử
          </Button>

          <Button variant="ghost" size="sm" onClick={() => setResetConfirmOpen(true)}>
            <span className="material-symbols-outlined text-base">restart_alt</span>
            Đặt lại mặc định
          </Button>

          <Button variant="outline" size="sm" onClick={() => setPreviewOpen(true)}>
            <span className="material-symbols-outlined text-base">visibility</span>
            Xem trước
          </Button>

          <Button
            variant="primary"
            size="sm"
            onClick={handlePublish}
            loading={publishing}
          >
            <span className="material-symbols-outlined text-base">rocket_launch</span>
            Xuất bản ra Storefront
          </Button>
        </div>
      </div>

      {/* Draft Notification Banner */}
      {hasPendingChanges && (
        <div className="p-4 rounded-2xl bg-warning-container/20 border border-warning/30 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2 text-warning">
            <span className="material-symbols-outlined text-lg shrink-0">pending_actions</span>
            <span className="font-semibold text-on-surface">
              Bạn có thay đổi nháp chưa xuất bản. Nhấn &ldquo;Xuất bản ra Storefront&rdquo; để áp dụng lên trang chủ chính thức.
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setRevertConfirmOpen(true)}
              className="text-error hover:underline font-semibold cursor-pointer px-2"
            >
              Hủy bỏ thay đổi
            </button>
            <Button variant="primary" size="xs" onClick={handlePublish} loading={publishing}>
              Xuất bản ngay
            </Button>
          </div>
        </div>
      )}

      {/* Save Error Banner */}
      {saveState === 'error' && (
        <div className="p-3.5 rounded-2xl bg-error/10 border border-error/30 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-error">
          <div className="flex items-center gap-2 font-semibold">
            <span className="material-symbols-outlined text-lg shrink-0">error</span>
            <span>{saveErrorMsg || 'Lưu thứ tự thất bại. Thứ tự đã được khôi phục.'}</span>
          </div>
          <Button variant="outline" size="xs" onClick={handleManualRetrySave}>
            Thử lưu lại
          </Button>
        </div>
      )}

      {/* Sections List */}
      <div className="bg-surface-container rounded-2xl border border-outline-variant/25 p-5 sm:p-6 space-y-4 shadow-xs">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3.5 border-b border-outline-variant/15">
          <div className="space-y-1">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="material-symbols-outlined text-primary text-xl">reorder</span>
              <h2 className="text-base font-bold text-on-surface">Thứ tự các khối trên Trang chủ</h2>
              <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-surface-container-high text-on-surface-variant">
                {sections.filter((s) => s.is_active).length}/{sections.length} đang bật
              </span>

              {/* Save status feedback */}
              {saveState === 'saving' && (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-primary/10 text-primary">
                  <Spinner size="xs" />
                  Đang lưu thứ tự...
                </span>
              )}
              {saveState === 'saved' && (
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-500/15 text-emerald-700 dark:text-emerald-300">
                  <span className="material-symbols-outlined text-sm">check_circle</span>
                  Đã lưu thứ tự
                </span>
              )}
            </div>
            <p className="text-xs text-on-surface-variant">
              Khối <strong className="text-on-surface">01</strong> hiển thị trên cùng trang chủ; các khối đang tắt vẫn giữ nguyên vị trí sắp xếp để dễ bật lại.
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <Link to="/admin/banners">
              <Button variant="outline" size="xs">
                <span className="material-symbols-outlined text-sm">photo_library</span>
                Quản lý Banners
              </Button>
            </Link>
          </div>
        </div>

        {loading ? (
          <div className="flex flex-col items-center justify-center py-20 gap-3">
            <Spinner size="lg" />
            <span className="text-sm text-on-surface-variant font-medium">Đang tải danh sách khối trang chủ...</span>
          </div>
        ) : sections.length === 0 ? (
          <div className="text-center py-16 space-y-3">
            <span className="material-symbols-outlined text-5xl text-outline">view_quilt</span>
            <p className="text-base font-semibold text-on-surface">Chưa có khối nội dung nào</p>
            <p className="text-xs text-on-surface-variant">Khôi phục cấu hình mặc định để tạo lại các khối chuẩn cho trang chủ.</p>
            <Button variant="primary" onClick={handleResetDefaults}>
              Khôi phục cấu hình mặc định MobieX
            </Button>
          </div>
        ) : (
          <div
            ref={listRef}
            className={`relative space-y-3 ${dragState.active ? 'select-none' : ''}`}
          >
            {/* Visual Drop Target Placeholder */}
            {dragState.active && (
              <div
                aria-hidden="true"
                style={{
                  top: `${dragState.slotTop}px`,
                  height: `${dragState.slotHeight}px`,
                }}
                className="absolute left-0 right-0 z-10 rounded-xl border-2 border-dashed border-primary bg-primary/10 flex items-center justify-center pointer-events-none transition-all duration-150"
              >
                <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-primary text-on-primary text-xs font-bold shadow-md">
                  <span className="material-symbols-outlined text-sm">vertical_align_center</span>
                  <span>{getDropSlotLabel()}</span>
                </div>
              </div>
            )}

            {sections.map((section, idx) => {
              const meta = SECTION_TYPE_META[section.section_type] || {
                label: section.section_type,
                icon: 'widgets',
                color: 'text-primary',
              }

              const isDragging = dragState.active && dragState.dragIndex === idx
              const isJustDropped = justDroppedId === section.id

              // Calculate smooth vertical shift for non-dragged cards
              let shiftY = 0
              if (dragState.active && !isDragging && dragState.dragIndex !== null && dragState.targetIndex !== null) {
                if (dragState.dragIndex < dragState.targetIndex) {
                  if (idx > dragState.dragIndex && idx <= dragState.targetIndex) {
                    shiftY = -dragState.stepHeight
                  }
                } else if (dragState.dragIndex > dragState.targetIndex) {
                  if (idx >= dragState.targetIndex && idx < dragState.dragIndex) {
                    shiftY = dragState.stepHeight
                  }
                }
              }

              const cardStyle = isDragging
                ? {
                    transform: `translate3d(0, ${dragState.deltaY}px, 0) scale(1.012)`,
                    zIndex: 30,
                    transition: 'box-shadow 150ms ease, border-color 150ms ease',
                  }
                : {
                    transform: `translate3d(0, ${shiftY}px, 0)`,
                    zIndex: 20,
                    transition: dragState.active
                      ? 'transform 200ms cubic-bezier(0.2, 0, 0, 1)'
                      : 'transform 200ms cubic-bezier(0.2, 0, 0, 1), border-color 150ms ease, background-color 150ms ease',
                  }

              return (
                <div
                  key={section.id}
                  ref={(el) => { itemRefs.current[idx] = el }}
                  style={cardStyle}
                  data-section-id={section.id}
                  data-section-order={idx + 1}
                  className={[
                    'relative flex flex-col sm:flex-row sm:items-center justify-between p-4 rounded-xl border gap-4',
                    isDragging
                      ? 'bg-surface-container-highest border-primary ring-2 ring-primary/35 shadow-2xl opacity-95'
                      : isJustDropped
                        ? 'bg-primary/5 border-primary ring-2 ring-primary/20 shadow-md'
                        : section.is_active
                          ? 'bg-surface-container-high/70 border-outline-variant/30 hover:border-primary/45 hover:bg-surface-container-high shadow-xs'
                          : 'bg-surface-container-low/80 border-outline-variant/20 opacity-75 hover:opacity-95',
                  ].join(' ')}
                >
                  {/* Left: Dedicated Drag Handle, Order Badge, Move Arrows & Section Info */}
                  <div className="flex items-center gap-3 min-w-0">
                    {/* Dedicated Drag Handle */}
                    <button
                      type="button"
                      data-drag-handle
                      onPointerDown={(e) => handlePointerDragStart(e, idx)}
                      onKeyDown={(e) => {
                        if (e.key === 'ArrowUp' && idx > 0) {
                          e.preventDefault()
                          moveSection(idx, -1)
                        } else if (e.key === 'ArrowDown' && idx < sections.length - 1) {
                          e.preventDefault()
                          moveSection(idx, 1)
                        }
                      }}
                      aria-label={`Kéo hoặc dùng phím mũi tên để sắp xếp khối ${section.title || section.section_key}`}
                      title="Kéo để di chuyển vị trí (hoặc dùng phím ↑ / ↓)"
                      className={[
                        'touch-none p-2 rounded-lg border transition-colors shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary',
                        isDragging
                          ? 'cursor-grabbing bg-primary text-on-primary border-primary'
                          : 'cursor-grab bg-surface-container border-outline-variant/30 text-on-surface-variant hover:text-primary hover:border-primary/50 hover:bg-primary/5',
                      ].join(' ')}
                    >
                      <span className="material-symbols-outlined text-lg block select-none">drag_indicator</span>
                    </button>

                    {/* Prominent Order Badge */}
                    <div
                      className={[
                        'w-10 h-10 rounded-xl flex items-center justify-center font-mono text-sm font-extrabold shrink-0 border',
                        section.is_active
                          ? 'bg-primary/10 text-primary border-primary/25'
                          : 'bg-surface-container text-outline border-outline-variant/30',
                      ].join(' ')}
                    >
                      {formatOrderNumber(idx)}
                    </div>

                    {/* Accessible Up / Down Step Controls */}
                    <div className="flex flex-col items-center gap-0.5 shrink-0">
                      <button
                        type="button"
                        disabled={idx === 0 || saveState === 'saving'}
                        onClick={() => moveSection(idx, -1)}
                        className="p-0.5 rounded hover:bg-surface-container-highest disabled:opacity-25 disabled:hover:bg-transparent cursor-pointer transition-colors"
                        title="Di chuyển lên trên"
                        aria-label={`Di chuyển ${section.title || section.section_key} lên trên`}
                      >
                        <span className="material-symbols-outlined text-sm text-on-surface">keyboard_arrow_up</span>
                      </button>
                      <button
                        type="button"
                        disabled={idx === sections.length - 1 || saveState === 'saving'}
                        onClick={() => moveSection(idx, 1)}
                        className="p-0.5 rounded hover:bg-surface-container-highest disabled:opacity-25 disabled:hover:bg-transparent cursor-pointer transition-colors"
                        title="Di chuyển xuống dưới"
                        aria-label={`Di chuyển ${section.title || section.section_key} xuống dưới`}
                      >
                        <span className="material-symbols-outlined text-sm text-on-surface">keyboard_arrow_down</span>
                      </button>
                    </div>

                    {/* Section Type Icon */}
                    <div className="w-10 h-10 rounded-xl bg-surface-container flex items-center justify-center shrink-0 border border-outline-variant/20">
                      <span className={`material-symbols-outlined text-xl ${meta.color}`}>{meta.icon}</span>
                    </div>

                    {/* Titles & Meta */}
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <h3 className="text-sm font-bold text-on-surface truncate">
                          {section.title || section.section_key}
                        </h3>
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-surface-container text-on-surface-variant border border-outline-variant/25">
                          {meta.label}
                        </span>
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-surface-container text-primary border border-primary/20 uppercase">
                          {section.layout_type}
                        </span>
                        {!section.is_active && (
                          <Badge variant="neutral" size="sm">Đang tắt</Badge>
                        )}
                      </div>
                      {section.subtitle && (
                        <p className="text-xs text-on-surface-variant line-clamp-1 mt-0.5">
                          {section.subtitle}
                        </p>
                      )}
                    </div>
                  </div>

                  {/* Right: Status Switch & Configure Button */}
                  <div className="flex items-center gap-3 shrink-0 self-end sm:self-auto">
                    <div className="flex items-center gap-2">
                      <Switch
                        checked={Boolean(section.is_active)}
                        onChange={() => toggleSectionActive(section.id)}
                        disabled={saveState === 'saving'}
                        aria-label={`Bật/tắt khối ${section.title || section.section_key}`}
                      />
                      <span className={`text-xs font-semibold min-w-[54px] ${section.is_active ? 'text-emerald-600 dark:text-emerald-400' : 'text-outline'}`}>
                        {section.is_active ? 'Đang bật' : 'Đang tắt'}
                      </span>
                    </div>

                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setEditingSection(section)}
                    >
                      <span className="material-symbols-outlined text-sm">settings</span>
                      Cấu hình
                    </Button>
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </div>

      {/* Edit Section Modal */}
      {editingSection && (
        <SectionEditModal
          open={!!editingSection}
          onClose={() => setEditingSection(null)}
          section={editingSection}
          allCategories={allCategories}
          allBrands={allBrands}
          onSave={handleSaveSection}
        />
      )}

      {/* Preview Modal */}
      <HomepagePreviewModal
        open={previewOpen}
        onClose={() => setPreviewOpen(false)}
      />

      {/* Audit Logs Modal */}
      <HomepageAuditLogsModal
        open={auditLogsOpen}
        onClose={() => setAuditLogsOpen(false)}
      />

      {/* Reset Defaults Confirmation */}
      <ConfirmModal
        open={resetConfirmOpen}
        title="Khôi phục cấu hình mặc định"
        message="Hành động này sẽ thiết lập lại toàn bộ cấu trúc các khối trang chủ về cấu hình chuẩn ban đầu của MobieX. Bạn có chắc chắn muốn tiếp tục?"
        confirmText="Đặt lại mặc định"
        onConfirm={handleResetDefaults}
        onClose={() => setResetConfirmOpen(false)}
      />

      {/* Revert Changes Confirmation */}
      <ConfirmModal
        open={revertConfirmOpen}
        title="Hủy bỏ các thay đổi nháp"
        message="Hành động này sẽ khôi phục lại cấu hình trang chủ về trạng thái đã xuất bản gần nhất, hủy bỏ tất cả các thay đổi nháp hiện tại."
        confirmText="Khôi phục bản xuất bản"
        onConfirm={handleRevert}
        onClose={() => setRevertConfirmOpen(false)}
      />
    </div>
  )
}
