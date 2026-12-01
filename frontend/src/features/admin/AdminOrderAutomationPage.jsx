// src/features/admin/AdminOrderAutomationPage.jsx
// Smart Order Operations Dashboard, Automation Rules Engine & Unified Audit Trail.

import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import axiosClient from '../../api/axiosClient'
import EP from '../../api/endpoints'
import { useAuth } from '../../contexts/AuthContext'
import { useToast } from '../../contexts/ToastContext'
import { formatCurrencyVND } from '../../utils/formatCurrencyVND'
import { formatDateTime } from '../../utils/formatDate'
import {
  Alert,
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  ConfirmModal,
  DataTable,
  Icon,
  Input,
  Modal,
  Select,
  Spinner,
  StatCard,
  Switch,
  Tabs,
} from '../../design-system'

const EXECUTION_STATUS_META = {
  success: { label: 'Thành công', variant: 'success' },
  skipped: { label: 'Bỏ qua', variant: 'warning' },
  failed: { label: 'Thất bại', variant: 'error' },
  dry_run: { label: 'Dry Run', variant: 'info' },
}

const BATCH_STATUS_META = {
  queued: { label: 'Trong hàng đợi', variant: 'info' },
  processing: { label: 'Đang xử lý', variant: 'warning' },
  completed: { label: 'Hoàn tất', variant: 'success' },
  partial_failed: { label: 'Lỗi một phần', variant: 'warning' },
  failed: { label: 'Thất bại', variant: 'error' },
}

