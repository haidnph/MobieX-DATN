// src/features/admin/product/ProductForm.jsx
// Reusable product form for both Create and Edit Dedicated Pages.
// Features: 2-column responsive layout, dirty state tracking, slug generation,
// integrated ProductImageGallery (draft & live), specification editor, and sticky action bar.

import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Button, Input, Spinner, ConfirmModal } from '../../../design-system'
import ProductImageGallery from '../../../components/admin/ProductImageGallery'
import VariantImageManager from '../../../components/admin/VariantImageManager'
import axiosClient from '../../../api/axiosClient'
import EP from '../../../api/endpoints'
import { flattenCategoryTree } from '../../../utils/categoryTree'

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

const EMPTY_ARRAY = []
const EMPTY_OBJECT = {}

/**
 * @param {Object} props
 * @param {Object|null} props.initialData        - Existing product data for edit mode
 * @param {Array}       props.initialSpecifications - Existing product specifications
 * @param {boolean}     props.isEdit             - Whether this is editing an existing product
 * @param {Array}       props.brands             - List of brand objects
 * @param {Array}       props.categories         - List of category objects
 * @param {boolean}     props.submitting         - Submission loading indicator
 * @param {Object}      props.errors             - Field-level validation errors
 * @param {Function}    props.onSubmit           - ({ form, specifications, draftGallery }) => Promise<void>
 * @param {Function}    props.onCancel           - Navigation handler when user cancels
 */
