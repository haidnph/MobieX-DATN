// src/features/catalog/FlashSaleSection.jsx
// Interactive Flash Sale section with live countdown timer and discount progress.

import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { formatCurrencyVND } from '../../utils/formatCurrencyVND'
import { useCompare } from '../../contexts/CompareContext'
import { useWishlist } from '../../contexts/WishlistContext'

export default function FlashSaleSection({ products = [] }) {
  const campaigns = useMemo(() => {
    const grouped = new Map()
    products.forEach((product) => {
      const sale = product.flash_sale
      if (!sale || !sale.id || Number(sale.sale_price) <= 0 || Number(sale.original_price) <= Number(sale.sale_price)) return
      if (!Number.isFinite(new Date(sale.end_at).getTime()) || new Date(sale.end_at).getTime() <= Date.now()) return
      const campaignProducts = grouped.get(sale.id) || []
      campaignProducts.push(product)
      grouped.set(sale.id, campaignProducts)
    })
    return Array.from(grouped.entries())
  }, [products])

  if (campaigns.length === 0) return null

  return campaigns.map(([campaignId, campaignProducts]) => (
    <FlashSaleCampaign key={campaignId} products={campaignProducts} />
  ))
}

function FlashSaleCampaign({ products }) {
  const { toggleCompare, isInCompare } = useCompare()
  const { toggleWishlist, isInWishlist } = useWishlist()
  const flashSaleItems = products
  const endAt = flashSaleItems[0]?.flash_sale?.end_at

  const [timeLeft, setTimeLeft] = useState({
    hours: '00',
    minutes: '00',
    seconds: '00',
    isExpired: false,
  })

  useEffect(() => {
    const target = new Date(endAt).getTime()

    if (!Number.isFinite(target)) {
      setTimeLeft({ hours: '00', minutes: '00', seconds: '00', isExpired: true })
      return undefined
    }

    // Offset between server clock and client clock to prevent client skew (TC-10.09)
    const serverTimeStr = flashSaleItems[0]?.server_time || flashSaleItems[0]?.flash_sale?.server_time
    const clockOffset = serverTimeStr ? new Date(serverTimeStr).getTime() - Date.now() : 0

    const updateTimer = () => {
      const currentServerTime = Date.now() + clockOffset
      const diff = target - currentServerTime
      if (diff <= 0) {
        setTimeLeft({ hours: '00', minutes: '00', seconds: '00', isExpired: true })
        return
      }
      const h = Math.floor(diff / (1000 * 60 * 60))
      const m = Math.floor((diff / (1000 * 60)) % 60)
      const s = Math.floor((diff / 1000) % 60)
      setTimeLeft({
        hours: String(h).padStart(2, '0'),
        minutes: String(m).padStart(2, '0'),
        seconds: String(s).padStart(2, '0'),
        isExpired: false,
      })
    }

    updateTimer()
    const interval = setInterval(updateTimer, 1000)
    return () => clearInterval(interval)
  }, [endAt, flashSaleItems])

  if (flashSaleItems.length === 0 || timeLeft.isExpired) {
    return null
  }

  return (
    <section className="bg-gradient-to-r from-error/10 via-surface-container to-secondary/10 rounded-2xl p-6 md:p-8 border border-error/20 relative overflow-hidden shadow-sm">
      {/* Decorative gradient orb */}
      <div className="absolute -top-12 -right-12 w-48 h-48 bg-error/10 rounded-full blur-3xl pointer-events-none" />

      {/* Header with Title and Countdown */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6 relative z-10">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-error/20 flex items-center justify-center text-error animate-pulse">
            <span className="material-symbols-outlined text-2xl">local_fire_department</span>
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-xl md:text-2xl font-black text-on-surface tracking-tight uppercase">
                {flashSaleItems[0]?.flash_sale?.name || 'Flash Sale Giờ Vàng'}
              </h2>
              <span className="px-2 py-0.5 rounded-full bg-error text-white text-[10px] font-bold tracking-wider animate-bounce">
                HOT
              </span>
            </div>
            <p className="text-xs text-on-surface-variant">Ưu đãi giảm giá sốc có hạn trong ngày</p>
          </div>
        </div>

        {/* Live Countdown Clock */}
        <div className="flex items-center gap-2 bg-surface-container-high/80 px-4 py-2 rounded-xl border border-outline-variant/30 backdrop-blur-sm self-start sm:self-auto">
          <span className="text-xs text-on-surface-variant font-medium mr-1">Kết thúc sau:</span>
          <div className="flex items-center gap-1 font-mono text-sm font-bold text-on-surface">
            <span className="px-2 py-1 rounded-lg bg-surface-container-lowest text-error border border-error/30 shadow-xs">
              {timeLeft.hours}
            </span>
            <span>:</span>
            <span className="px-2 py-1 rounded-lg bg-surface-container-lowest text-error border border-error/30 shadow-xs">
              {timeLeft.minutes}
            </span>
            <span>:</span>
            <span className="px-2 py-1 rounded-lg bg-surface-container-lowest text-error border border-error/30 shadow-xs">
              {timeLeft.seconds}
            </span>
          </div>
        </div>
      </div>

      {/* Product Cards Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-2 md:grid-cols-4 gap-4 relative z-10">
        {flashSaleItems.map((product) => {
          const sale = product.flash_sale
          const thumbnail =
            product.images?.find((img) => img.is_primary)?.image_url ||
            product.images?.find((img) => img.is_primary)?.image_path ||
            product.primary_image_url ||
            product.thumbnail ||
            product.images?.[0]?.image_url ||
            product.images?.[0]?.image_path

          const price = Number(sale.sale_price)
          const originalPrice = Number(sale.original_price)
          const discountPercent = Math.round(((originalPrice - price) / originalPrice) * 100)
          const soldCount = Math.max(0, Number(sale.quantity_sold) || 0)
          const reservedCount = Math.max(0, Number(sale.quantity_reserved) || 0)
          const remainingCount = Math.max(0, Number(sale.quantity_remaining) || 0)
          const hasQuantityLimit = sale.quantity_limit !== null && sale.quantity_limit !== undefined
          const totalLimit = hasQuantityLimit ? Math.max(0, Number(sale.quantity_limit) || 0) : null
          const progressPercent = totalLimit > 0
            ? Math.min(100, Math.round(((soldCount + reservedCount) / totalLimit) * 100))
            : 0

          return (
            <div
              key={sale.item_id}
              className="group bg-surface-container-high rounded-xl overflow-hidden border border-outline-variant/20 hover:border-error/40 hover:shadow-[0_8px_30px_rgba(239,68,68,0.15)] transition-all flex flex-col justify-between"
            >
              <div className="relative">
                {/* Thumbnail */}
                <Link to={`/products/${product.id}?variant=${sale.product_variant_id}`} className="block h-40 bg-surface-container-low p-3 overflow-hidden">
                  {thumbnail ? (
                    <img
                      src={thumbnail}
                      alt={product.name}
                      loading="lazy"
                      decoding="async"
                      className="w-full h-full object-contain group-hover:scale-105 transition-transform duration-300"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center text-outline">
                      <span className="material-symbols-outlined text-4xl">smartphone</span>
                    </div>
                  )}
                </Link>

                {/* Badge Discount */}
                <span className="absolute top-2 left-2 bg-error text-white text-[11px] font-black px-2 py-0.5 rounded-md shadow-sm">
                  -{discountPercent}%
                </span>

                {/* Quick actions: Compare & Wishlist */}
                <div className="absolute top-2 right-2 flex flex-col gap-1 z-10 opacity-0 group-hover:opacity-100 transition-opacity">
                  <button
                    type="button"
                    title="So sánh"
                    onClick={() => toggleCompare(product)}
                    className={`w-7 h-7 rounded-full flex items-center justify-center transition-all ${
                      isInCompare(product.id)
                        ? 'bg-primary text-on-primary'
                        : 'bg-surface-container/90 text-on-surface hover:text-primary'
                    }`}
                  >
                    <span className="material-symbols-outlined text-sm">compare_arrows</span>
                  </button>
                  <button
                    type="button"
                    title="Yêu thích"
                    onClick={() => toggleWishlist(product)}
                    className={`w-7 h-7 rounded-full flex items-center justify-center transition-all ${
                      isInWishlist(product.id)
                        ? 'bg-error text-white'
                        : 'bg-surface-container/90 text-on-surface hover:text-error'
                    }`}
                  >
                    <span className="material-symbols-outlined text-sm">favorite</span>
                  </button>
                </div>
              </div>

              {/* Info */}
              <div className="p-3 space-y-2 flex-1 flex flex-col justify-between">
                <div>
                  <Link
                    to={`/products/${product.id}?variant=${sale.product_variant_id}`}
                    className="text-xs font-bold text-on-surface line-clamp-1 hover:text-primary transition-colors"
                  >
                    {product.name}
                  </Link>

                  <div className="flex items-baseline gap-1.5 mt-1">
                    <span className="text-sm font-extrabold text-error">
                      {formatCurrencyVND(price)}
                    </span>
                    <span className="text-[10px] text-outline line-through">
                      {formatCurrencyVND(originalPrice)}
                    </span>
                  </div>
                </div>

                {/* Sold progress bar */}
                {hasQuantityLimit && totalLimit > 0 ? <div className="space-y-1">
                  <div className="flex items-center justify-between text-[10px] text-on-surface-variant font-medium">
                    <span className="flex items-center gap-0.5 text-error">
                      <span className="material-symbols-outlined text-xs">local_fire_department</span>
                      Đã bán {soldCount}
                    </span>
                    <span>Còn {remainingCount}</span>
                  </div>
                  <div className="h-1.5 w-full bg-surface-container rounded-full overflow-hidden">
                    <div
                      className="h-full bg-gradient-to-r from-warning to-error rounded-full transition-all duration-500"
                      style={{ width: `${progressPercent}%` }}
                    />
                  </div>
                </div> : !hasQuantityLimit ? <div className="text-[10px] text-on-surface-variant font-medium">Còn {remainingCount} trong kho</div> : null}
              </div>
            </div>
          )
        })}
      </div>
    </section>
  )
}
