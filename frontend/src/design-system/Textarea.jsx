// src/design-system/Textarea.jsx
// MobieX Standardized Textarea with character counter and auto-resizing hint.

import Icon from './Icon'

/**
 * @param {{
 *   label?: string,
 *   error?: string,
 *   helperText?: string,
 *   maxLength?: number,
 *   rows?: number,
 *   required?: boolean,
 *   className?: string,
 *   textareaClassName?: string,
 *   [key: string]: any
 * }} props
 */
export default function Textarea({
  label,
  error,
  helperText,
  maxLength,
  rows = 3,
  required = false,
  className = '',
  textareaClassName = '',
  id,
  value,
  disabled = false,
  ...rest
}) {
  const textareaId = id || (label ? `textarea-${label.toLowerCase().replace(/\s+/g, '-')}` : undefined)
  const currentLength = typeof value === 'string' ? value.length : 0

  return (
    <div className={['flex flex-col gap-1.5 w-full', className].join(' ')}>
      <div className="flex items-center justify-between">
        {label && (
          <label
            htmlFor={textareaId}
            className="text-xs font-semibold text-on-surface-variant flex items-center gap-1 cursor-pointer select-none"
          >
            <span>{label}</span>
            {required && <span className="text-error font-bold">*</span>}
          </label>
        )}

        {maxLength && (
          <span className="text-[11px] text-outline tabular-nums">
            {currentLength}/{maxLength}
          </span>
        )}
      </div>

      <textarea
        id={textareaId}
        value={value}
        rows={rows}
        maxLength={maxLength}
        disabled={disabled}
        aria-invalid={Boolean(error)}
        className={[
          'w-full bg-surface-container-low text-on-surface placeholder:text-outline/70',
          'rounded-xl px-4 py-2.5 text-sm border transition-all duration-150',
          'border-outline-variant/50 focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20',
          'disabled:opacity-50 disabled:cursor-not-allowed resize-y',
          error ? 'border-error focus:border-error focus:ring-error/20' : '',
          textareaClassName,
        ].join(' ')}
        {...rest}
      />

      {error ? (
        <p className="text-xs font-medium text-error flex items-center gap-1 mt-0.5 animate-in fade-in">
          <Icon name="error" size="xs" />
          <span>{error}</span>
        </p>
      ) : helperText ? (
        <p className="text-[11px] text-outline mt-0.5">{helperText}</p>
      ) : null}
    </div>
  )
}
