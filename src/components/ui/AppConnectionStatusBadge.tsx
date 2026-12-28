import { cn } from '../../lib/cn.js'
import { Tooltip } from './Controls.js'

export type ConnectionStatus = 'connected' | 'connecting' | 'reconnecting' | 'disconnected' | 'polling'

export interface AppConnectionStatusBadgeProps {
  status: ConnectionStatus
  label: string
  tooltip: string
  reconnectAriaLabel?: string
  onReconnect?: () => void
  testId?: string
  className?: string
}

/**
 * Controlled realtime/SSE connection status pill with animated indicator dot,
 * tooltip explanation, and optional click-to-reconnect button when degraded.
 */
export function AppConnectionStatusBadge({
  status,
  label,
  tooltip,
  reconnectAriaLabel,
  onReconnect,
  testId = 'realtime-status-badge',
  className,
}: AppConnectionStatusBadgeProps) {
  const isConnected = status === 'connected'
  const isReconnecting = status === 'reconnecting' || status === 'connecting'

  const toneClass = isConnected
    ? 'bg-[var(--app-success-soft)] text-[var(--app-success)] border-[var(--app-success-border)]'
    : isReconnecting
      ? 'bg-[var(--app-warning-soft)] text-[var(--app-warning)] border-[var(--app-warning-border)]'
      : status === 'polling'
        ? 'bg-[var(--app-surface-muted)] text-[var(--app-fg-muted)] border-[var(--app-border)]'
        : 'bg-[var(--app-danger-soft)] text-[var(--app-danger)] border-[var(--app-danger-border)]'

  const content = (
    <>
      <span className="relative flex h-2 w-2 shrink-0" aria-hidden="true">
        {(isConnected || isReconnecting) && (
          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-current opacity-65" />
        )}
        <span className="relative inline-flex h-2 w-2 rounded-full bg-current" />
      </span>
      <span className="hidden sm:inline">{label}</span>
    </>
  )

  const pillClass = cn(
    'inline-flex h-8 min-w-8 select-none items-center justify-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 text-xs font-medium transition-colors',
    toneClass,
    className,
  )

  return (
    <Tooltip content={tooltip} side="bottom">
      {isConnected || !onReconnect ? (
        <span role="status" data-testid={testId} data-status={status} aria-label={label} className={pillClass}>
          {content}
        </span>
      ) : (
        <button
          type="button"
          data-testid={testId}
          data-status={status}
          aria-label={reconnectAriaLabel ? `${label} — ${reconnectAriaLabel}` : label}
          onClick={onReconnect}
          className={cn(
            pillClass,
            'cursor-pointer hover:opacity-85 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--app-ring)]',
          )}
        >
          {content}
        </button>
      )}
    </Tooltip>
  )
}
