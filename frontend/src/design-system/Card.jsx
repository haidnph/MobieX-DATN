// src/design-system/Card.jsx
// MobieX Standardized Card & StatCard Components (TailAdmin Pro & Flowbite Pro inspired).

import Icon from './Icon'

/**
 * Main Card Container
 * @param {{
 *   variant?: 'elevated'|'outlined'|'interactive'|'flat',
 *   className?: string,
 *   children: React.ReactNode,
 *   onClick?: () => void,
 * }} props
 */
export default function Card({
  variant = 'elevated',
  className = '',
  children,
  onClick,
  ...rest
}) {
  const variants = {
    elevated:
      'bg-surface-container rounded-2xl border border-outline-variant/20 shadow-sm',
    outlined:
      'bg-surface-container-low rounded-2xl border border-outline-variant/40',
    interactive:
      'bg-surface-container rounded-2xl border border-outline-variant/20 hover:border-primary/50 hover:shadow-lg hover:shadow-primary/5 transition-all duration-200 cursor-pointer active:scale-[0.99]',
    flat:
      'bg-surface-container-high rounded-2xl border-none',
  }

  return (
    <div
      className={[variants[variant] ?? variants.elevated, className].join(' ')}
      onClick={onClick}
      {...rest}
    >
      {children}
    </div>
  )
}

export function CardHeader({
  title,
  subtitle,
  action,
  icon,
  className = '',
  children,
}) {
  return (
    <div
      className={[
        'px-6 py-4.5 border-b border-outline-variant/15 flex items-center justify-between gap-4',
        className,
      ].join(' ')}
    >
      {children ? (
        children
      ) : (
        <>
          <div className="flex items-center gap-3 min-w-0">
            {icon && (
              <div className="p-2 rounded-xl bg-surface-container-high text-primary shrink-0 flex items-center">
                <Icon name={icon} size="md" />
              </div>
            )}
            <div className="min-w-0">
              {title && (
                <h3 className="text-base font-bold text-on-surface truncate">
                  {title}
                </h3>
              )}
              {subtitle && (
                <p className="text-xs text-on-surface-variant truncate mt-0.5">
                  {subtitle}
                </p>
              )}
            </div>
          </div>
          {action && <div className="shrink-0 flex items-center gap-2">{action}</div>}
        </>
      )}
    </div>
  )
}

export function CardBody({ className = '', children, ...rest }) {
  return (
    <div className={['p-6', className].join(' ')} {...rest}>
      {children}
    </div>
  )
}

export function CardFooter({ className = '', children, ...rest }) {
  return (
    <div
      className={[
        'px-6 py-4 border-t border-outline-variant/15 bg-surface-container-low/50 rounded-b-2xl flex items-center justify-between gap-3',
        className,
      ].join(' ')}
      {...rest}
    >
      {children}
    </div>
  )
}

/**
 * TailAdmin Pro Style Metric / Stat Card
 * @param {{
 *   title: string,
 *   value: string|number,
 *   icon: string,
 *   iconColor?: 'primary'|'secondary'|'warning'|'error',
 *   change?: number, // e.g. 12.5 or -3.2
 *   changeType?: 'increase'|'decrease'|'neutral',
 *   caption?: string,
 *   loading?: boolean,
 *   className?: string,
 * }} props
 */
export function StatCard({
  title,
  value,
  icon,
  iconColor = 'primary',
  change,
  changeType,
  caption = 'so với kỳ trước',
  loading = false,
  className = '',
}) {
  const iconColorMap = {
    primary: 'bg-primary-container/20 text-primary',
    secondary: 'bg-secondary-container/20 text-secondary',
    warning: 'bg-tertiary-container/20 text-tertiary',
    error: 'bg-error-container/20 text-error',
  }

  const isPositive = changeType ? changeType === 'increase' : (typeof change === 'number' && change > 0)
  const isNegative = changeType ? changeType === 'decrease' : (typeof change === 'number' && change < 0)

  return (
    <Card className={['p-5 flex flex-col justify-between overflow-hidden', className].join(' ')}>
      <div>
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-semibold text-on-surface-variant uppercase tracking-wider leading-tight">
            {title}
          </span>
          <div
            className={[
              'p-2 rounded-xl flex items-center justify-center shrink-0',
              iconColorMap[iconColor] || iconColorMap.primary,
            ].join(' ')}
          >
            <Icon name={icon} size="sm" />
          </div>
        </div>

        <div className="mt-2.5 text-xl xl:text-[22px] font-extrabold text-on-surface tabular-nums whitespace-nowrap">
          {loading ? (
            <div className="h-7 w-24 bg-surface-container-high rounded-lg animate-pulse" />
          ) : (
            value
          )}
        </div>
      </div>

      {(change !== undefined || caption) && (
        <div className="mt-4 pt-3 border-t border-outline-variant/15 flex items-center gap-2 text-xs">
          {change !== undefined && (
            <span
              className={[
                'inline-flex items-center gap-0.5 font-bold px-2 py-0.5 rounded-md tabular-nums',
                isPositive
                  ? 'bg-secondary-container/20 text-secondary'
                  : isNegative
                  ? 'bg-error-container/20 text-error'
                  : 'bg-surface-container-high text-on-surface-variant',
              ].join(' ')}
            >
              <Icon
                name={isPositive ? 'trending_up' : isNegative ? 'trending_down' : 'trending_flat'}
                size="xs"
              />
              <span>
                {change > 0 ? `+${change}` : change}%
              </span>
            </span>
          )}
          {caption && (
            <span className="text-on-surface-variant truncate">{caption}</span>
          )}
        </div>
      )}
    </Card>
  )
}
