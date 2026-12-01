import {
  formatVariantToken,
  getColorSwatchHex,
  normalizeVariantSlug,
} from './formatVariantLabel'

const ATTRIBUTE_GROUP_META = {
  color: { key: 'color', label: 'Màu sắc', type: 'color', sortOrder: 1 },
  'mau-sac': { key: 'color', label: 'Màu sắc', type: 'color', sortOrder: 1 },
  mau: { key: 'color', label: 'Màu sắc', type: 'color', sortOrder: 1 },
  ram: { key: 'ram', label: 'RAM', type: 'text', sortOrder: 2 },
  storage: { key: 'storage', label: 'Dung lượng lưu trữ', type: 'text', sortOrder: 3 },
  'dung-luong': { key: 'storage', label: 'Dung lượng lưu trữ', type: 'text', sortOrder: 3 },
  'dung-luong-luu-tru': { key: 'storage', label: 'Dung lượng lưu trữ', type: 'text', sortOrder: 3 },
  rom: { key: 'storage', label: 'Dung lượng lưu trữ', type: 'text', sortOrder: 3 },
  size: { key: 'size', label: 'Kích thước', type: 'text', sortOrder: 4 },
  'kich-thuoc': { key: 'size', label: 'Kích thước', type: 'text', sortOrder: 4 },
  length: { key: 'length', label: 'Chiều dài', type: 'text', sortOrder: 5 },
  'chieu-dai': { key: 'length', label: 'Chiều dài', type: 'text', sortOrder: 5 },
  model: { key: 'model', label: 'Phiên bản', type: 'text', sortOrder: 6 },
  'phien-ban': { key: 'model', label: 'Phiên bản', type: 'text', sortOrder: 6 },
  version: { key: 'model', label: 'Phiên bản', type: 'text', sortOrder: 6 },
}

export function getVariantStock(variant) {
  return Number(variant?.inventory?.available_quantity ?? variant?.available_quantity ?? 0)
}

export function isVariantActive(variant) {
  return variant?.is_active !== false
}

export function isVariantPurchasable(variant) {
  return Boolean(variant && isVariantActive(variant) && getVariantStock(variant) > 0)
}

/**
 * Resolves effective current price, strikethrough compare price, and Flash Sale status
 * for a matched variant (or product fallback when no attribute groups exist).
 */
export function getVariantPricing(variant, product, hasAttributeGroups = false) {
  if (!variant) {
    if (hasAttributeGroups) {
      return {
        hasMatchedVariant: false,
        currentPrice: null,
        originalPrice: null,
        discountPercent: 0,
        isFlashSale: false,
      }
    }
    const base = Number(product?.base_price ?? 0)
    return {
      hasMatchedVariant: false,
      currentPrice: base,
      originalPrice: null,
      discountPercent: 0,
      isFlashSale: false,
    }
  }

  const basePrice = Number(variant.price ?? product?.base_price ?? 0)
  const flashSalePrice = variant.flash_sale_price != null ? Number(variant.flash_sale_price) : null
  const finalPrice = variant.final_price != null ? Number(variant.final_price) : null
  const isFlashSale = Boolean(
    flashSalePrice != null &&
      Number.isFinite(flashSalePrice) &&
      flashSalePrice > 0 &&
      flashSalePrice < basePrice,
  )

  const currentPrice = Number.isFinite(finalPrice) && finalPrice > 0
    ? finalPrice
    : isFlashSale
      ? flashSalePrice
      : basePrice

  let originalPrice = null
  if (isFlashSale) {
    const fsOriginal = Number(variant.flash_sale_original_price ?? basePrice)
    const compare = Number(variant.compare_price ?? 0)
    const bestOriginal = Math.max(fsOriginal, compare)
    if (bestOriginal > currentPrice) originalPrice = bestOriginal
  } else if (variant.compare_price != null) {
    const compare = Number(variant.compare_price)
    if (Number.isFinite(compare) && compare > currentPrice) {
      originalPrice = compare
    }
  }

  const discountPercent =
    originalPrice && originalPrice > currentPrice
      ? Math.round(((originalPrice - currentPrice) / originalPrice) * 100)
      : 0

  return {
    hasMatchedVariant: true,
    currentPrice,
    originalPrice,
    discountPercent,
    isFlashSale,
    flashSaleEndAt: variant.flash_sale_end_at || null,
  }
}

