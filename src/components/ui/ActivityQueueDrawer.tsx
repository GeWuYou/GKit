import { useMemo, useRef, useState, type ReactNode } from 'react'
import {
  AlertCircle,
  ArrowDown,
  Ban,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Loader2,
  RotateCcw,
  Terminal,
  Trash2,
  XCircle,
} from 'lucide-react'
import { formatTimeOnly } from '../../format/index.js'
import { useStickToBottom } from '../../hooks/useStickToBottom.js'
import { cn } from '../../lib/cn.js'
import { useWorkbenchUi } from '../../provider/WorkbenchUiProvider.js'
import { AppScrollArea } from './AppScrollArea.js'
import { Badge, type BadgeProps } from './Badge.js'
import { Button } from './Button.js'
import { EmptyState, Skeleton } from './Controls.js'
import { AppDrawer } from './Dialog.js'

export type ActivityJobStatus = 'queued' | 'running' | 'succeeded' | 'failed' | 'cancelled'

export interface ActivityJobItem {
  id: string
  title: string
  subtitle?: string
  status: ActivityJobStatus
  /** Percentage progress (`0..100`). Omit while `running` for an indeterminate bar. */
  progress?: number
  statusLabel?: string
  createdAt?: string | number | Date
  logs?: readonly string[]
  errorMessage?: string
  canCancel?: boolean
  canRetry?: boolean
}

export interface ActivityQueueDrawerProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  items: readonly ActivityJobItem[]
  /** Optional custom slot rendered above the queue list (e.g. quick job launcher form or filters). */
  topSlot?: ReactNode
  /** Render skeleton placeholders while initial queue state is loading. */
  loading?: boolean
  /** Optional queue-level error banner rendered above the list. */
  error?: ReactNode
  title?: ReactNode
  description?: ReactNode
  side?: 'left' | 'right' | 'bottom'
  size?: 'sm' | 'md' | 'lg' | 'xl'
  onCancel?: (id: string) => void
  onRetry?: (id: string) => void
  onClearCompleted?: () => void
  emptyTitle?: string
  emptyDescription?: string
  timeZone?: string
  className?: string
}

const STATUS_BADGE_VARIANT: Record<ActivityJobStatus, BadgeProps['variant']> = {
  queued: 'neutral',
  running: 'primary',
  succeeded: 'success',
  failed: 'danger',
  cancelled: 'warning',
}

function isTerminalStatus(status: ActivityJobStatus): boolean {
  return status === 'succeeded' || status === 'failed' || status === 'cancelled'
}

function StatusIcon({ status }: { status: ActivityJobStatus }) {
  switch (status) {
    case 'running':
      return <Loader2 className="h-3.5 w-3.5 animate-spin text-[var(--app-primary)]" aria-hidden="true" />
    case 'succeeded':
      return <CheckCircle2 className="h-3.5 w-3.5 text-[var(--app-success)]" aria-hidden="true" />
    case 'failed':
      return <XCircle className="h-3.5 w-3.5 text-[var(--app-danger)]" aria-hidden="true" />
    case 'cancelled':
      return <Ban className="h-3.5 w-3.5 text-[var(--app-warning)]" aria-hidden="true" />
    default:
      return <Clock className="h-3.5 w-3.5 text-[var(--app-fg-muted)]" aria-hidden="true" />
  }
}

