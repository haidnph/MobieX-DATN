// src/utils/formatVariantLabel.js
// Formats variant names and option signatures (e.g., "color:xanh-duong|storage:256gb")
// into clean, human-readable Vietnamese labels ("Xanh dương • 256GB").

const VARIANT_SLUG_LABELS = {
  hong: 'Hồng',
  'hong-pastel': 'Hồng Pastel',
  'xanh-duong': 'Xanh dương',
  'xanh-la': 'Xanh lá',
  'xanh-ngoc': 'Xanh ngọc',
  'xanh-reu': 'Xanh rêu',
  'xanh-bien': 'Xanh biển',
  'xanh-lam': 'Xanh lam',
  'xanh-quan-doi': 'Xanh quân đội',
  'xanh-maya': 'Xanh Maya',
  'xanh-co-may': 'Xanh cỏ may',
  'xanh-anh-kim': 'Xanh ánh kim',
  den: 'Đen',
  'den-bong': 'Đen bóng',
  'den-nhung': 'Đen nhung',
  'den-dem': 'Đen đêm',
  'nhom-den-bong': 'Nhôm đen bóng',
  trang: 'Trắng',
  'trang-magsafe': 'Trắng MagSafe',
  'trang-moon': 'Trắng Moon',
  tim: 'Tím',
  lila: 'Tím Lila',
  'aurora-purple': 'Tím Aurora',
  vang: 'Vàng',
  'vang-toa-sang': 'Vàng tỏa sáng',
  'vang-poco': 'Vàng POCO',
  'gold-24k': 'Vàng 24K',
  bac: 'Bạc',
  'bac-platinum': 'Bạc Platinum',
  'nhom-bac': 'Nhôm bạc',
  xam: 'Xám',
  'xam-khong-gian': 'Xám không gian',
  'xam-titan': 'Xám Titan',
  grey: 'Xám',
  graphite: 'Xám Graphite',
  'storm-grey': 'Xám Storm',
  kem: 'Kem',
  beige: 'Beige',
  do: 'Đỏ',
  cam: 'Cam',
  'cam-anh-kim': 'Cam ánh kim',
  'cam-anh-duong': 'Cam ánh dương',
  nau: 'Nâu',
  'dong-anh-kim': 'Đồng ánh kim',
  'sa-mac': 'Sa mạc',
  'titan-tu-nhien': 'Titan tự nhiên',
  'titan-xanh': 'Titan xanh',
  'titan-blue': 'Titan xanh',
  'titan-den': 'Titan đen',
  'titan-trang': 'Titan trắng',
  'titan-xam': 'Titan xám',
  'titan-sa-mac': 'Titan sa mạc',
  ultramarine: 'Ultramarine',
  teal: 'Xanh mòng két',
  midnight: 'Đen Midnight',
  'midnight-black': 'Đen Midnight',
  'ice-blue': 'Xanh băng',
  'awesome-navy': 'Xanh Navy',
  'nebula-noir': 'Đen Nebula',
  'phantom-black': 'Đen Phantom',
  'khong-gian-den': 'Đen không gian',
  mint: 'Xanh bạc hà',
  'racing-green': 'Xanh Racing',
  'khaki-green': 'Xanh Khaki',
}

