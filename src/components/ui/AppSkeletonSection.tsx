import type { ReactNode } from 'react'
import { cn } from '../../lib/cn.js'
import { useWorkbenchUi } from '../../provider/WorkbenchUiProvider.js'

export interface AppSkeletonSectionProps {
  /** Localized status text announced to assistive technology. Defaults to `messages.common.loading`. */
  label?: string
  /** Optional minimum height (CSS length, e.g. `"12rem"`) to reserve layout space while loading. */
  minHeight?: string
  /** Expand to fill the remaining space of a flex column container. */
  fill?: boolean
  className?: string
  children?: ReactNode
}

/**
 * Accessible skeleton loading region wrapping `<Skeleton />` placeholders with a polite live status label.
 */
export function AppSkeletonSection({ label, minHeight, fill = false, className, children }: AppSkeletonSectionProps) {
  const { messages } = useWorkbenchUi()
  const resolvedLabel = label ?? messages.common.loading

  return (
    <div
      role="status"
      aria-live="polite"
      style={minHeight ? { minHeight } : undefined}
      className={cn('min-w-0', fill && 'flex-1 min-h-0', className)}
    >
      <span className="sr-only">{resolvedLabel}</span>
      {children}
    </div>
  )
}