function normalizeGroupMeta(rawKey, attributeObj = null) {
  const cleanedKey = String(rawKey || '').trim()
  const slug = normalizeVariantSlug(attributeObj?.code || cleanedKey || attributeObj?.name)
  const preset = ATTRIBUTE_GROUP_META[slug]
  if (preset) {
    return {
      ...preset,
      type: attributeObj?.type === 'color' ? 'color' : preset.type,
      sortOrder: Number.isFinite(attributeObj?.sort_order)
        ? Number(attributeObj.sort_order)
        : preset.sortOrder,
    }
  }

  const fallbackLabel = attributeObj?.name?.trim() || formatVariantToken(cleanedKey) || 'Phân loại'
  return {
    key: slug || 'option',
    label: fallbackLabel,
    type: attributeObj?.type === 'color' ? 'color' : 'text',
    sortOrder: Number.isFinite(attributeObj?.sort_order) ? Number(attributeObj.sort_order) : 50,
  }
}

function normalizeValueKey(rawVal) {
  return normalizeVariantSlug(rawVal).replace(/(\d)-(gb|tb|mb|mm|cm|m|w|mah|hz)\b/g, '$1$2')
}

function formatValueLabel(rawVal, groupType) {
  const trimmed = String(rawVal || '').trim()
  if (!trimmed) return ''
  // Preserve human-readable Vietnamese/mixed labels with spaces/diacritics unless it's a pure lowercase/hyphen slug
  const isPureSlug = /^[a-z0-9]+([_-][a-z0-9]+)*$/i.test(trimmed)
  if (isPureSlug || groupType === 'color') {
    const formatted = formatVariantToken(trimmed)
    // Keep lowercase millimeter unit like "40mm" readable if unit is mm/cm/m
    if (/^\d+(mm|cm|m)$/i.test(trimmed)) {
      return trimmed.toLowerCase()
    }
    return formatted
  }
  return trimmed
}

function parseCapacitySortScore(label) {
  const match = String(label || '').trim().match(/^(\d+(?:\.\d+)?)\s*(mb|gb|tb|mm|cm|m|w|mah|hz)$/i)
  if (!match) return null
  const num = parseFloat(match[1])
  const unit = match[2].toLowerCase()
  const multipliers = { mb: 1, gb: 1024, tb: 1024 * 1024, mm: 1, cm: 10, m: 1000, w: 1, mah: 1, hz: 1 }
  return num * (multipliers[unit] || 1)
}

function findVariantDirectImage(variant, productImages = [], attrValueId = null) {
  if (variant?.image_url) return variant.image_url
  const firstVariantImg = variant?.images?.[0]
  if (firstVariantImg) {
    return firstVariantImg.image_url || firstVariantImg.image_path || null
  }
  if (Array.isArray(productImages) && productImages.length > 0) {
    if (variant?.id != null) {
      const byVariant = productImages.find(
        (img) => Number(img.product_variant_id) === Number(variant.id),
      )
      if (byVariant) return byVariant.image_url || byVariant.image_path || null
    }
    if (attrValueId != null) {
      const byAttr = productImages.find(
        (img) => Number(img.attribute_value_id) === Number(attrValueId),
      )
      if (byAttr) return byAttr.image_url || byAttr.image_path || null
    }
  }
  return null
}

/**
 * Parses real backend variants (`attribute_values` or `option_signature`) into
 * normalized attribute groups + per-variant attribute lookup map.
 */
