import { useId, type ReactNode } from 'react'
import { cn } from '../../lib/cn.js'

export type AppMeterTone = 'default' | 'success' | 'warning' | 'danger'

export interface AppMeterThresholds {
  warn?: number
  danger?: number
}

export interface AppMeterProps {
  value: number
  min?: number
  max?: number
  label?: ReactNode
  ariaLabel?: string
  valueText?: string
  formatValue?: (value: number, max: number) => string
  thresholds?: AppMeterThresholds
  tone?: AppMeterTone
  size?: 'sm' | 'md'
  className?: string
}

const FILL_TONE_CLASS: Record<AppMeterTone, string> = {
  default: 'bg-[var(--app-primary)]',
  success: 'bg-[var(--app-success)]',
  warning: 'bg-[var(--app-warning)]',
  danger: 'bg-[var(--app-danger)]',
}

const VALUE_TONE_CLASS: Record<AppMeterTone, string> = {
  default: 'text-[var(--app-fg)]',
  success: 'text-[var(--app-success)]',
  warning: 'text-[var(--app-warning)]',
  danger: 'text-[var(--app-danger)]',
}

export function resolveMeterTone(
  value: number,
  thresholds?: AppMeterThresholds,
  override?: AppMeterTone,
): AppMeterTone {
  if (override) return override
  if (thresholds?.danger !== undefined && value >= thresholds.danger) return 'danger'
  if (thresholds?.warn !== undefined && value >= thresholds.warn) return 'warning'
  return 'default'
}

/**
 * Accessible scalar gauge (`role="meter"`) displaying a labeled numeric reading
 * with threshold-driven semantic tone (`default`, `warning`, `danger`).
 */
export function AppMeter({
  value,
  min = 0,
  max = 100,
  label,
  ariaLabel,
  valueText,
  formatValue,
  thresholds,
  tone,
  size = 'md',
  className,
}: AppMeterProps) {
  const labelId = useId()
  const safeMax = max > min ? max : min + 1
  const clamped = Math.min(safeMax, Math.max(min, Number.isFinite(value) ? value : min))
  const percent = ((clamped - min) / (safeMax - min)) * 100
  const resolvedTone = resolveMeterTone(clamped, thresholds, tone)
  const displayValue = formatValue ? formatValue(clamped, safeMax) : `${Math.round(percent)}%`
  const resolvedValueText = valueText ?? displayValue

  return (
    <div data-slot="meter" data-tone={resolvedTone} className={cn('space-y-1.5 min-w-0', className)}>
      {(label !== undefined || displayValue) && (
        <div className="flex items-baseline justify-between gap-2 text-xs">
          {label !== undefined ? (
            <span id={labelId} className="truncate font-medium text-[var(--app-fg-muted)]">
              {label}
            </span>
          ) : (
            <span />
          )}
          <span className={cn('shrink-0 font-mono font-medium tabular-nums', VALUE_TONE_CLASS[resolvedTone])}>
            {displayValue}
          </span>
        </div>
      )}

      <div
        role="meter"
        aria-valuemin={min}
        aria-valuemax={safeMax}
        aria-valuenow={clamped}
        aria-valuetext={resolvedValueText}
        aria-labelledby={label !== undefined ? labelId : undefined}
        aria-label={label === undefined ? ariaLabel : undefined}
        className={cn(
          'w-full overflow-hidden rounded-full bg-[var(--app-surface-muted)]',
          size === 'sm' ? 'h-1.5' : 'h-2.5',
        )}
      >
        <div
          style={{ width: `${percent}%` }}
          className={cn(
            'h-full rounded-full transition-all duration-[var(--app-motion-ui)] ease-[var(--app-motion-easing)]',
            FILL_TONE_CLASS[resolvedTone],
          )}
        />
      </div>
    </div>
  )
}
