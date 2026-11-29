// src/design-system/Checkbox.jsx
// MobieX Standardized Checkbox with accessible label and description.

import Icon from './Icon'

/**
 * @param {{
 *   label?: React.ReactNode,
 *   description?: React.ReactNode,
 *   checked?: boolean,
 *   indeterminate?: boolean,
 *   onChange?: (e: React.ChangeEvent<HTMLInputElement>) => void,
 *   disabled?: boolean,
 *   className?: string,
 *   id?: string,
 *   [key: string]: any
 * }} props
 */
export default function Checkbox({
  label,
  description,
  checked = false,
  indeterminate = false,
  onChange,
  disabled = false,
  className = '',
  id,
  ...rest
}) {
  const checkboxId = id || (typeof label === 'string' ? `chk-${label.toLowerCase().replace(/\s+/g, '-')}` : undefined)

  return (
    <label
      htmlFor={checkboxId}
      className={[
        'inline-flex items-start gap-2.5 cursor-pointer select-none group',
        disabled ? 'opacity-50 cursor-not-allowed pointer-events-none' : '',
        className,
      ].join(' ')}
    >
      <div className="relative flex items-center pt-0.5">
        <input
          type="checkbox"
          id={checkboxId}
          checked={checked}
          disabled={disabled}
          onChange={onChange}
          ref={(el) => {
            if (el) el.indeterminate = indeterminate
          }}
          className="peer sr-only"
          {...rest}
        />
        <div
          className={[
            'h-4.5 w-4.5 rounded-md border flex items-center justify-center transition-all duration-150',
            'border-outline-variant bg-surface-container-low group-hover:border-primary',
            'peer-focus-visible:ring-2 peer-focus-visible:ring-primary peer-focus-visible:ring-offset-2 peer-focus-visible:ring-offset-background',
            checked || indeterminate
              ? 'bg-primary-container border-primary-container text-on-primary-container shadow-xs'
              : 'text-transparent',
          ].join(' ')}
        >
          {indeterminate ? (
            <Icon name="remove" size="xs" className="text-current font-bold" />
          ) : checked ? (
            <Icon name="check" size="xs" className="text-current font-bold" />
          ) : null}
        </div>
      </div>

      {(label || description) && (
        <div className="flex flex-col">
          {label && (
            <span className="text-sm font-medium text-on-surface group-hover:text-primary transition-colors">
              {label}
            </span>
          )}
          {description && (
            <span className="text-xs text-on-surface-variant mt-0.5">
              {description}
            </span>
          )}
        </div>
      )}
    </label>
  )
}
