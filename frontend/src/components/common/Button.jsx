// src/components/common/Button.jsx
// Reusable button component with MobieX design variants.

/**
 * @param {{
 *   variant?: 'primary'|'secondary'|'ghost'|'danger'|'warning',
 *   size?: 'sm'|'md'|'lg',
 *   loading?: boolean,
 *   disabled?: boolean,
 *   className?: string,
 *   children: React.ReactNode,
 *   [key: string]: any
 * }} props
 */
export default function Button({
  variant = 'primary',
  size = 'md',
  loading = false,
  disabled = false,
  className = '',
  children,
  type = 'button',
  ...rest
}) {
  const base =
    'inline-flex items-center justify-center gap-2 font-semibold rounded-lg transition-all duration-200 cursor-pointer active:scale-[0.98] focus:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:opacity-50 disabled:cursor-not-allowed disabled:active:scale-100 disabled:pointer-events-none'

  const variants = {
    primary:   'bg-primary-container text-on-primary-container hover:bg-primary hover:text-on-primary shadow-lg',
    secondary: 'bg-secondary-container text-on-secondary-container border border-secondary/30 hover:bg-secondary hover:text-on-secondary shadow-sm',
    ghost:     'bg-transparent text-on-surface-variant hover:bg-surface-container-high hover:text-on-surface',
    danger:    'bg-error text-on-error hover:bg-error/90 shadow-sm',
    warning:   'bg-amber-600 text-white hover:bg-amber-700 shadow-sm',
  }

  const sizes = {
    sm: 'px-3 py-1.5 text-sm',
    md: 'px-5 py-2.5 text-sm',
    lg: 'px-7 py-3.5 text-base',
  }

  return (
    <button
      type={type}
      className={[base, variants[variant] ?? variants.primary, sizes[size] ?? sizes.md, className].join(' ')}
      disabled={disabled || loading}
      {...rest}
    >
      {loading && (
        <span className="h-4 w-4 rounded-full border-2 border-current border-t-transparent animate-spin" />
      )}
      {children}
    </button>
  )
}