export function buildVariantAttributeModel(variants = [], productImages = []) {
  const groupsMap = new Map()
  const variantAttrLookup = new Map()

  variants.forEach((variant) => {
    const attrRecord = {}
    const attrValueIds = []

    const attrValues = Array.isArray(variant.attribute_values) ? variant.attribute_values : []
    if (attrValues.length > 0) {
      attrValues.forEach((av) => {
        const meta = normalizeGroupMeta(av.attribute?.code || av.attribute?.name, av.attribute)
        const rawVal = String(av.value || '').trim()
        const valueKey = normalizeValueKey(rawVal)
        if (!valueKey) return

        const label = formatValueLabel(rawVal, meta.type)
        const colorCode = av.color_code || (meta.type === 'color' ? getColorSwatchHex(rawVal) || getColorSwatchHex(label) : null)
        const thumbnail = meta.type === 'color' ? findVariantDirectImage(variant, productImages, av.id) : null

        attrRecord[meta.key] = valueKey
        if (av.id != null) attrValueIds.push(Number(av.id))

        upsertGroupValue(groupsMap, meta, {
          key: valueKey,
          label,
          raw: rawVal,
          colorCode,
          thumbnail,
          sortOrder: Number.isFinite(av.sort_order) ? Number(av.sort_order) : 999,
          attrValueId: av.id != null ? Number(av.id) : null,
        })
      })
    } else if (typeof variant.option_signature === 'string' && variant.option_signature.trim()) {
      variant.option_signature
        .split('|')
        .map((part) => part.trim())
        .filter(Boolean)
        .forEach((part, idx) => {
          const colonIdx = part.indexOf(':')
          if (colonIdx === -1) return
          const rawKey = part.slice(0, colonIdx).trim()
          const rawVal = part.slice(colonIdx + 1).trim()
          if (!rawKey || !rawVal) return

          const meta = normalizeGroupMeta(rawKey)
          const valueKey = normalizeValueKey(rawVal)
          if (!valueKey) return

          const label = formatValueLabel(rawVal, meta.type)
          const colorCode = meta.type === 'color' ? getColorSwatchHex(rawVal) || getColorSwatchHex(label) : null
          const thumbnail = meta.type === 'color' ? findVariantDirectImage(variant, productImages, null) : null

          attrRecord[meta.key] = valueKey
          upsertGroupValue(groupsMap, meta, {
            key: valueKey,
            label,
            raw: rawVal,
            colorCode,
            thumbnail,
            sortOrder: idx,
            attrValueId: null,
          })
        })
    } else if (variants.length > 1) {
      // Defensive fallback only when multiple variants lack both attribute_values & option_signature
      const meta = ATTRIBUTE_GROUP_META.model
      const rawVal = variant.name || variant.sku || `Phiên bản ${variant.id}`
      const valueKey = normalizeValueKey(rawVal) || String(variant.id)
      attrRecord[meta.key] = valueKey
      upsertGroupValue(groupsMap, meta, {
        key: valueKey,
        label: rawVal,
        raw: rawVal,
        colorCode: null,
        thumbnail: null,
        sortOrder: 0,
        attrValueId: null,
      })
    }

    variantAttrLookup.set(variant.id, {
      attributes: attrRecord,
      attrValueIds,
    })
  })

  const attributeGroups = Array.from(groupsMap.values())
    .sort((a, b) => a.sortOrder - b.sortOrder || a.label.localeCompare(b.label, 'vi'))
    .map((group) => ({
      ...group,
      values: Array.from(group.valuesMap.values()).sort((a, b) => {
        const scoreA = parseCapacitySortScore(a.label)
        const scoreB = parseCapacitySortScore(b.label)
        if (scoreA != null && scoreB != null && scoreA !== scoreB) {
          return scoreA - scoreB
        }
        if (a.sortOrder !== b.sortOrder) return a.sortOrder - b.sortOrder
        return a.label.localeCompare(b.label, 'vi')
      }),
    }))

  return {
    attributeGroups,
    variantAttrLookup,
    hasAttributeGroups: attributeGroups.length > 0,
  }
}

function upsertGroupValue(groupsMap, meta, valueEntry) {
  if (!groupsMap.has(meta.key)) {
    groupsMap.set(meta.key, {
      key: meta.key,
      label: meta.label,
      type: meta.type,
      sortOrder: meta.sortOrder,
      valuesMap: new Map(),
    })
  }
  const group = groupsMap.get(meta.key)
  const existing = group.valuesMap.get(valueEntry.key)
  if (!existing) {
    group.valuesMap.set(valueEntry.key, {
      ...valueEntry,
      attrValueIds: valueEntry.attrValueId != null ? [valueEntry.attrValueId] : [],
    })
  } else {
    if (!existing.colorCode && valueEntry.colorCode) existing.colorCode = valueEntry.colorCode
    if (!existing.thumbnail && valueEntry.thumbnail) existing.thumbnail = valueEntry.thumbnail
    if (valueEntry.attrValueId != null && !existing.attrValueIds.includes(valueEntry.attrValueId)) {
      existing.attrValueIds.push(valueEntry.attrValueId)
    }
  }
}

/**
 * Extracts initial selectedOptions from a target variant (e.g. default in-stock variant).
 */
export function getSelectionFromVariant(variant, variantAttrLookup) {
  if (!variant || !variantAttrLookup) return {}
  const entry = variantAttrLookup.get(variant.id)
  return entry ? { ...entry.attributes } : {}
}

/**
 * Finds the exact variant matching all selected attribute groups, or null if none exists.
 */
export function findMatchingVariant(variants = [], variantAttrLookup, attributeGroups = [], selectedOptions = {}) {
  if (!variants.length) return null
  if (!attributeGroups.length) return variants[0] || null

  // Every attribute group present on this product must be resolved identically on the candidate variant
  return (
    variants.find((variant) => {
      const attrs = variantAttrLookup?.get(variant.id)?.attributes || {}
      return attributeGroups.every((group) => {
        const selectedVal = selectedOptions[group.key] || null
        const variantVal = attrs[group.key] || null
        return selectedVal === variantVal
      })
    }) || null
  )
}