function StreamingLogViewer({ jobId, logs }: { jobId: string; logs: readonly string[] }) {
  const { messages } = useWorkbenchUi()
  const viewportRef = useRef<HTMLDivElement | null>(null)
  const { isNearBottom, hasNew, scrollToBottom } = useStickToBottom(viewportRef, {
    threshold: 48,
    resetKey: jobId,
    contentDeps: [logs.length],
  })

  return (
    <div data-slot="streaming-log-viewer" className="relative">
      <AppScrollArea
        viewportRef={viewportRef}
        className="h-40 rounded-lg border border-[var(--app-border)] bg-[var(--app-surface-muted)]/80"
        viewportClassName="p-2.5"
      >
        <pre className="m-0 font-mono text-[11px] leading-relaxed whitespace-pre-wrap [overflow-wrap:anywhere] text-[var(--app-fg)]">
          {logs.join('\n')}
        </pre>
      </AppScrollArea>

      {hasNew && !isNearBottom && (
        <div className="pointer-events-none absolute inset-x-0 bottom-2 flex justify-end px-2.5">
          <Button
            type="button"
            variant="soft"
            size="sm"
            onClick={() => scrollToBottom('smooth')}
            className="pointer-events-auto h-7 rounded-full px-2.5 text-xs shadow-[var(--app-shadow-floating)]"
          >
            <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{messages.activityQueue.jumpToLatest}</span>
          </Button>
        </div>
      )}
    </div>
  )
}

/**
 * Slide-over activity/job queue drawer built on `<AppDrawer>` + `<AppScrollArea>`,
 * supporting status badges, determinate/indeterminate progress bars, expandable
 * streaming log viewers, and cancel/retry/clear-completed action slots.
 */
