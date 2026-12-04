// src/features/catalog/ProductDetailPage.jsx
// Standardized Product Detail Page using ClientProductDetailBlueprint & MobieX Design System.
// Handles variant selection, live stock sync, spec comparison, flash sale pricing, and reviews.

import { useEffect, useState, useMemo } from 'react'
import { useParams, Link, useSearchParams, useNavigate } from 'react-router-dom'
import axiosClient from '../../api/axiosClient'
import EP from '../../api/endpoints'
import { useCart } from '../../contexts/CartContext'
import { useAuth } from '../../contexts/AuthContext'
import { useCompare } from '../../contexts/CompareContext'
import { useWishlist } from '../../contexts/WishlistContext'
import { useToast } from '../../contexts/ToastContext'
import { formatCurrencyVND } from '../../utils/formatCurrencyVND'
import { formatDate } from '../../utils/formatDate'
import { formatVariantLabel } from '../../utils/formatVariantLabel'
import {
  buildVariantAttributeModel,
  findMatchingVariant,
  getSelectionFromVariant,
  getVariantPricing,
  getVariantStock,
  isVariantActive,
  resolveVariantImage,
} from '../../utils/variantSelector'
import { ClientProductDetailBlueprint } from '../../blueprints'
import { Button, Badge, Card, Icon, Spinner } from '../../design-system'
import ProductDetailGallery from '../../components/product/ProductDetailGallery'
import VariantAttributeSelector from '../../components/product/VariantAttributeSelector'
import { useRecentlyViewed } from '../../hooks/useRecentlyViewed'

