import { useEffect, useMemo, useRef, useState } from 'react'
import axiosClient from '../../../api/axiosClient'
import EP from '../../../api/endpoints'
import { useToast } from '../../../contexts/ToastContext'
import { Alert, Badge, Button, Icon, Input, Modal, Select, Spinner } from '../../../design-system'

const ACTION_TITLES = {
  confirm: 'Xác nhận đơn hàng hàng loạt',
  prepare: 'Chuyển chuẩn bị hàng hàng loạt',
  update_status: 'Cập nhật trạng thái hàng loạt',
  assign_shipper: 'Phân công nhân viên giao hàng hàng loạt',
  cancel: 'Hủy đơn hàng hàng loạt',
}

const BUCKET_META = {
  eligible: { label: 'Đủ điều kiện', variant: 'success' },
  ineligible: { label: 'Không đủ điều kiện', variant: 'warning' },
  already_processed: { label: 'Đã xử lý', variant: 'info' },
  conflict: { label: 'Xung đột trạng thái', variant: 'error' },
  not_found: { label: 'Không tồn tại', variant: 'neutral' },
}

const EXEC_STATUS_META = {
  pending: { label: 'Đang chờ', variant: 'neutral' },
  success: { label: 'Thành công', variant: 'success' },
  skipped: { label: 'Bỏ qua', variant: 'warning' },
  failed: { label: 'Thất bại', variant: 'error' },
}