export function ActivityQueueDrawer({
  open,
  onOpenChange,
  items,
  topSlot,
  loading = false,
  error,
  title,
  description,
  side = 'right',
  size = 'md',
  onCancel,
  onRetry,
  onClearCompleted,
  emptyTitle,
  emptyDescription,
  timeZone,
  className,
}: ActivityQueueDrawerProps) {
  const { locale, messages } = useWorkbenchUi()
  const t = messages.activityQueue
  const [expandedLogs, setExpandedLogs] = useState<ReadonlySet<string>>(() => new Set())

  const hasCompleted = useMemo(() => items.some((item) => isTerminalStatus(item.status)), [items])

  const toggleLogs = (id: string) => {
    setExpandedLogs((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const footer =
    onClearCompleted && hasCompleted ? (
      <Button type="button" variant="outline" size="sm" onClick={onClearCompleted}>
        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
        <span>{t.clearCompleted}</span>
      </Button>
    ) : undefined

  return (
    <AppDrawer
      open={open}
      onOpenChange={onOpenChange}
      side={side}
      size={size}
      title={title ?? t.title}
      description={description}
      footer={footer}
      className={className}
    >
      <div className="space-y-3">
        {topSlot && <div data-slot="activity-queue-top-slot">{topSlot}</div>}

        {error && (
          <div
            role="alert"
            data-slot="activity-queue-error"
            className="flex items-start gap-2 rounded-xl border border-[var(--app-danger-border)] bg-[var(--app-danger-soft)] px-3 py-2.5 text-xs text-[var(--app-danger)]"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <div className="min-w-0 flex-1 break-words">{error}</div>
          </div>
        )}

        {loading ? (
          <div
            data-slot="activity-queue-loading"
            aria-busy="true"
            aria-label={messages.common.loading}
            className="space-y-2.5"
          >
            <Skeleton className="h-16 w-full rounded-xl" />
            <Skeleton className="h-16 w-full rounded-xl" />
            <Skeleton className="h-16 w-full rounded-xl" />
          </div>
        ) : items.length === 0 ? (
          <EmptyState title={emptyTitle ?? t.empty} description={emptyDescription} size="sm" />
        ) : (
          <div className="space-y-3">
            {items.map((item) => {
              const logs = item.logs ?? []
              const hasLogs = logs.length > 0
              const logsOpen = expandedLogs.has(item.id)
              const clampedProgress =
                typeof item.progress === 'number' && Number.isFinite(item.progress)
                  ? Math.min(100, Math.max(0, Math.round(item.progress)))
                  : null
              const allowCancel = Boolean(
                onCancel && (item.canCancel ?? (item.status === 'queued' || item.status === 'running')),
              )
              const allowRetry = Boolean(
                onRetry && (item.canRetry ?? (item.status === 'failed' || item.status === 'cancelled')),
              )
              const timestamp =
                item.createdAt !== undefined
                  ? formatTimeOnly(item.createdAt, { locale, timeZone, includeSeconds: false })
                  : null

              return (
                <div
                  key={item.id}
                  data-slot="activity-job-item"
                  data-status={item.status}
                  className="space-y-2.5 rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)] p-3.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex min-w-0 items-start gap-2">
                      <span className="mt-0.5 shrink-0">
                        <StatusIcon status={item.status} />
                      </span>
                      <div className="min-w-0">
                        <div className="truncate text-sm font-medium text-[var(--app-fg)]">{item.title}</div>
                        {item.subtitle && (
                          <div className="truncate text-xs text-[var(--app-fg-muted)]">{item.subtitle}</div>
                        )}
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-1.5">
                      {timestamp && (
                        <span className="font-mono text-[11px] tabular-nums text-[var(--app-fg-faint)]">
                          {timestamp}
                        </span>
                      )}
                      <Badge
                        variant={STATUS_BADGE_VARIANT[item.status]}
                        dot={item.status === 'running'}
                        pulse={item.status === 'running'}
                      >
                        {item.statusLabel ?? item.status}
                      </Badge>
                    </div>
                  </div>

                  {(item.status === 'running' || clampedProgress !== null) && (
                    <div className="space-y-1">
                      <div
                        role="progressbar"
                        aria-label={item.title}
                        aria-valuemin={0}
                        aria-valuemax={100}
                        aria-valuenow={clampedProgress ?? undefined}
                        className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--app-surface-muted)]"
                      >
                        <div
                          style={{ width: clampedProgress !== null ? `${clampedProgress}%` : '45%' }}
                          className={cn(
                            'h-full rounded-full transition-all duration-[var(--app-motion-ui)]',
                            item.status === 'failed'
                              ? 'bg-[var(--app-danger)]'
                              : item.status === 'succeeded'
                                ? 'bg-[var(--app-success)]'
                                : 'bg-[var(--app-primary)]',
                            item.status === 'running' && clampedProgress === null && 'animate-pulse',
                          )}
                        />
                      </div>
                      {clampedProgress !== null && (
                        <div className="text-right font-mono text-[11px] tabular-nums text-[var(--app-fg-faint)]">
                          {clampedProgress}%
                        </div>
                      )}
                    </div>
                  )}

                  {item.errorMessage && (
                    <div
                      role="alert"
                      className="flex items-start gap-1.5 rounded-lg border border-[var(--app-danger-border)] bg-[var(--app-danger-soft)] px-2.5 py-2 text-xs text-[var(--app-danger)]"
                    >
                      <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span className="min-w-0 break-words">{item.errorMessage}</span>
                    </div>
                  )}

                  {(hasLogs || allowCancel || allowRetry) && (
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                      <div>
                        {hasLogs && (
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            aria-expanded={logsOpen}
                            onClick={() => toggleLogs(item.id)}
                            className="h-7 px-2 text-xs"
                          >
                            <Terminal className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>{t.logs}</span>
                            {logsOpen ? (
                              <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
                            ) : (
                              <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                            )}
                          </Button>
                        )}
                      </div>

                      <div className="flex items-center gap-1.5">
                        {allowCancel && (
                          <Button type="button" variant="outline" size="sm" onClick={() => onCancel?.(item.id)}>
                            {t.cancel}
                          </Button>
                        )}
                        {allowRetry && (
                          <Button type="button" variant="soft" size="sm" onClick={() => onRetry?.(item.id)}>
                            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>{t.retry}</span>
                          </Button>
                        )}
                      </div>
                    </div>
                  )}

                  {hasLogs && logsOpen && <StreamingLogViewer jobId={item.id} logs={logs} />}
                </div>
              )
            })}
          </div>
        )}
      </div>
    </AppDrawer>
  )
}
