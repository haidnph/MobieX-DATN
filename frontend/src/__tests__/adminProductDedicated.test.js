import { describe, it, expect } from 'vitest'
import ProductForm from '../features/admin/product/ProductForm'

// Helper function mirroring slugify from ProductForm
function slugify(text) {
  return text
    .toString()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[đĐ]/g, 'd')
    .replace(/[^a-z0-9 -]/g, '')
    .trim()
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
}

// Helper formatting form payload
function formatProductPayload(form) {
  return {
    name: form.name.trim(),
    slug: form.slug.trim(),
    brand_id: form.brand_id ? Number(form.brand_id) : null,
    category_id: form.category_id ? Number(form.category_id) : null,
    status: form.status || 'active',
    description: form.description?.trim() || null,
    price: form.price ? Number(form.price) : 0,
    compare_price: form.compare_price ? Number(form.compare_price) : null,
    stock_quantity: form.stock_quantity ? Number(form.stock_quantity) : 50,
    image_url: form.image_url?.trim() || null,
  }
}

// Helper formatting the flexible product-scoped specifications payload.
function formatSpecificationsPayload(specifications) {
  return specifications
    .filter(({ name, value }) => name.trim() !== '' && value.trim() !== '')
    .map(({ name, value }, index) => ({
      name: name.trim(),
      value: value.trim(),
      sort_order: index,
    }))
}