/**
 * Evaluates availability of one option value `(targetGroupKey, targetValueKey)`
 * relative to the currently selected values in all OTHER groups.
 */
export function getOptionAvailability(
  variants = [],
  variantAttrLookup,
  attributeGroups = [],
  selectedOptions = {},
  targetGroupKey,
  targetValueKey,
) {
  const variantsWithValue = variants.filter((variant) => {
    const attrs = variantAttrLookup?.get(variant.id)?.attributes || {}
    return attrs[targetGroupKey] === targetValueKey
  })

  const matchingWithOthers = variantsWithValue.filter((variant) => {
    const attrs = variantAttrLookup?.get(variant.id)?.attributes || {}
    return attributeGroups.every((group) => {
      if (group.key === targetGroupKey) return true
      const otherSelected = selectedOptions[group.key]
      if (!otherSelected) return true
      return attrs[group.key] === otherSelected
    })
  })

  const activeMatching = matchingWithOthers.filter(isVariantActive)
  const purchasableMatching = activeMatching.filter((v) => getVariantStock(v) > 0)

  return {
    existsAnywhere: variantsWithValue.length > 0,
    matchesOtherSelections: activeMatching.length > 0,
    inStockWithOthers: purchasableMatching.length > 0,
    inStockAnywhere: variantsWithValue.some(isVariantPurchasable),
  }
}

/**
 * Finds valid, existing variants to suggest when the user picks an incompatible combination.
 * Prioritizes variants matching the most recent/currently selected primary attribute (e.g. color).
 */
export function getSuggestedCompatibleVariants(
  variants = [],
  variantAttrLookup,
  attributeGroups = [],
  selectedOptions = {},
  limit = 3,
) {
  const scored = variants
    .filter(isVariantActive)
    .map((variant) => {
      const attrs = variantAttrLookup?.get(variant.id)?.attributes || {}
      let matchScore = 0
      attributeGroups.forEach((group, idx) => {
        if (selectedOptions[group.key] && attrs[group.key] === selectedOptions[group.key]) {
          // Give slight weight boost to primary attributes (like color at index 0)
          matchScore += attributeGroups.length - idx
        }
      })
      const inStock = getVariantStock(variant) > 0 ? 1 : 0
      const label = attributeGroups
        .map((group) => {
          const valKey = attrs[group.key]
          const found = group.values.find((v) => v.key === valKey)
          return found?.label || valKey
        })
        .filter(Boolean)
        .join(' • ')

      return {
        variant,
        attrs,
        label: label || formatVariantToken(variant.name || variant.sku),
        matchScore,
        inStock,
      }
    })
    .sort((a, b) => b.matchScore - a.matchScore || b.inStock - a.inStock)

  return scored.slice(0, limit)
}

/**
 * Resolves the best gallery image URL for the matched variant or selected color attribute.
 */
export function resolveVariantImage(
  matchedVariant,
  productImages = [],
  attributeGroups = [],
  selectedOptions = {},
  variantAttrLookup = null,
) {
  if (matchedVariant) {
    const attrValueIds = variantAttrLookup?.get(matchedVariant.id)?.attrValueIds || []
    const direct = findVariantDirectImage(matchedVariant, productImages, attrValueIds[0] ?? null)
    if (direct) return direct

    if (Array.isArray(productImages) && attrValueIds.length > 0) {
      const byAttrSet = productImages.find((img) =>
        attrValueIds.includes(Number(img.attribute_value_id)),
      )
      if (byAttrSet) return byAttrSet.image_url || byAttrSet.image_path || null
    }
  }

  // Fallback to selected color thumbnail even when full attribute combination does not exist
  const colorGroup = attributeGroups.find((g) => g.type === 'color')
  if (colorGroup && selectedOptions[colorGroup.key]) {
    const colorValue = colorGroup.values.find((v) => v.key === selectedOptions[colorGroup.key])
    if (colorValue?.thumbnail) return colorValue.thumbnail
    if (colorValue?.attrValueIds?.length && Array.isArray(productImages)) {
      const byColorAttr = productImages.find((img) =>
        colorValue.attrValueIds.includes(Number(img.attribute_value_id)),
      )
      if (byColorAttr) return byColorAttr.image_url || byColorAttr.image_path || null
    }
  }

  return null
}