export default function OrderBulkOperationModal({
  open,
  onClose,
  action,
  selectionMode = 'ids',
  selectedOrderIds = [],
  filters = {},
  selectedOrdersMap = {},
  shippers = [],
  onCompleted,
}) {
  const { showToast } = useToast()

  const [targetStatus, setTargetStatus] = useState('processing')
  const [shipperId, setShipperId] = useState('')
  const [note, setNote] = useState('')
  const [previewLoading, setPreviewLoading] = useState(false)
  const [previewError, setPreviewError] = useState('')
  const [previewData, setPreviewData] = useState(null)

  const [executing, setExecuting] = useState(false)
  const [batchResult, setBatchResult] = useState(null)
  const [retrying, setRetrying] = useState(false)
  const idempotencyKeyRef = useRef('')
  const pollTimerRef = useRef(null)

  const clearPoll = () => {
    if (pollTimerRef.current) {
      clearInterval(pollTimerRef.current)
      pollTimerRef.current = null
    }
  }

  useEffect(() => {
    if (!open) {
      clearPoll()
      return undefined
    }

    setBatchResult(null)
    setPreviewData(null)
    setPreviewError('')
    setNote('')
    setTargetStatus(action === 'prepare' ? 'processing' : 'confirmed')
    setShipperId(shippers[0]?.id ? String(shippers[0].id) : '')
    idempotencyKeyRef.current = `blk_${action}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`

    return () => clearPoll()
  }, [open, action, shippers])

  const buildPayload = () => {
    const parameters = {}
    if (action === 'update_status') parameters.target_status = targetStatus
    if (action === 'assign_shipper' && shipperId) parameters.shipper_id = Number(shipperId)
    if (note.trim()) {
      parameters.note = note.trim()
      if (action === 'cancel') parameters.cancel_reason = note.trim()
    }

    const expectedStatuses = {}
    if (selectionMode === 'ids') {
      selectedOrderIds.forEach((id) => {
        if (selectedOrdersMap[id]?.status) {
          expectedStatuses[id] = selectedOrdersMap[id].status
        }
      })
    }

    return {
      action,
      selection_mode: selectionMode,
      order_ids: selectionMode === 'ids' ? selectedOrderIds : undefined,
      filters: selectionMode === 'filtered' ? filters : undefined,
      parameters,
      expected_statuses: Object.keys(expectedStatuses).length ? expectedStatuses : undefined,
    }
  }

  const canRunPreview = useMemo(() => {
    if (!open || !action) return false
    if (selectionMode === 'ids' && selectedOrderIds.length === 0) return false
    if (action === 'assign_shipper' && !shipperId) return false
    return true
  }, [open, action, selectionMode, selectedOrderIds.length, shipperId])

  const runPreview = async () => {
    if (!canRunPreview) return
    setPreviewLoading(true)
    setPreviewError('')
    try {
      const { data } = await axiosClient.post(EP.ADMIN_ORDERS_BULK_PREVIEW, buildPayload())
      setPreviewData(data.data)
    } catch (err) {
      setPreviewError(err.response?.data?.message || err.message || 'Không thể kiểm tra điều kiện các đơn hàng.')
    } finally {
      setPreviewLoading(false)
    }
  }

  useEffect(() => {
    if (open && canRunPreview && !batchResult) {
      runPreview()
    }
  }, [open, action, targetStatus, shipperId])

  const startBatchPolling = (batchId) => {
    clearPoll()
    pollTimerRef.current = setInterval(async () => {
      try {
        const { data } = await axiosClient.get(EP.ADMIN_ORDERS_BULK_BATCH_DETAIL(batchId))
        const latest = data.data
        setBatchResult(latest)
        if (!['queued', 'processing'].includes(latest.status)) {
          clearPoll()
          onCompleted?.(latest)
        }
      } catch {
        clearPoll()
      }
    }, 1000)
  }

  const handleExecute = async () => {
    if (!canRunPreview) return
    setExecuting(true)
    try {
      const payload = {
        ...buildPayload(),
        idempotency_key: idempotencyKeyRef.current,
      }
      const { data } = await axiosClient.post(EP.ADMIN_ORDERS_BULK_EXECUTE, payload)
      const batch = data.data
      setBatchResult(batch)

      if (['queued', 'processing'].includes(batch.status)) {
        showToast('Đã đưa tác vụ xử lý lô vào hàng đợi xử lý nền.', 'info')
        startBatchPolling(batch.id)
      } else {
        showToast(data.message || 'Hoàn tất xử lý đơn hàng hàng loạt.', 'success')
        onCompleted?.(batch)
      }
    } catch (err) {
      showToast(err.response?.data?.message || err.message || 'Lỗi khi thực thi xử lý hàng loạt.', 'error')
    } finally {
      setExecuting(false)
    }
  }

  const handleRetryFailed = async () => {
    if (!batchResult?.id) return
    setRetrying(true)
    try {
      const { data } = await axiosClient.post(EP.ADMIN_ORDERS_BULK_BATCH_RETRY(batchResult.id))
      setBatchResult(data.data)
      showToast(data.message || 'Đã thử lại các đơn lỗi tạm thời.', 'success')
      onCompleted?.(data.data)
    } catch (err) {
      showToast(err.response?.data?.message || err.message || 'Không thể thử lại.', 'error')
    } finally {
      setRetrying(false)
    }
  }

  const progressPercent = batchResult?.total_requested
    ? Math.min(100, Math.round(((batchResult.processed_count || 0) / batchResult.total_requested) * 100))
    : 0

  const hasRetryableItems = Boolean(
    batchResult?.items?.some((item) => item.execution_status === 'failed' && item.retryable),
  )

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={ACTION_TITLES[action] || 'Xử lý đơn hàng hàng loạt'}
      size="xl"
      footer={
        batchResult ? (
          <div className="flex flex-wrap items-center justify-between gap-2 w-full">
            <div>
              {hasRetryableItems && (
                <Button
                  variant="outline"
                  size="sm"
                  leftIcon="refresh"
                  loading={retrying}
                  onClick={handleRetryFailed}
                >
                  Thử lại đơn lỗi tạm thời
                </Button>
              )}
            </div>
            <Button variant="primary" size="sm" onClick={onClose}>
              Đóng báo cáo
            </Button>
          </div>
        ) : (
          <div className="flex items-center justify-end gap-2 w-full">
            <Button variant="ghost" size="sm" onClick={onClose} disabled={executing}>
              Hủy
            </Button>
            <Button
              variant={action === 'cancel' ? 'danger' : 'primary'}
              size="sm"
              loading={executing}
              disabled={previewLoading || !previewData || previewData.summary?.eligible === 0}
              onClick={handleExecute}
              leftIcon={action === 'cancel' ? 'cancel' : 'bolt'}
            >
              Thực thi trên {previewData?.summary?.eligible ?? 0} đơn đủ điều kiện
            </Button>
          </div>
        )
      }
    >
      <div className="space-y-4">
        {/* Step 1: Configuration & Pre-validation Preview */}
        {!batchResult && (
          <>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 bg-surface-container-low p-3.5 rounded-xl border border-outline-variant/20">
              {action === 'update_status' && (
                <Select
                  label="Trạng thái đích"
                  value={targetStatus}
                  onChange={(e) => setTargetStatus(e.target.value)}
                  options={[
                    { value: 'confirmed', label: 'Đã xác nhận (Confirmed)' },
                    { value: 'processing', label: 'Đang chuẩn bị (Processing)' },
                    { value: 'shipping', label: 'Đang giao (Shipping)' },
                    { value: 'delivered', label: 'Hoàn thành (Delivered)' },
                    { value: 'cancelled', label: 'Đã hủy (Cancelled)' },
                  ]}
                />
              )}

              {action === 'assign_shipper' && (
                <Select
                  label="Chọn nhân viên giao hàng (Shipper)"
                  value={shipperId}
                  onChange={(e) => setShipperId(e.target.value)}
                  options={
                    shippers.length > 0
                      ? shippers.map((s) => ({ value: String(s.id), label: `${s.name} (${s.phone || s.email})` }))
                      : [{ value: '', label: 'Không có shipper hoạt động' }]
                  }
                />
              )}

              <div className={action === 'update_status' || action === 'assign_shipper' ? '' : 'md:col-span-2'}>
                <Input
                  label={action === 'cancel' ? 'Lý do hủy đơn hàng loạt' : 'Ghi chú thao tác (lưu Audit Log)'}
                  placeholder={action === 'cancel' ? 'Ví dụ: Khách yêu cầu hủy hàng loạt...' : 'Ghi chú nghiệp vụ (tùy chọn)'}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                />
              </div>
            </div>

            {action === 'cancel' && (
              <Alert variant="warning" title="Cảnh báo thao tác tác động tồn kho & thanh toán">
                Hệ thống sẽ hoàn giữ chỗ tồn kho, lượt voucher và xử lý hoàn tiền cho các đơn đủ điều kiện hủy. Các đơn đã xuất kho giao hoặc hoàn tất sẽ tự động được bỏ qua.
              </Alert>
            )}

            {previewLoading ? (
              <div className="flex flex-col items-center justify-center py-10 gap-2">
                <Spinner size="md" />
                <p className="text-xs text-on-surface-variant">Đang kiểm tra điều kiện nghiệp vụ từng đơn hàng...</p>
              </div>
            ) : previewError ? (
              <Alert variant="error" title="Không thể xem trước">
                {previewError}
              </Alert>
            ) : previewData ? (
              <div className="space-y-3">
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                  <div className="p-2.5 rounded-xl bg-surface-container border border-outline-variant/20 text-center">
                    <div className="text-[11px] text-on-surface-variant">Tổng chọn</div>
                    <div className="text-lg font-extrabold text-on-surface font-mono">{previewData.summary.total_requested}</div>
                  </div>
                  <div className="p-2.5 rounded-xl bg-secondary/10 border border-secondary/30 text-center">
                    <div className="text-[11px] text-secondary font-semibold">Đủ điều kiện</div>
                    <div className="text-lg font-extrabold text-secondary font-mono">{previewData.summary.eligible}</div>
                  </div>
                  <div className="p-2.5 rounded-xl bg-tertiary/10 border border-tertiary/30 text-center">
                    <div className="text-[11px] text-tertiary font-semibold">Không đủ ĐK</div>
                    <div className="text-lg font-extrabold text-tertiary font-mono">{previewData.summary.ineligible}</div>
                  </div>
                  <div className="p-2.5 rounded-xl bg-primary/10 border border-primary/30 text-center">
                    <div className="text-[11px] text-primary font-semibold">Đã xử lý</div>
                    <div className="text-lg font-extrabold text-primary font-mono">{previewData.summary.already_processed}</div>
                  </div>
                  <div className="p-2.5 rounded-xl bg-error/10 border border-error/30 text-center">
                    <div className="text-[11px] text-error font-semibold">Xung đột / Lỗi</div>
                    <div className="text-lg font-extrabold text-error font-mono">
                      {(previewData.summary.conflict || 0) + (previewData.summary.not_found || 0)}
                    </div>
                  </div>
                </div>

                <div className="max-h-72 overflow-y-auto rounded-xl border border-outline-variant/20">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead className="bg-surface-container-high sticky top-0 text-[11px] uppercase text-on-surface-variant">
                      <tr>
                        <th className="px-3 py-2">Mã đơn</th>
                        <th className="px-3 py-2">Trạng thái</th>
                        <th className="px-3 py-2">Phân loại</th>
                        <th className="px-3 py-2">Chi tiết kiểm tra</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-outline-variant/15">
                      {previewData.items.map((item, idx) => {
                        const meta = BUCKET_META[item.bucket] || { label: item.bucket, variant: 'neutral' }
                        return (
                          <tr key={`${item.order_id}-${idx}`} className="hover:bg-surface-container-low/60">
                            <td className="px-3 py-2 font-mono font-bold text-primary whitespace-nowrap">
                              {item.order_code || `#${item.order_id}`}
                            </td>
                            <td className="px-3 py-2 whitespace-nowrap text-on-surface-variant">
                              {item.current_status || '—'}
                            </td>
                            <td className="px-3 py-2 whitespace-nowrap">
                              <Badge variant={meta.variant} size="xs">{meta.label}</Badge>
                            </td>
                            <td className="px-3 py-2 text-on-surface-variant">
                              {item.message}
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            ) : null}
          </>
        )}

        {/* Step 2 & 3: Progress & Execution Report */}
        {batchResult && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 p-3.5 rounded-xl bg-surface-container border border-outline-variant/20">
              <div>
                <div className="text-xs text-on-surface-variant">Mã lô xử lý</div>
                <div className="font-mono font-bold text-sm text-primary flex items-center gap-2">
                  <span>{batchResult.batch_code}</span>
                  <Badge
                    variant={
                      batchResult.status === 'completed'
                        ? 'success'
                        : batchResult.status === 'failed'
                          ? 'error'
                          : 'warning'
                    }
                    size="xs"
                  >
                    {batchResult.status}
                  </Badge>
                </div>
              </div>

              <div className="text-right text-xs text-on-surface-variant">
                <div>Tiến độ: <strong className="text-on-surface">{batchResult.processed_count} / {batchResult.total_requested}</strong></div>
                {batchResult.duration_ms != null && (
                  <div>Thời gian: <strong className="font-mono text-on-surface">{batchResult.duration_ms} ms</strong></div>
                )}
              </div>
            </div>

            {/* Progress bar */}
            <div className="w-full h-2.5 rounded-full bg-surface-container-high overflow-hidden">
              <div
                className="h-full bg-primary transition-all duration-300"
                style={{ width: `${progressPercent}%` }}
              />
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              <div className="p-3 rounded-xl bg-surface-container border border-outline-variant/20 text-center">
                <div className="text-[11px] text-on-surface-variant">Yêu cầu</div>
                <div className="text-lg font-extrabold font-mono">{batchResult.total_requested}</div>
              </div>
              <div className="p-3 rounded-xl bg-secondary/10 border border-secondary/30 text-center">
                <div className="text-[11px] text-secondary font-semibold">Thành công</div>
                <div className="text-lg font-extrabold text-secondary font-mono">{batchResult.success_count}</div>
              </div>
              <div className="p-3 rounded-xl bg-tertiary/10 border border-tertiary/30 text-center">
                <div className="text-[11px] text-tertiary font-semibold">Bỏ qua</div>
                <div className="text-lg font-extrabold text-tertiary font-mono">{batchResult.skipped_count}</div>
              </div>
              <div className="p-3 rounded-xl bg-error/10 border border-error/30 text-center">
                <div className="text-[11px] text-error font-semibold">Thất bại</div>
                <div className="text-lg font-extrabold text-error font-mono">{batchResult.failed_count}</div>
              </div>
            </div>

            {Array.isArray(batchResult.items) && batchResult.items.length > 0 && (
              <div className="max-h-72 overflow-y-auto rounded-xl border border-outline-variant/20">
                <table className="w-full text-left text-xs border-collapse">
                  <thead className="bg-surface-container-high sticky top-0 text-[11px] uppercase text-on-surface-variant">
                    <tr>
                      <th className="px-3 py-2">Đơn hàng</th>
                      <th className="px-3 py-2">Chuyển đổi</th>
                      <th className="px-3 py-2">Kết quả</th>
                      <th className="px-3 py-2">Thông báo</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-outline-variant/15">
                    {batchResult.items.map((item) => {
                      const execMeta = EXEC_STATUS_META[item.execution_status] || { label: item.execution_status, variant: 'neutral' }
                      return (
                        <tr key={item.id} className="hover:bg-surface-container-low/60">
                          <td className="px-3 py-2 font-mono font-bold text-primary whitespace-nowrap">
                            {item.order_code || `#${item.order_id}`}
                          </td>
                          <td className="px-3 py-2 whitespace-nowrap text-on-surface-variant font-mono">
                            {item.from_status || '—'} → {item.to_status || '—'}
                          </td>
                          <td className="px-3 py-2 whitespace-nowrap">
                            <Badge variant={execMeta.variant} size="xs">{execMeta.label}</Badge>
                          </td>
                          <td className="px-3 py-2 text-on-surface-variant">
                            {item.message}
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </div>
    </Modal>
  )
}