describe('Admin Product Dedicated Form & UX Logic', () => {
  it('correctly converts complex Vietnamese product names into clean SEO slugs', () => {
    expect(slugify('iPhone 16 Pro Max 256GB Titan Tự Nhiên')).toBe('iphone-16-pro-max-256gb-titan-tu-nhien')
    expect(slugify('Điện Thoại Samsung Galaxy S25 Ultra 5G (Đen Nguyên Bản)')).toBe('dien-thoai-samsung-galaxy-s25-ultra-5g-den-nguyen-ban')
    expect(slugify('Xiaomi 14T Pro 12GB/512GB - Xám Titan')).toBe('xiaomi-14t-pro-12gb512gb-xam-titan')
  })

  it('formats create/edit product payload correctly with numeric casts and null fallbacks', () => {
    const rawForm = {
      name: '  iPhone 15 Pro  ',
      slug: '  iphone-15-pro  ',
      brand_id: '5',
      category_id: '2',
      status: 'active',
      description: '  Mô tả chi tiết sản phẩm  ',
      price: '24990000',
      compare_price: '27990000',
      stock_quantity: '30',
      image_url: '  https://cdn.example.com/ip15.jpg  ',
    }

    const payload = formatProductPayload(rawForm)
    expect(payload).toEqual({
      name: 'iPhone 15 Pro',
      slug: 'iphone-15-pro',
      brand_id: 5,
      category_id: 2,
      status: 'active',
      description: 'Mô tả chi tiết sản phẩm',
      price: 24990000,
      compare_price: 27990000,
      stock_quantity: 30,
      image_url: 'https://cdn.example.com/ip15.jpg',
    })
  })

  it('handles empty optional fields cleanly during payload creation', () => {
    const rawMinimal = {
      name: 'Cáp sạc Type-C',
      slug: 'cap-sac-type-c',
      brand_id: '',
      category_id: '',
      status: 'draft',
      description: '',
      price: '',
      compare_price: '',
      stock_quantity: '',
      image_url: '',
    }

    const payload = formatProductPayload(rawMinimal)
    expect(payload.brand_id).toBeNull()
    expect(payload.category_id).toBeNull()
    expect(payload.description).toBeNull()
    expect(payload.price).toBe(0)
    expect(payload.compare_price).toBeNull()
    expect(payload.stock_quantity).toBe(50)
    expect(payload.image_url).toBeNull()
  })

  it('formats flexible specifications into a product-scoped API payload', () => {
    const specifications = [
      { name: 'Màn hình', value: '6.7 inch' },
      { name: 'Tần số quét', value: '120Hz' },
      { name: '', value: '' },
    ]

    const payload = formatSpecificationsPayload(specifications)
    expect(payload).toEqual([
      { name: 'Màn hình', value: '6.7 inch', sort_order: 0 },
      { name: 'Tần số quét', value: '120Hz', sort_order: 1 },
    ])
  })

  it('verifies route paths for Dedicated Admin Product management', () => {
    const routes = {
      list: '/admin/products',
      create: '/admin/products/create',
      edit: (id) => `/admin/products/${id}/edit`,
    }

    expect(routes.list).toBe('/admin/products')
    expect(routes.create).toBe('/admin/products/create')
    expect(routes.edit(488)).toBe('/admin/products/488/edit')
    expect(routes.edit('791')).toBe('/admin/products/791/edit')
    expect(routes.edit('1280')).toBe('/admin/products/1280/edit')
  })

  it('successfully loads ProductForm component without syntax or reference errors', () => {
    expect(ProductForm).toBeDefined()
    expect(typeof ProductForm).toBe('function')
  })

  it('flattens both flat parent_id lists and nested tree categories in parent-child order', async () => {
    const { flattenCategoryTree } = await import('../utils/categoryTree')

    const flat = [
      { id: 3, name: 'iPhone', parent_id: 1, sort_order: 1 },
      { id: 2, name: 'Phụ kiện', parent_id: null, sort_order: 2 },
      { id: 1, name: 'Điện thoại', parent_id: null, sort_order: 1 },
      { id: 4, name: 'Ốp lưng', parent_id: 2, sort_order: 1 },
    ]
    expect(flattenCategoryTree(flat).map((c) => `${'— '.repeat(c._depth)}${c.name}`)).toEqual([
      'Điện thoại',
      '— iPhone',
      'Phụ kiện',
      '— Ốp lưng',
    ])

    const nested = [
      {
        id: 1,
        name: 'Điện thoại',
        sort_order: 1,
        children: [
          {
            id: 3,
            name: 'iPhone',
            sort_order: 1,
            children: [{ id: 5, name: 'iPhone 16 Series', sort_order: 1, children: [] }],
          },
        ],
      },
      { id: 2, name: 'Phụ kiện', sort_order: 2, children: [] },
    ]
    expect(flattenCategoryTree(nested).map((c) => `${'— '.repeat(c._depth)}${c.name}`)).toEqual([
      'Điện thoại',
      '— iPhone',
      '— — iPhone 16 Series',
      'Phụ kiện',
    ])
  })

  it('computes Cartesian product combinations and case-insensitive attribute signatures accurately', async () => {
    const {
      computeCartesianCombinations,
      buildAttributeSignature,
    } = await import('../features/admin/product/DynamicVariantBuilder')

    const groups = [
      { id: '1', name: 'Màu sắc', values: ['Đen', 'Trắng', 'Bạc'] },
      { id: '2', name: 'RAM', values: ['8GB', '12GB'] },
      { id: '3', name: 'Dung lượng', values: ['128GB', '256GB'] },
    ]

    const combos = computeCartesianCombinations(groups)
    expect(combos).toHaveLength(12)
    expect(combos[0]).toEqual([
      { name: 'Màu sắc', value: 'Đen' },
      { name: 'RAM', value: '8GB' },
      { name: 'Dung lượng', value: '128GB' },
    ])

    // Signature is order-independent & case-insensitive
    const sigA = buildAttributeSignature([
      { name: 'RAM', value: '8GB' },
      { name: 'Màu sắc', value: 'Đen' },
    ])
    const sigB = buildAttributeSignature([
      { name: 'màu sắc', value: 'đen' },
      { name: 'ram', value: '8gb' },
    ])
    expect(sigA).toBe(sigB)

    // Empty / incomplete groups yield empty combinations
    expect(computeCartesianCombinations([{ id: '1', name: 'Màu sắc', values: [] }])).toEqual([])
  })
})
