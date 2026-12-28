import type { ReactNode } from 'react'
import { cn } from '../../lib/cn.js'
import { Tooltip } from './Controls.js'

export type AppStatCardValueEmphasis = 'default' | 'gold-shimmer'

export interface AppStatCardProps {
  label: string
  value: ReactNode
  hint?: ReactNode
  badge?: ReactNode
  mono?: boolean
  layout?: 'stacked' | 'inline'
  surface?: 'muted' | 'card'
  valueClassName?: string
  valueEmphasis?: AppStatCardValueEmphasis
  valueTooltip?: ReactNode
  className?: string
}

/**
 * Standardized compact metric/KPI card supporting stacked metadata tiles
 * and inline KPI strips with tabular numerals and truncation safety.
 */
export function AppStatCard({
  label,
  value,
  hint,
  badge,
  mono = false,
  layout = 'stacked',
  surface = 'muted',
  valueClassName,
  valueEmphasis = 'default',
  valueTooltip,
  className,
}: AppStatCardProps) {
  const surfaceClass =
    surface === 'card'
      ? 'app-surface-card'
      : 'rounded-xl border border-[var(--app-border)] bg-[var(--app-surface-muted)]/75'

  const isGoldShimmer = valueEmphasis === 'gold-shimmer'
  const emphasisAttr = isGoldShimmer ? 'gold-shimmer' : undefined
  const valueToneClass = isGoldShimmer ? 'app-text-gold-shimmer' : 'text-[var(--app-fg)]'
  const hasValue = value !== undefined && value !== null
  const hasTooltip = valueTooltip !== undefined && valueTooltip !== null

  const renderValueText = (truncateValue: boolean) => {
    const textClass = cn(
      truncateValue && 'min-w-0 truncate',
      'text-sm font-semibold',
      valueToneClass,
      mono && 'font-mono',
      valueClassName,
    )

    if (hasTooltip) {
      return (
        <Tooltip content={valueTooltip} side="top">
          <span
            tabIndex={0}
            className="inline-flex max-w-full cursor-help items-center rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--app-ring)]"
          >
            <span data-emphasis={emphasisAttr} className={cn('truncate', textClass)}>
              {value}
            </span>
          </span>
        </Tooltip>
      )
    }

    return (
      <span data-emphasis={emphasisAttr} className={textClass}>
        {value}
      </span>
    )
  }

  if (layout === 'inline') {
    return (
      <div
        className={cn(
          'flex min-w-0 overflow-hidden items-center justify-between gap-2 px-3.5 py-3',
          surfaceClass,
          className,
        )}
      >
        <span className="truncate text-xs text-[var(--app-fg-muted)]">{label}</span>
        <div className="flex min-w-0 shrink-0 items-center gap-1.5 tabular-nums">
          {hasValue && renderValueText(false)}
          {badge}
        </div>
      </div>
    )
  }

  return (
    <div className={cn('min-w-0 overflow-hidden p-3', surfaceClass, className)}>
      <div className="truncate text-xs text-[var(--app-fg-muted)]">{label}</div>
      <div className="mt-1 flex min-w-0 items-center gap-1.5 tabular-nums">
        {hasTooltip ? (
          <div className="min-w-0 max-w-full">{renderValueText(true)}</div>
        ) : (
          <div
            data-emphasis={emphasisAttr}
            className={cn(
              'min-w-0 truncate text-sm font-semibold',
              valueToneClass,
              mono && 'font-mono',
              valueClassName,
            )}
          >
            {value}
          </div>
        )}
        {badge && <div className="shrink-0">{badge}</div>}
      </div>
      {hint && <div className="mt-0.5 truncate text-[11px] text-[var(--app-fg-faint)]">{hint}</div>}
    </div>
  )
}
