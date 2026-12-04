// src/blueprints/client/ClientHomepageBlueprint.jsx
// Standardized Client Homepage Blueprint (Flowbite Pro E-Commerce & MobieX Cybernetic Vanguard).

import Icon from '../../design-system/Icon'
import { GlowBadge } from '../../design-system/Badge'
import { SkeletonCard } from '../../design-system/States'

/**
 * @param {{
 *   heroBanner?: React.ReactNode,
 *   valuePropositions?: Array<{ icon: string, title: string, description: string }>,
 *   flashSaleSection?: React.ReactNode,
 *   categorySection?: React.ReactNode,
 *   featuredProductsSection?: React.ReactNode,
 *   bannerPromoSection?: React.ReactNode,
 *   newArrivalsSection?: React.ReactNode,
 *   brandTrustSection?: React.ReactNode,
 *   orderedSections?: Array<{ key: string, fullWidth?: boolean, ariaLabel?: string, node: React.ReactNode }>,
 *   loading?: boolean,
 *   children?: React.ReactNode,
 * }} props
 */
export default function ClientHomepageBlueprint({
  heroBanner,
  valuePropositions = [
    { icon: 'verified_user', title: 'Chính hãng 100%', description: 'Bảo hành 12 tháng tại hãng' },
    { icon: 'local_shipping', title: 'Giao siêu tốc 2H', description: 'Miễn phí vận chuyển toàn quốc' },
    { icon: 'currency_exchange', title: 'Đổi mới 30 ngày', description: 'Lỗi 1 đổi 1 nếu có lỗi NSX' },
    { icon: 'credit_card', title: 'Trả góp 0% lãi suất', description: 'Xét duyệt hồ sơ online 5 phút' },
  ],
  flashSaleSection,
  categorySection,
  featuredProductsSection,
  bannerPromoSection,
  newArrivalsSection,
  brandTrustSection,
  orderedSections,
  loading = false,
  children,
}) {
  if (Array.isArray(orderedSections)) {
    return (
      <div className="space-y-10 sm:space-y-14 pb-16 animate-in fade-in duration-300">
        {orderedSections.map((entry) => {
          if (!entry?.node) return null
          if (entry.fullWidth) {
            return (
              <section key={entry.key} aria-label={entry.ariaLabel || 'Khối trang chủ'} className="relative w-full">
                {entry.node}
              </section>
            )
          }
          return (
            <div key={entry.key} className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8">
              {entry.node}
            </div>
          )
        })}
        {children}
      </div>
    )
  }

  return (
    <div className="space-y-10 sm:space-y-16 pb-16 animate-in fade-in duration-300">
      {/* ── Hero Banner Section ── */}
      {heroBanner && (
        <section aria-label="Banner quảng bá flagship" className="relative w-full">
          {heroBanner}
        </section>
      )}

      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 space-y-12 sm:space-y-16">
        {/* ── Value Propositions Bar ── */}
        {valuePropositions && valuePropositions.length > 0 && (
          <section
            aria-label="Cam kết dịch vụ"
            className="grid grid-cols-2 md:grid-cols-4 gap-4 p-4 sm:p-6 rounded-2xl bg-surface-container border border-outline-variant/20 shadow-sm"
          >
            {valuePropositions.map((vp, idx) => (
              <div key={idx} className="flex items-center gap-3.5 p-2">
                <div className="p-2.5 rounded-xl bg-primary-container/20 text-primary shrink-0 flex items-center">
                  <Icon name={vp.icon} size="md" />
                </div>
                <div className="min-w-0">
                  <h4 className="text-xs sm:text-sm font-bold text-on-surface truncate">
                    {vp.title}
                  </h4>
                  <p className="text-[11px] text-on-surface-variant truncate mt-0.5">
                    {vp.description}
                  </p>
                </div>
              </div>
            ))}
          </section>
        )}

        {/* ── Flash Sale Section ── */}
        {flashSaleSection && (
          <section aria-label="Flash sale giờ vàng">
            {flashSaleSection}
          </section>
        )}

        {/* ── Category / Brand Navigation ── */}
        {categorySection && (
          <section aria-label="Danh mục nổi bật">
            {categorySection}
          </section>
        )}

        {/* ── Featured Flagship Products ── */}
        {featuredProductsSection && (
          <section aria-label="Sản phẩm nổi bật">
            {featuredProductsSection}
          </section>
        )}

        {/* ── Mid-page Banner Promotional Strip ── */}
        {bannerPromoSection && (
          <section aria-label="Chương trình ưu đãi">
            {bannerPromoSection}
          </section>
        )}

        {/* ── New Arrivals ── */}
        {newArrivalsSection && (
          <section aria-label="Sản phẩm mới ra mắt">
            {newArrivalsSection}
          </section>
        )}

        {/* ── Brand Trust & Ecosystem ── */}
        {brandTrustSection && (
          <section aria-label="Hệ sinh thái MobieX">
            {brandTrustSection}
          </section>
        )}

        {children}
      </div>
    </div>
  )
}
