// src/design-system/Radio.jsx
// MobieX Standardized Radio Button component.

/**
 * @param {{
 *   label?: React.ReactNode,
 *   description?: React.ReactNode,
 *   checked?: boolean,
 *   onChange?: (e: React.ChangeEvent<HTMLInputElement>) => void,
 *   disabled?: boolean,
 *   name?: string,
 *   value?: any,
 *   className?: string,
 *   id?: string,
 *   [key: string]: any
 * }} props
 */
export default function Radio({
  label,
  description,
  checked = false,
  onChange,
  disabled = false,
  name,
  value,
  className = '',
  id,
  ...rest
}) {
  const radioId = id || (typeof label === 'string' ? `rad-${label.toLowerCase().replace(/\s+/g, '-')}` : undefined)

  return (
    <label
      htmlFor={radioId}
      className={[
        'inline-flex items-start gap-2.5 cursor-pointer select-none group',
        disabled ? 'opacity-50 cursor-not-allowed pointer-events-none' : '',
        className,
      ].join(' ')}
    >
      <div className="relative flex items-center pt-0.5">
        <input
          type="radio"
          id={radioId}
          name={name}
          value={value}
          checked={checked}
          disabled={disabled}
          onChange={onChange}
          className="peer sr-only"
          {...rest}
        />
        <div
          className={[
            'h-4.5 w-4.5 rounded-full border flex items-center justify-center transition-all duration-150',
            'border-outline-variant bg-surface-container-low group-hover:border-primary',
            'peer-focus-visible:ring-2 peer-focus-visible:ring-primary peer-focus-visible:ring-offset-2 peer-focus-visible:ring-offset-background',
            checked ? 'border-primary-container shadow-xs' : '',
          ].join(' ')}
        >
          {checked && (
            <div className="h-2 w-2 rounded-full bg-primary-container animate-in zoom-in-50 duration-150" />
          )}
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
