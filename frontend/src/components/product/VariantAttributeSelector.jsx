import { useMemo } from 'react'
import { Alert, Badge, Button, Icon } from '../../design-system'
import {
  getOptionAvailability,
  getSuggestedCompatibleVariants,
} from '../../utils/variantSelector'

/**
 * E-commerce attribute-grouped product variant selector.
 * Renders each attribute group independently (Color swatches/thumbnails, RAM, Storage, etc.),
 * dynamically reflects cross-attribute availability & stock, and resolves exact backend variants.
 */
export default function VariantAttributeSelector({
  variants = [],
  attributeGroups = [],
  variantAttrLookup,
  selectedOptions = {},
  matchedVariant = null,
  onSelectAttribute,
  onApplyCombination,
}) {
  const suggestions = useMemo(() => {
    if (matchedVariant || !attributeGroups.length) return []
    return getSuggestedCompatibleVariants(
      variants,
      variantAttrLookup,
      attributeGroups,
      selectedOptions,
      3,
    )
  }, [matchedVariant, attributeGroups, variants, variantAttrLookup, selectedOptions])

  if (!variants.length || !attributeGroups.length) {
    return null
  }

  return (
    <div className="space-y-4" data-testid="variant-attribute-selector">
      {attributeGroups.map((group) => {
        const selectedKey = selectedOptions[group.key] || null
        const selectedValueObj = group.values.find((v) => v.key === selectedKey) || null

        return (
          <div
            key={group.key}
            className="space-y-2.5"
            role="radiogroup"
            aria-label={group.label}
            data-attribute-group={group.key}
          >
            {/* Attribute Group Header */}
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs">
                <span className="font-bold uppercase tracking-wider text-on-surface-variant">
                  {group.label}:
                </span>
                <span className="font-bold text-on-surface">
                  {selectedValueObj ? selectedValueObj.label : 'Chưa chọn'}
                </span>
              </div>
              <span className="text-[11px] text-outline">
                {group.values.length} tùy chọn
              </span>
            </div>

            {/* Option Pills */}
            <div className="flex flex-wrap gap-2">
              {group.values.map((val) => {
                const isSelected = selectedKey === val.key
                const availability = getOptionAvailability(
                  variants,
                  variantAttrLookup,
                  attributeGroups,
                  selectedOptions,
                  group.key,
                  val.key,
                )

                const isIncompatible = !availability.matchesOtherSelections
                const isOutOfStock = availability.matchesOtherSelections && !availability.inStockWithOthers

                let stateClasses = ''
                if (isSelected) {
                  if (isIncompatible) {
                    stateClasses =
                      'border-2 border-error/80 bg-error-container/15 text-error ring-2 ring-error/20'
                  } else if (isOutOfStock) {
                    stateClasses =
                      'border-2 border-tertiary/80 bg-tertiary-container/15 text-on-surface ring-2 ring-tertiary/20'
                  } else {
                    stateClasses =
                      'border-2 border-primary bg-primary/10 text-primary ring-2 ring-primary/20 shadow-sm'
                  }
                } else if (isIncompatible) {
                  stateClasses =
                    'border border-dashed border-outline-variant/45 bg-surface-container-lowest/60 text-outline opacity-55 hover:opacity-90 hover:border-outline-variant'
                } else if (isOutOfStock) {
                  stateClasses =
                    'border border-outline-variant/30 bg-surface-container-low text-outline opacity-70 hover:opacity-95 hover:border-outline-variant'
                } else {
                  stateClasses =
                    'border border-outline-variant/40 bg-surface-container text-on-surface hover:border-primary/60 hover:bg-surface-container-high'
                }

                const statusSuffix = isIncompatible
                  ? 'không khả dụng với lựa chọn hiện tại'
                  : isOutOfStock
                    ? 'hết hàng'
                    : 'còn hàng'

                return (
                  <button
                    key={val.key}
                    type="button"
                    role="radio"
                    aria-checked={isSelected}
                    aria-label={`${group.label} ${val.label} (${statusSuffix})`}
                    data-attribute-option={`${group.key}:${val.key}`}
                    data-available={availability.matchesOtherSelections ? 'true' : 'false'}
                    data-in-stock={availability.inStockWithOthers ? 'true' : 'false'}
                    title={
                      isIncompatible
                        ? `${val.label} không khả dụng với lựa chọn hiện tại — nhấn để chuyển đổi`
                        : isOutOfStock
                          ? `${val.label} hiện đã hết hàng`
                          : val.label
                    }
                    onClick={() => onSelectAttribute?.(group.key, val.key)}
                    className={[
                      'group relative inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-semibold transition-all duration-150 cursor-pointer select-none focus:outline-none focus-visible:ring-2 focus-visible:ring-primary',
                      group.type === 'color' ? 'min-h-[42px]' : 'min-w-[76px] justify-center min-h-[38px]',
                      stateClasses,
                    ].join(' ')}
                  >
                    {/* Color swatch dot or variant thumbnail */}
                    {group.type === 'color' && (
                      val.thumbnail ? (
                        <img
                          src={val.thumbnail}
                          alt={val.label}
                          className="w-6 h-6 rounded-md object-cover border border-outline-variant/30 shrink-0"
                        />
                      ) : (
                        <span
                          aria-hidden="true"
                          className="w-4 h-4 rounded-full border border-black/20 dark:border-white/25 shadow-inner shrink-0"
                          style={{ backgroundColor: val.colorCode || '#94a3b8' }}
                        />
                      )
                    )}

                    <span className={isOutOfStock || isIncompatible ? 'line-through decoration-outline/60' : ''}>
                      {val.label}
                    </span>

                    {/* Status tags */}
                    {isIncompatible && (
                      <span className="text-[10px] font-medium text-outline no-underline">
                        (Không có)
                      </span>
                    )}
                    {!isIncompatible && isOutOfStock && (
                      <span className="text-[10px] font-medium text-error/85 no-underline">
                        (Hết)
                      </span>
                    )}

                    {/* Selected checkmark */}
                    {isSelected && !isIncompatible && (
                      <Icon
                        name="check_circle"
                        size="xs"
                        className={isOutOfStock ? 'text-tertiary shrink-0' : 'text-primary shrink-0'}
                      />
                    )}
                  </button>
                )
              })}
            </div>
          </div>
        )
      })}

      {/* Incompatible Combination Warning & One-Click Recovery */}
      {!matchedVariant && (
        <Alert
          variant="warning"
          title="Tổ hợp thuộc tính chưa khả dụng"
          className="!p-3.5"
        >
          <p className="text-xs text-on-surface-variant mb-2">
            Phiên bản bạn vừa chọn không tồn tại trong hệ thống hoặc đã ngừng kinh doanh. Vui lòng chọn tổ hợp khác để xem giá và đặt hàng.
          </p>
          {suggestions.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 pt-1">
              <span className="text-[11px] font-semibold text-on-surface-variant mr-1">
                Phiên bản có sẵn:
              </span>
              {suggestions.map((item) => (
                <Button
                  key={item.variant.id}
                  variant="outline"
                  size="xs"
                  onClick={() => onApplyCombination?.(item.attrs, item.variant)}
                  className="!rounded-lg !border-primary/40 hover:!border-primary hover:!bg-primary/10"
                >
                  <span>{item.label}</span>
                  {!item.inStock && (
                    <Badge variant="error" size="sm" className="ml-1">
                      Hết hàng
                    </Badge>
                  )}
                </Button>
              ))}
            </div>
          )}
        </Alert>
      )}
    </div>
  )
}