export default function AdminOrderAutomationPage() {
  const { hasPermission, isAdmin } = useAuth()
  const canManage = isAdmin() || hasPermission('orders.manage')
  const { showToast } = useToast()

  const [activeTab, setActiveTab] = useState('overview')
  const [loading, setLoading] = useState(true)
  const [dashboard, setDashboard] = useState(null)
  const [rules, setRules] = useState([])
  const [batches, setBatches] = useState([])
  const [executions, setExecutions] = useState([])
  const [audits, setAudits] = useState([])
  const [auditActorFilter, setAuditActorFilter] = useState('')
  const [scanning, setScanning] = useState(false)

  // Rule Modals
  const [confirmToggleRule, setConfirmToggleRule] = useState(null)
  const [editingRule, setEditingRule] = useState(null)
  const [editForm, setEditForm] = useState({ name: '', description: '', priority: 10, stale_hours: '', min_total: '', note: '' })
  const [savingRule, setSavingRule] = useState(false)

  const [dryRunLoading, setDryRunLoading] = useState(false)
  const [dryRunResult, setDryRunResult] = useState(null)

  const [selectedBatch, setSelectedBatch] = useState(null)
  const [batchLoading, setBatchLoading] = useState(false)
  const [retryingBatch, setRetryingBatch] = useState(false)

  const fetchAll = useCallback(async () => {
    setLoading(true)
    try {
      const [dashRes, rulesRes, batchRes, execRes, auditRes] = await Promise.all([
        axiosClient.get(EP.ADMIN_ORDERS_AUTOMATION_DASHBOARD),
        axiosClient.get(EP.ADMIN_ORDERS_AUTOMATION_RULES),
        axiosClient.get(EP.ADMIN_ORDERS_BULK_BATCHES, { params: { per_page: 20 } }),
        axiosClient.get(EP.ADMIN_ORDERS_AUTOMATION_EXECUTIONS, { params: { per_page: 25 } }),
        axiosClient.get(EP.ADMIN_ORDERS_AUDIT_LOGS, {
          params: { per_page: 25, actor_type: auditActorFilter || undefined },
        }),
      ])
      setDashboard(dashRes.data.data)
      setRules(rulesRes.data.data || [])
      setBatches(batchRes.data.data || [])
      setExecutions(execRes.data.data || [])
      setAudits(auditRes.data.data || [])
    } catch (err) {
      showToast(err.response?.data?.message || err.message || 'Không thể tải dữ liệu vận hành đơn hàng.', 'error')
    } finally {
      setLoading(false)
    }
  }, [auditActorFilter, showToast])

  useEffect(() => {
    fetchAll()
  }, [fetchAll])

  const handleScanStale = async () => {
    if (!canManage) return
    setScanning(true)
    try {
      const { data } = await axiosClient.post(EP.ADMIN_ORDERS_AUTOMATION_SCAN_STALE)
      showToast(data.message || 'Đã quét đơn chậm xử lý.', 'success')
      fetchAll()
    } catch (err) {
      showToast(err.response?.data?.message || err.message || 'Không thể quét đơn chậm xử lý.', 'error')
    } finally {
      setScanning(false)
    }
  }

  const executeToggleRule = async (rule, confirmHighImpact = false) => {
    try {
      const { data } = await axiosClient.post(EP.ADMIN_ORDERS_AUTOMATION_RULE_TOGGLE(rule.id), {
        confirm_high_impact: confirmHighImpact,
      })
      showToast(data.message || 'Đã cập nhật trạng thái quy tắc.', 'success')
      setConfirmToggleRule(null)
      fetchAll()
    } catch (err) {
      showToast(err.response?.data?.message || err.message || 'Không thể thay đổi trạng thái quy tắc.', 'error')
    }
  }

  const handleRuleSwitch = (rule) => {
    if (!canManage) return
    if (!rule.is_active && (rule.is_high_impact || rule.require_confirmation)) {
      setConfirmToggleRule(rule)
      return
    }
    executeToggleRule(rule, false)
  }

  const openEditRule = (rule) => {
    setEditingRule(rule)
    setEditForm({
      name: rule.name || '',
      description: rule.description || '',
      priority: rule.priority ?? 100,
      stale_hours: rule.conditions?.stale_hours ?? '',
      min_total: rule.conditions?.min_total ?? '',
      note: rule.action_config?.note || rule.action_config?.message || '',
    })
  }

  const handleSaveRule = async () => {
    if (!editingRule) return
    setSavingRule(true)
    try {
      const conditions = { ...(editingRule.conditions || {}) }
      if (editForm.stale_hours !== '' && editForm.stale_hours !== null) {
        conditions.stale_hours = Number(editForm.stale_hours)
      }
      if (editForm.min_total !== '' && editForm.min_total !== null) {
        conditions.min_total = Number(editForm.min_total)
      }

      const actionConfig = { ...(editingRule.action_config || {}) }
      if (editForm.note.trim()) {
        if (editingRule.action_type === 'transition_status') actionConfig.note = editForm.note.trim()
        else actionConfig.message = editForm.note.trim()
      }

      await axiosClient.patch(EP.ADMIN_ORDERS_AUTOMATION_RULE_UPDATE(editingRule.id), {
        name: editForm.name.trim(),
        description: editForm.description.trim(),
        priority: Number(editForm.priority),
        conditions,
        action_config: actionConfig,
      })
      showToast('Lưu cấu hình quy tắc thành công.', 'success')
      setEditingRule(null)
      fetchAll()
    } catch (err) {
      showToast(err.response?.data?.message || err.message || 'Không thể cập nhật quy tắc.', 'error')
    } finally {
      setSavingRule(false)
    }
  }

  const handleDryRun = async (rule) => {
    setDryRunLoading(true)
    setDryRunResult(null)
    try {
      const { data } = await axiosClient.post(EP.ADMIN_ORDERS_AUTOMATION_RULE_DRY_RUN(rule.id), { limit: 30 })
      setDryRunResult(data.data)
      fetchAll()
    } catch (err) {
      showToast(err.response?.data?.message || err.message || 'Không thể chạy thử quy tắc.', 'error')
    } finally {
      setDryRunLoading(false)
    }
  }

  const handleInspectBatch = async (batchId) => {
    setBatchLoading(true)
    try {
      const { data } = await axiosClient.get(EP.ADMIN_ORDERS_BULK_BATCH_DETAIL(batchId))
      setSelectedBatch(data.data)
    } catch (err) {
      showToast(err.response?.data?.message || 'Không thể tải chi tiết lô.', 'error')
    } finally {
      setBatchLoading(false)
    }
  }

  const handleRetryBatch = async (batchId) => {
    setRetryingBatch(true)
    try {
      const { data } = await axiosClient.post(EP.ADMIN_ORDERS_BULK_BATCH_RETRY(batchId))
      setSelectedBatch(data.data)
      showToast(data.message || 'Đã thử lại các đơn lỗi tạm thời.', 'success')
      fetchAll()
    } catch (err) {
      showToast(err.response?.data?.message || 'Không thể thử lại.', 'error')
    } finally {
      setRetryingBatch(false)
    }
  }

  const kpis = dashboard?.kpis || {}

  return (
    <div className="space-y-6 animate-in fade-in duration-200">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <Link
              to="/admin/orders"
              className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline"
            >
              <Icon name="arrow_back" size="xs" />
              <span>Quay lại Danh sách đơn hàng</span>
            </Link>
          </div>
          <h1 className="text-xl sm:text-2xl font-extrabold text-on-surface tracking-tight">
            Vận hành Đơn hàng & Tự động hóa Quy trình
          </h1>
          <p className="text-xs text-on-surface-variant mt-0.5">
            Giám sát xử lý hàng loạt, cấu hình quy tắc tự động theo sự kiện, chạy thử Dry Run và truy vết Audit Log.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            leftIcon="refresh"
            onClick={fetchAll}
            loading={loading}
          >
            Làm mới
          </Button>
          {canManage && (
            <Button
              variant="primary"
              size="sm"
              leftIcon="radar"
              onClick={handleScanStale}
              loading={scanning}
            >
              Quét đơn chậm xử lý
            </Button>
          )}
        </div>
      </div>

      {/* KPI Row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-3.5">
        <StatCard label="Tổng quy tắc" value={kpis.total_rules ?? 0} icon="rule" />
        <StatCard label="Đang kích hoạt" value={kpis.active_rules ?? 0} icon="bolt" trendTone="up" />
        <StatCard label="Tự động thành công" value={kpis.auto_success_count ?? 0} icon="check_circle" trendTone="up" />
        <StatCard label="Tự động thất bại" value={kpis.auto_failed_count ?? 0} icon="error" trendTone={kpis.auto_failed_count > 0 ? 'down' : 'neutral'} />
        <StatCard label="Đơn chờ xác nhận" value={kpis.pending_orders_count ?? 0} icon="pending_actions" />
        <StatCard label="Cần Admin can thiệp" value={kpis.attention_orders_count ?? 0} icon="warning" trendTone={kpis.attention_orders_count > 0 ? 'down' : 'neutral'} />
      </div>

      {/* Tabs */}
      <Tabs
        variant="underline"
        activeKey={activeTab}
        onChange={setActiveTab}
        tabs={[
          { key: 'overview', label: 'Tổng quan & Đơn cần xử lý', count: kpis.attention_orders_count ?? 0 },
          { key: 'rules', label: 'Quy tắc tự động hóa', count: rules.length },
          { key: 'batches', label: 'Lịch sử xử lý hàng loạt', count: batches.length },
          { key: 'logs', label: 'Nhật ký thực thi & Audit' },
        ]}
      />

      {loading && !dashboard ? (
        <div className="flex items-center justify-center py-16">
          <Spinner size="lg" />
        </div>
      ) : (
        <>
          {/* Tab 1: Overview & Intervention Queue */}
          {activeTab === 'overview' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              <div className="lg:col-span-7">
                <Card>
                  <CardHeader
                    title="Đơn hàng cần Admin can thiệp"
                    subtitle="Các đơn chờ xác nhận quá hạn hoặc phát sinh cảnh báo vận hành"
                    actions={
                      <Link
                        to="/admin/orders?attention_flag=any"
                        className="text-xs font-semibold text-primary hover:underline"
                      >
                        Mở trong danh sách đơn →
                      </Link>
                    }
                  />
                  <CardBody className="p-0">
                    <DataTable
                      data={dashboard?.attention_orders || []}
                      keyField="id"
                      emptyMessage="Hiện không có đơn hàng nào bị gắn cờ cần can thiệp."
                      columns={[
                        {
                          key: 'order_code',
                          header: 'Mã đơn',
                          render: (o) => (
                            <Link to={`/admin/orders/${o.id}`} className="font-mono font-bold text-primary hover:underline">
                              {o.order_code}
                            </Link>
                          ),
                        },
                        {
                          key: 'shipping_name',
                          header: 'Khách hàng',
                          render: (o) => (
                            <div>
                              <div className="font-semibold text-xs">{o.shipping_name || o.user?.name}</div>
                              <div className="text-[11px] text-on-surface-variant">{o.shipping_phone || o.user?.phone}</div>
                            </div>
                          ),
                        },
                        {
                          key: 'total_amount',
                          header: 'Giá trị',
                          align: 'right',
                          render: (o) => <span className="font-mono font-semibold text-xs">{formatCurrencyVND(o.total_amount)}</span>,
                        },
                        {
                          key: 'attention_flag',
                          header: 'Cảnh báo',
                          render: (o) => (
                            <Badge variant="warning" size="xs" icon="warning">
                              {o.attention_flag === 'stale_pending' ? 'Chờ xử lý quá hạn' : o.attention_flag}
                            </Badge>
                          ),
                        },
                        {
                          key: 'actions',
                          header: '',
                          align: 'right',
                          render: (o) => (
                            <Link
                              to={`/admin/orders/${o.id}`}
                              className="text-xs font-semibold text-primary hover:underline"
                            >
                              Xử lý →
                            </Link>
                          ),
                        },
                      ]}
                    />
                  </CardBody>
                </Card>
              </div>

              <div className="lg:col-span-5">
                <Card>
                  <CardHeader
                    title="Workflow tự động chạy gần đây"
                    subtitle="Các sự kiện thực tế vừa được Automation Engine xử lý"
                  />
                  <CardBody className="space-y-2.5">
                    {(dashboard?.recent_executions || []).length === 0 ? (
                      <p className="text-xs text-on-surface-variant py-6 text-center">Chưa có lượt thực thi tự động nào.</p>
                    ) : (
                      dashboard.recent_executions.map((ex) => {
                        const meta = EXECUTION_STATUS_META[ex.status] || { label: ex.status, variant: 'neutral' }
                        return (
                          <div
                            key={ex.id}
                            className="p-3 rounded-xl bg-surface-container-low border border-outline-variant/20 flex items-start justify-between gap-2 text-xs"
                          >
                            <div className="min-w-0 space-y-0.5">
                              <div className="font-semibold text-on-surface truncate">
                                {ex.rule?.name || ex.trigger_event}
                              </div>
                              <div className="text-[11px] text-on-surface-variant">
                                {ex.order_code ? (
                                  <Link to={`/admin/orders/${ex.order_id}`} className="font-mono text-primary hover:underline mr-1.5">
                                    {ex.order_code}
                                  </Link>
                                ) : null}
                                {ex.message}
                              </div>
                            </div>
                            <Badge variant={meta.variant} size="xs">{meta.label}</Badge>
                          </div>
                        )
                      })
                    )}
                  </CardBody>
                </Card>
              </div>
            </div>
          )}

          {/* Tab 2: Automation Rules */}
          {activeTab === 'rules' && (
            <div className="space-y-4">
              {rules.map((rule) => (
                <Card key={rule.id}>
                  <CardBody className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                    <div className="space-y-1.5 min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-sm font-bold text-on-surface">{rule.name}</h3>
                        <Badge variant="info" size="xs">{rule.trigger_event}</Badge>
                        <Badge variant="neutral" size="xs">Ưu tiên #{rule.priority}</Badge>
                        {rule.is_high_impact && (
                          <Badge variant="warning" size="xs" icon="shield">Tác động cao</Badge>
                        )}
                      </div>
                      <p className="text-xs text-on-surface-variant">{rule.description}</p>
                      <div className="flex flex-wrap items-center gap-4 text-[11px] text-outline pt-1">
                        <span>Điều kiện: <code className="font-mono text-on-surface">{JSON.stringify(rule.conditions || {})}</code></span>
                        <span>Thực thi: <strong className="text-on-surface">{rule.execution_count}</strong></span>
                        <span>Lỗi: <strong className={rule.failure_count > 0 ? 'text-error' : 'text-on-surface'}>{rule.failure_count}</strong></span>
                        {rule.last_executed_at && (
                          <span>Chạy gần nhất: {formatDateTime(rule.last_executed_at)}</span>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-3 shrink-0">
                      <Button
                        variant="outline"
                        size="xs"
                        leftIcon="science"
                        loading={dryRunLoading}
                        onClick={() => handleDryRun(rule)}
                        disabled={!canManage}
                      >
                        Dry Run
                      </Button>
                      <Button
                        variant="ghost"
                        size="xs"
                        leftIcon="edit"
                        onClick={() => openEditRule(rule)}
                        disabled={!canManage}
                      >
                        Cấu hình
                      </Button>
                      <Switch
                        checked={Boolean(rule.is_active)}
                        disabled={!canManage}
                        onChange={() => handleRuleSwitch(rule)}
                        label={rule.is_active ? 'Đang bật' : 'Đang tắt'}
                      />
                    </div>
                  </CardBody>
                </Card>
              ))}
            </div>
          )}

          {/* Tab 3: Bulk Batch History */}
          {activeTab === 'batches' && (
            <Card>
              <CardBody className="p-0">
                <DataTable
                  data={batches}
                  keyField="id"
                  emptyMessage="Chưa có đợt xử lý hàng loạt nào được thực thi."
                  columns={[
                    {
                      key: 'batch_code',
                      header: 'Mã lô',
                      render: (b) => <span className="font-mono font-bold text-primary text-xs">{b.batch_code}</span>,
                    },
                    {
                      key: 'action',
                      header: 'Thao tác',
                      render: (b) => (
                        <div className="text-xs">
                          <div className="font-semibold">{b.action}{b.target_status ? ` → ${b.target_status}` : ''}</div>
                          <div className="text-[11px] text-on-surface-variant">{b.user?.name || 'Admin'}</div>
                        </div>
                      ),
                    },
                    {
                      key: 'counts',
                      header: 'Kết quả (OK / Bỏ qua / Lỗi)',
                      render: (b) => (
                        <div className="font-mono text-xs flex items-center gap-1.5">
                          <span className="text-secondary font-bold">{b.success_count}</span> /
                          <span className="text-tertiary font-bold">{b.skipped_count}</span> /
                          <span className="text-error font-bold">{b.failed_count}</span>
                          <span className="text-outline">({b.total_requested} tổng)</span>
                        </div>
                      ),
                    },
                    {
                      key: 'status',
                      header: 'Trạng thái',
                      render: (b) => {
                        const meta = BATCH_STATUS_META[b.status] || { label: b.status, variant: 'neutral' }
                        return <Badge variant={meta.variant} size="xs">{meta.label}</Badge>
                      },
                    },
                    {
                      key: 'duration_ms',
                      header: 'Thời gian',
                      render: (b) => (
                        <div className="text-xs text-on-surface-variant">
                          <div>{b.duration_ms != null ? `${b.duration_ms} ms` : '—'}</div>
                          <div className="text-[11px]">{formatDateTime(b.created_at)}</div>
                        </div>
                      ),
                    },
                    {
                      key: 'actions',
                      header: '',
                      align: 'right',
                      render: (b) => (
                        <Button
                          variant="outline"
                          size="xs"
                          onClick={() => handleInspectBatch(b.id)}
                          loading={batchLoading && selectedBatch?.id === b.id}
                        >
                          Chi tiết
                        </Button>
                      ),
                    },
                  ]}
                />
              </CardBody>
            </Card>
          )}

          {/* Tab 4: Unified Execution & Audit Trail */}
          {activeTab === 'logs' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-3">
                <h2 className="text-sm font-bold text-on-surface">Nhật ký thao tác đơn hàng (Thủ công & Tự động)</h2>
                <div className="w-52">
                  <Select
                    value={auditActorFilter}
                    onChange={(e) => setAuditActorFilter(e.target.value)}
                    options={[
                      { value: '', label: 'Tất cả nguồn thực thi' },
                      { value: 'admin', label: 'Thủ công (Admin)' },
                      { value: 'automation', label: 'Tự động (Automation)' },
                      { value: 'system', label: 'Hệ thống (System)' },
                    ]}
                  />
                </div>
              </div>

              <Card>
                <CardBody className="p-0">
                  <DataTable
                    data={audits}
                    keyField="id"
                    emptyMessage="Chưa có bản ghi audit log nào."
                    columns={[
                      {
                        key: 'actor_type',
                        header: 'Nguồn',
                        render: (a) => (
                          <Badge variant={a.actor_type === 'automation' ? 'info' : a.actor_type === 'admin' ? 'primary' : 'neutral'} size="xs">
                            {a.actor_type === 'automation' ? 'Tự động' : a.actor_type === 'admin' ? (a.actor?.name || 'Admin') : 'Hệ thống'}
                          </Badge>
                        ),
                      },
                      {
                        key: 'order_code',
                        header: 'Đơn hàng',
                        render: (a) => a.order_id ? (
                          <Link to={`/admin/orders/${a.order_id}`} className="font-mono font-bold text-primary hover:underline text-xs">
                            {a.order_code || `#${a.order_id}`}
                          </Link>
                        ) : <span className="text-xs text-outline">—</span>,
                      },
                      {
                        key: 'transition',
                        header: 'Hành động / Trạng thái',
                        render: (a) => (
                          <div className="text-xs">
                            <span className="font-semibold">{a.action}</span>
                            {a.from_status && (
                              <span className="ml-2 font-mono text-on-surface-variant">
                                ({a.from_status} → {a.to_status})
                              </span>
                            )}
                          </div>
                        ),
                      },
                      {
                        key: 'status',
                        header: 'Kết quả',
                        render: (a) => (
                          <Badge variant={a.status === 'success' ? 'success' : a.status === 'failed' ? 'error' : 'warning'} size="xs">
                            {a.status}
                          </Badge>
                        ),
                      },
                      {
                        key: 'message',
                        header: 'Ghi chú',
                        render: (a) => <span className="text-xs text-on-surface-variant">{a.message}</span>,
                      },
                      {
                        key: 'created_at',
                        header: 'Thời điểm',
                        render: (a) => <span className="text-[11px] text-outline whitespace-nowrap">{formatDateTime(a.created_at)}</span>,
                      },
                    ]}
                  />
                </CardBody>
              </Card>
            </div>
          )}
        </>
      )}

      {/* High-impact rule confirmation */}
      <ConfirmModal
        open={Boolean(confirmToggleRule)}
        onClose={() => setConfirmToggleRule(null)}
        onConfirm={() => executeToggleRule(confirmToggleRule, true)}
        title="Xác nhận bật quy tắc tác động lớn"
        message={`Quy tắc "${confirmToggleRule?.name}" có tác động trực tiếp đến trạng thái hoàn tất/tài chính đơn hàng. Bạn chắc chắn muốn kích hoạt?`}
        confirmText="Xác nhận kích hoạt"
        variant="warning"
      />

      {/* Edit Rule Modal */}
      <Modal
        open={Boolean(editingRule)}
        onClose={() => setEditingRule(null)}
        title={`Cấu hình quy tắc: ${editingRule?.name || ''}`}
        size="md"
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="ghost" size="sm" onClick={() => setEditingRule(null)}>Hủy</Button>
            <Button variant="primary" size="sm" loading={savingRule} onClick={handleSaveRule}>Lưu thay đổi</Button>
          </div>
        }
      >
        <div className="space-y-3">
          <Input label="Tên quy tắc" value={editForm.name} onChange={(e) => setEditForm((p) => ({ ...p, name: e.target.value }))} />
          <Input label="Mô tả" value={editForm.description} onChange={(e) => setEditForm((p) => ({ ...p, description: e.target.value }))} />
          <div className="grid grid-cols-2 gap-3">
            <Input
              label="Thứ tự ưu tiên"
              type="number"
              value={editForm.priority}
              onChange={(e) => setEditForm((p) => ({ ...p, priority: e.target.value }))}
            />
            {editingRule?.trigger_event === 'OrderPendingStale' && (
              <Input
                label="Ngưỡng chờ quá hạn (giờ)"
                type="number"
                step="0.5"
                value={editForm.stale_hours}
                onChange={(e) => setEditForm((p) => ({ ...p, stale_hours: e.target.value }))}
              />
            )}
          </div>
          <Input
            label="Ghi chú Audit khi tự động chạy"
            value={editForm.note}
            onChange={(e) => setEditForm((p) => ({ ...p, note: e.target.value }))}
          />
        </div>
      </Modal>

      {/* Dry Run Result Modal */}
      <Modal
        open={Boolean(dryRunResult)}
        onClose={() => setDryRunResult(null)}
        title={`Kết quả chạy thử (Dry Run): ${dryRunResult?.rule_name || ''}`}
        size="lg"
        footer={<Button variant="primary" size="sm" onClick={() => setDryRunResult(null)}>Đóng</Button>}
      >
        {dryRunResult && (
          <div className="space-y-3">
            <Alert variant="info" title="Chế độ mô phỏng an toàn">
              Kiểm tra trên {dryRunResult.sample_size} đơn hàng gần nhất — không có bản ghi nào bị chỉnh sửa.
              Khớp điều kiện: <strong>{dryRunResult.matched_count}</strong> đơn | Bỏ qua: <strong>{dryRunResult.skipped_count}</strong> đơn.
            </Alert>
            <div className="max-h-72 overflow-y-auto rounded-xl border border-outline-variant/20">
              <table className="w-full text-left text-xs">
                <thead className="bg-surface-container-high sticky top-0">
                  <tr>
                    <th className="px-3 py-2">Mã đơn</th>
                    <th className="px-3 py-2">Trạng thái</th>
                    <th className="px-3 py-2">Hành động dự kiến</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-outline-variant/15">
                  {dryRunResult.matched_orders.length === 0 ? (
                    <tr><td colSpan={3} className="px-3 py-6 text-center text-on-surface-variant">Không có đơn nào khớp điều kiện trong mẫu hiện tại.</td></tr>
                  ) : dryRunResult.matched_orders.map((m) => (
                    <tr key={m.order_id}>
                      <td className="px-3 py-2 font-mono font-bold text-primary">{m.order_code}</td>
                      <td className="px-3 py-2">{m.current_status}</td>
                      <td className="px-3 py-2 font-semibold text-secondary">{m.planned_action}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </Modal>

      {/* Batch Detail Modal */}
      <Modal
        open={Boolean(selectedBatch)}
        onClose={() => setSelectedBatch(null)}
        title={`Chi tiết lô: ${selectedBatch?.batch_code || ''}`}
        size="xl"
        footer={
          <div className="flex justify-between w-full">
            <div>
              {selectedBatch?.items?.some((i) => i.execution_status === 'failed' && i.retryable) && (
                <Button variant="outline" size="sm" loading={retryingBatch} onClick={() => handleRetryBatch(selectedBatch.id)}>
                  Thử lại đơn lỗi tạm thời
                </Button>
              )}
            </div>
            <Button variant="primary" size="sm" onClick={() => setSelectedBatch(null)}>Đóng</Button>
          </div>
        }
      >
        {selectedBatch && (
          <div className="space-y-3">
            <div className="max-h-80 overflow-y-auto rounded-xl border border-outline-variant/20">
              <table className="w-full text-left text-xs">
                <thead className="bg-surface-container-high sticky top-0">
                  <tr>
                    <th className="px-3 py-2">Mã đơn</th>
                    <th className="px-3 py-2">Trạng thái</th>
                    <th className="px-3 py-2">Kết quả</th>
                    <th className="px-3 py-2">Chi tiết</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-outline-variant/15">
                  {(selectedBatch.items || []).map((item) => (
                    <tr key={item.id}>
                      <td className="px-3 py-2 font-mono font-bold text-primary">{item.order_code || `#${item.order_id}`}</td>
                      <td className="px-3 py-2 font-mono">{item.from_status || '—'} → {item.to_status || '—'}</td>
                      <td className="px-3 py-2"><Badge variant={item.execution_status === 'success' ? 'success' : item.execution_status === 'failed' ? 'error' : 'warning'} size="xs">{item.execution_status}</Badge></td>
                      <td className="px-3 py-2 text-on-surface-variant">{item.message}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </Modal>
    </div>
  )
}