const COLOR_HEX_MAP = {
  den: '#18181b',
  'den-bong': '#09090b',
  'den-nhung': '#1f1f23',
  'den-dem': '#141418',
  'nhom-den-bong': '#18181b',
  midnight: '#191d2b',
  'midnight-black': '#111827',
  'nebula-noir': '#18181f',
  'phantom-black': '#101014',
  'khong-gian-den': '#1c1d22',
  'titan-den': '#27272a',
  trang: '#f8fafc',
  'trang-magsafe': '#f1f5f9',
  'trang-moon': '#f4f4f6',
  'titan-trang': '#f1f0ec',
  bac: '#cbd5e1',
  'bac-platinum': '#d1d5db',
  'nhom-bac': '#d4d4d8',
  xam: '#6b7280',
  grey: '#6b7280',
  graphite: '#4b5563',
  'storm-grey': '#52525b',
  'xam-khong-gian': '#4b5059',
  'xam-titan': '#71717a',
  'titan-xam': '#71717a',
  'titan-tu-nhien': '#a8a29e',
  'titan-sa-mac': '#c2a68d',
  'sa-mac': '#c2a68d',
  'dong-anh-kim': '#b87333',
  'titan-xanh': '#3b5978',
  'titan-blue': '#3b5978',
  'xanh-duong': '#2563eb',
  'xanh-bien': '#0284c7',
  'xanh-lam': '#1d4ed8',
  'xanh-anh-kim': '#38bdf8',
  'xanh-maya': '#0ea5e9',
  ultramarine: '#3f51b5',
  'awesome-navy': '#1e3a5f',
  'ice-blue': '#bae6fd',
  teal: '#0d9488',
  'xanh-ngoc': '#14b8a6',
  mint: '#86efac',
  'xanh-la': '#16a34a',
  'xanh-reu': '#3f6212',
  'xanh-quan-doi': '#4d5d3b',
  'racing-green': '#14532d',
  'khaki-green': '#6b705c',
  'xanh-co-may': '#84cc16',
  hong: '#ec4899',
  'hong-pastel': '#f9a8d4',
  tim: '#7c3aed',
  lila: '#c084fc',
  'aurora-purple': '#9333ea',
  do: '#dc2626',
  cam: '#ea580c',
  'cam-anh-kim': '#f97316',
  'cam-anh-duong': '#fb923c',
  vang: '#eab308',
  'vang-toa-sang': '#facc15',
  'vang-poco': '#f59e0b',
  'gold-24k': '#d4af37',
  kem: '#f5ebd6',
  beige: '#e7dcc8',
  nau: '#78350f',
}

/**
 * Normalizes arbitrary Vietnamese/ASCII string into slug key for lookups.
 */
export function normalizeVariantSlug(input) {
  return String(input || '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
}

/**
 * Returns a best-effort hex swatch color for a color slug or Vietnamese color name.
 */
export function getColorSwatchHex(rawOrLabel) {
  const slug = normalizeVariantSlug(rawOrLabel)
  if (!slug) return null
  if (COLOR_HEX_MAP[slug]) return COLOR_HEX_MAP[slug]

  // Fuzzy fallback on keywords
  if (slug.includes('titan') && slug.includes('sa-mac')) return '#c2a68d'
  if (slug.includes('titan') && slug.includes('tu-nhien')) return '#a8a29e'
  if (slug.includes('titan')) return '#71717a'
  if (slug.includes('den') || slug.includes('black') || slug.includes('midnight') || slug.includes('noir')) return '#18181b'
  if (slug.includes('trang') || slug.includes('white') || slug.includes('silver') || slug.includes('bac')) return '#e2e8f0'
  if (slug.includes('xanh-la') || slug.includes('green') || slug.includes('mint') || slug.includes('reu')) return '#16a34a'
  if (slug.includes('xanh') || slug.includes('blue') || slug.includes('navy') || slug.includes('teal')) return '#2563eb'
  if (slug.includes('hong') || slug.includes('pink')) return '#ec4899'
  if (slug.includes('tim') || slug.includes('purple') || slug.includes('violet') || slug.includes('lila')) return '#8b5cf6'
  if (slug.includes('vang') || slug.includes('gold') || slug.includes('yellow')) return '#eab308'
  if (slug.includes('cam') || slug.includes('orange')) return '#f97316'
  if (slug.includes('do') || slug.includes('red')) return '#dc2626'
  if (slug.includes('xam') || slug.includes('gray') || slug.includes('grey') || slug.includes('graphite')) return '#64748b'
  if (slug.includes('kem') || slug.includes('beige') || slug.includes('cream')) return '#f5ebd6'
  if (slug.includes('nau') || slug.includes('brown') || slug.includes('dong')) return '#78350f'
  return null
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