export default function ProductForm({
  initialData = null,
  initialSpecifications = EMPTY_ARRAY,
  isEdit = false,
  brands = EMPTY_ARRAY,
  categories = EMPTY_ARRAY,
  submitting = false,
  errors = EMPTY_OBJECT,
  onSubmit,
  onCancel,
}) {
  // Form fields
  const [form, setForm] = useState({
    name: '',
    slug: '',
    brand_id: '',
    category_id: '',
    status: 'active',
    description: '',
    price: '',
    compare_price: '',
    stock_quantity: '0',
    image_url: '',
  })

  // Free-form specifications, edited only as part of the current product.
  const [productSpecs, setProductSpecs] = useState([])
  const [specificationError, setSpecificationError] = useState('')
  const [variantQuantities, setVariantQuantities] = useState({})

  // Draft gallery for create mode { files: File[], primaryIndex: number }
  const [draftGallery, setDraftGallery] = useState({ files: [], primaryIndex: 0 })

  // Active gallery view for edit mode: 'general' | 'variants'
  const [galleryView, setGalleryView] = useState('general')

  // Dirty state tracking to prevent accidental navigation loss
  const [isDirty, setIsDirty] = useState(false)
  const [showCancelConfirm, setShowCancelConfirm] = useState(false)
  const [autoSlug, setAutoSlug] = useState(!isEdit)

  const hierarchicalCategories = useMemo(() => flattenCategoryTree(categories), [categories])

    // Thuộc tính và giá trị thuộc tính theo danh mục
  const [categoryAttributes, setCategoryAttributes] = useState([])
  const [loadingAttributes, setLoadingAttributes] = useState(false)
  const [attributeError, setAttributeError] = useState('')

  // Danh sách biến thể đang tạo
  const [variantRows, setVariantRows] = useState([
    {
      id: 1,
      attribute_value_ids: {},
      price: '',
      compare_price: '',
      cost_price: '',
      quantity: '0',
      min_stock: '3',
    },
  ])

  const [nextVariantId, setNextVariantId] = useState(2)
  const [variantFormError, setVariantFormError] = useState('')
  const [selectedAttrValues, setSelectedAttrValues] = useState({})
  const [bulkPrice, setBulkPrice] = useState('')
  const [bulkQuantity, setBulkQuantity] = useState('')
  const [syncSuccessMessage, setSyncSuccessMessage] = useState('')

  // Populate initial data when available
  useEffect(() => {
    if (initialData) {
      const firstVar = initialData.variants?.[0]
      const primaryImg =
        initialData.images?.find((img) => img.is_primary) || initialData.images?.[0]

      setForm({
        name: initialData.name || '',
        slug: initialData.slug || '',
        brand_id: initialData.brand_id ? String(initialData.brand_id) : '',
        category_id: initialData.category_id ? String(initialData.category_id) : '',
        status: initialData.status || 'active',
        description: initialData.description || '',
        price: firstVar?.price
          ? String(firstVar.price)
          : initialData.min_price
          ? String(initialData.min_price)
          : '',
        compare_price: firstVar?.compare_price
          ? String(firstVar.compare_price)
          : '',
        stock_quantity:
          firstVar?.inventory?.on_hand_quantity != null
            ? String(firstVar.inventory.on_hand_quantity)
            : '0',
        image_url: primaryImg?.image_path || initialData.thumbnail || '',
      })
      setAutoSlug(false)
      setVariantQuantities(
        Object.fromEntries(
          (initialData.variants ?? []).map((variant) => [
            variant.id,
            String(variant.inventory?.on_hand_quantity ?? 0),
          ]),
        ),
      )
    }
  }, [initialData])

  // Populate the flexible specification rows from the product detail response.
  useEffect(() => {
    setProductSpecs(
      Array.isArray(initialSpecifications)
        ? initialSpecifications.map((specification, index) => ({
            id: specification.id ?? `spec-${index}`,
            name: specification.definition?.name ?? '',
            value:
              specification.value_text ??
              (specification.numeric_value != null
                ? String(specification.numeric_value)
                : specification.value_boolean != null
                ? String(specification.value_boolean)
                : ''),
          }))
        : [],
    )
  }, [initialSpecifications])

  // Browser navigation warning on unsaved changes
  useEffect(() => {
    const handleBeforeUnload = (e) => {
      if (isDirty) {
        e.preventDefault()
        e.returnValue = 'Bạn có thay đổi chưa lưu. Bạn có chắc muốn rời đi?'
        return e.returnValue
      }
    }
    window.addEventListener('beforeunload', handleBeforeUnload)
    return () => window.removeEventListener('beforeunload', handleBeforeUnload)
  }, [isDirty])

  // Form field handlers
  const handleFieldChange = (key, value) => {
    setIsDirty(true)
    setForm((prev) => ({ ...prev, [key]: value }))
  }

  const handleNameChange = (e) => {
    setIsDirty(true)
    const val = e.target.value
    setForm((prev) => ({
      ...prev,
      name: val,
      slug: autoSlug ? slugify(val) : prev.slug,
    }))
  }

  const handleRegenerateSlug = () => {
    if (!form.name) return
    setIsDirty(true)
    setForm((prev) => ({ ...prev, slug: slugify(prev.name) }))
    setAutoSlug(true)
  }

  const handleSpecChange = (id, field, value) => {
    setIsDirty(true)
    setSpecificationError('')
    setProductSpecs((prev) =>
      prev.map((specification) =>
        specification.id === id
          ? { ...specification, [field]: value }
          : specification,
      ),
    )
  }

  const handleAddSpec = () => {
    setIsDirty(true)
    setSpecificationError('')
    setProductSpecs((prev) => [
      ...prev,
      { id: `new-spec-${Date.now()}`, name: '', value: '' },
    ])
  }

  const handleSpecRemove = (id) => {
    setIsDirty(true)
    setSpecificationError('')
    setProductSpecs((prev) =>
      prev.filter((specification) => specification.id !== id),
    )
  }

  const handleVariantQuantityChange = (variantId, quantity) => {
    setIsDirty(true)
    setVariantQuantities((previous) => ({ ...previous, [variantId]: quantity }))
  }

  const handleDraftGalleryChange = (draft) => {
    setIsDirty(true)
    setDraftGallery(draft)
  }
    // Tải thuộc tính và giá trị thuộc tính theo danh mục
  useEffect(() => {
    if (isEdit || !form.category_id) {
  setCategoryAttributes([])
  setAttributeError('')
  setLoadingAttributes(false)
  return
}

    let cancelled = false

    const loadCategoryAttributes = async () => {
      setLoadingAttributes(true)
      setAttributeError('')
      setCategoryAttributes([])
      setVariantFormError('')

      try {
        const response = await axiosClient.get(
          EP.CATEGORY_ATTRIBUTES(form.category_id),
        )

        const attributes = response.data?.data?.attributes || []

        const attributesWithValues = await Promise.all(
  attributes.map(async (attribute) => {
    const valueResponse = await axiosClient.get(
      EP.ATTRIBUTE_VALUES(attribute.id),
    )

    return {
      ...attribute,
      values: valueResponse.data?.data || [],
    }
  }),
)

        if (!cancelled) {
          setCategoryAttributes(attributesWithValues)
        }
      } catch (error) {
        if (!cancelled) {
          setAttributeError(
            error.message || 'Không thể tải thuộc tính của danh mục.',
          )
        }
      } finally {
        if (!cancelled) {
          setLoadingAttributes(false)
        }
      }
    }

    loadCategoryAttributes()

    // Xóa lựa chọn cũ khi đổi danh mục
    setVariantRows((prev) =>
      prev.map((row) => ({
        ...row,
        attribute_value_ids: {},
      })),
    )

    return () => {
      cancelled = true
    }
  }, [form.category_id, isEdit])

  // Thêm một biến thể mới
  const handleAddVariant = () => {
    setVariantRows((prev) => [
      ...prev,
      {
        id: nextVariantId,
        attribute_value_ids: {},
        price: '',
        compare_price: '',
        cost_price: '',
        quantity: '0',
        min_stock: '3',
      },
    ])

    setNextVariantId((prev) => prev + 1)
    setVariantFormError('')
    setIsDirty(true)
  }

  // Xóa biến thể
  const handleRemoveVariant = (rowId) => {
    setVariantRows((prev) => prev.filter((row) => row.id !== rowId))
    setVariantFormError('')
    setIsDirty(true)
  }

  // Thay đổi thuộc tính của biến thể
  const handleVariantAttributeChange = (rowId, attributeId, valueId) => {
    setVariantRows((prev) =>
      prev.map((row) =>
        row.id === rowId
          ? {
              ...row,
              attribute_value_ids: {
                ...row.attribute_value_ids,
                [attributeId]: valueId,
              },
            }
          : row,
      ),
    )

    setIsDirty(true)
    setVariantFormError('')
  }

  // Thay đổi giá và tồn kho của biến thể
  const handleVariantFieldChange = (rowId, field, value) => {
    setVariantRows((prev) =>
      prev.map((row) =>
        row.id === rowId ? { ...row, [field]: value } : row,
      ),
    )

    setIsDirty(true)
    setVariantFormError('')
  }

  const toggleAttrValueSelect = (attrId, valId) => {
    setSelectedAttrValues((prev) => {
      const current = prev[attrId] || []
      const next = current.includes(valId)
        ? current.filter((id) => id !== valId)
        : [...current, valId]
      return { ...prev, [attrId]: next }
    })
  }

  const handleGenerateCombinations = () => {
    const activeAttrs = categoryAttributes.filter(
      (a) => (selectedAttrValues[a.id] || []).length > 0,
    )
    if (activeAttrs.length === 0) {
      setVariantFormError(
        'Vui lòng chọn ít nhất một giá trị thuộc tính để sinh tổ hợp.',
      )
      return
    }

    let combos = [[]]
    for (const attr of activeAttrs) {
      const vals = selectedAttrValues[attr.id] || []
      const next = []
      for (const c of combos) {
        for (const v of vals) {
          next.push([...c, { attrId: attr.id, valId: v }])
        }
      }
      combos = next
    }

    if (combos.length > 100) {
      setVariantFormError(
        'Số lượng tổ hợp tối đa cho phép là 100 (D-11). Vui lòng chọn ít hơn.',
      )
      return
    }

    let currentId = nextVariantId
    const newRows = combos.map((combo) => {
      const attrValueIdsObj = {}
      combo.forEach(({ attrId, valId }) => {
        attrValueIdsObj[attrId] = valId
      })

      return {
        id: currentId++,
        attribute_value_ids: attrValueIdsObj,
        price: bulkPrice || form.price || '',
        compare_price: form.compare_price || '',
        cost_price: '',
        quantity: bulkQuantity || '10',
        min_stock: '3',
      }
    })

    setNextVariantId(currentId)
    setVariantRows(newRows)
    setVariantFormError('')
    setIsDirty(true)
  }

  const handleApplyBulkPrice = () => {
    if (!bulkPrice) return
    setVariantRows((prev) =>
      prev.map((row) => ({
        ...row,
        price: bulkPrice,
      })),
    )
    setIsDirty(true)
  }

  const handleApplyBulkQuantity = () => {
    if (!bulkQuantity) return
    setVariantRows((prev) =>
      prev.map((row) => ({
        ...row,
        quantity: bulkQuantity,
      })),
    )
    setIsDirty(true)
  }

  const handleDeactivateVariant = async (variantId) => {
    try {
      await axiosClient.patch(EP.ADMIN_VARIANT_DEACTIVATE(variantId))
      if (initialData?.variants) {
        initialData.variants = initialData.variants.map((v) =>
          v.id === variantId
            ? { ...v, is_active: false, status: 'inactive' }
            : v,
        )
      }
      setSyncSuccessMessage('Ngừng bán biến thể thành công.')
      setTimeout(() => setSyncSuccessMessage(''), 3000)
    } catch (err) {
      setVariantFormError(
        err.response?.data?.message || 'Không thể ngừng bán biến thể.',
      )
    }
  }

  const handleLiveImagesChange = useCallback((imgs) => {
    if (!imgs || imgs.length === 0) return
    const primary = imgs.find((img) => img.is_primary) || imgs[0]
    const newUrl = primary?.image_url || primary?.image_path
    if (newUrl) {
      setForm((prev) => {
        if (prev.image_url === newUrl) return prev
        return { ...prev, image_url: newUrl }
      })
    }
  }, [])

  // Submit handler
  
  const handleSubmit = async (e) => {
    e.preventDefault()
    if (!onSubmit) return

    if (!isEdit) {
      // Không cho gửi khi thuộc tính vẫn đang tải
      if (loadingAttributes) {
        setVariantFormError('Vui lòng chờ tải thuộc tính danh mục.')
        return
      }

      // Kiểm tra lỗi tải thuộc tính trước
if (attributeError) {
  setVariantFormError(
    'Không thể tải thuộc tính danh mục. Vui lòng thử chọn lại danh mục.',
  )
  return
}

// Danh mục phải có thuộc tính để tạo biến thể
if (categoryAttributes.length === 0) {
  setVariantFormError(
    'Danh mục chưa có thuộc tính. Vui lòng cấu hình thuộc tính cho danh mục trước khi tạo biến thể.',
  )
  return
}

      if (variantRows.length === 0) {
        setVariantFormError('Bạn cần thêm ít nhất một biến thể.')
        return
      }

      for (let i = 0; i < variantRows.length; i++) {
        const row = variantRows[i]

        // Kiểm tra đã chọn đủ thuộc tính
        if (
          categoryAttributes.some(
            (attribute) => !row.attribute_value_ids[attribute.id],
          )
        ) {
          setVariantFormError(
            `Vui lòng chọn đầy đủ thuộc tính ở phiên bản ${i + 1}.`,
          )
          return
        }

        // Kiểm tra giá bán
        if (
          row.price === '' ||
          !Number.isFinite(Number(row.price)) ||
          Number(row.price) < 0
        ) {
          setVariantFormError(
            `Vui lòng nhập giá bán hợp lệ ở phiên bản ${i + 1}.`,
          )
          return
        }

        // Kiểm tra các trường số không được âm hoặc không hợp lệ
        const numericFields = [
          { name: 'giá niêm yết', value: row.compare_price },
          { name: 'giá vốn', value: row.cost_price },
          { name: 'số lượng nhập kho', value: row.quantity },
          { name: 'ngưỡng tồn kho', value: row.min_stock },
        ]

        for (const field of numericFields) {
          if (
            field.value !== '' &&
            (!Number.isFinite(Number(field.value)) ||
              Number(field.value) < 0)
          ) {
            setVariantFormError(
              `${field.name} không hợp lệ ở phiên bản ${i + 1}.`,
            )
            return
          }
        }

        if (
          row.compare_price !== '' &&
          Number(row.compare_price) > 0 &&
          Number(row.compare_price) <= Number(row.price)
        ) {
          setVariantFormError(
            `Giá niêm yết ở phiên bản ${i + 1} phải lớn hơn giá bán hiện tại.`,
          )
          return
        }
      }

      // Không cho phép hai biến thể trùng tổ hợp thuộc tính
      const combinations = variantRows.map((row) =>
        Object.values(row.attribute_value_ids)
          .map(Number)
          .sort((a, b) => a - b)
          .join('-'),
      )

      if (new Set(combinations).size !== combinations.length) {
        setVariantFormError(
          'Có hai phiên bản đang sử dụng cùng một tổ hợp thuộc tính.',
        )
        return
      }
    }

    const incompleteSpecification = productSpecs.find(
      ({ name, value }) => Boolean(name.trim()) !== Boolean(value.trim()),
    )

    if (incompleteSpecification) {
      setSpecificationError('Mỗi thông số cần có đầy đủ tên và giá trị.')
      return
    }

    const specifications = productSpecs
      .filter(({ name, value }) => name.trim() !== '' && value.trim() !== '')
      .map(({ name, value }, index) => ({
        name: name.trim(),
        value: value.trim(),
        sort_order: index,
      }))

    const variantsPayload = variantRows.map((row) => ({
      attribute_value_ids: Object.values(row.attribute_value_ids).map(Number),
      price: Number(row.price),
      compare_price:
        row.compare_price === '' ? null : Number(row.compare_price),
      cost_price: row.cost_price === '' ? 0 : Number(row.cost_price),
      quantity: Number(row.quantity || 0),
      min_stock: Number(row.min_stock || 0),
    }))

    if (
      (isEdit || categoryAttributes.length === 0) &&
      form.compare_price !== '' &&
      Number(form.compare_price) > 0 &&
      Number(form.compare_price) <= Number(form.price || 0)
    ) {
      setVariantFormError('Giá niêm yết / so sánh phải lớn hơn giá bán hiện tại.')
      return
    }

    const success = await onSubmit({
      form,
      specifications,
      draftGallery,
      variantInventories:
        isEdit && (initialData?.variants?.length ?? 0) > 1
          ? initialData.variants.map((variant) => ({
              id: variant.id,
              quantity: Number(variantQuantities[variant.id] ?? 0),
            }))
          : [],
      variants: isEdit ? undefined : variantsPayload,
    })

    if (success !== false) {
      setIsDirty(false)
    }
  }


  // Safe Cancel handler
  const handleCancelClick = () => {
    if (isDirty) {
      setShowCancelConfirm(true)
    } else if (onCancel) {
      onCancel()
    }
  }

  const configuredSpecsCount = useMemo(
    () => productSpecs.filter(({ name, value }) => name.trim() !== '' && value.trim() !== '').length,
    [productSpecs],
  )

  const variants = initialData?.variants || []

  return (
    <form onSubmit={handleSubmit} className="space-y-6 pb-24">
      {/* 2-Column Responsive Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* ── LEFT COLUMN (Main Content: 8/12) ── */}
        <div className="lg:col-span-8 space-y-6">
          {/* Section 1: Basic Information */}
          <section className="bg-surface-container-high rounded-2xl p-5 sm:p-6 border border-outline-variant/30 shadow-xs space-y-4">
            <div className="flex items-center gap-2 pb-2 border-b border-outline-variant/20">
              <span className="material-symbols-outlined text-primary text-xl">info</span>
              <div>
                <h2 className="text-base font-bold text-on-surface">Thông tin cơ bản</h2>
                <p className="text-xs text-on-surface-variant">
                  Tên sản phẩm, đường dẫn SEO và mô tả chi tiết sản phẩm.
                </p>
              </div>
            </div>

            <div className="space-y-4">
              <Input
                label="Tên sản phẩm"
                value={form.name}
                onChange={handleNameChange}
                placeholder="Ví dụ: iPhone 16 Pro Max 256GB Titan Tự Nhiên"
                error={errors.name?.[0]}
                required
              />

              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <label className="text-sm font-medium text-on-surface-variant">
                    Đường dẫn URL (Slug) *
                  </label>
                  <button
                    type="button"
                    onClick={handleRegenerateSlug}
                    className="text-xs text-primary hover:underline flex items-center gap-1 cursor-pointer active:scale-95 focus-visible:outline-none"
                  >
                    <span className="material-symbols-outlined text-xs">sync</span>
                    Tạo lại từ tên
                  </button>
                </div>
                <Input
                  value={form.slug}
                  onChange={(e) => {
                    setAutoSlug(false)
                    handleFieldChange('slug', e.target.value)
                  }}
                  placeholder="iphone-16-pro-max-256gb"
                  error={errors.slug?.[0]}
                  required
                  className="font-mono text-xs"
                />
                <p className="text-[11px] text-outline">
                  Đường dẫn hiển thị trên thanh địa chỉ trình duyệt:{' '}
                  <span className="font-mono text-primary">
                    /products/{form.slug || 'duong-dan-san-pham'}
                  </span>
                </p>
              </div>

              <div className="flex flex-col gap-1.5">
                <label className="text-sm font-medium text-on-surface-variant">
                  Mô tả sản phẩm (HTML hoặc Text)
                </label>
                <textarea
                  value={form.description}
                  onChange={(e) => handleFieldChange('description', e.target.value)}
                  rows={6}
                  placeholder="Nhập thông tin giới thiệu, các đặc điểm nổi bật, thiết kế, hiệu năng..."
                  className="w-full bg-surface-container-low text-on-surface placeholder:text-outline rounded-xl p-3 text-sm border border-outline-variant/50 focus:outline-none focus:ring-2 focus:ring-primary leading-relaxed"
                />
              </div>
            </div>
          </section>

          {/* Section 2: Product Image Gallery */}
          <section className="bg-surface-container-high rounded-2xl p-5 sm:p-6 border border-outline-variant/30 shadow-xs space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2 border-b border-outline-variant/20">
              <div className="flex items-center gap-2">
                <span className="material-symbols-outlined text-primary text-xl">photo_library</span>
                <div>
                  <h2 className="text-base font-bold text-on-surface">Thư viện hình ảnh sản phẩm</h2>
                  <p className="text-xs text-on-surface-variant">
                    Kéo thả nhiều ảnh, chọn ảnh đại diện bằng biểu tượng sao, sắp xếp thứ tự hiển thị.
                  </p>
                </div>
              </div>

              {/* Mode switch for edit mode: General vs Variant images */}
              {isEdit && variants.length > 0 && (
                <div className="flex items-center gap-1 bg-surface-container-low p-1 rounded-xl border border-outline-variant/30 self-start sm:self-auto">
                  <button
                    type="button"
                    onClick={() => setGalleryView('general')}
                    className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-all flex items-center gap-1 cursor-pointer active:scale-95 focus-visible:outline-none ${
                      galleryView === 'general'
                        ? 'bg-primary text-on-primary shadow-xs'
                        : 'text-on-surface-variant hover:text-on-surface'
                    }`}
                  >
                    <span className="material-symbols-outlined text-sm">auto_awesome_motion</span>
                    Ảnh chung
                  </button>
                  <button
                    type="button"
                    onClick={() => setGalleryView('variants')}
                    className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-all flex items-center gap-1 cursor-pointer active:scale-95 focus-visible:outline-none ${
                      galleryView === 'variants'
                        ? 'bg-primary text-on-primary shadow-xs'
                        : 'text-on-surface-variant hover:text-on-surface'
                    }`}
                  >
                    <span className="material-symbols-outlined text-sm">palette</span>
                    Theo phiên bản ({variants.length})
                  </button>
                </div>
              )}
            </div>

            {/* Gallery Component */}
            {!isEdit ? (
              <div className="space-y-4">
                <ProductImageGallery
                  productId={null}
                  title="Tải ảnh lên thư viện (Tối đa 10 ảnh)"
                  onDraftChange={handleDraftGalleryChange}
                />
                <details className="text-xs text-outline cursor-pointer group pt-2 border-t border-outline-variant/20">
                  <summary className="font-semibold text-on-surface-variant hover:text-primary transition-colors select-none flex items-center gap-1.5 py-1">
                    <span className="material-symbols-outlined text-sm transition-transform group-open:rotate-90">
                      chevron_right
                    </span>
                    Tùy chọn nâng cao: Nhập URL ảnh đại diện trực tiếp
                  </summary>
                  <div className="mt-2 pl-4">
                    <Input
                      label="Đường dẫn ảnh đại diện (URL)"
                      value={form.image_url}
                      onChange={(e) => handleFieldChange('image_url', e.target.value)}
                      placeholder="https://example.com/image.jpg hoặc để trống dùng ảnh tải lên"
                      error={errors.image_url?.[0]}
                    />
                  </div>
                </details>
              </div>
            ) : galleryView === 'variants' && variants.length > 0 ? (
              <VariantImageManager productId={initialData.id} variants={variants} />
            ) : (
              <ProductImageGallery
                productId={initialData.id}
                title="Ảnh chung của sản phẩm"
                onImagesChange={handleLiveImagesChange}
              />
            )}
          </section>

          {/* Section 3: Technical Specifications */}
          <section className="bg-surface-container-high rounded-2xl p-5 sm:p-6 border border-outline-variant/30 shadow-xs space-y-4">
            <div className="flex items-center justify-between pb-2 border-b border-outline-variant/20">
              <div className="flex items-center gap-2">
                <span className="material-symbols-outlined text-primary text-xl">tune</span>
                <div>
                  <h2 className="text-base font-bold text-on-surface">Thông số kỹ thuật</h2>
                  <p className="text-xs text-on-surface-variant">
                    Cấu hình thông số chi tiết để hiển thị trên trang sản phẩm và bảng so sánh.
                  </p>
                </div>
              </div>
              <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-primary/10 text-primary border border-primary/20">
                {configuredSpecsCount} thông số
              </span>
            </div>

            <div className="space-y-3">
              {productSpecs.length === 0 ? (
                <p className="rounded-xl bg-surface-container-low px-4 py-3 text-sm text-on-surface-variant">
                  Chưa có thông số nào. Thêm các cặp tên và giá trị cần hiển thị cho sản phẩm này.
                </p>
              ) : (
                productSpecs.map((specification) => (
                  <div
                    key={specification.id}
                    className="grid grid-cols-1 gap-3 rounded-xl border border-outline-variant/30 bg-surface-container-low p-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto]"
                  >
                    <Input
                      label="Tên thông số"
                      value={specification.name}
                      onChange={(event) => handleSpecChange(specification.id, 'name', event.target.value)}
                      placeholder="Ví dụ: Màn hình"
                    />
                    <Input
                      label="Giá trị"
                      value={specification.value}
                      onChange={(event) => handleSpecChange(specification.id, 'value', event.target.value)}
                      placeholder="Ví dụ: 6.7 inch"
                    />
                    <div className="flex items-end">
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        leftIcon="delete"
                        onClick={() => handleSpecRemove(specification.id)}
                      >
                        Xóa
                      </Button>
                    </div>
                  </div>
                ))
              )}
              {specificationError && <p className="text-sm text-error">{specificationError}</p>}
              <Button type="button" variant="outline" size="sm" leftIcon="add" onClick={handleAddSpec}>
                Thêm thông số
              </Button>
            </div>
          </section>
                      {/* Section: Variant Builder (Create Mode Only) */}
          {!isEdit && (
            <section className="bg-surface-container-high rounded-2xl p-5 sm:p-6 border border-outline-variant/30 shadow-xs space-y-4">
              <div className="flex items-center justify-between pb-2 border-b border-outline-variant/20">
                <div className="flex items-center gap-2">
                  <span className="material-symbols-outlined text-primary text-xl">
                    layers
                  </span>
                  <div>
                    <h2 className="text-base font-bold text-on-surface">
                      Cấu hình biến thể sản phẩm
                    </h2>
                    <p className="text-xs text-on-surface-variant">
                      Thiết lập màu sắc, RAM, dung lượng, giá bán và tồn kho cho
                      từng phiên bản.
                    </p>
                  </div>
                </div>

                <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-primary/10 text-primary">
                  {variantRows.length} biến thể
                </span>
              </div>

              {loadingAttributes ? (
                <div className="py-6 flex justify-center items-center gap-2 text-sm text-on-surface-variant">
                  <Spinner size="md" />
                  Đang tải thuộc tính danh mục...
                </div>
              ) : attributeError ? (
                <p className="text-sm text-error">{attributeError}</p>
              ) : categoryAttributes.length === 0 ? (
                <div className="p-4 rounded-xl bg-surface-container-low text-sm text-on-surface-variant">
                  Danh mục này chưa có thuộc tính để tạo biến thể. Bạn hãy kiểm
                  tra phần quản lý thuộc tính danh mục.
                </div>
              ) : (
                <div className="space-y-4">
                  {/* Automated Combination Generator */}
                  <div className="p-4 rounded-2xl bg-surface-container border border-primary/20 space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-primary flex items-center gap-1.5">
                        <span className="material-symbols-outlined text-base">auto_fix_high</span>
                        Bộ sinh tổ hợp thuộc tính tự động (YC-01)
                      </span>
                      <span className="text-[11px] text-on-surface-variant">Chọn các thuộc tính cần kết hợp</span>
                    </div>

                    <div className="space-y-3">
                      {categoryAttributes.map((attr) => (
                        <div key={attr.id} className="space-y-1.5">
                          <span className="text-xs font-semibold text-on-surface">{attr.name}:</span>
                          <div className="flex flex-wrap gap-1.5">
                            {(attr.values || []).map((val) => {
                              const isSelected = (selectedAttrValues[attr.id] || []).includes(val.id)
                              return (
                                <button
                                  key={val.id}
                                  type="button"
                                  onClick={() => toggleAttrValueSelect(attr.id, val.id)}
                                  className={`px-2.5 py-1 rounded-lg text-xs font-medium border transition-colors ${
                                    isSelected
                                      ? 'bg-primary text-on-primary border-primary'
                                      : 'bg-surface-container-low text-on-surface border-outline-variant/50 hover:bg-surface-container-high'
                                  }`}
                                >
                                  {val.value}
                                </button>
                              )
                            })}
                          </div>
                        </div>
                      ))}
                    </div>

                    <div className="pt-2 border-t border-outline-variant/20 flex flex-wrap items-center gap-2">
                      <input
                        type="number"
                        placeholder="Giá chung (VNĐ)"
                        value={bulkPrice}
                        onChange={(e) => setBulkPrice(e.target.value)}
                        className="px-2.5 py-1.5 text-xs rounded-lg bg-surface-container-low border border-outline-variant/50 text-on-surface w-32"
                      />
                      <input
                        type="number"
                        placeholder="Tồn kho chung"
                        value={bulkQuantity}
                        onChange={(e) => setBulkQuantity(e.target.value)}
                        className="px-2.5 py-1.5 text-xs rounded-lg bg-surface-container-low border border-outline-variant/50 text-on-surface w-28"
                      />
                      <button
                        type="button"
                        onClick={handleGenerateCombinations}
                        className="px-3 py-1.5 rounded-lg bg-primary text-on-primary text-xs font-semibold hover:opacity-90 flex items-center gap-1 shadow-xs"
                      >
                        <span className="material-symbols-outlined text-sm">magic_button</span>
                        Tự động sinh tổ hợp
                      </button>
                      {variantRows.length > 0 && (
                        <>
                          <button
                            type="button"
                            onClick={handleApplyBulkPrice}
                            className="px-2.5 py-1.5 rounded-lg bg-surface-container-high text-xs font-medium hover:bg-surface-container-highest text-on-surface"
                          >
                            Áp giá tất cả
                          </button>
                          <button
                            type="button"
                            onClick={handleApplyBulkQuantity}
                            className="px-2.5 py-1.5 rounded-lg bg-surface-container-high text-xs font-medium hover:bg-surface-container-highest text-on-surface"
                          >
                            Áp tồn tất cả
                          </button>
                        </>
                      )}
                    </div>
                  </div>

                  {variantRows.map((row, index) => (
                    <div
                      key={row.id}
                      className="p-4 rounded-xl bg-surface-container-low border border-outline-variant/30 space-y-4"
                    >
                      <div className="flex items-center justify-between">
                        <h3 className="text-sm font-bold text-on-surface">
                          Phiên bản {index + 1}
                        </h3>

                        {variantRows.length > 1 && (
                          <button
                            type="button"
                            onClick={() => handleRemoveVariant(row.id)}
                            className="text-xs text-error hover:underline flex items-center gap-1"
                          >
                            <span className="material-symbols-outlined text-sm">
                              delete
                            </span>
                            Xóa phiên bản
                          </button>
                        )}
                      </div>

                      {/* Thuộc tính */}
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        {categoryAttributes.map((attribute) => {
                          const selectedValue =
                            row.attribute_value_ids[attribute.id] || ''

                          const selectedOption = attribute.values?.find(
                            (value) => String(value.id) === String(selectedValue),
                          )

                          return (
                            <div key={attribute.id} className="space-y-1.5">
                              <label className="text-xs font-semibold text-on-surface-variant">
                                {attribute.name} *
                              </label>

                              <select
                                value={selectedValue}
                                onChange={(e) =>
                                  handleVariantAttributeChange(
                                    row.id,
                                    attribute.id,
                                    e.target.value,
                                  )
                                }
                                className="w-full bg-surface-container text-on-surface rounded-lg px-3 py-2 text-sm border border-outline-variant/50 focus:outline-none focus:ring-2 focus:ring-primary"
                              >
                                <option value="">
                                  -- Chọn {attribute.name} --
                                </option>

                                {(attribute.values || []).map((value) => (
                                  <option key={value.id} value={value.id}>
                                    {value.value}
                                  </option>
                                ))}
                              </select>

                              {attribute.type === 'color' &&
                                selectedOption?.color_code && (
                                  <div className="flex items-center gap-2 text-xs text-on-surface-variant">
                                    <span
                                      className="w-4 h-4 rounded-full border border-outline-variant"
                                      style={{
                                        backgroundColor: selectedOption.color_code,
                                      }}
                                    />
                                    {selectedOption.value}
                                  </div>
                                )}
                            </div>
                          )
                        })}
                      </div>

                      {/* Giá và kho */}
                      <div className="pt-3 border-t border-outline-variant/20">
                        <h4 className="text-xs font-bold text-on-surface mb-3">
                          Giá bán và tồn kho của phiên bản
                        </h4>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div>
                            <label className="text-xs text-on-surface-variant">
                              Giá bán (VNĐ) *
                            </label>
                            <input
                              type="number"
                              min="0"
                              value={row.price}
                              onChange={(e) =>
                                handleVariantFieldChange(
                                  row.id,
                                  'price',
                                  e.target.value,
                                )
                              }
                              placeholder="Ví dụ: 25000000"
                              className="w-full mt-1 bg-surface-container text-on-surface rounded-lg px-3 py-2 text-sm border border-outline-variant/50 focus:outline-none focus:ring-2 focus:ring-primary"
                            />
                          </div>

                          <div>
                            <label className="text-xs text-on-surface-variant">
                              Giá niêm yết (VNĐ)
                            </label>
                            <input
                              type="number"
                              min="0"
                              value={row.compare_price}
                              onChange={(e) =>
                                handleVariantFieldChange(
                                  row.id,
                                  'compare_price',
                                  e.target.value,
                                )
                              }
                              placeholder="Ví dụ: 27000000"
                              className="w-full mt-1 bg-surface-container text-on-surface rounded-lg px-3 py-2 text-sm border border-outline-variant/50 focus:outline-none focus:ring-2 focus:ring-primary"
                            />
                          </div>

                          <div>
                            <label className="text-xs text-on-surface-variant">
                              Giá vốn (VNĐ)
                            </label>
                            <input
                              type="number"
                              min="0"
                              value={row.cost_price}
                              onChange={(e) =>
                                handleVariantFieldChange(
                                  row.id,
                                  'cost_price',
                                  e.target.value,
                                )
                              }
                              placeholder="Ví dụ: 22000000"
                              className="w-full mt-1 bg-surface-container text-on-surface rounded-lg px-3 py-2 text-sm border border-outline-variant/50 focus:outline-none focus:ring-2 focus:ring-primary"
                            />
                          </div>

                          <div>
                            <label className="text-xs text-on-surface-variant">
                              Số lượng nhập kho ban đầu *
                            </label>
                            <input
                              type="number"
                              min="0"
                              value={row.quantity}
                              onChange={(e) =>
                                handleVariantFieldChange(
                                  row.id,
                                  'quantity',
                                  e.target.value,
                                )
                              }
                              className="w-full mt-1 bg-surface-container text-on-surface rounded-lg px-3 py-2 text-sm border border-outline-variant/50 focus:outline-none focus:ring-2 focus:ring-primary"
                            />
                          </div>

                          <div>
                            <label className="text-xs text-on-surface-variant">
                              Ngưỡng cảnh báo tồn kho
                            </label>
                            <input
                              type="number"
                              min="0"
                              value={row.min_stock}
                              onChange={(e) =>
                                handleVariantFieldChange(
                                  row.id,
                                  'min_stock',
                                  e.target.value,
                                )
                              }
                              className="w-full mt-1 bg-surface-container text-on-surface rounded-lg px-3 py-2 text-sm border border-outline-variant/50 focus:outline-none focus:ring-2 focus:ring-primary"
                            />
                          </div>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {variantFormError && (
                <p className="text-sm text-error">{variantFormError}</p>
              )}

              <button
                type="button"
                onClick={handleAddVariant}
                disabled={loadingAttributes || categoryAttributes.length === 0}
                className="w-full py-3 rounded-xl border border-dashed border-primary/50 text-primary hover:bg-primary/5 disabled:opacity-40 disabled:cursor-not-allowed text-sm font-semibold flex items-center justify-center gap-2 transition-colors"
              >
                <span className="material-symbols-outlined text-lg">
                  add_circle
                </span>
                Thêm biến thể
              </button>

              <p className="text-[11px] text-on-surface-variant">
                Mã SKU sẽ được hệ thống tự động tạo dựa trên các thuộc tính của
                từng phiên bản.
              </p>
            </section>
          )}
          {/* Section 4: Variants Overview (Edit Mode Only) */}
          {isEdit && variants.length > 0 && (
            <section className="bg-surface-container-high rounded-2xl p-5 sm:p-6 border border-outline-variant/30 shadow-xs space-y-4">
              <div className="flex items-center justify-between pb-2 border-b border-outline-variant/20">
                <div className="flex items-center gap-2">
                  <span className="material-symbols-outlined text-primary text-xl">layers</span>
                  <div>
                    <h2 className="text-base font-bold text-on-surface">Các phiên bản cấu hình (Variants)</h2>
                    <p className="text-xs text-on-surface-variant">
                      Tổng cộng {variants.length} phiên bản SKU được tạo cho sản phẩm này.
                    </p>
                  </div>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="bg-surface-container-low text-on-surface-variant uppercase text-[10px] tracking-wider border-b border-outline-variant/20">
                    <tr>
                      <th className="px-3 py-2.5">Phiên bản</th>
                      <th className="px-3 py-2.5">SKU</th>
                      <th className="px-3 py-2.5 text-right">Giá bán</th>
                      <th className="px-3 py-2.5 text-right">Giá so sánh</th>
                      <th className="px-3 py-2.5 text-right">Tồn kho</th>
                      <th className="px-3 py-2.5 text-center">Trạng thái</th>
                      <th className="px-3 py-2.5 text-right">Thao tác</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-outline-variant/10">
                    {variants.map((v) => (
                      <tr key={v.id} className="hover:bg-surface-container-low/50">
                        <td className="px-3 py-2 font-medium text-on-surface">
                          {v.option_signature || `Phiên bản #${v.id}`}
                        </td>
                        <td className="px-3 py-2 font-mono text-outline">{v.sku || '—'}</td>
                        <td className="px-3 py-2 text-right font-semibold text-primary">
                          {Number(v.price || 0).toLocaleString('vi-VN')} đ
                        </td>
                        <td className="px-3 py-2 text-right text-outline">
                          {v.compare_price
                            ? `${Number(v.compare_price).toLocaleString('vi-VN')} đ`
                            : '—'}
                        </td>
                        <td className="min-w-32 px-3 py-2">
                          <Input
                            aria-label={`Tồn kho ${v.option_signature || v.sku || v.id}`}
                            type="number"
                            min="0"
                            value={variantQuantities[v.id] ?? String(v.inventory?.on_hand_quantity ?? 0)}
                            onChange={(event) => handleVariantQuantityChange(v.id, event.target.value)}
                          />
                        </td>
                        <td className="px-3 py-2 text-center">
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                              v.is_active !== false && v.status !== 'inactive'
                                ? 'bg-success/10 text-success'
                                : 'bg-error/10 text-error'
                            }`}
                          >
                            {v.is_active !== false && v.status !== 'inactive'
                              ? 'Đang bán'
                              : 'Ngừng bán'}
                          </span>
                        </td>
                        <td className="px-3 py-2 text-right">
                          {v.is_active !== false && v.status !== 'inactive' ? (
                            <button
                              type="button"
                              onClick={() => handleDeactivateVariant(v.id)}
                              className="text-[11px] text-error hover:underline font-medium"
                            >
                              Ngừng bán
                            </button>
                          ) : (
                            <span className="text-[11px] text-outline">Đã ngừng</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}
        </div>

        {/* ── RIGHT COLUMN (Sidebar Attributes: 4/12) ── */}
        <div className="lg:col-span-4 space-y-6 lg:sticky lg:top-20">
          {/* Card 1: Status & Visibility */}
          <div className="bg-surface-container-high rounded-2xl p-5 border border-outline-variant/30 shadow-xs space-y-3">
            <h3 className="text-sm font-bold text-on-surface flex items-center gap-1.5 pb-2 border-b border-outline-variant/20">
              <span className="material-symbols-outlined text-primary text-base">toggle_on</span>
              Trạng thái kinh doanh
            </h3>
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-on-surface-variant">Trạng thái bán</label>
              <select
                value={form.status}
                onChange={(e) => handleFieldChange('status', e.target.value)}
                className="w-full bg-surface-container-low text-on-surface rounded-xl px-3.5 py-2.5 text-sm border border-outline-variant/50 focus:outline-none focus:ring-2 focus:ring-primary cursor-pointer"
              >
                <option value="active">Đang bán (Hiển thị ngay cho khách hàng)</option>
                <option value="draft">Bản nháp (Chỉ quản trị viên xem được)</option>
                <option value="inactive">Tạm ẩn (Tạm ngưng kinh doanh)</option>
                <option value="out_of_stock">Hết hàng (Hiển thị nhãn hết hàng)</option>
              </select>
            </div>
          </div>

          {/* Card 2: Organization (Brand & Category) */}
          <div className="bg-surface-container-high rounded-2xl p-5 border border-outline-variant/30 shadow-xs space-y-4">
            <h3 className="text-sm font-bold text-on-surface flex items-center gap-1.5 pb-2 border-b border-outline-variant/20">
              <span className="material-symbols-outlined text-primary text-base">category</span>
              Phân loại sản phẩm
            </h3>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label className="text-xs font-medium text-on-surface-variant">Thương hiệu</label>
                <Link to="/admin/brands" className="text-[11px] text-primary hover:underline">
                  + Thêm mới
                </Link>
              </div>
              <select
                value={form.brand_id}
                onChange={(e) => handleFieldChange('brand_id', e.target.value)}
                className="w-full bg-surface-container-low text-on-surface rounded-xl px-3.5 py-2.5 text-sm border border-outline-variant/50 focus:outline-none focus:ring-2 focus:ring-primary cursor-pointer"
              >
                <option value="">-- Chọn thương hiệu --</option>
                {brands.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label className="text-xs font-medium text-on-surface-variant">Danh mục</label>
                <Link to="/admin/categories" className="text-[11px] text-primary hover:underline">
                  + Thêm mới
                </Link>
              </div>
              <select
                value={form.category_id}
                onChange={(e) => handleFieldChange('category_id', e.target.value)}
                className="w-full bg-surface-container-low text-on-surface rounded-xl px-3.5 py-2.5 text-sm border border-outline-variant/50 focus:outline-none focus:ring-2 focus:ring-primary cursor-pointer"
              >
                <option value="">-- Chọn danh mục --</option>
                {hierarchicalCategories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {`${'— '.repeat(c._depth)}${c.name}`}
                  </option>
                ))}
              </select>
            </div>
          </div>

                    {/* Card 3: Pricing & Inventory - Edit Mode Only */}
          {isEdit && variants.length <= 1 && (
            <div className="bg-surface-container-high rounded-2xl p-5 border border-outline-variant/30 shadow-xs space-y-4">
            <h3 className="text-sm font-bold text-on-surface flex items-center gap-1.5 pb-2 border-b border-outline-variant/20">
              <span className="material-symbols-outlined text-primary text-base">payments</span>
              Giá bán & Tồn kho
            </h3>

            <div className="space-y-3">
              <Input
                label="Giá bán (VNĐ)"
                type="number"
                min="0"
                value={form.price}
                onChange={(e) => handleFieldChange('price', e.target.value)}
                placeholder="Ví dụ: 15990000"
                error={errors.price?.[0]}
                required
              />

              <Input
                label="Giá niêm yết / So sánh (VNĐ)"
                type="number"
                min="0"
                value={form.compare_price}
                onChange={(e) => handleFieldChange('compare_price', e.target.value)}
                placeholder="Để trống nếu không giảm giá"
                error={errors.compare_price?.[0]}
              />
              {Number(form.compare_price) > 0 && Number(form.price) > 0 && Number(form.compare_price) > Number(form.price) && (
                <p className="text-[11px] font-semibold text-secondary">
                  Mức giảm tự động: -{Math.round(((Number(form.compare_price) - Number(form.price)) / Number(form.compare_price)) * 100)}%
                </p>
              )}

              <Input
                label="Số lượng tồn kho ban đầu"
                type="number"
                min="0"
                value={form.stock_quantity}
                onChange={(e) => handleFieldChange('stock_quantity', e.target.value)}
                placeholder="0"
                error={errors.stock_quantity?.[0]}
                required
              />
            </div>
          </div>
          )}
          {/* Card 4: Metadata (Edit mode only) */}
          {isEdit && initialData && (
            <div className="bg-surface-container-high rounded-2xl p-5 border border-outline-variant/30 shadow-xs space-y-2.5 text-xs text-on-surface-variant">
              <h3 className="text-sm font-bold text-on-surface flex items-center gap-1.5 pb-2 border-b border-outline-variant/20">
                <span className="material-symbols-outlined text-primary text-base">badge</span>
                Thông tin hệ thống
              </h3>
              <div className="flex justify-between py-1 border-b border-outline-variant/10">
                <span>Mã sản phẩm (ID):</span>
                <span className="font-mono font-bold text-on-surface">#{initialData.id}</span>
              </div>
              <div className="flex justify-between py-1 border-b border-outline-variant/10">
                <span>Ngày tạo:</span>
                <span>
                  {initialData.created_at
                    ? new Date(initialData.created_at).toLocaleDateString('vi-VN')
                    : '—'}
                </span>
              </div>
              <div className="flex justify-between py-1 border-b border-outline-variant/10">
                <span>Cập nhật lần cuối:</span>
                <span>
                  {initialData.updated_at
                    ? new Date(initialData.updated_at).toLocaleDateString('vi-VN')
                    : '—'}
                </span>
              </div>
              <div className="flex justify-between py-1">
                <span>Lượt đánh giá:</span>
                <span className="font-semibold text-primary">
                  {initialData.reviews_count ?? 0} đánh giá
                </span>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* ── STICKY BOTTOM ACTION BAR ── */}
      <div className="fixed bottom-0 left-0 right-0 z-40 bg-surface-container-high/95 backdrop-blur-md border-t border-outline-variant/30 py-3.5 px-6 shadow-lg">
        <div className="max-w-7xl mx-auto flex items-center justify-between gap-4">
          <div className="flex items-center gap-2 text-xs sm:text-sm">
            {isDirty ? (
              <span className="flex items-center gap-1.5 text-amber-500 font-medium">
                <span className="material-symbols-outlined text-base">edit_note</span>
                <span className="hidden sm:inline">Bạn có thay đổi chưa lưu</span>
              </span>
            ) : (
              <span className="flex items-center gap-1.5 text-outline">
                <span className="material-symbols-outlined text-base">check_circle</span>
                <span className="hidden sm:inline">Tất cả thay đổi đã được đồng bộ</span>
              </span>
            )}
          </div>

          <div className="flex items-center gap-3">
            <Button
              type="button"
              variant="outline"
              onClick={handleCancelClick}
              disabled={submitting}
              className="cursor-pointer"
            >
              Hủy bỏ
            </Button>
            <Button
              type="submit"
              variant="primary"
              loading={submitting}
              className="flex items-center gap-1.5 shadow-md cursor-pointer"
            >
              <span className="material-symbols-outlined text-base">
                {isEdit ? 'save' : 'add_circle'}
              </span>
              {isEdit ? 'Lưu thay đổi' : 'Tạo sản phẩm'}
            </Button>
          </div>
        </div>
      </div>

      {/* Cancel Confirmation Dialog */}
      <ConfirmModal
        open={showCancelConfirm}
        title="Rời khỏi trang?"
        message="Các thông tin bạn vừa chỉnh sửa chưa được lưu lại. Bạn có chắc chắn muốn hủy bỏ và quay lại danh sách sản phẩm không?"
        confirmText="Đồng ý rời đi"
        cancelText="Tiếp tục chỉnh sửa"
        onConfirm={() => {
          setShowCancelConfirm(false)
          setIsDirty(false)
          if (onCancel) onCancel()
        }}
        onClose={() => setShowCancelConfirm(false)}
      />
    </form>
  )
}
