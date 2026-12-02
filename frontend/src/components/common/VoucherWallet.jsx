import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import axiosClient from '../../api/axiosClient'
import { useAuth } from '../../contexts/AuthContext'
import { useToast } from '../../contexts/ToastContext'
import { formatCurrencyVND as money } from '../../utils/formatCurrencyVND'

function formatCountdown(targetIso, nowMs) {
  if (!targetIso) return null
  const diff = new Date(targetIso).getTime() - nowMs
  if (!Number.isFinite(diff) || diff <= 0) return null
  const hours = Math.floor(diff / 3600000)
  const mins = Math.floor((diff % 3600000) / 60000)
  const secs = Math.floor((diff % 60000) / 1000)
  if (hours >= 48) {
    return `${Math.floor(hours / 24)} ngày`
  }
  return `${String(hours).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`
}

function resolveScopeLink(v) {
  if (v.categories?.length === 1) return `/products?category_id=${v.categories[0].id}`
  if (v.brands?.length === 1) return `/products?brand_id=${v.brands[0].id}`
  if (v.products?.length === 1) return `/products/${v.products[0].id}`
  return '/products'
}

export default function VoucherWallet({ home = false, onSelect, title, subtitle, couponIds = [], limit = 6 }) {
  const { user } = useAuth()
  const { showToast } = useToast()
  const navigate = useNavigate()
  const [rows, setRows] = useState([])
  const [open, setOpen] = useState(home)
  const [busy, setBusy] = useState(null)
  const [copiedId, setCopiedId] = useState(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [walletTab, setWalletTab] = useState('available')
  const [nowMs, setNowMs] = useState(() => Date.now())

  useEffect(() => {
    if (!home || rows.length === 0) return undefined
    const timer = setInterval(() => setNowMs(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [home, rows.length])

  const load = async () => {
    setLoading(true)
    setError('')
    try {
      const { data } = await axiosClient.get(
        home ? '/vouchers/public' : '/vouchers/wallet',
        home ? { params: { section: 1, coupon_ids: couponIds } } : undefined,
      )
      setRows((data.data ?? []).slice(0, limit))
    } catch (e) {
      setError(e.message)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    if (open && (home || user)) load()
    else setRows([])
  }, [open, home, user?.id, couponIds.join(','), limit])

  const visibleRows = home ? rows : rows.filter((row) => row.wallet_status === walletTab)

  const copyCode = async (v) => {
    try {
      await navigator.clipboard?.writeText(v.code)
      setCopiedId(v.id)
      showToast(`Đã sao chép mã ${v.code}`, 'success')
      setTimeout(() => setCopiedId((prev) => (prev === v.id ? null : prev)), 2500)
    } catch {
      showToast(`Mã giảm giá: ${v.code}`, 'info')
    }
  }

  const collect = async (v) => {
    if (!user) {
      navigate('/login', { state: { from: { pathname: '/' } } })
      return
    }
    setBusy(v.id)
    try {
      await axiosClient.post(`/vouchers/${v.id}/collect`)
      setRows((old) => old.map((x) => (x.id === v.id ? { ...x, saved: true } : x)))
      showToast('Đã lưu Voucher vào ví cá nhân', 'success')
    } catch (e) {
      showToast(e.message, 'error')
    } finally {
      setBusy(null)
    }
  }

  if (!home && !user) return null

  return (
    <section className="space-y-4">
      {home ? (
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2 className="text-xl font-bold text-on-surface flex items-center gap-2">
              <span className="material-symbols-outlined text-primary">confirmation_number</span>
              {title || 'Săn Voucher ưu đãi'}
            </h2>
            {subtitle && <p className="mt-1 text-sm text-on-surface-variant">{subtitle}</p>}
          </div>
          <Link to="/products" className="text-xs font-semibold text-primary hover:underline">
            Mua sắm ngay →
          </Link>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => setOpen(!open)}
          className="text-primary font-semibold text-sm flex items-center gap-2 cursor-pointer"
        >
          <span className="material-symbols-outlined">confirmation_number</span>
          {open ? 'Đóng ví Voucher' : 'Chọn Voucher đã lưu'}
        </button>
      )}

      {!home && open && (
        <div className="flex flex-wrap gap-2">
          {[
            ['available', 'Còn hạn'],
            ['used', 'Đã sử dụng'],
            ['expired', 'Hết hạn'],
          ].map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setWalletTab(key)}
              className={`rounded-full px-3 py-1.5 text-xs font-semibold ${
                walletTab === key ? 'bg-primary text-on-primary' : 'bg-surface-container text-on-surface-variant'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      )}

      {open && (
        <div className={home ? 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4' : 'space-y-2 max-h-80 overflow-y-auto'}>
          {loading && <p className="text-sm text-on-surface-variant">Đang tải Voucher...</p>}
          {error && (
            <p role="alert" className="text-error text-sm">
              {error}{' '}
              <button type="button" onClick={load} className="underline font-semibold">
                Thử lại
              </button>
            </p>
          )}
          {!loading && !error && visibleRows.length === 0 && (
            <p className="text-sm text-on-surface-variant">
              {home ? 'Hiện chưa có voucher công khai khả dụng.' : 'Không có voucher trong mục này.'}
            </p>
          )}

          {visibleRows.map((v) => {
            const isUpcoming = v.voucher_phase === 'upcoming'
            const isExpired = v.voucher_phase === 'expired'
            const countdownLabel = isUpcoming
              ? formatCountdown(v.start_at, nowMs)
              : formatCountdown(v.end_at, nowMs)

            return (
              <article
                key={v.id}
                className="rounded-2xl bg-surface-container border border-outline-variant/30 p-4 flex flex-col justify-between gap-3 hover:border-primary/40 transition-colors"
              >
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <span
                        className={`inline-block text-[10px] font-bold uppercase px-2 py-0.5 rounded-full mb-1 ${
                          isUpcoming
                            ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                            : isExpired
                            ? 'bg-red-500/15 text-red-700 dark:text-red-300'
                            : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                        }`}
                      >
                        {isUpcoming ? 'Sắp diễn ra' : isExpired ? 'Đã hết hạn' : 'Đang áp dụng'}
                      </span>
                      <p className="font-bold text-on-surface truncate">{v.name || v.code}</p>
                      <p className="text-xs font-mono font-bold text-primary">{v.code}</p>
                    </div>

                    <button
                      type="button"
                      onClick={() => copyCode(v)}
                      className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-outline-variant/40 bg-surface-container-high hover:border-primary text-[11px] font-semibold text-on-surface cursor-pointer"
                    >
                      <span className="material-symbols-outlined text-[14px]">
                        {copiedId === v.id ? 'check' : 'content_copy'}
                      </span>
                      {copiedId === v.id ? 'Đã chép' : 'Sao chép'}
                    </button>
                  </div>

                  <p className="text-base font-extrabold text-primary">
                    Giảm {v.discount_type === 'percent' ? `${Number(v.discount_value)}%` : money(v.discount_value)}
                    {v.max_discount != null ? (
                      <span className="text-xs font-medium text-on-surface-variant"> · tối đa {money(v.max_discount)}</span>
                    ) : null}
                  </p>

                  {v.description && <p className="text-xs text-on-surface-variant line-clamp-2">{v.description}</p>}

                  <div className="text-xs text-on-surface-variant space-y-0.5">
                    <p>Đơn tối thiểu: {Number(v.min_order_amount) > 0 ? money(v.min_order_amount) : 'Không giới hạn'}</p>
                    <p className="flex items-center justify-between gap-2">
                      <span>
                        HSD: {v.end_at ? new Date(v.end_at).toLocaleDateString('vi-VN') : 'Không giới hạn'}
                      </span>
                      <span>
                        {v.usage_remaining == null ? 'Không giới hạn lượt' : `Còn ${v.usage_remaining} lượt`}
                      </span>
                    </p>
                    {countdownLabel && (
                      <p className="text-[11px] font-semibold text-amber-600 dark:text-amber-400">
                        {isUpcoming ? `Mở sau: ${countdownLabel}` : `Còn lại: ${countdownLabel}`}
                      </p>
                    )}
                  </div>

                  <details className="text-xs">
                    <summary className="cursor-pointer text-primary font-medium">Điều kiện sử dụng</summary>
                    <p className="mt-1 text-on-surface-variant leading-relaxed">
                      {v.products?.length ? `Sản phẩm: ${v.products.map((p) => p.name).join(', ')}. ` : ''}
                      {v.categories?.length ? `Danh mục: ${v.categories.map((p) => p.name).join(', ')}. ` : ''}
                      {v.brands?.length ? `Thương hiệu: ${v.brands.map((p) => p.name).join(', ')}. ` : ''}
                      {v.products?.length || v.categories?.length || v.brands?.length ? '' : 'Áp dụng toàn gian hàng (trừ sản phẩm Flash Sale). '}
                      Tối đa {v.max_uses_per_customer ?? 1} lượt/khách hàng.
                    </p>
                  </details>

                  {user && v.reason && !isUpcoming && (
                    <p className="text-xs font-medium text-error">{v.reason}</p>
                  )}
                </div>

                {home ? (
                  <div className="flex items-center gap-2 pt-1">
                    <button
                      type="button"
                      disabled={v.saved || (Boolean(v.reason) && !isUpcoming) || busy !== null}
                      onClick={() => collect(v)}
                      className="flex-1 rounded-xl bg-primary text-on-primary px-3 py-2 text-xs font-bold disabled:opacity-50 cursor-pointer"
                    >
                      {v.saved ? 'Đã lưu' : busy === v.id ? 'Đang lưu...' : isUpcoming ? 'Lưu trước' : 'Lưu mã'}
                    </button>
                    <Link
                      to={resolveScopeLink(v)}
                      className="rounded-xl border border-outline-variant/40 bg-surface-container-high hover:border-primary px-3 py-2 text-xs font-semibold text-on-surface"
                    >
                      Xem SP
                    </Link>
                  </div>
                ) : (
                  <button
                    type="button"
                    disabled={Boolean(v.reason)}
                    onClick={() => {
                      onSelect(v.code)
                      setOpen(false)
                    }}
                    className="rounded-xl bg-primary text-on-primary px-3 py-2 text-xs font-bold disabled:opacity-40 cursor-pointer"
                  >
                    Chọn mã này
                  </button>
                )}
              </article>
            )
          })}
        </div>
      )}
    </section>
  )
}
