import { Bell } from 'lucide-react'
import { cn } from '../../lib/cn.js'
import { formatUiMessage, useWorkbenchUi } from '../../provider/WorkbenchUiProvider.js'
import { Button } from './Button.js'

export interface AppNotificationTriggerProps {
  /** Number of unread notifications. */
  count?: number
  /** Cap displayed count at `${maxCount}+`. Defaults to `99`. */
  maxCount?: number
  onOpen: () => void
  /** Custom accessible label override. */
  label?: string
  /** Whether the associated notification drawer is currently open. */
  active?: boolean
  className?: string
}

/**
 * Accessible header icon trigger for `<AppNotificationDrawer>` with an unread
 * count badge pill and count-aware `aria-label`.
 */
export function AppNotificationTrigger({
  count = 0,
  maxCount = 99,
  onOpen,
  label,
  active = false,
  className,
}: AppNotificationTriggerProps) {
  const { messages } = useWorkbenchUi()
  const t = messages.notifications
  const safeCount = Math.max(0, Math.floor(count))
  const displayCount = safeCount > maxCount ? `${maxCount}+` : String(safeCount)

  const ariaLabel = label
    ? safeCount > 0 && !label.includes(String(safeCount))
      ? `${label} (${safeCount})`
      : label
    : safeCount > 0
      ? formatUiMessage(t.triggerUnreadLabel, { count: safeCount })
      : t.triggerLabel

  return (
    <span className={cn('relative inline-flex shrink-0', className)}>
      <Button
        type="button"
        variant={active ? 'soft' : 'ghost'}
        size="icon"
        aria-label={ariaLabel}
        aria-expanded={active}
        aria-haspopup="dialog"
        data-state={active ? 'open' : 'closed'}
        onClick={onOpen}
      >
        <Bell className="h-4 w-4" aria-hidden="true" />
      </Button>
      {safeCount > 0 && (
        <span
          aria-hidden="true"
          data-slot="notification-badge"
          className="pointer-events-none absolute -top-0.5 -right-0.5 inline-flex min-w-[1.125rem] items-center justify-center rounded-full bg-[var(--app-danger)] px-1 py-0.5 font-mono text-[10px] font-semibold leading-none tabular-nums text-[var(--app-on-danger)] shadow-xs"
        >
          {displayCount}
        </span>
      )}
    </span>
  )
}
