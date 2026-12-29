import type { ReactNode } from 'react'
import { cn } from '../../lib/cn.js'
import { AppScrollArea } from './AppScrollArea.js'

export type ResponsivePageMeasure = 'readable' | 'content' | 'wide' | 'full'

export interface AppResponsivePageProps {
  measure?: ResponsivePageMeasure
  /** Wrap page content in `<AppScrollArea>` (defaults to `true`). */
  scroll?: boolean
  /** Expand to fill a bounded flex column container. */
  fill?: boolean
  /** Remove outer page padding for full-bleed canvas surfaces. */
  flush?: boolean
  header?: ReactNode
  actions?: ReactNode
  children: ReactNode
  className?: string
  contentClassName?: string
}

const MEASURE_CLASS: Record<ResponsivePageMeasure, string> = {
  readable: 'max-w-[75ch]',
  content: 'max-w-[var(--app-page-content-measure)]',
  wide: 'max-w-[var(--app-page-wide-measure)]',
  full: 'max-w-none',
}

/**
 * Semantic responsive route-content container with container-query density.
 * Standardizes width measures, container queries, optional bounded scrolling, and header/actions layout.
 */
export function AppResponsivePage({
  measure = 'wide',
  scroll = true,
  fill = false,
  flush = false,
  header,
  actions,
  children,
  className,
  contentClassName,
}: AppResponsivePageProps) {
  const inner = (
    <div
      data-measure={measure}
      className={cn(
        '@container/page mx-auto w-full min-w-0',
        MEASURE_CLASS[measure],
        !flush && 'p-[var(--app-density-pad)]',
        fill && 'flex flex-1 flex-col min-h-0',
        contentClassName,
      )}
    >
      {(header || actions) && (
        <div
          className={cn(
            'mb-[var(--app-density-gap)] grid min-w-0 items-center gap-[var(--app-density-gap)]',
            header && actions && 'sm:grid-cols-[minmax(0,1fr)_auto]',
          )}
        >
          {header && <div className="min-w-0">{header}</div>}
          {actions && <div className="flex min-w-0 flex-wrap items-center gap-2 sm:justify-end">{actions}</div>}
        </div>
      )}
      <div className={cn('min-w-0 space-y-[var(--app-density-gap)]', fill && 'flex flex-1 flex-col min-h-0 space-y-0')}>
        {children}
      </div>
    </div>
  )

  if (!scroll) {
    return (
      <div className={cn('h-full w-full min-w-0 bg-[var(--app-bg)]', fill && 'flex flex-col', className)}>{inner}</div>
    )
  }

  return <AppScrollArea className={cn('h-full w-full bg-[var(--app-bg)]', className)}>{inner}</AppScrollArea>
}
