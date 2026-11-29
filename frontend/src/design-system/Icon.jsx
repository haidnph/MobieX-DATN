// src/design-system/Icon.jsx
// Standardized Material Symbols Outlined wrapper with translation protection.

const SIZES = {
  xs: 'text-xs',
  sm: 'text-sm',
  md: 'text-base',
  lg: 'text-xl',
  xl: 'text-2xl',
  '2xl': 'text-4xl',
}

/**
 * @param {{
 *   name: string,
 *   size?: 'xs'|'sm'|'md'|'lg'|'xl'|'2xl',
 *   filled?: boolean,
 *   className?: string,
 *   [key: string]: any
 * }} props
 */
export default function Icon({
  name,
  size = 'md',
  filled = false,
  className = '',
  ...rest
}) {
  return (
    <span
      className={[
        'material-symbols-outlined notranslate select-none shrink-0 inline-flex items-center justify-center',
        SIZES[size] ?? SIZES.md,
        filled ? '[font-variation-settings:\'FILL\'_1]' : '',
        className,
      ].join(' ')}
      translate="no"
      aria-hidden="true"
      {...rest}
    >
      {name}
    </span>
  )
}
