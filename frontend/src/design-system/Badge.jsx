// src/design-system/Badge.jsx
// MobieX Standardized Status Badges & Hardware Telemetry Pills.

import Icon from './Icon'

const BADGE_VARIANTS = {
  success:  'bg-secondary-container/20 text-secondary border-secondary/30',
  error:    'bg-error-container/20 text-error border-error/30',
  warning:  'bg-tertiary-container/20 text-tertiary border-tertiary/30',
  info:     'bg-primary-container/20 text-primary border-primary/30',
  neutral:  'bg-surface-container-high text-on-surface-variant border-outline-variant/30',
  pending:  'bg-tertiary-container/20 text-tertiary-container border-tertiary-container/30',
  primary:  'bg-primary-container text-on-primary-container border-primary-container',
}

const BADGE_SIZES = {
  sm: 'px-2 py-0.5 text-[10px] gap-1',
  md: 'px-2.5 py-0.5 text-xs gap-1.5',
  lg: 'px-3 py-1 text-sm gap-2',
}

/**
 * @param {{
 *   variant?: keyof typeof BADGE_VARIANTS,
 *   size?: 'sm'|'md'|'lg',
 *   icon?: string,
 *   dot?: boolean,
 *   pulse?: boolean,
 *   children: React.ReactNode,
 *   className?: string,
 * }} props
 */
export default function Badge({
  variant = 'neutral',
  size = 'md',
  icon,
  dot = false,
  pulse = false,
  children,
  className = '',
}) {
  return (
    <span
      className={[
        'inline-flex items-center font-semibold rounded-full border transition-colors select-none tracking-wide whitespace-nowrap shrink-0',
        BADGE_VARIANTS[variant] ?? BADGE_VARIANTS.neutral,
        BADGE_SIZES[size] ?? BADGE_SIZES.md,
        className,
      ].join(' ')}
    >
      {dot && (
        <span className="relative flex h-2 w-2">
          {pulse && (
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-current opacity-75" />
          )}
          <span className="relative inline-flex rounded-full h-2 w-2 bg-current" />
        </span>
      )}

      {icon && <Icon name={icon} size="xs" />}

      <span>{children}</span>
    </span>
  )
}

/**
 * Hardware Spec Pill for smartphone specs (e.g. "5G", "120Hz", "Snapdragon 8 Gen 3")
 */
export function SpecPill({ label, active = false, className = '' }) {
  return (
    <span
      className={[
        'inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold tracking-wider uppercase select-none transition-colors border',
        active
          ? 'bg-primary-container/20 text-primary border-primary/40 shadow-xs'
          : 'bg-surface-container-high/60 text-on-surface-variant border-outline-variant/30',
        className,
      ].join(' ')}
    >
      {label}
    </span>
  )
}

/**
 * GlowBadge with animated pulsing indicator for real-time telemetry (Stock, Online, Flash sale)
 */
export function GlowBadge({ label, color = 'emerald', pulse = true, className = '' }) {
  const colorMap = {
    emerald: 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30 ring-emerald-500/20',
    blue: 'bg-blue-500/15 text-blue-400 border-blue-500/30 ring-blue-500/20',
    amber: 'bg-amber-500/15 text-amber-400 border-amber-500/30 ring-amber-500/20',
    rose: 'bg-rose-500/15 text-rose-400 border-rose-500/30 ring-rose-500/20',
  }

  const dotColor = {
    emerald: 'bg-emerald-400',
    blue: 'bg-blue-400',
    amber: 'bg-amber-400',
    rose: 'bg-rose-400',
  }

  return (
    <span
      className={[
        'inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold border select-none',
        colorMap[color] || colorMap.emerald,
        className,
      ].join(' ')}
    >
      <span className="relative flex h-2 w-2">
        {pulse && (
          <span
            className={[
              'animate-ping absolute inline-flex h-full w-full rounded-full opacity-75',
              dotColor[color] || dotColor.emerald,
            ].join(' ')}
          />
        )}
        <span
          className={[
            'relative inline-flex rounded-full h-2 w-2',
            dotColor[color] || dotColor.emerald,
          ].join(' ')}
        />
      </span>
      <span>{label}</span>
    </span>
  )
}
