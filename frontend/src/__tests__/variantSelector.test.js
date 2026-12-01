import { describe, it, expect } from 'vitest'
import {
  buildVariantAttributeModel,
  findMatchingVariant,
  getOptionAvailability,
  getSelectionFromVariant,
  getSuggestedCompatibleVariants,
  getVariantPricing,
  resolveVariantImage,
} from '../utils/variantSelector'
import { getColorSwatchHex, normalizeVariantSlug } from '../utils/formatVariantLabel'

describe('variantSelector utility', () => {
  it('parses attribute_values into independent sorted groups and matches exact variants', () => {
    const variants = [
      {
        id: 101,
        sku: 'S25U-BLK-12-256',
        price: 29990000,
        is_active: true,
        inventory: { available_quantity: 5 },
        attribute_values: [
          { id: 1, value: 'Đen', color_code: '#111111', sort_order: 1, attribute: { id: 10, name: 'Màu sắc', code: 'color', type: 'color', sort_order: 1 } },
          { id: 2, value: '12GB', sort_order: 1, attribute: { id: 11, name: 'RAM', code: 'ram', type: 'text', sort_order: 2 } },
          { id: 3, value: '256GB', sort_order: 1, attribute: { id: 12, name: 'Dung lượng lưu trữ', code: 'storage', type: 'text', sort_order: 3 } },
        ],
      },
      {
        id: 102,
        sku: 'S25U-WHT-16-1TB',
        price: 36990000,
        is_active: true,
        inventory: { available_quantity: 2 },
        attribute_values: [
          { id: 4, value: 'Trắng', color_code: '#fafafa', sort_order: 2, attribute: { id: 10, name: 'Màu sắc', code: 'color', type: 'color', sort_order: 1 } },
          { id: 5, value: '16GB', sort_order: 2, attribute: { id: 11, name: 'RAM', code: 'ram', type: 'text', sort_order: 2 } },
          { id: 6, value: '1TB', sort_order: 2, attribute: { id: 12, name: 'Dung lượng lưu trữ', code: 'storage', type: 'text', sort_order: 3 } },
        ],
      },
    ]

    const model = buildVariantAttributeModel(variants)
    expect(model.hasAttributeGroups).toBe(true)
    expect(model.attributeGroups.map((g) => g.key)).toEqual(['color', 'ram', 'storage'])
    expect(model.attributeGroups[0].values.map((v) => v.label)).toEqual(['Đen', 'Trắng'])
    expect(model.attributeGroups[2].values.map((v) => v.label)).toEqual(['256GB', '1TB'])

    const matched = findMatchingVariant(
      variants,
      model.variantAttrLookup,
      model.attributeGroups,
      { color: 'trang', ram: '16gb', storage: '1tb' },
    )
    expect(matched?.id).toBe(102)

    // Non-existent cross combination must return null (never guess or fabricate)
    const missing = findMatchingVariant(
      variants,
      model.variantAttrLookup,
      model.attributeGroups,
      { color: 'den', ram: '16gb', storage: '256gb' },
    )
    expect(missing).toBeNull()
  })

  it('parses option_signature and accurately computes asymmetric & out-of-stock availability', () => {
    const variants = [
      { id: 1, option_signature: 'color:den|storage:128gb', price: 21000000, is_active: true, inventory: { available_quantity: 4 } },
      { id: 2, option_signature: 'color:den|storage:256gb', price: 24000000, is_active: true, inventory: { available_quantity: 0 } },
      { id: 3, option_signature: 'color:trang|storage:128gb', price: 21000000, is_active: true, inventory: { available_quantity: 6 } },
      { id: 4, option_signature: 'color:ultramarine|storage:256gb', price: 24500000, is_active: false, inventory: { available_quantity: 3 } },
    ]

    const model = buildVariantAttributeModel(variants)
    expect(model.attributeGroups.map((g) => g.key)).toEqual(['color', 'storage'])
    expect(model.attributeGroups[1].values.map((v) => v.label)).toEqual(['128GB', '256GB'])

    // With Trắng selected, 128GB is available & in stock, 256GB does not exist for Trắng
    const selWhite = getSelectionFromVariant(variants[2], model.variantAttrLookup)
    const avail128 = getOptionAvailability(variants, model.variantAttrLookup, model.attributeGroups, selWhite, 'storage', '128gb')
    const avail256 = getOptionAvailability(variants, model.variantAttrLookup, model.attributeGroups, selWhite, 'storage', '256gb')
    expect(avail128).toMatchObject({ existsAnywhere: true, matchesOtherSelections: true, inStockWithOthers: true })
    expect(avail256).toMatchObject({ existsAnywhere: true, matchesOtherSelections: false, inStockWithOthers: false })

    // With Đen selected, 256GB exists & is active, but out of stock
    const selBlack = getSelectionFromVariant(variants[0], model.variantAttrLookup)
    const availBlack256 = getOptionAvailability(variants, model.variantAttrLookup, model.attributeGroups, selBlack, 'storage', '256gb')
    expect(availBlack256).toMatchObject({ existsAnywhere: true, matchesOtherSelections: true, inStockWithOthers: false })

    // Inactive variant (ultramarine + 256gb) is marked unavailable even with 256GB selected
    const availUltra = getOptionAvailability(variants, model.variantAttrLookup, model.attributeGroups, { storage: '256gb' }, 'color', 'ultramarine')
    expect(availUltra.matchesOtherSelections).toBe(false)

    // Suggests Trắng • 128GB when user sits on invalid Trắng + 256GB
    const suggestions = getSuggestedCompatibleVariants(variants, model.variantAttrLookup, model.attributeGroups, { color: 'trang', storage: '256gb' })
    expect(suggestions.length).toBeGreaterThan(0)
    expect(suggestions[0].variant.id).toBe(3)
    expect(suggestions[0].label).toContain('Trắng')
  })

  it('computes flash sale pricing and hides stale prices when matchedVariant is null', () => {
    const product = { base_price: 25000000 }
    const noMatch = getVariantPricing(null, product, true)
    expect(noMatch).toEqual({
      hasMatchedVariant: false,
      currentPrice: null,
      originalPrice: null,
      discountPercent: 0,
      isFlashSale: false,
    })

    const fsVariant = {
      price: 25000000,
      compare_price: 28000000,
      flash_sale_price: 21000000,
      flash_sale_original_price: 28000000,
      final_price: 21000000,
      flash_sale_end_at: '2026-12-31T23:59:59Z',
    }
    const pricing = getVariantPricing(fsVariant, product, true)
    expect(pricing.hasMatchedVariant).toBe(true)
    expect(pricing.currentPrice).toBe(21000000)
    expect(pricing.originalPrice).toBe(28000000)
    expect(pricing.discountPercent).toBe(25)
    expect(pricing.isFlashSale).toBe(true)
  })

  it('resolves variant-specific images and color swatches', () => {
    const variants = [
      { id: 10, image_url: 'https://cdn.example.com/black.jpg', option_signature: 'color:titan-den|storage:256gb' },
      { id: 11, option_signature: 'color:ultramarine|storage:256gb' },
    ]
    const productImages = [
      { id: 1, product_variant_id: 11, image_url: 'https://cdn.example.com/ultra.jpg' },
    ]

    const model = buildVariantAttributeModel(variants, productImages)
    expect(resolveVariantImage(variants[0], productImages, model.attributeGroups, { color: 'titan-den' }, model.variantAttrLookup)).toBe('https://cdn.example.com/black.jpg')
    expect(resolveVariantImage(variants[1], productImages, model.attributeGroups, { color: 'ultramarine' }, model.variantAttrLookup)).toBe('https://cdn.example.com/ultra.jpg')

    // Even when combination doesn't match a variant, fallback to selected color thumbnail
    expect(resolveVariantImage(null, productImages, model.attributeGroups, { color: 'titan-den' }, model.variantAttrLookup)).toBe('https://cdn.example.com/black.jpg')

    expect(normalizeVariantSlug('Xanh dương')).toBe('xanh-duong')
    expect(getColorSwatchHex('titan-sa-mac')).toBe('#c2a68d')
    expect(getColorSwatchHex('Ultramarine')).toBe('#3f51b5')
  })
})
