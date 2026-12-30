import type { ReactNode } from 'react'
import { cn } from '../../lib/cn.js'

export type CornerRibbonTone = 'info' | 'warning' | 'success' | 'danger' | 'neutral'

export interface AppCardCornerRibbonProps {
  tone?: CornerRibbonTone
  /** Renders a compact frosted pill badge in the top-end corner instead of a diagonal 45° ribbon. */
  compact?: boolean
  children: ReactNode
  className?: string
  testId?: string
}

const RIBBON_TONE_CLASS: Record<CornerRibbonTone, string> = {
  info: 'bg-[var(--app-info)] text-[var(--app-on-primary)]',
  warning: 'bg-[var(--app-warning)] text-[var(--app-on-primary)]',
  success: 'bg-[var(--app-success)] text-[var(--app-on-primary)]',
  danger: 'bg-[var(--app-danger)] text-[var(--app-on-primary)]',
  neutral: 'bg-[var(--app-surface-raised)] text-[var(--app-fg)] border-y border-[var(--app-border)]',
}

const DOT_TONE_CLASS: Record<CornerRibbonTone, string> = {
  info: 'bg-[var(--app-info)]',
  warning: 'bg-[var(--app-warning)]',
  success: 'bg-[var(--app-success)]',
  danger: 'bg-[var(--app-danger)]',
  neutral: 'bg-[var(--app-fg-muted)]',
}

/**
 * Static corner status indicator for media/asset gallery cards.
 * Supports both a clipped diagonal 45° corner ribbon and a compact frosted pill
 * that automatically degrades to a solid surface under `prefers-reduced-transparency`.
 * Place inside a `relative overflow-hidden` card frame.
 */
export function AppCardCornerRibbon({
  tone = 'neutral',
  compact = false,
  children,
  className,
  testId,
}: AppCardCornerRibbonProps) {
  if (compact) {
    return (
      <span
        data-testid={testId}
        data-tone={tone}
        className={cn(
          'pointer-events-none absolute top-2 right-2 z-[var(--app-z-base)] inline-flex items-center gap-1.5 rounded-full border border-[var(--app-border)] bg-[var(--app-header-bg)] px-2 py-0.5 text-[11px] font-semibold leading-tight text-[var(--app-fg)] backdrop-blur-sm app-glass-header',
          className,
        )}
      >
        <span className={cn('h-1.5 w-1.5 shrink-0 rounded-full', DOT_TONE_CLASS[tone])} aria-hidden="true" />
        <span className="whitespace-nowrap">{children}</span>
      </span>
    )
  }

  return (
    <span
      data-testid={testId}
      data-tone={tone}
      className={cn(
        'pointer-events-none absolute top-3 -right-8 z-[var(--app-z-base)] w-28 rotate-45 py-0.5 text-center text-[10px] font-bold tracking-wider uppercase shadow-xs',
        RIBBON_TONE_CLASS[tone],
        className,
      )}
    >
      {children}
    </span>
  )
}
