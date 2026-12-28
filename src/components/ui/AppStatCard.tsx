import type { ReactNode } from 'react'
import { cn } from '../../lib/cn.js'

export interface AppStatCardProps {
  label: string
  value: ReactNode
  hint?: ReactNode
  badge?: ReactNode
  mono?: boolean
  layout?: 'stacked' | 'inline'
  surface?: 'muted' | 'card'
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
  className,
}: AppStatCardProps) {
  const surfaceClass =
    surface === 'card'
      ? 'app-surface-card'
      : 'rounded-xl border border-[var(--app-border)] bg-[var(--app-surface-muted)]/75'

  if (layout === 'inline') {
    return (
      <div className={cn('flex min-w-0 items-center justify-between gap-2 px-3.5 py-3', surfaceClass, className)}>
        <span className="truncate text-xs text-[var(--app-fg-muted)]">{label}</span>
        <div className="flex shrink-0 items-center gap-1.5 tabular-nums">
          {value !== undefined && value !== null && (
            <span className={cn('text-sm font-semibold text-[var(--app-fg)]', mono && 'font-mono')}>{value}</span>
          )}
          {badge}
        </div>
      </div>
    )
  }

  return (
    <div className={cn('min-w-0 p-3', surfaceClass, className)}>
      <div className="truncate text-xs text-[var(--app-fg-muted)]">{label}</div>
      <div className="mt-1 flex min-w-0 items-center gap-1.5 tabular-nums">
        <div className={cn('min-w-0 truncate text-sm font-semibold text-[var(--app-fg)]', mono && 'font-mono')}>
          {value}
        </div>
        {badge && <div className="shrink-0">{badge}</div>}
      </div>
      {hint && <div className="mt-0.5 truncate text-[11px] text-[var(--app-fg-faint)]">{hint}</div>}
    </div>
  )
}