export default function ProductDetailPage() {
  const { id } = useParams()
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const requestedVariantId = searchParams.get('variant')
  const { addToCart, cartItems } = useCart()
  const { user } = useAuth()
  const { toggleCompare, isInCompare } = useCompare()
  const { toggleWishlist, isInWishlist } = useWishlist()
  const { showToast } = useToast()
  const { addViewed } = useRecentlyViewed()

  const [product, setProduct] = useState(null)
  const [selectedOptions, setSelectedOptions] = useState({})
  const [activeImage, setActiveImage] = useState(null)
  const [productImages, setProductImages] = useState([])
  const [quantity, setQuantity] = useState(1)
  const [reviews, setReviews] = useState([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [reloadKey, setReloadKey] = useState(0)
  const [addingToCart, setAddingToCart] = useState(false)
  const [relatedProducts, setRelatedProducts] = useState([])
  const [activeTab, setActiveTab] = useState('specs') // 'specs' | 'desc' | 'reviews'

  useEffect(() => {
    let active = true
    const controller = new AbortController()
    setLoading(true)
    setLoadError('')
    setProduct(null)
    setSelectedOptions({})
    setActiveImage(null)
    setProductImages([])
    setRelatedProducts([])
    setReviews([])

    const loadProduct = async () => {
      let productData
      try {
        const { data } = await axiosClient.get(EP.PRODUCT_DETAIL(id), { signal: controller.signal })
        productData = data.data ?? data
        if (!productData?.id) {
          throw new Error('Dữ liệu sản phẩm không hợp lệ.')
        }
      } catch (error) {
        if (active) {
          setLoadError(error.message || 'Không thể tải thông tin sản phẩm.')
          setLoading(false)
        }
        return
      }

      if (!active) return

      setProduct(productData)
      addViewed(productData)

      const initialModel = buildVariantAttributeModel(productData.variants ?? [], productData.images ?? [])
      const requestedVariant = productData.variants?.find(
        (variant) => String(variant.id) === requestedVariantId,
      )
      const firstVariant = requestedVariant ||
        productData.variants?.find((variant) =>
          (variant.is_active ?? true) &&
          ((variant.inventory?.available_quantity ?? variant.available_quantity ?? 0) > 0),
        ) ||
        productData.variants?.[0] ||
        null
      setSelectedOptions(getSelectionFromVariant(firstVariant, initialModel.variantAttrLookup))
      setQuantity(1)
      setLoading(false)

      const [reviewResult, imageResult, relatedResult] = await Promise.allSettled([
        axiosClient.get(EP.PRODUCT_REVIEWS(id), { signal: controller.signal }),
        axiosClient.get(EP.PRODUCT_IMAGES, {
          params: { product_id: productData.id },
          signal: controller.signal,
        }),
        productData.category_id
          ? axiosClient.get(EP.PRODUCTS, {
              params: { category_id: productData.category_id, per_page: 5 },
              signal: controller.signal,
            })
          : Promise.resolve(null),
      ])

      if (!active) return

      if (reviewResult.status === 'fulfilled') {
        const reviewData = reviewResult.value.data.data ?? reviewResult.value.data
        setReviews(Array.isArray(reviewData) ? reviewData : (reviewData?.data ?? []))
      } else {
        console.error('Lỗi tải đánh giá sản phẩm:', reviewResult.reason)
      }

      let images = []
      if (imageResult.status === 'fulfilled') {
        const rawImages = imageResult.value.data?.data ?? imageResult.value.data
        if (Array.isArray(rawImages)) {
          images = [...rawImages].sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0))
        }
      } else {
        console.error('Lỗi tải thư viện ảnh sản phẩm:', imageResult.reason)
      }

      if (images.length === 0 && productData.images?.length > 0) {
        images = [...productData.images].sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0))
      }
      setProductImages(images)

      const primaryImage =
        images.find((image) => image.is_primary)?.image_url ||
        images.find((image) => image.is_primary)?.image_path ||
        images[0]?.image_url ||
        images[0]?.image_path ||
        productData.thumbnail ||
        productData.variants?.[0]?.image_url ||
        null
      setActiveImage(primaryImage)

      if (relatedResult.status === 'fulfilled' && relatedResult.value) {
        const responseData = relatedResult.value.data
        const list = responseData.data?.data ?? responseData.data ?? responseData ?? []
        const items = Array.isArray(list) ? list : []
        setRelatedProducts(items.filter((item) => item.id !== productData.id).slice(0, 4))
      } else if (relatedResult.status === 'rejected') {
        console.error('Lỗi tải sản phẩm liên quan:', relatedResult.reason)
      }
    }

    loadProduct()
    return () => {
      active = false
      controller.abort()
    }
  }, [id, requestedVariantId, addViewed, reloadKey])

  const variantModel = useMemo(
    () => buildVariantAttributeModel(product?.variants ?? [], productImages),
    [product?.variants, productImages],
  )
  const { attributeGroups, variantAttrLookup, hasAttributeGroups } = variantModel

  const selectedVariant = useMemo(
    () =>
      findMatchingVariant(
        product?.variants ?? [],
        variantAttrLookup,
        attributeGroups,
        selectedOptions,
      ),
    [product?.variants, variantAttrLookup, attributeGroups, selectedOptions],
  )

  const preferredVariantImage = useMemo(
    () =>
      resolveVariantImage(
        selectedVariant,
        productImages,
        attributeGroups,
        selectedOptions,
        variantAttrLookup,
      ),
    [selectedVariant, productImages, attributeGroups, selectedOptions, variantAttrLookup],
  )

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[60vh]">
        <Spinner size="lg" />
      </div>
    )
  }

  if (!product) {
    return (
      <ClientProductDetailBlueprint
        error={loadError || 'Không tìm thấy sản phẩm.'}
        onRetry={() => setReloadKey((current) => current + 1)}
      />
    )
  }

  const variants = product.variants ?? []
  const hasNoVariants = variants.length === 0
  const isInvalidCombination = !hasNoVariants && hasAttributeGroups && !selectedVariant
  const isDiscontinued = product.status !== 'active'
  const allVariantsOutOfStock =
    variants.length > 0 &&
    variants.every((v) => getVariantStock(v) <= 0 || !isVariantActive(v))

  const availableStock = selectedVariant ? getVariantStock(selectedVariant) : 0
  const quantityInCart = cartItems
    .filter((item) => Number(item.product_id ?? item.product?.id ?? item.variant?.product_id) === Number(product?.id))
    .reduce((total, item) => total + Number(item.quantity || 0), 0)

  const remainingPurchasableQuantity = Math.max(0, 4 - quantityInCart)
  const quantityLimit = Math.max(0, Math.min(availableStock, remainingPurchasableQuantity))
  const isSelectedVariantOutOfStock =
    !selectedVariant || availableStock <= 0 || !isVariantActive(selectedVariant)

  const {
    currentPrice,
    originalPrice,
    discountPercent,
    isFlashSale,
  } = getVariantPricing(selectedVariant, product, hasAttributeGroups)

  const handleSelectAttribute = (groupKey, valueKey) => {
    setSelectedOptions((prev) => ({
      ...prev,
      [groupKey]: valueKey,
    }))
    setQuantity(1)
  }

  const handleApplyCombination = (nextOptions) => {
    setSelectedOptions({ ...nextOptions })
    setQuantity(1)
  }

  const handleAddToCart = async () => {
    if (isDiscontinued) {
      showToast('Sản phẩm đã ngừng kinh doanh', 'warning')
      return
    }
    if (hasNoVariants) {
      showToast('Sản phẩm hiện chưa có phiên bản kinh doanh', 'warning')
      return
    }
    if (isInvalidCombination || !selectedVariant) {
      showToast('Tổ hợp thuộc tính bạn chọn hiện không khả dụng. Vui lòng chọn phiên bản hợp lệ.', 'warning')
      return
    }
    if (quantityInCart >= 4) {
      showToast('Bạn đã có tối đa 4 chiếc sản phẩm này trong giỏ hàng.', 'warning')
      return
    }
    if (quantity > quantityLimit) {
      showToast('Bạn chỉ có thể mua tối đa 4 chiếc cho mỗi sản phẩm trong một đơn hàng.', 'warning')
      return
    }
    if (availableStock <= 0 || !isVariantActive(selectedVariant)) {
      showToast('Phiên bản này tạm thời hết hàng', 'error')
      return
    }

    setAddingToCart(true)
    try {
      const variantSnapshot = {
        ...selectedVariant,
        product_id: product.id,
        available_quantity: availableStock,
        effective_price: currentPrice,
        product: {
          id: product.id,
          name: product.name,
          slug: product.slug,
          thumbnail: product.thumbnail || productImages?.[0]?.image_url || activeImage || null,
          status: product.status,
        },
      }
      await addToCart(selectedVariant.id, quantity, variantSnapshot)
      showToast('Đã thêm sản phẩm vào giỏ hàng thành công!', 'success')
    } catch (err) {
      showToast(err.message || 'Không thể thêm vào giỏ hàng', 'error')
    } finally {
      setAddingToCart(false)
    }
  }

  const handleBuyNow = () => {
    if (isDiscontinued || hasNoVariants) {
      showToast('Sản phẩm hiện chưa sẵn sàng để đặt mua', 'error')
      return
    }
    if (isInvalidCombination || !selectedVariant) {
      showToast('Vui lòng chọn tổ hợp phiên bản khả dụng để mua ngay', 'warning')
      return
    }
    if (availableStock <= 0 || !isVariantActive(selectedVariant)) {
      showToast('Vui lòng chọn phiên bản còn hàng để mua ngay', 'error')
      return
    }
    if (quantity > quantityLimit) {
      showToast('Bạn chỉ có thể mua tối đa 4 chiếc cho mỗi sản phẩm trong một đơn hàng.', 'warning')
      return
    }
    navigate(`/checkout?buy_now=${selectedVariant.id}&quantity=${quantity}`)
  }

  // ── Gallery Slot ──
  const gallerySlot = (
    <ProductDetailGallery
      images={productImages}
      fallbackThumbnail={product.thumbnail || activeImage}
      preferredImage={preferredVariantImage}
      productName={product.name}
      isDiscontinued={isDiscontinued}
      isOutOfStock={allVariantsOutOfStock}
    />
  )

  // ── Price Display Slot ──
  const priceDisplay = (
    <div className="p-4 rounded-2xl bg-surface-container border border-outline-variant/15 flex flex-wrap items-baseline gap-3">
      {isInvalidCombination || currentPrice == null ? (
        <span className="text-lg sm:text-xl font-bold text-on-surface-variant">
          Chọn tổ hợp khả dụng để xem giá
        </span>
      ) : (
        <>
          <span className="text-3xl font-extrabold text-primary font-mono">
            {formatCurrencyVND(currentPrice)}
          </span>
          {originalPrice && originalPrice > currentPrice && (
            <span className="text-sm text-outline line-through font-mono">
              {formatCurrencyVND(originalPrice)}
            </span>
          )}
          {isFlashSale && (
            <Badge variant="error" size="sm">
              Flash Sale
            </Badge>
          )}
          {discountPercent > 0 && (
            <Badge variant="error" size="sm">
              Tiết kiệm {discountPercent}%
            </Badge>
          )}
        </>
      )}
    </div>
  )

  // ── Stock Status Slot ──
  const stockStatusSlot = (
    <div className="flex flex-wrap items-center gap-2 text-xs">
      {isDiscontinued ? (
        <Badge variant="neutral" size="sm">Ngừng kinh doanh</Badge>
      ) : hasNoVariants ? (
        <Badge variant="warning" size="sm">Đang cập nhật phiên bản</Badge>
      ) : isInvalidCombination ? (
        <Badge variant="error" size="sm">Tổ hợp không khả dụng</Badge>
      ) : isSelectedVariantOutOfStock ? (
        <Badge variant="error" size="sm">Phiên bản tạm hết hàng</Badge>
      ) : availableStock <= 3 ? (
        <Badge variant="warning" size="sm">Chỉ còn {availableStock} máy cuối cùng</Badge>
      ) : (
        <Badge variant="success" size="sm">Còn {availableStock} sản phẩm sẵn sàng giao</Badge>
      )}
      <span className="text-outline">•</span>
      <span className="text-on-surface-variant font-mono">
        SKU: {isInvalidCombination ? '—' : (selectedVariant?.sku || product.sku || '—')}
      </span>
    </div>
  )

  // ── Variant Selectors Slot ──
  const variantSelectorsSlot = variants.length > 0 && hasAttributeGroups ? (
    <VariantAttributeSelector
      variants={variants}
      attributeGroups={attributeGroups}
      variantAttrLookup={variantAttrLookup}
      selectedOptions={selectedOptions}
      matchedVariant={selectedVariant}
      onSelectAttribute={handleSelectAttribute}
      onApplyCombination={handleApplyCombination}
    />
  ) : variants.length > 0 ? (
    <div className="flex items-center gap-2 text-xs text-on-surface-variant">
      <span className="font-bold uppercase tracking-wider">Phiên bản:</span>
      <Badge variant="neutral" size="sm">
        {formatVariantLabel(selectedVariant, 'Tiêu chuẩn')}
      </Badge>
    </div>
  ) : null

  // ── Promotion Box Slot (MobieX Exclusive Commitments) ──
  const promotionBoxSlot = (
    <div className="p-4 rounded-2xl bg-surface-container border border-outline-variant/20 space-y-2.5 text-xs">
      <span className="text-xs font-bold text-primary uppercase tracking-wider flex items-center gap-1.5">
        <Icon name="verified_user" size="xs" />
        <span>Ưu đãi & Đặc quyền MobieX</span>
      </span>
      <ul className="space-y-1.5 text-on-surface-variant">
        <li className="flex items-center gap-2">
          <Icon name="check_circle" size="xs" className="text-secondary shrink-0" />
          <span>Bảo hành chính hãng 12 tháng tại trung tâm ủy quyền</span>
        </li>
        <li className="flex items-center gap-2">
          <Icon name="local_shipping" size="xs" className="text-secondary shrink-0" />
          <span>Giao siêu tốc 2H & Miễn phí vận chuyển toàn quốc</span>
        </li>
        <li className="flex items-center gap-2">
          <Icon name="change_circle" size="xs" className="text-secondary shrink-0" />
          <span>Lỗi 1 đổi 1 trong 30 ngày đầu nếu phát sinh lỗi phần cứng</span>
        </li>
      </ul>
    </div>
  )

  // ── Actions Slot ──
  const actionsSlot = (
    <div className="space-y-4 pt-2">
      <div className="flex items-center gap-4">
        <label className="text-xs font-bold text-on-surface">Số lượng:</label>
        <div className="flex items-center border border-outline-variant/40 rounded-xl overflow-hidden bg-surface-container-low">
          <button
            type="button"
            onClick={() => setQuantity((q) => Math.max(1, q - 1))}
            disabled={quantity <= 1 || isSelectedVariantOutOfStock}
            className="px-3 py-2 text-on-surface hover:bg-surface-container-high active:scale-90 cursor-pointer transition-all disabled:opacity-30 disabled:cursor-not-allowed"
            aria-label="Giảm số lượng"
          >
            <Icon name="remove" size="xs" />
          </button>
          <span className="px-4 py-2 text-xs font-bold text-on-surface min-w-[2.5rem] text-center font-mono select-none">
            {quantity}
          </span>
          <button
            type="button"
            onClick={() => setQuantity((q) => Math.min(quantityLimit || 1, q + 1))}
            disabled={quantity >= quantityLimit || isSelectedVariantOutOfStock}
            className="px-3 py-2 text-on-surface hover:bg-surface-container-high active:scale-90 cursor-pointer transition-all disabled:opacity-30 disabled:cursor-not-allowed"
            aria-label="Tăng số lượng"
          >
            <Icon name="add" size="xs" />
          </button>
        </div>
        {quantityInCart + quantity >= 4 && (
          <p className="text-[11px] text-amber-500 font-medium">
            {quantityInCart >= 4 ? 'Đã đạt giới hạn mua tối đa 4 chiếc.' : 'Bạn sẽ đạt giới hạn tối đa 4 chiếc.'}
          </p>
        )}
      </div>

      <div className="flex flex-wrap gap-3">
        <Button
          variant="primary"
          size="lg"
          className="flex-1"
          disabled={isDiscontinued || hasNoVariants || isInvalidCombination || isSelectedVariantOutOfStock || addingToCart || quantity > quantityLimit}
          loading={addingToCart}
          onClick={handleAddToCart}
          leftIcon="shopping_cart"
        >
          {isDiscontinued
            ? 'Ngừng kinh doanh'
            : hasNoVariants
              ? 'Chưa có phiên bản'
              : isInvalidCombination
                ? 'Phiên bản không khả dụng'
                : isSelectedVariantOutOfStock
                  ? 'Phiên bản tạm hết hàng'
                  : 'Thêm vào giỏ hàng'}
        </Button>

        <Button
          type="button"
          variant="secondary"
          size="lg"
          className="flex-1"
          disabled={isInvalidCombination || isSelectedVariantOutOfStock || hasNoVariants || isDiscontinued || quantity > quantityLimit}
          onClick={handleBuyNow}
          leftIcon="bolt"
        >
          Mua ngay
        </Button>

        <Button
          variant={isInCompare(product.id) ? 'outline' : 'ghost'}
          size="lg"
          type="button"
          className={isInCompare(product.id) ? 'border-primary text-primary bg-primary/10' : ''}
          title={isInCompare(product.id) ? 'Đang so sánh' : 'So sánh'}
          onClick={() => toggleCompare(product)}
        >
          <Icon name="compare_arrows" size="sm" />
        </Button>

        <Button
          variant={isInWishlist(product.id) ? 'outline' : 'ghost'}
          size="lg"
          type="button"
          className={isInWishlist(product.id) ? 'border-error text-error bg-error/10' : ''}
          title={isInWishlist(product.id) ? 'Đã yêu thích' : 'Yêu thích'}
          onClick={() => toggleWishlist(product)}
        >
          <Icon name={isInWishlist(product.id) ? 'favorite' : 'favorite_border'} size="sm" />
        </Button>
      </div>
    </div>
  )

  // ── Tabs Section (Specs, Description, Reviews) ──
  const tabsSection = (
    <div className="space-y-6 pt-6 border-t border-outline-variant/15">
      <div className="flex gap-2 border-b border-outline-variant/15 pb-2">
        <button
          type="button"
          onClick={() => setActiveTab('specs')}
          className={[
            'px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer',
            activeTab === 'specs'
              ? 'bg-primary-container text-on-primary-container shadow-xs'
              : 'text-on-surface-variant hover:text-on-surface hover:bg-surface-container',
          ].join(' ')}
        >
          Thông số kỹ thuật
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('desc')}
          className={[
            'px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer',
            activeTab === 'desc'
              ? 'bg-primary-container text-on-primary-container shadow-xs'
              : 'text-on-surface-variant hover:text-on-surface hover:bg-surface-container',
          ].join(' ')}
        >
          Mô tả sản phẩm
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('reviews')}
          className={[
            'px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer',
            activeTab === 'reviews'
              ? 'bg-primary-container text-on-primary-container shadow-xs'
              : 'text-on-surface-variant hover:text-on-surface hover:bg-surface-container',
          ].join(' ')}
        >
          Đánh giá ({reviews.length})
        </button>
      </div>

      {/* Tab 1: Specs */}
      {activeTab === 'specs' && (
        <div>
          {product.specifications && product.specifications.length > 0 ? (
            <Card className="overflow-hidden">
              <div className="divide-y divide-outline-variant/10">
                {product.specifications.map((spec) => (
                  <div key={spec.id} className="p-3.5 flex items-center justify-between text-xs">
                    <span className="font-semibold text-on-surface-variant">
                      {spec.definition?.name || spec.name || 'Thông số'}
                    </span>
                    <span className="font-bold text-on-surface text-right">
                      {spec.numeric_value !== null && spec.numeric_value !== undefined
                        ? `${Number(spec.numeric_value)} ${spec.definition?.unit || ''}`
                        : spec.value_boolean !== null && spec.value_boolean !== undefined
                        ? (spec.value_boolean ? 'Có' : 'Không')
                        : spec.value_text || '—'}
                    </span>
                  </div>
                ))}
              </div>
            </Card>
          ) : (
            <Card className="p-8 text-center text-xs text-on-surface-variant">
              Thông số kỹ thuật đang được cập nhật chi tiết.
            </Card>
          )}
        </div>
      )}

      {/* Tab 2: Description */}
      {activeTab === 'desc' && (
        <Card className="p-6">
          {product.description ? (
            <div
              className="text-xs sm:text-sm text-on-surface-variant leading-relaxed space-y-3 whitespace-pre-line"
              dangerouslySetInnerHTML={{ __html: product.description }}
            />
          ) : (
            <p className="text-xs text-on-surface-variant">Chưa có bài viết mô tả chi tiết cho sản phẩm này.</p>
          )}
        </Card>
      )}

      {/* Tab 3: Reviews */}
      {activeTab === 'reviews' && (
        <div className="space-y-4">
          {!user && (
            <Card className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-surface-container-low">
              <div className="flex items-center gap-2 text-xs text-on-surface-variant">
                <Icon name="lock" size="xs" className="text-primary shrink-0" />
                <span>Chỉ khách hàng đã đăng nhập và hoàn tất mua sản phẩm mới có thể gửi đánh giá.</span>
              </div>
              <Link
                to="/login"
                state={{ from: { pathname: `/products/${id}` } }}
                className="text-xs font-semibold text-primary hover:underline shrink-0"
              >
                Đăng nhập →
              </Link>
            </Card>
          )}
          {reviews.length === 0 ? (
            <Card className="p-8 text-center text-xs text-on-surface-variant">
              Chưa có đánh giá nào cho sản phẩm này. Hãy là người đầu tiên trải nghiệm!
            </Card>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {reviews.map((rev) => (
                <Card key={rev.id} className="p-4 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <div className="w-8 h-8 rounded-full bg-primary-container text-on-primary-container flex items-center justify-center font-bold text-xs">
                        {rev.user?.name?.charAt(0) || 'K'}
                      </div>
                      <div>
                        <div className="flex items-center gap-1.5">
                          <p className="text-xs font-bold text-on-surface">{rev.user?.name || 'Khách hàng'}</p>
                          {(rev.is_verified_purchase || rev.order_item_id) && (
                            <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300 bg-emerald-500/15 px-1.5 py-0.5 rounded">
                              <Icon name="verified" size="xs" />
                              Đã mua hàng
                            </span>
                          )}
                        </div>
                        <p className="text-[10px] text-on-surface-variant">{formatDate(rev.created_at)}</p>
                      </div>
                    </div>
                    <div className="flex text-secondary text-xs">
                      {Array.from({ length: 5 }).map((_, i) => (
                        <Icon key={i} name={i < rev.rating ? 'star' : 'star_outline'} size="xs" />
                      ))}
                    </div>
                  </div>
                  {rev.title && <h4 className="text-xs font-bold text-on-surface">{rev.title}</h4>}
                  <p className="text-xs text-on-surface-variant leading-relaxed">{rev.content}</p>
                  {Array.isArray(rev.images) && rev.images.length > 0 && (
                    <div className="flex flex-wrap gap-2 pt-1">
                      {rev.images.map((img) => (
                        <img
                          key={img.id || img.image_path}
                          src={img.image_path?.startsWith('http') ? img.image_path : `/storage/${img.image_path}`}
                          alt={img.alt_text || 'Ảnh đánh giá'}
                          className="w-14 h-14 object-cover rounded-lg border border-outline-variant/30"
                        />
                      ))}
                    </div>
                  )}
                  {rev.admin_reply && (
                    <div className="rounded-lg bg-surface-container-low border border-outline-variant/20 p-2.5 text-[11px] space-y-0.5">
                      <p className="font-bold text-primary">Phản hồi từ MobieX:</p>
                      <p className="text-on-surface-variant">{rev.admin_reply}</p>
                    </div>
                  )}
                </Card>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  )

  // ── Related Products Section ──
  const relatedProductsSection = relatedProducts.length > 0 ? (
    <div className="space-y-4 pt-8 border-t border-outline-variant/15">
      <div className="flex items-center gap-2.5">
        <Icon name="devices" size="sm" className="text-primary" />
        <h3 className="text-base font-bold text-on-surface">Sản phẩm cùng phân khúc</h3>
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        {relatedProducts.map((p) => {
          const thumb =
            p.images?.find((img) => img.is_primary)?.image_url ||
            p.images?.[0]?.image_url ||
            p.thumbnail
          const price = p.min_price && Number(p.min_price) > 0 ? Number(p.min_price) : Number(p.base_price) || 0

          return (
            <Link
              key={p.id}
              to={`/products/${p.id}`}
              className="bg-surface-container rounded-2xl p-3 border border-outline-variant/20 hover:border-primary/40 transition-all flex flex-col justify-between"
            >
              <div className="h-32 bg-surface-container-high rounded-xl overflow-hidden flex items-center justify-center p-2 mb-2">
                {thumb ? (
                  <img src={thumb} alt={p.name} className="w-full h-full object-contain" />
                ) : (
                  <Icon name="smartphone" size="md" className="text-on-surface-variant" />
                )}
              </div>
              <div>
                <p className="text-[10px] text-primary font-bold">{p.brand?.name}</p>
                <h4 className="text-xs font-bold text-on-surface line-clamp-1 mt-0.5">{p.name}</h4>
                <p className="text-xs font-extrabold text-primary font-mono mt-1">{formatCurrencyVND(price)}</p>
              </div>
            </Link>
          )
        })}
      </div>
    </div>
  ) : null

  // ── Mobile Sticky CTA ──
  const mobileStickyCta = (
    <div className="md:hidden fixed bottom-0 left-0 right-0 z-30 bg-surface-container/95 backdrop-blur-md border-t border-outline-variant/30 px-4 py-2.5 flex items-center justify-between gap-3 shadow-lg">
      <div className="min-w-0">
        <span className="text-[10px] text-on-surface-variant truncate block">
          {isInvalidCombination
            ? 'Tổ hợp chưa khả dụng'
            : formatVariantLabel(selectedVariant, 'Giá niêm yết')}
        </span>
        <span className="text-base font-extrabold text-primary font-mono">
          {isInvalidCombination || currentPrice == null ? '—' : formatCurrencyVND(currentPrice)}
        </span>
      </div>

      <div className="flex items-center gap-2">
        <Button
          variant="primary"
          size="sm"
          loading={addingToCart}
          disabled={isDiscontinued || hasNoVariants || isInvalidCombination || isSelectedVariantOutOfStock || addingToCart}
          onClick={handleAddToCart}
          leftIcon="shopping_cart"
        >
          {isInvalidCombination ? 'Không khả dụng' : isSelectedVariantOutOfStock ? 'Hết hàng' : 'Thêm giỏ'}
        </Button>
        <Button
          variant="secondary"
          size="sm"
          disabled={isInvalidCombination || isSelectedVariantOutOfStock || hasNoVariants || isDiscontinued}
          onClick={handleBuyNow}
        >
          Mua ngay
        </Button>
      </div>
    </div>
  )

  return (
    <>
      <ClientProductDetailBlueprint
        breadcrumbItems={[
          { label: 'Trang chủ', to: '/' },
          { label: 'Sản phẩm', to: '/products' },
          { label: product.name },
        ]}
        gallerySlot={gallerySlot}
        title={product.name}
        brandName={product.brand?.name}
        ratingScore={
          (product.reviews_count ?? reviews.length) > 0
            ? (product.rating_average ??
                (reviews.length > 0
                  ? Number((reviews.reduce((s, r) => s + Number(r.rating || 0), 0) / reviews.length).toFixed(1))
                  : null))
            : null
        }
        reviewCount={product.reviews_count ?? reviews.length}
        priceDisplay={priceDisplay}
        stockStatusSlot={stockStatusSlot}
        variantSelectorsSlot={variantSelectorsSlot}
        promotionBoxSlot={promotionBoxSlot}
        actionsSlot={actionsSlot}
        tabsSection={tabsSection}
        relatedProductsSection={relatedProductsSection}
      />
      {mobileStickyCta}
    </>
  )
}
