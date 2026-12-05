// src/design-system/Button.jsx
// MobieX Standardized Button Component with TailAdmin & Flowbite Pro variants.

import Icon from './Icon'

/**
 * @param {{
 *   variant?: 'primary'|'secondary'|'outline'|'ghost'|'danger'|'success'|'warning',
 *   size?: 'xs'|'sm'|'md'|'lg',
 *   loading?: boolean,
 *   disabled?: boolean,
 *   leftIcon?: string,
 *   rightIcon?: string,
 *   block?: boolean,
 *   className?: string,
 *   children: React.ReactNode,
 *   type?: 'button'|'submit'|'reset',
 *   [key: string]: any
 * }} props
 */
export default function Button({
  as: Component = 'button',
  variant = 'primary',
  size = 'md',
  loading = false,
  disabled = false,
  leftIcon,
  rightIcon,
  block = false,
  fullWidth = false,
  className = '',
  children,
  type = 'button',
  ...rest
}) {
  const isButton = Component === 'button'
  const isBlock = block || fullWidth
  const base =
    'inline-flex items-center justify-center gap-2 font-semibold rounded-xl transition-all duration-200 cursor-pointer select-none whitespace-nowrap active:scale-[0.98] focus:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:opacity-50 disabled:cursor-not-allowed disabled:active:scale-100 disabled:pointer-events-none'

  const variants = {
    primary:
      'bg-primary-container text-on-primary-container hover:bg-primary hover:text-on-primary shadow-sm hover:shadow-primary/20',
    secondary:
      'bg-secondary-container text-on-secondary-container border border-secondary/30 hover:bg-secondary hover:text-on-secondary shadow-sm',
    outline:
      'bg-transparent text-on-surface border border-outline-variant hover:bg-surface-container-high hover:border-outline',
    ghost:
      'bg-transparent text-on-surface-variant hover:bg-surface-container-high hover:text-on-surface',
    danger:
      'bg-error text-on-error hover:bg-error/90 shadow-sm',
    success:
      'bg-secondary text-on-secondary hover:bg-secondary-container hover:text-on-secondary-container shadow-sm',
    warning:
      'bg-amber-600 text-white hover:bg-amber-700 shadow-sm',
  }

  const sizes = {
    xs: 'px-2.5 py-1 text-xs gap-1 rounded-lg',
    sm: 'px-3.5 py-1.5 text-xs gap-1.5 rounded-lg',
    md: 'px-4 py-2 text-sm gap-2 rounded-xl',
    lg: 'px-6 py-3 text-base gap-2.5 rounded-xl',
  }

  const iconSizes = {
    xs: 'xs',
    sm: 'sm',
    md: 'sm',
    lg: 'md',
  }

  return (
    <Component
      {...(isButton ? { type, disabled: disabled || loading } : {})}
      className={[
        base,
        variants[variant] ?? variants.primary,
        sizes[size] ?? sizes.md,
        isBlock ? 'w-full' : '',
        className,
      ].join(' ')}
      {...rest}
    >
      {loading ? (
        <span className="h-4 w-4 shrink-0 rounded-full border-2 border-current border-t-transparent animate-spin" />
      ) : leftIcon ? (
        <Icon name={leftIcon} size={iconSizes[size] || 'sm'} />
      ) : null}

      <span>{children}</span>

      {!loading && rightIcon && (
        <Icon name={rightIcon} size={iconSizes[size] || 'sm'} />
      )}
    </Component>
  )
}
