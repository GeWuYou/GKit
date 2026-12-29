import { cn } from '../../lib/cn.js'
import type { RealtimeConnectionStatus } from '../../realtime/eventStream.js'
import { Tooltip } from './Controls.js'

export type ConnectionStatus = 'connected' | 'connecting' | 'reconnecting' | 'disconnected' | 'polling'

/**
 * Maps a `RealtimeConnectionStatus` (from `@gewuyou/gkit-ui/realtime`) or `ConnectionStatus`
 * into a canonical badge presentation status.
 */
export function mapRealtimeStatusToBadge(status: RealtimeConnectionStatus | ConnectionStatus): ConnectionStatus {
  switch (status) {
    case 'connected':
      return 'connected'
    case 'connecting':
      return 'connecting'
    case 'reconnecting':
      return 'reconnecting'
    case 'idle':
    case 'polling':
      return 'polling'
    case 'unauthorized':
    case 'unavailable':
    case 'disconnected':
    default:
      return 'disconnected'
  }
}

export interface AppConnectionStatusBadgeProps {
  status: ConnectionStatus | RealtimeConnectionStatus
  label: string
  tooltip: string
  reconnectAriaLabel?: string
  onReconnect?: () => void
  /** Indicates live updates are paused (e.g. user paused stream or buffered incoming events). */
  paused?: boolean
  /** Number of buffered/pending updates accumulated while paused. */
  bufferedCount?: number
  /** Optional label displayed while `paused` is true (defaults to `label`). */
  pausedLabel?: string
  /** Optional callback triggered when clicking the badge while `paused` is true. */
  onResume?: () => void
  /** Optional accessible suffix when clicking to resume from paused state. */
  resumeAriaLabel?: string
  testId?: string
  className?: string
}

/**
 * Controlled realtime/SSE connection status pill with animated indicator dot,
 * tooltip explanation, direct `RealtimeConnectionStatus` support, paused/buffered state,
 * and optional click-to-reconnect or click-to-resume button.
 */
export function AppConnectionStatusBadge({
  status,
  label,
  tooltip,
  reconnectAriaLabel,
  onReconnect,
  paused = false,
  bufferedCount,
  pausedLabel,
  onResume,
  resumeAriaLabel,
  testId = 'realtime-status-badge',
  className,
}: AppConnectionStatusBadgeProps) {
  const badgeStatus = mapRealtimeStatusToBadge(status)
  const isConnected = badgeStatus === 'connected'
  const isReconnecting = badgeStatus === 'reconnecting' || badgeStatus === 'connecting'
  const displayLabel = paused ? (pausedLabel ?? label) : label
  const showBufferedCount = paused && typeof bufferedCount === 'number' && bufferedCount > 0

  const toneClass = paused
    ? 'bg-[var(--app-warning-soft)] text-[var(--app-warning)] border-[var(--app-warning-border)]'
    : isConnected
      ? 'bg-[var(--app-success-soft)] text-[var(--app-success)] border-[var(--app-success-border)]'
      : isReconnecting
        ? 'bg-[var(--app-warning-soft)] text-[var(--app-warning)] border-[var(--app-warning-border)]'
        : badgeStatus === 'polling'
          ? 'bg-[var(--app-surface-muted)] text-[var(--app-fg-muted)] border-[var(--app-border)]'
          : 'bg-[var(--app-danger-soft)] text-[var(--app-danger)] border-[var(--app-danger-border)]'

  const content = (
    <>
      <span className="relative flex h-2 w-2 shrink-0" aria-hidden="true">
        {!paused && (isConnected || isReconnecting) && (
          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-current opacity-65" />
        )}
        <span className="relative inline-flex h-2 w-2 rounded-full bg-current" />
      </span>
      <span className="hidden sm:inline">{displayLabel}</span>
      {showBufferedCount && (
        <span
          data-slot="buffered-count"
          className="rounded-full bg-current/15 px-1.5 py-0 font-mono text-[11px] font-semibold tabular-nums"
        >
          +{bufferedCount}
        </span>
      )}
    </>
  )

  const pillClass = cn(
    'inline-flex h-8 min-w-8 select-none items-center justify-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 text-xs font-medium transition-colors',
    toneClass,
    className,
  )

  const interactiveAction = paused ? onResume : !isConnected ? onReconnect : undefined
  const interactiveAriaSuffix = paused ? resumeAriaLabel : reconnectAriaLabel
  const baseAriaLabel = showBufferedCount ? `${displayLabel} (+${bufferedCount})` : displayLabel

  return (
    <Tooltip content={tooltip} side="bottom">
      {!interactiveAction ? (
        <span
          role="status"
          data-testid={testId}
          data-status={status}
          data-badge-status={badgeStatus}
          data-paused={paused ? 'true' : undefined}
          aria-label={baseAriaLabel}
          className={pillClass}
        >
          {content}
        </span>
      ) : (
        <button
          type="button"
          data-testid={testId}
          data-status={status}
          data-badge-status={badgeStatus}
          data-paused={paused ? 'true' : undefined}
          aria-label={interactiveAriaSuffix ? `${baseAriaLabel} — ${interactiveAriaSuffix}` : baseAriaLabel}
          onClick={interactiveAction}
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
