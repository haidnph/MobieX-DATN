// src/design-system/Select.jsx
// MobieX Standardized Select Dropdown with styled chevron and validation.

import Icon from './Icon'

/**
 * @param {{
 *   label?: string,
 *   error?: string,
 *   helperText?: string,
 *   icon?: string,
 *   options?: Array<{ value: string|number, label: string, disabled?: boolean }|string>,
 *   placeholder?: string,
 *   required?: boolean,
 *   className?: string,
 *   selectClassName?: string,
 *   children?: React.ReactNode,
 *   [key: string]: any
 * }} props
 */
export default function Select({
  label,
  error,
  helperText,
  icon,
  options,
  placeholder,
  required = false,
  className = '',
  selectClassName = '',
  children,
  id,
  disabled = false,
  style,
  ...rest
}) {
  const selectId = id || (label ? `select-${label.toLowerCase().replace(/\s+/g, '-')}` : undefined)

  return (
    <div className={['flex flex-col gap-1.5 w-full', className].join(' ')}>
      {label && (
        <label
          htmlFor={selectId}
          className="text-xs font-semibold text-on-surface-variant flex items-center gap-1 cursor-pointer select-none"
        >
          <span>{label}</span>
          {required && <span className="text-error font-bold">*</span>}
        </label>
      )}

      <div className="relative flex items-center">
        {icon && (
          <div className="absolute left-3.5 top-1/2 -translate-y-1/2 text-outline pointer-events-none select-none flex items-center">
            <Icon name={icon} size="sm" />
          </div>
        )}

        <select
          id={selectId}
          disabled={disabled}
          aria-invalid={Boolean(error)}
          style={{
            WebkitAppearance: 'none',
            MozAppearance: 'none',
            appearance: 'none',
            backgroundImage: 'none',
            ...style,
          }}
          className={[
            'w-full appearance-none bg-surface-container-low text-on-surface',
            'rounded-xl px-4 py-2.5 text-sm border transition-all duration-150 cursor-pointer',
            'whitespace-nowrap overflow-hidden text-ellipsis',
            'border-outline-variant/50 focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20',
            'disabled:opacity-50 disabled:cursor-not-allowed',
            icon ? 'pl-10' : '',
            'pr-10', // reserve space for chevron
            error ? 'border-error focus:border-error focus:ring-error/20' : '',
            selectClassName,
          ].join(' ')}
          {...rest}
        >
          {placeholder && (
            <option value="" disabled>
              {placeholder}
            </option>
          )}

          {options
            ? options.map((opt) => {
                const isObj = typeof opt === 'object' && opt !== null
                const val = isObj ? opt.value : opt
                const lbl = isObj ? opt.label : opt
                const dis = isObj ? opt.disabled : false
                return (
                  <option key={val} value={val} disabled={dis} className="bg-surface-container text-on-surface">
                    {lbl}
                  </option>
                )
              })
            : children}
        </select>

        <div className="absolute right-3.5 top-1/2 -translate-y-1/2 text-outline pointer-events-none select-none flex items-center">
          <Icon name="expand_more" size="sm" />
        </div>
      </div>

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
