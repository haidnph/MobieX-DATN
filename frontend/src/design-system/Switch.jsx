// src/design-system/Switch.jsx
// MobieX Standardized Toggle Switch component.

/**
 * @param {{
 *   label?: React.ReactNode,
 *   description?: React.ReactNode,
 *   checked?: boolean,
 *   onChange?: (checked: boolean) => void,
 *   disabled?: boolean,
 *   size?: 'sm'|'md',
 *   className?: string,
 *   id?: string,
 * }} props
 */
export default function Switch({
  label,
  description,
  checked = false,
  onChange,
  disabled = false,
  size = 'md',
  className = '',
  id,
}) {
  const switchId = id || (typeof label === 'string' ? `switch-${label.toLowerCase().replace(/\s+/g, '-')}` : undefined)

  const handleToggle = () => {
    if (!disabled && onChange) {
      onChange(!checked)
    }
  }

  const sizes = {
    sm: { track: 'w-8 h-4.5', thumb: 'h-3.5 w-3.5', translate: 'translate-x-3.5' },
    md: { track: 'w-11 h-6', thumb: 'h-5 w-5', translate: 'translate-x-5' },
  }

  const s = sizes[size] ?? sizes.md

  return (
    <div
      className={[
        'inline-flex items-center justify-between gap-3 select-none',
        disabled ? 'opacity-50 cursor-not-allowed pointer-events-none' : 'cursor-pointer',
        className,
      ].join(' ')}
      onClick={handleToggle}
    >
      {(label || description) && (
        <div className="flex flex-col">
          {label && (
            <label htmlFor={switchId} className="text-sm font-medium text-on-surface cursor-pointer">
              {label}
            </label>
          )}
          {description && (
            <span className="text-xs text-on-surface-variant mt-0.5">
              {description}
            </span>
          )}
        </div>
      )}

      <button
        type="button"
        role="switch"
        id={switchId}
        aria-checked={checked}
        disabled={disabled}
        onClick={(e) => {
          e.stopPropagation()
          handleToggle()
        }}
        className={[
          'relative inline-flex shrink-0 rounded-full transition-colors duration-200 ease-in-out cursor-pointer p-0.5',
          'focus:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background',
          s.track,
          checked ? 'bg-primary-container' : 'bg-surface-container-highest border border-outline-variant/40',
        ].join(' ')}
      >
        <span
          className={[
            'pointer-events-none inline-block rounded-full bg-white shadow-sm ring-0 transition duration-200 ease-in-out',
            s.thumb,
            checked ? s.translate : 'translate-x-0',
          ].join(' ')}
        />
      </button>
    </div>
  )
}
