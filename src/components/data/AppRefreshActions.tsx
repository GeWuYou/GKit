import type { ReactNode } from 'react'
import { RotateCw } from 'lucide-react'
import { cn } from '../../lib/cn.js'
import { useWorkbenchUi } from '../../provider/WorkbenchUiProvider.js'
import { Button } from '../ui/Button.js'

export interface AppRefreshActionsProps {
  loading: boolean
  onRefresh: () => void
  disabled?: boolean
  pending?: boolean
  degraded?: boolean
  statusText?: string
  refreshLabel?: string
  controls?: ReactNode
  primaryAction?: ReactNode
  children?: ReactNode
  className?: string
}

/**
 * Header refresh action toolbar with optional controls, primary action slot,
 * and an independent polite live status row for pending/degraded refresh states.
 */
export function AppRefreshActions({
  loading,
  onRefresh,
  disabled = false,
  pending = false,
  degraded = false,
  statusText,
  refreshLabel,
  controls,
  primaryAction,
  children,
  className,
}: AppRefreshActionsProps) {
  const { messages } = useWorkbenchUi()
  const resolvedRefreshLabel = refreshLabel ?? messages.refresh.action
  const showStatus = Boolean(pending || degraded || statusText)
  const resolvedStatusText = statusText ?? (pending ? messages.refresh.pending : messages.refresh.degraded)

  return (
    <div className={cn('flex flex-col items-end gap-1.5 min-w-0 max-w-full', className)}>
      <div className="flex flex-wrap items-center justify-end gap-2 min-w-0 max-w-full">
        {controls && <div className="flex flex-wrap items-center gap-2 min-w-0 max-w-full">{controls}</div>}
        <div className="flex flex-wrap items-center gap-2 min-w-0 max-w-full">
          {children}
          <Button type="button" variant="outline" size="sm" disabled={loading || disabled} onClick={onRefresh}>
            <RotateCw className={cn('h-3.5 w-3.5', loading && 'animate-spin')} aria-hidden="true" />
            <span>{resolvedRefreshLabel}</span>
          </Button>
          {primaryAction}
        </div>
      </div>

      {showStatus && (
        <span
          role="status"
          aria-live="polite"
          className={cn(
            'text-xs break-words',
            degraded && !pending ? 'text-[var(--app-warning)]' : 'text-[var(--app-fg-muted)]',
          )}
        >
          {resolvedStatusText}
        </span>
      )}
    </div>
  )
}
