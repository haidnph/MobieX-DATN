// src/utils/formatVariantLabel.js
// Formats variant names and option signatures (e.g., "color:xanh-duong|storage:256gb")
// into clean, human-readable Vietnamese labels ("Xanh dương • 256GB").

const VARIANT_SLUG_LABELS = {
  hong: 'Hồng',
  'xanh-duong': 'Xanh dương',
  'xanh-la': 'Xanh lá',
  'xanh-ngoc': 'Xanh ngọc',
  'xanh-reu': 'Xanh rêu',
  'xanh-bien': 'Xanh biển',
  'xanh-lam': 'Xanh lam',
  den: 'Đen',
  trang: 'Trắng',
  tim: 'Tím',
  vang: 'Vàng',
  bac: 'Bạc',
  xam: 'Xám',
  kem: 'Kem',
  do: 'Đỏ',
  cam: 'Cam',
  nau: 'Nâu',
  'titan-tu-nhien': 'Titan tự nhiên',
  'titan-xanh': 'Titan xanh',
  'titan-den': 'Titan đen',
  'titan-trang': 'Titan trắng',
  'titan-sa-mac': 'Titan sa mạc',
}

export function formatVariantToken(token) {
  const trimmed = String(token || '').trim()
  if (!trimmed) return ''

  // Handle "key:value" format like "color:xanh-duong"
  const rawValue = trimmed.includes(':') ? trimmed.split(':').slice(1).join(':').trim() : trimmed
  const lower = rawValue.toLowerCase()

  if (VARIANT_SLUG_LABELS[lower]) {
    return VARIANT_SLUG_LABELS[lower]
  }
  if (/^\d+(gb|tb|mb|mm|w|mah|hz)$/i.test(lower)) {
    return rawValue.toUpperCase()
  }
  if (/^[a-z0-9]+(-[a-z0-9]+)+$/i.test(rawValue)) {
    return rawValue
      .split('-')
      .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
      .join(' ')
  }
  return rawValue.charAt(0).toUpperCase() + rawValue.slice(1)
}

/**
 * Formats either a variant object or a raw variant string/signature.
 * @param {object|string|null|undefined} variantOrText
 * @param {string} fallback
 * @returns {string}
 */
export function formatVariantLabel(variantOrText, fallback = 'Mặc định') {
  if (!variantOrText) return fallback

  if (typeof variantOrText === 'string') {
    const str = variantOrText.trim()
    if (!str) return fallback

    // If formatted with attribute labels like "Màu sắc: Đen | RAM: 12GB", preserve readable labels
    if (str.includes('|')) {
      return str
        .split('|')
        .map((part) => {
          const idx = part.indexOf(':')
          if (idx === -1) return formatVariantToken(part)
          const key = part.slice(0, idx).trim()
          const val = part.slice(idx + 1).trim()
          // If key is ASCII slug (e.g. "color", "storage"), omit slug key and format value
          if (/^[a-z0-9_-]+$/i.test(key)) {
            return formatVariantToken(val)
          }
          // Otherwise keep Vietnamese attribute name (e.g. "Màu sắc: Đen")
          return `${key}: ${formatVariantToken(val)}`
        })
        .filter(Boolean)
        .join(' • ')
    }

    if (str.includes('•')) {
      return str
        .split('•')
        .map((part) => formatVariantToken(part))
        .filter(Boolean)
        .join(' • ')
    }

    if (str.includes(':')) {
      return formatVariantToken(str)
    }

    return formatVariantToken(str)
  }

  // Object variant
  if (Array.isArray(variantOrText.attribute_values) && variantOrText.attribute_values.length > 0) {
    return variantOrText.attribute_values
      .map((av) => av.value)
      .filter(Boolean)
      .join(' • ')
  }

  if (variantOrText.name) {
    return formatVariantLabel(variantOrText.name, fallback)
  }

  if (variantOrText.option_signature) {
    return formatVariantLabel(variantOrText.option_signature, fallback)
  }

  return variantOrText.id ? `Phiên bản #${variantOrText.id}` : fallback
}
