// src/blueprints/client/ClientProductDetailBlueprint.jsx
// Standardized Client Product Detail Page Blueprint (Flowbite Pro E-Commerce pattern).

import { Breadcrumb } from '../../design-system/Navigation'
import Button from '../../design-system/Button'
import Icon from '../../design-system/Icon'
import Card, { CardBody } from '../../design-system/Card'
import { Skeleton, ErrorState } from '../../design-system/States'

/**
 * @param {{
 *   breadcrumbItems?: Array<{ label: string, to?: string }>,
 *   gallerySlot: React.ReactNode,
 *   title: string,
 *   brandName?: string,
 *   ratingScore?: number,
 *   reviewCount?: number,
 *   priceDisplay: React.ReactNode,
 *   specPillsSlot?: React.ReactNode,
 *   variantSelectorsSlot?: React.ReactNode,
 *   stockStatusSlot?: React.ReactNode,
 *   promotionBoxSlot?: React.ReactNode,
 *   actionsSlot?: React.ReactNode, // Buy Now, Add to cart
 *   tabsSection: React.ReactNode, // Specs, Description, Reviews
 *   relatedProductsSection?: React.ReactNode,
 *   loading?: boolean,
 *   error?: string,
 *   onRetry?: () => void,
 *   // Mobile sticky bottom CTA
 *   mobileStickyCta?: React.ReactNode,
 *   children?: React.ReactNode,
 * }} props
 */
export default function ClientProductDetailBlueprint({
  breadcrumbItems = [],
  gallerySlot,
  title,
  brandName,
  ratingScore,
  reviewCount,
  priceDisplay,
  specPillsSlot,
  variantSelectorsSlot,
  stockStatusSlot,
  promotionBoxSlot,
  actionsSlot,
  tabsSection,
  relatedProductsSection,
  loading = false,
  error,
  onRetry,
  mobileStickyCta,
  children,
}) {
  if (error) {
    return (
      <div className="max-w-[1440px] mx-auto px-4 py-16">
        <ErrorState message={error} onRetry={onRetry} />
      </div>
    )
  }

  if (loading) {
    return (
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-8 animate-pulse">
        <Skeleton className="h-4 w-48 rounded" />
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 lg:gap-12">
          <Skeleton className="h-96 w-full rounded-2xl" />
          <div className="space-y-4">
            <Skeleton className="h-8 w-3/4 rounded-xl" />
            <Skeleton className="h-10 w-1/2 rounded-xl" />
            <Skeleton className="h-24 w-full rounded-xl" />
            <Skeleton className="h-12 w-full rounded-xl" />
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-12 pb-24 lg:pb-16 animate-in fade-in duration-200">
      {/* ── Breadcrumb ── */}
      {breadcrumbItems.length > 0 && <Breadcrumb items={breadcrumbItems} />}

      {/* ── Main Top Section (Gallery + Purchase Info) ── */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 lg:gap-12 items-start">
        {/* Gallery Slot */}
        <div className="w-full">
          {gallerySlot}
        </div>

        {/* Product Info & Buy Box */}
        <div className="space-y-6">
          {/* Brand & Title */}
          <div>
            {brandName && (
              <span className="text-xs font-bold text-primary tracking-widest uppercase mb-1 block">
                {brandName}
              </span>
            )}
            <h1 className="text-xl sm:text-2xl lg:text-3xl font-extrabold text-on-surface tracking-tight leading-snug">
              {title}
            </h1>

            {/* Rating & Reviews */}
            {(ratingScore != null || reviewCount !== undefined) && (
              <div className="flex items-center gap-2 mt-2 text-xs">
                {Number(reviewCount ?? 0) > 0 && ratingScore != null ? (
                  <>
                    <div className="flex items-center text-amber-400">
                      <Icon name="star" size="xs" filled />
                      <span className="font-bold text-on-surface ml-1">{Number(ratingScore).toFixed(1)}</span>
                    </div>
                    <span className="text-on-surface-variant">
                      ({reviewCount} đánh giá)
                    </span>
                  </>
                ) : (
                  <div className="flex items-center gap-1 text-on-surface-variant">
                    <Icon name="star_outline" size="xs" className="text-outline" />
                    <span>Chưa có đánh giá</span>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Pricing */}
          <div className="p-4 rounded-2xl bg-surface-container border border-outline-variant/20 flex items-baseline gap-3 flex-wrap">
            {priceDisplay}
          </div>

          {/* Hardware Spec Pills */}
          {specPillsSlot && (
            <div className="flex flex-wrap gap-2">
              {specPillsSlot}
            </div>
          )}

          {/* Variants Selectors (Color, Storage) */}
          {variantSelectorsSlot && (
            <div className="space-y-4 pt-2 border-t border-outline-variant/15">
              {variantSelectorsSlot}
            </div>
          )}

          {/* Stock Telemetry */}
          {stockStatusSlot && (
            <div>{stockStatusSlot}</div>
          )}

          {/* Promotion / Voucher Box */}
          {promotionBoxSlot && (
            <div>{promotionBoxSlot}</div>
          )}

          {/* Main Action Buttons (Desktop) */}
          {actionsSlot && (
            <div className="pt-2">
              {actionsSlot}
            </div>
          )}
        </div>
      </div>

      {/* ── Tabs Section (Detailed Specs, Description, Reviews) ── */}
      <div className="space-y-6">
        {tabsSection}
      </div>

      {/* ── Related Products ── */}
      {relatedProductsSection && (
        <section aria-label="Sản phẩm tương tự" className="space-y-4">
          {relatedProductsSection}
        </section>
      )}

      {/* ── Mobile Sticky Bottom Bar ── */}
      {mobileStickyCta && (
        <div className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-surface-container/95 backdrop-blur-md border-t border-outline-variant/20 p-3 shadow-2xl">
          {mobileStickyCta}
        </div>
      )}

      {children}
    </div>
  )
}
