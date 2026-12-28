import type { ComponentType } from 'react'
import { cn } from '../../lib/cn.js'
import { AppHorizontalScroll } from './AppHorizontalScroll.js'

export interface SegmentedControlOption<T extends string = string> {
  value: T
  label: string
  count?: number
  icon?: ComponentType<{ className?: string }>
  disabled?: boolean
}

export interface AppSegmentedControlProps<T extends string = string> {
  value: T
  onValueChange: (next: T) => void
  options: readonly SegmentedControlOption<T>[]
  size?: 'xs' | 'sm'
  scrollable?: boolean
  ariaLabel?: string
  className?: string
}

/**
 * Compact segmented mode/filter switcher with single-line labels, optional counts,
 * `aria-pressed` semantics, and optional horizontal scroll overflow handling.
 */
export function AppSegmentedControl<T extends string = string>({
  value,
  onValueChange,
  options,
  size = 'sm',
  scrollable = false,
  ariaLabel,
  className,
}: AppSegmentedControlProps<T>) {
  const buttons = (
    <div
      role="group"
      aria-label={ariaLabel}
      className={cn(
        'inline-flex items-center gap-0.5 rounded-lg border border-[var(--app-border)] bg-[var(--app-surface-muted)] p-0.5',
        !scrollable && className,
      )}
    >
      {options.map((opt) => {
        const active = value === opt.value
        const Icon = opt.icon
        return (
          <button
            key={opt.value}
            type="button"
            disabled={opt.disabled}
            aria-pressed={active}
            onClick={() => onValueChange(opt.value)}
            className={cn(
              'inline-flex shrink-0 cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-md font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--app-ring)] disabled:pointer-events-none disabled:opacity-50',
              size === 'xs' ? 'px-2.5 py-1 text-xs' : 'px-3 py-1.5 text-xs sm:text-sm',
              active
                ? 'bg-[var(--app-primary)] text-[var(--app-on-primary)] shadow-2xs'
                : 'text-[var(--app-fg-muted)] hover:text-[var(--app-fg)]',
            )}
          >
            {Icon && <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />}
            <span>{opt.label}</span>
            {typeof opt.count === 'number' && (
              <span
                className={cn(
                  'tabular-nums font-mono text-[11px]',
                  active ? 'opacity-90' : 'text-[var(--app-fg-faint)]',
                )}
              >
                ({opt.count})
              </span>
            )}
          </button>
        )
      })}
    </div>
  )

  if (!scrollable) return buttons

  return (
    <AppHorizontalScroll className={cn('max-w-full', className)} trackClassName="p-0.5">
      {buttons}
    </AppHorizontalScroll>
  )
}
