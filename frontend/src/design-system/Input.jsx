// src/design-system/Input.jsx
// MobieX Standardized Input with label, error, helperText, icon prefix/suffix, and clearable support.

import Icon from './Icon'

/**
 * @param {{
 *   label?: string,
 *   error?: string,
 *   helperText?: string,
 *   icon?: string,
 *   rightIcon?: string,
 *   onClear?: () => void,
 *   required?: boolean,
 *   className?: string,
 *   inputClassName?: string,
 *   [key: string]: any
 * }} props
 */
export default function Input({
  label,
  error,
  helperText,
  icon,
  leftIcon,
  rightIcon,
  onClear,
  required = false,
  className = '',
  inputClassName = '',
  id,
  value,
  disabled = false,
  ...rest
}) {
  const effectiveLeftIcon = icon ?? leftIcon
  const inputId = id || (label ? `input-${label.toLowerCase().replace(/\s+/g, '-')}` : undefined)

  return (
    <div className={['flex flex-col gap-1.5 w-full', className].join(' ')}>
      {label && (
        <label
          htmlFor={inputId}
          className="text-xs font-semibold text-on-surface-variant flex items-center gap-1 cursor-pointer select-none"
        >
          <span>{label}</span>
          {required && <span className="text-error font-bold">*</span>}
        </label>
      )}

      <div className="relative flex items-center">
        {effectiveLeftIcon && (
          <div className="absolute left-3.5 top-1/2 -translate-y-1/2 text-outline pointer-events-none select-none flex items-center">
            <Icon name={effectiveLeftIcon} size="sm" />
          </div>
        )}

        <input
          id={inputId}
          value={value}
          disabled={disabled}
          aria-invalid={Boolean(error)}
          aria-describedby={error ? `${inputId}-error` : helperText ? `${inputId}-helper` : undefined}
          className={[
            'w-full bg-surface-container-low text-on-surface placeholder:text-outline/70',
            'rounded-xl px-4 py-2.5 text-sm border transition-all duration-150',
            'border-outline-variant/50 focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20',
            'disabled:opacity-50 disabled:cursor-not-allowed',
            effectiveLeftIcon ? 'pl-10' : '',
            rightIcon || onClear ? 'pr-10' : '',
            error ? 'border-error focus:border-error focus:ring-error/20' : '',
            inputClassName,
          ].join(' ')}
          {...rest}
        />

        {onClear && value && !disabled ? (
          <button
            type="button"
            onClick={onClear}
            className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-outline hover:text-on-surface rounded-lg cursor-pointer transition-colors"
            aria-label="Xóa nội dung"
          >
            <Icon name="cancel" size="xs" />
          </button>
        ) : rightIcon ? (
          <div className="absolute right-3.5 top-1/2 -translate-y-1/2 text-outline pointer-events-none select-none flex items-center">
            <Icon name={rightIcon} size="sm" />
          </div>
        ) : null}
      </div>

      {error ? (
        <p id={`${inputId}-error`} className="text-xs font-medium text-error flex items-center gap-1 mt-0.5 animate-in fade-in">
          <Icon name="error" size="xs" />
          <span>{error}</span>
        </p>
      ) : helperText ? (
        <p id={`${inputId}-helper`} className="text-[11px] text-outline mt-0.5">
          {helperText}
        </p>
      ) : null}
    </div>
  )
}
