import { describe, it, expect } from 'vitest'

// Pure logic extract mirroring ProductCard calculation rules
function computeProductCardState(product) {
  if (!product) return null

  const flashSale = product.flash_sale
  const hasValidFlashSale = Boolean(
    flashSale &&
    flashSale.id &&
    Number(flashSale.sale_price) > 0 &&
    Number(flashSale.original_price) > Number(flashSale.sale_price)
  )

  const baseMinPrice =
    product.min_price && Number(product.min_price) > 0
      ? Number(product.min_price)
      : product.variants?.length
        ? Math.min(...product.variants.map((v) => Number(v.final_price ?? v.price) || 0))
        : Number(product.base_price ?? product.price) || 0

  const price = hasValidFlashSale ? Number(flashSale.sale_price) : baseMinPrice

  const variantCompareMax = product.variants?.length
    ? Math.max(
        0,
        ...product.variants.map((v) => {
          const cmp = Number(v.compare_price) || 0
          const eff = Number(v.final_price ?? v.price) || 0
          return cmp > eff ? cmp : 0
        })
      )
    : 0

  const explicitCompare =
    product.compare_price_max && Number(product.compare_price_max) > price
      ? Number(product.compare_price_max)
      : variantCompareMax > price
        ? variantCompareMax
        : null

  const originalPrice = hasValidFlashSale
    ? Number(flashSale.original_price)
    : explicitCompare

  const discountPercent =
    originalPrice && originalPrice > price
      ? Math.round(((originalPrice - price) / originalPrice) * 100)
      : Number(product.discount_percent) > 0 && originalPrice
        ? Number(product.discount_percent)
        : 0

  const reviewsCount = Number(product.reviews_count ?? 0)
  const ratingAverage =
    reviewsCount > 0 && product.rating_average != null && Number.isFinite(Number(product.rating_average))
      ? Number(product.rating_average)
      : null

  const totalStock = product.variants?.length
    ? product.variants.reduce(
        (sum, v) => sum + (v.inventory?.available_quantity ?? v.available_quantity ?? v.stock_quantity ?? 0),
        0
      )
    : (product.stock_quantity ?? product.total_stock ?? 0)

  const isDiscontinued = product.status !== 'active'
  const isOutOfStock = !isDiscontinued && product.variants?.length > 0 && totalStock <= 0
  const isLowStock = !isDiscontinued && !isOutOfStock && totalStock > 0 && totalStock <= 3

  const thumbnail =
    product.images?.find((img) => img.is_primary)?.image_url ||
    product.images?.find((img) => img.is_primary)?.image_path ||
    product.primary_image_url ||
    product.thumbnail ||
    product.images?.[0]?.image_url ||
    null

  return {
    price,
    originalPrice,
    discountPercent,
    reviewsCount,
    ratingAverage,
    totalStock,
    isDiscontinued,
    isOutOfStock,
    isLowStock,
    thumbnail,
  }
}

describe('ProductCard State & Stock Logic', () => {
  it('correctly marks product as discontinued when status is inactive', () => {
    const product = {
      id: 1,
      name: 'iPhone 12 Pro',
      status: 'inactive',
      variants: [{ id: 10, price: 15000000, available_quantity: 10 }],
    }
    const state = computeProductCardState(product)
    expect(state.isDiscontinued).toBe(true)
    expect(state.isOutOfStock).toBe(false)
    expect(state.isLowStock).toBe(false)
  })

  it('correctly flags out of stock when total stock is 0', () => {
    const product = {
      id: 2,
      name: 'Galaxy S24 Ultra',
      status: 'active',
      variants: [
        { id: 21, price: 25000000, inventory: { available_quantity: 0 } },
        { id: 22, price: 28000000, inventory: { available_quantity: 0 } },
      ],
    }
    const state = computeProductCardState(product)
    expect(state.isDiscontinued).toBe(false)
    expect(state.isOutOfStock).toBe(true)
    expect(state.isLowStock).toBe(false)
  })

  it('correctly flags low stock when total available quantity is between 1 and 3', () => {
    const product = {
      id: 3,
      name: 'Xiaomi 14 Pro',
      status: 'active',
      variants: [
        { id: 31, price: 18000000, inventory: { available_quantity: 2 } },
      ],
    }
    const state = computeProductCardState(product)
    expect(state.isLowStock).toBe(true)
    expect(state.totalStock).toBe(2)
  })

  it('does NOT compute fake 50% discount for multi-variant products without compare_price or flash sale', () => {
    const product = {
      id: 40,
      name: 'iPhone 16 Pro Multi-Variant',
      status: 'active',
      min_price: 10000000,
      max_price: 20000000,
      variants: [
        { id: 401, price: 10000000, compare_price: null, stock_quantity: 5 },
        { id: 402, price: 20000000, compare_price: null, stock_quantity: 5 },
      ],
    }
    const state = computeProductCardState(product)
    expect(state.price).toBe(10000000)
    expect(state.originalPrice).toBe(null)
    expect(state.discountPercent).toBe(0)
    expect(state.ratingAverage).toBe(null)
    expect(state.reviewsCount).toBe(0)
  })

  it('calculates discount percentage correctly when compare_price is higher than price', () => {
    const product = {
      id: 4,
      name: 'iPad Pro M4',
      status: 'active',
      min_price: 20000000,
      max_price: 20000000,
      compare_price_max: 25000000,
      variants: [{ id: 41, price: 20000000, compare_price: 25000000, stock_quantity: 10 }],
    }
    const state = computeProductCardState(product)
    expect(state.price).toBe(20000000)
    expect(state.originalPrice).toBe(25000000)
    expect(state.discountPercent).toBe(20) // (25M - 20M) / 25M = 20%
  })

  it('resolves primary image correctly or falls back to first image', () => {
    const productWithPrimary = {
      id: 5,
      status: 'active',
      images: [
        { id: 1, image_url: 'img1.jpg', is_primary: false },
        { id: 2, image_url: 'primary.jpg', is_primary: true },
      ],
    }
    expect(computeProductCardState(productWithPrimary).thumbnail).toBe('primary.jpg')

    const productWithoutPrimary = {
      id: 6,
      status: 'active',
      images: [
        { id: 1, image_url: 'img1.jpg', is_primary: false },
      ],
    }
    expect(computeProductCardState(productWithoutPrimary).thumbnail).toBe('img1.jpg')
  })
})
