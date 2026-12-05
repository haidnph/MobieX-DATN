// src/features/admin/product/DynamicVariantBuilder.jsx
// Dynamic Product Attributes & Cartesian Variant Generator for MobieX Admin.

import { useMemo, useState } from 'react'
import { Button, Input, Icon, Badge } from '../../../design-system'

const MAX_COMBINATIONS = 100
const WARN_COMBINATIONS_THRESHOLD = 24

export function buildAttributeSignature(attributes = []) {
  return [...attributes]
    .map((a) => `${String(a.name || '').trim().toLowerCase()}:${String(a.value || '').trim().toLowerCase()}`)
    .sort()
    .join('|')
}

export function computeCartesianCombinations(groups = []) {
  const active = groups.filter((g) => g.name.trim() !== '' && g.values.length > 0)
  if (active.length === 0) return []

  let acc = [[]]
  for (const group of active) {
    const next = []
    for (const combo of acc) {
      for (const val of group.values) {
        next.push([...combo, { name: group.name.trim(), value: val }])
      }
    }
    acc = next
  }
  return acc
}

export default function DynamicVariantBuilder({
  isEdit = false,
  attributeGroups,
  setAttributeGroups,
  generatedVariants,
  setGeneratedVariants,
  existingVariants = [],
  existingEdits = {},
  onExistingVariantChange,
  onDeactivateVariant,
  defaultPrice = '',
  defaultComparePrice = '',
  errorMessage = '',
  onDirty,
}) {
  const [previewCombos, setPreviewCombos] = useState(null)
  const [editingChip, setEditingChip] = useState(null) // { groupId, index, value }
  const [bulkPrice, setBulkPrice] = useState('')
  const [bulkQuantity, setBulkQuantity] = useState('')
  const [localError, setLocalError] = useState('')

  const existingSignatures = useMemo(() => {
    const set = new Set()
    existingVariants.forEach((v) => {
      const attrs = (v.attribute_values || v.attributeValues || []).map((av) => ({
        name: av.attribute?.name || '',
        value: av.value || '',
      }))
      if (attrs.length > 0) {
        set.add(buildAttributeSignature(attrs))
      }
    })
    generatedVariants.forEach((gv) => {
      if (gv.attributes?.length) {
        set.add(buildAttributeSignature(gv.attributes))
      }
    })
    return set
  }, [existingVariants, generatedVariants])

  const activeGroups = useMemo(
    () => attributeGroups.filter((g) => g.name.trim() !== '' && g.values.length > 0),
    [attributeGroups],
  )

  const expectedCount = useMemo(
    () => (activeGroups.length > 0 ? activeGroups.reduce((acc, g) => acc * g.values.length, 1) : 0),
    [activeGroups],
  )

  const addAttributeGroup = () => {
    setAttributeGroups((prev) => [
      ...prev,
      { id: `attr-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, name: '', values: [], draftInput: '' },
    ])
    setPreviewCombos(null)
    setLocalError('')
    onDirty?.()
  }

  const removeAttributeGroup = (groupId) => {
    setAttributeGroups((prev) => prev.filter((g) => g.id !== groupId))
    setPreviewCombos(null)
    setLocalError('')
    onDirty?.()
  }

  const updateGroupName = (groupId, name) => {
    setAttributeGroups((prev) => prev.map((g) => (g.id === groupId ? { ...g, name } : g)))
    setPreviewCombos(null)
    setLocalError('')
    onDirty?.()
  }

  const updateDraftInput = (groupId, draftInput) => {
    setAttributeGroups((prev) => prev.map((g) => (g.id === groupId ? { ...g, draftInput } : g)))
  }

  const commitValuesToGroup = (groupId, rawText) => {
    const tokens = String(rawText || '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)

    if (tokens.length === 0) return

    setAttributeGroups((prev) =>
      prev.map((g) => {
        if (g.id !== groupId) return g
        const existingLower = new Set(g.values.map((v) => v.toLowerCase()))
        const added = []
        for (const token of tokens) {
          if (!existingLower.has(token.toLowerCase())) {
            existingLower.add(token.toLowerCase())
            added.push(token)
          }
        }
        return {
          ...g,
          values: [...g.values, ...added],
          draftInput: '',
        }
      }),
    )
    setPreviewCombos(null)
    setLocalError('')
    onDirty?.()
  }

  const removeChip = (groupId, idx) => {
    setAttributeGroups((prev) =>
      prev.map((g) =>
        g.id === groupId ? { ...g, values: g.values.filter((_, i) => i !== idx) } : g,
      ),
    )
    setPreviewCombos(null)
    onDirty?.()
  }

  const saveChipEdit = () => {
    if (!editingChip) return
    const nextVal = editingChip.value.trim()
    if (!nextVal) {
      setEditingChip(null)
      return
    }
    setAttributeGroups((prev) =>
      prev.map((g) => {
        if (g.id !== editingChip.groupId) return g
        const duplicate = g.values.some(
          (v, idx) => idx !== editingChip.index && v.toLowerCase() === nextVal.toLowerCase(),
        )
        if (duplicate) return g
        return {
          ...g,
          values: g.values.map((v, idx) => (idx === editingChip.index ? nextVal : v)),
        }
      }),
    )
    setEditingChip(null)
    setPreviewCombos(null)
    onDirty?.()
  }

  const handleOpenPreview = () => {
    setLocalError('')
    const hasEmptyNameGroup = attributeGroups.some((g) => g.values.length > 0 && g.name.trim() === '')
    if (hasEmptyNameGroup) {
      setLocalError('Vui lòng nhập tên cho tất cả các nhóm thuộc tính có giá trị.')
      return
    }
    if (activeGroups.length === 0) {
      setLocalError('Vui lòng thêm ít nhất 1 thuộc tính và 1 giá trị để sinh tổ hợp.')
      return
    }

    const nameSet = new Set(activeGroups.map((g) => g.name.trim().toLowerCase()))
    if (nameSet.size !== activeGroups.length) {
      setLocalError('Tên các nhóm thuộc tính không được trùng nhau.')
      return
    }

    if (expectedCount > MAX_COMBINATIONS) {
      setLocalError(`Số tổ hợp dự kiến (${expectedCount}) vượt quá giới hạn tối đa ${MAX_COMBINATIONS}. Vui lòng giảm bớt giá trị.`)
      return
    }

    const combos = computeCartesianCombinations(activeGroups)
    const preview = combos.map((attrs) => {
      const key = buildAttributeSignature(attrs)
      const exists = existingSignatures.has(key)
      return {
        key,
        attributes: attrs,
        label: attrs.map((a) => `${a.name}: ${a.value}`).join(' | '),
        alreadyExists: exists,
        checked: !exists,
      }
    })
    setPreviewCombos(preview)
  }

  const handleConfirmGenerate = () => {
    if (!previewCombos) return
    const chosen = previewCombos.filter((c) => c.checked && !c.alreadyExists)
    if (chosen.length === 0) {
      setLocalError('Vui lòng chọn ít nhất một tổ hợp mới để sinh biến thể.')
      return
    }

    const newRows = chosen.map((c) => ({
      id: `gen-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      attributes: c.attributes,
      label: c.label,
      sku: '',
      price: bulkPrice || defaultPrice || '',
      compare_price: defaultComparePrice || '',
      cost_price: '',
      quantity: bulkQuantity || '0',
      min_stock: '3',
      is_active: true,
    }))

    setGeneratedVariants((prev) => [...prev, ...newRows])
    setPreviewCombos(null)
    setLocalError('')
    onDirty?.()
  }

  const handleGeneratedFieldChange = (rowId, field, value) => {
    setGeneratedVariants((prev) => prev.map((r) => (r.id === rowId ? { ...r, [field]: value } : r)))
    onDirty?.()
  }

  const handleRemoveGenerated = (rowId) => {
    setGeneratedVariants((prev) => prev.filter((r) => r.id !== rowId))
    onDirty?.()
  }

  const applyBulkPrice = (overwriteAll = false) => {
    if (bulkPrice === '' || Number(bulkPrice) < 0) return
    setGeneratedVariants((prev) =>
      prev.map((r) => (overwriteAll || r.price === '' ? { ...r, price: bulkPrice } : r)),
    )
    onDirty?.()
  }

  const applyBulkQuantity = (overwriteAll = false) => {
    if (bulkQuantity === '' || Number(bulkQuantity) < 0) return
    setGeneratedVariants((prev) =>
      prev.map((r) => (overwriteAll || r.quantity === '' || r.quantity === '0' ? { ...r, quantity: bulkQuantity } : r)),
    )
    onDirty?.()
  }

  const selectedPreviewCount = previewCombos
    ? previewCombos.filter((c) => c.checked && !c.alreadyExists).length
    : 0

  return (
    <section className="bg-surface-container-high rounded-2xl p-5 sm:p-6 border border-outline-variant/30 shadow-xs space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-outline-variant/20">
        <div className="flex items-center gap-2.5">
          <Icon name="layers" className="text-primary text-xl" />
          <div>
            <h2 className="text-base font-bold text-on-surface">
              Cấu hình thuộc tính động & Biến thể sản phẩm
            </h2>
            <p className="text-xs text-on-surface-variant">
              Tự do tạo thuộc tính (Màu sắc, RAM, Dung lượng, CPU, Chất liệu...) và sinh tổ hợp biến thể tự động.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Badge variant="info" size="sm">
            {existingVariants.length + generatedVariants.length} biến thể
          </Badge>
          <Button type="button" variant="primary" size="sm" leftIcon="add" onClick={addAttributeGroup}>
            Thêm thuộc tính
          </Button>
        </div>
      </div>

      {/* Dynamic Attribute Groups */}
      {attributeGroups.length === 0 ? (
        <div className="p-4 rounded-xl bg-surface-container-low border border-dashed border-outline-variant/40 text-xs text-on-surface-variant flex flex-wrap items-center justify-between gap-3">
          <span>
            Sản phẩm chưa có nhóm thuộc tính động nào. Bấm <strong>Thêm thuộc tính</strong> để cấu hình nhiều phiên bản, hoặc giữ nguyên giá/tồn kho đơn giản bên trên.
          </span>
          <Button type="button" variant="outline" size="xs" leftIcon="add" onClick={addAttributeGroup}>
            + Thêm thuộc tính đầu tiên
          </Button>
        </div>
      ) : (
        <div className="space-y-3">
          {attributeGroups.map((group, idx) => (
            <div
              key={group.id}
              className="p-4 rounded-xl bg-surface-container-low border border-outline-variant/30 space-y-3"
            >
              <div className="flex flex-wrap items-center gap-3">
                <div className="flex-1 min-w-[200px]">
                  <Input
                    label={`Tên thuộc tính #${idx + 1}`}
                    placeholder="Ví dụ: Màu sắc, RAM, Dung lượng, CPU..."
                    value={group.name}
                    onChange={(e) => updateGroupName(group.id, e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault()
                        e.stopPropagation()
                      }
                    }}
                  />
                </div>
                <div className="pt-5">
                  <Button
                    type="button"
                    variant="danger"
                    size="xs"
                    leftIcon="delete"
                    onClick={() => removeAttributeGroup(group.id)}
                  >
                    Xóa thuộc tính
                  </Button>
                </div>
              </div>

              {/* Value Chips */}
              <div className="space-y-2">
                <label className="text-xs font-semibold text-on-surface-variant block">
                  Giá trị thuộc tính (nhấn Enter hoặc dấu phẩy `,` để thêm nhanh)
                </label>

                {group.values.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {group.values.map((val, vIdx) => {
                      const isEditingThis =
                        editingChip && editingChip.groupId === group.id && editingChip.index === vIdx
                      if (isEditingThis) {
                        return (
                          <div key={`${val}-${vIdx}`} className="inline-flex items-center gap-1">
                            <input
                              type="text"
                              autoFocus
                              value={editingChip.value}
                              onChange={(e) =>
                                setEditingChip((prev) => ({ ...prev, value: e.target.value }))
                              }
                              onBlur={saveChipEdit}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.preventDefault()
                                  saveChipEdit()
                                } else if (e.key === 'Escape') {
                                  setEditingChip(null)
                                }
                              }}
                              className="px-2 py-0.5 text-xs rounded-lg border border-primary bg-surface text-on-surface w-28"
                            />
                          </div>
                        )
                      }
                      return (
                        <span
                          key={`${val}-${vIdx}`}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-primary/10 text-primary border border-primary/25 text-xs font-semibold"
                        >
                          <button
                            type="button"
                            title="Nhấn để sửa giá trị"
                            onClick={() => setEditingChip({ groupId: group.id, index: vIdx, value: val })}
                            className="hover:underline cursor-pointer"
                          >
                            {val}
                          </button>
                          <button
                            type="button"
                            aria-label={`Xóa giá trị ${val}`}
                            onClick={() => removeChip(group.id, vIdx)}
                            className="text-primary/70 hover:text-error font-bold cursor-pointer leading-none"
                          >
                            ×
                          </button>
                        </span>
                      )
                    })}
                  </div>
                )}

                <div className="flex gap-2">
                  <input
                    type="text"
                    placeholder="Nhập giá trị (vd: Đen, Trắng, Bạc) rồi nhấn Enter hoặc dấu phẩy..."
                    value={group.draftInput}
                    onChange={(e) => {
                      const val = e.target.value
                      if (val.includes(',')) {
                        commitValuesToGroup(group.id, val)
                      } else {
                        updateDraftInput(group.id, val)
                      }
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault()
                        e.stopPropagation()
                        if (!e.nativeEvent?.isComposing) {
                          commitValuesToGroup(group.id, group.draftInput)
                        }
                      }
                    }}
                    className="flex-1 rounded-xl border border-outline-variant/50 bg-surface px-3 py-2 text-xs text-on-surface focus:outline-none focus:ring-2 focus:ring-primary"
                  />
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={() => commitValuesToGroup(group.id, group.draftInput)}
                  >
                    Thêm giá trị
                  </Button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Generator Controls */}
      {attributeGroups.length > 0 && (
        <div className="p-4 rounded-xl bg-surface-container border border-primary/25 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-bold text-primary">
              <Icon name="auto_fix_high" size="sm" />
              <span>Bộ sinh tổ hợp Cartesian Product</span>
            </div>
            <span className="text-xs font-semibold text-on-surface">
              Số biến thể dự kiến: <strong className="text-primary">{expectedCount}</strong>
            </span>
          </div>

          {expectedCount > WARN_COMBINATIONS_THRESHOLD && expectedCount <= MAX_COMBINATIONS && (
            <div className="p-2.5 rounded-lg bg-amber-500/10 border border-amber-500/30 text-xs text-amber-800 dark:text-amber-200">
              Cảnh báo: Số lượng tổ hợp dự kiến khá lớn ({expectedCount} biến thể). Bạn có thể bỏ chọn những tổ hợp không kinh doanh ở bước xem trước.
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="primary"
              size="sm"
              leftIcon="magic_button"
              onClick={handleOpenPreview}
              disabled={expectedCount === 0}
            >
              Tự động sinh tổ hợp ({expectedCount})
            </Button>
          </div>
        </div>
      )}

      {/* Preview Combinations Modal/Panel */}
      {previewCombos && (
        <div className="p-4 rounded-xl bg-surface-container border-2 border-primary/40 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-on-surface">
                Xem trước tổ hợp ({selectedPreviewCount}/{previewCombos.length} tổ hợp mới được chọn)
              </h3>
              <p className="text-xs text-on-surface-variant">
                Bỏ chọn các tổ hợp không tồn tại trong thực tế trước khi xác nhận sinh biến thể.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="xs"
                onClick={() =>
                  setPreviewCombos((prev) =>
                    prev.map((c) => (c.alreadyExists ? c : { ...c, checked: true })),
                  )
                }
              >
                Chọn tất cả mới
              </Button>
              <Button
                type="button"
                variant="outline"
                size="xs"
                onClick={() =>
                  setPreviewCombos((prev) => prev.map((c) => ({ ...c, checked: false })))
                }
              >
                Bỏ chọn hết
              </Button>
            </div>
          </div>

          <div className="max-h-64 overflow-y-auto divide-y divide-outline-variant/15 rounded-lg border border-outline-variant/30 bg-surface">
            {previewCombos.map((combo) => (
              <label
                key={combo.key}
                className={`flex items-center justify-between gap-3 px-3 py-2 text-xs ${
                  combo.alreadyExists ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer hover:bg-surface-container-low'
                }`}
              >
                <div className="flex items-center gap-2.5">
                  <input
                    type="checkbox"
                    disabled={combo.alreadyExists}
                    checked={combo.checked}
                    onChange={(e) =>
                      setPreviewCombos((prev) =>
                        prev.map((c) => (c.key === combo.key ? { ...c, checked: e.target.checked } : c)),
                      )
                    }
                    className="rounded text-primary focus:ring-primary"
                  />
                  <span className="font-medium text-on-surface">{combo.label}</span>
                </div>
                {combo.alreadyExists && (
                  <Badge variant="neutral" size="xs">
                    Đã tồn tại
                  </Badge>
                )}
              </label>
            ))}
          </div>

          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" size="sm" onClick={() => setPreviewCombos(null)}>
              Hủy
            </Button>
            <Button type="button" variant="primary" size="sm" onClick={handleConfirmGenerate}>
              Xác nhận sinh {selectedPreviewCount} biến thể
            </Button>
          </div>
        </div>
      )}

      {/* Existing Saved Variants (Edit Mode) */}
      {isEdit && existingVariants.length > 0 && (
        <div className="space-y-3">
          <h3 className="text-xs font-bold uppercase tracking-wider text-on-surface-variant">
            Biến thể hiện có ({existingVariants.length})
          </h3>
          <div className="overflow-x-auto rounded-xl border border-outline-variant/25 bg-surface">
            <table className="w-full text-xs text-left">
              <thead className="bg-surface-container-low text-on-surface-variant uppercase text-[10px] tracking-wider border-b border-outline-variant/20">
                <tr>
                  <th className="px-3 py-2.5">Tổ hợp thuộc tính</th>
                  <th className="px-3 py-2.5">SKU</th>
                  <th className="px-3 py-2.5">Giá bán (VNĐ)</th>
                  <th className="px-3 py-2.5">Giá so sánh</th>
                  <th className="px-3 py-2.5">Tồn kho</th>
                  <th className="px-3 py-2.5 text-center">Trạng thái</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-outline-variant/10">
                {existingVariants.map((v) => {
                  const rowState = existingEdits[v.id] || {}
                  const active = rowState.is_active ?? (v.is_active !== false && v.status !== 'inactive')
                  return (
                    <tr key={v.id} className="hover:bg-surface-container-low/50">
                      <td className="px-3 py-2 font-medium text-on-surface">
                        {v.option_signature || `Phiên bản #${v.id}`}
                      </td>
                      <td className="px-3 py-2 min-w-36">
                        <input
                          type="text"
                          aria-label={`SKU biến thể ${v.id}`}
                          value={rowState.sku ?? v.sku ?? ''}
                          onChange={(e) => onExistingVariantChange(v.id, 'sku', e.target.value)}
                          className="w-full rounded-lg border border-outline-variant/50 bg-surface-container px-2.5 py-1.5 text-xs font-mono text-on-surface"
                        />
                      </td>
                      <td className="px-3 py-2 min-w-32">
                        <input
                          type="number"
                          min="0"
                          aria-label={`Giá bán biến thể ${v.id}`}
                          value={rowState.price ?? String(v.price ?? 0)}
                          onChange={(e) => onExistingVariantChange(v.id, 'price', e.target.value)}
                          className="w-full rounded-lg border border-outline-variant/50 bg-surface-container px-2.5 py-1.5 text-xs font-semibold text-on-surface"
                        />
                      </td>
                      <td className="px-3 py-2 min-w-32">
                        <input
                          type="number"
                          min="0"
                          aria-label={`Giá so sánh biến thể ${v.id}`}
                          value={rowState.compare_price ?? (v.compare_price != null ? String(v.compare_price) : '')}
                          onChange={(e) => onExistingVariantChange(v.id, 'compare_price', e.target.value)}
                          className="w-full rounded-lg border border-outline-variant/50 bg-surface-container px-2.5 py-1.5 text-xs text-on-surface"
                        />
                      </td>
                      <td className="px-3 py-2 min-w-24">
                        <input
                          type="number"
                          min="0"
                          aria-label={`Tồn kho ${v.option_signature || v.sku || v.id}`}
                          value={rowState.quantity ?? String(v.inventory?.on_hand_quantity ?? 0)}
                          onChange={(e) => onExistingVariantChange(v.id, 'quantity', e.target.value)}
                          className="w-full rounded-lg border border-outline-variant/50 bg-surface-container px-2.5 py-1.5 text-xs text-on-surface"
                        />
                      </td>
                      <td className="px-3 py-2 text-center">
                        <button
                          type="button"
                          onClick={() => {
                            if (active && onDeactivateVariant && existingVariants.length > 1) {
                              onExistingVariantChange(v.id, 'is_active', false)
                            } else {
                              onExistingVariantChange(v.id, 'is_active', !active)
                            }
                          }}
                          className={`px-2.5 py-1 rounded-full text-[11px] font-semibold cursor-pointer ${
                            active ? 'bg-success/15 text-success' : 'bg-error/15 text-error'
                          }`}
                        >
                          {active ? 'Đang bán' : 'Ngừng bán'}
                        </button>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Newly Generated Variants List */}
      {generatedVariants.length > 0 && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-xs font-bold uppercase tracking-wider text-on-surface-variant">
              {isEdit ? `Biến thể mới chuẩn bị thêm (${generatedVariants.length})` : `Danh sách biến thể (${generatedVariants.length})`}
            </h3>
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="number"
                min="0"
                placeholder="Giá chung (VNĐ)"
                value={bulkPrice}
                onChange={(e) => setBulkPrice(e.target.value)}
                className="px-2.5 py-1.5 text-xs rounded-lg bg-surface border border-outline-variant/50 text-on-surface w-32"
              />
              <Button type="button" variant="secondary" size="xs" onClick={() => applyBulkPrice(false)}>
                Điền giá ô trống
              </Button>
              <Button type="button" variant="outline" size="xs" onClick={() => applyBulkPrice(true)}>
                Ghi đè giá
              </Button>
              <input
                type="number"
                min="0"
                placeholder="Tồn kho chung"
                value={bulkQuantity}
                onChange={(e) => setBulkQuantity(e.target.value)}
                className="px-2.5 py-1.5 text-xs rounded-lg bg-surface border border-outline-variant/50 text-on-surface w-28"
              />
              <Button type="button" variant="secondary" size="xs" onClick={() => applyBulkQuantity(false)}>
                Điền tồn ô trống
              </Button>
              <Button type="button" variant="outline" size="xs" onClick={() => applyBulkQuantity(true)}>
                Ghi đè tồn
              </Button>
            </div>
          </div>

          <div className="space-y-2.5">
            {generatedVariants.map((row, index) => (
              <div
                key={row.id}
                className="p-4 rounded-xl bg-surface-container-low border border-outline-variant/30 space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-xs font-bold text-on-surface mr-1">#{index + 1}</span>
                    {row.attributes.map((attr) => (
                      <Badge key={`${attr.name}-${attr.value}`} variant="info" size="xs">
                        {attr.name}: {attr.value}
                      </Badge>
                    ))}
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleGeneratedFieldChange(row.id, 'is_active', !row.is_active)}
                      className={`px-2 py-0.5 rounded-full text-[11px] font-semibold cursor-pointer ${
                        row.is_active ? 'bg-success/15 text-success' : 'bg-error/15 text-error'
                      }`}
                    >
                      {row.is_active ? 'Đang bán' : 'Ngừng bán'}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleRemoveGenerated(row.id)}
                      className="text-xs text-error hover:underline flex items-center gap-1 cursor-pointer"
                    >
                      <Icon name="delete" size="xs" />
                      Xóa
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
                  <div>
                    <label className="text-[11px] text-on-surface-variant">SKU (trống = tự sinh)</label>
                    <input
                      type="text"
                      value={row.sku}
                      onChange={(e) => handleGeneratedFieldChange(row.id, 'sku', e.target.value)}
                      placeholder="Tự động sinh"
                      className="w-full mt-1 bg-surface text-on-surface rounded-lg px-2.5 py-1.5 text-xs font-mono border border-outline-variant/50"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] text-on-surface-variant">Giá bán (VNĐ) *</label>
                    <input
                      type="number"
                      min="0"
                      value={row.price}
                      onChange={(e) => handleGeneratedFieldChange(row.id, 'price', e.target.value)}
                      placeholder="25000000"
                      className="w-full mt-1 bg-surface text-on-surface rounded-lg px-2.5 py-1.5 text-xs font-semibold border border-outline-variant/50"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] text-on-surface-variant">Giá niêm yết (VNĐ)</label>
                    <input
                      type="number"
                      min="0"
                      value={row.compare_price}
                      onChange={(e) => handleGeneratedFieldChange(row.id, 'compare_price', e.target.value)}
                      placeholder="Tùy chọn"
                      className="w-full mt-1 bg-surface text-on-surface rounded-lg px-2.5 py-1.5 text-xs border border-outline-variant/50"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] text-on-surface-variant">Tồn kho *</label>
                    <input
                      type="number"
                      min="0"
                      value={row.quantity}
                      onChange={(e) => handleGeneratedFieldChange(row.id, 'quantity', e.target.value)}
                      className="w-full mt-1 bg-surface text-on-surface rounded-lg px-2.5 py-1.5 text-xs border border-outline-variant/50"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] text-on-surface-variant">Ngưỡng cảnh báo</label>
                    <input
                      type="number"
                      min="0"
                      value={row.min_stock}
                      onChange={(e) => handleGeneratedFieldChange(row.id, 'min_stock', e.target.value)}
                      className="w-full mt-1 bg-surface text-on-surface rounded-lg px-2.5 py-1.5 text-xs border border-outline-variant/50"
                    />
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {(localError || errorMessage) && (
        <p role="alert" className="text-sm font-semibold text-error">
          {localError || errorMessage}
        </p>
      )}
    </section>
  )
}
