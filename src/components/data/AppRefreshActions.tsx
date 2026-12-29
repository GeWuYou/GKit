import { useMemo, type ReactNode } from 'react'
import { RotateCw } from 'lucide-react'
import { useAutoRefresh } from '../../hooks/useAutoRefresh.js'
import { cn } from '../../lib/cn.js'
import { formatUiMessage, useWorkbenchUi } from '../../provider/WorkbenchUiProvider.js'
import { AppSelect, type SelectOption } from '../ui/AppSelect.js'
import { Button } from '../ui/Button.js'

export interface AutoRefreshIntervalOption {
  /** Polling interval in milliseconds, or `null` / `0` for disabled. */
  value: number | null
  label?: string
}

export interface AppRefreshAutoRefreshConfig {
  /** Current polling interval in milliseconds (`null` or `0` disables auto-refresh). */
  intervalMs: number | null
  onIntervalChange: (intervalMs: number | null) => void
  /** Custom selectable interval options. Defaults to Off, 10s, 30s, 60s. */
  options?: readonly AutoRefreshIntervalOption[]
  /** Pause periodic refresh when the document tab is hidden. Defaults to `true`. */
  pauseWhenHidden?: boolean
  ariaLabel?: string
}

export interface AppRefreshActionsProps {
  loading: boolean
  onRefresh: () => void | Promise<void>
  disabled?: boolean
  pending?: boolean
  degraded?: boolean
  statusText?: string
  refreshLabel?: string
  /** Optional visibility-aware auto-refresh interval selector backed by `useAutoRefresh`. */
  autoRefresh?: AppRefreshAutoRefreshConfig
  controls?: ReactNode
  primaryAction?: ReactNode
  children?: ReactNode
  className?: string
}

const DEFAULT_AUTO_REFRESH_OPTIONS: readonly AutoRefreshIntervalOption[] = [
  { value: null },
  { value: 10_000 },
  { value: 30_000 },
  { value: 60_000 },
]

function formatIntervalShort(intervalMs: number): string {
  if (intervalMs >= 60_000 && intervalMs % 60_000 === 0) {
    return `${intervalMs / 60_000}m`
  }
  return `${Math.round(intervalMs / 1000)}s`
}

/**
 * Header refresh action toolbar with optional controls, optional visibility-aware
 * auto-refresh interval selector, primary action slot, and polite live status row.
 */
export function AppRefreshActions({
  loading,
  onRefresh,
  disabled = false,
  pending = false,
  degraded = false,
  statusText,
  refreshLabel,
  autoRefresh,
  controls,
  primaryAction,
  children,
  className,
}: AppRefreshActionsProps) {
  const { messages } = useWorkbenchUi()
  const resolvedRefreshLabel = refreshLabel ?? messages.refresh.action
  const showStatus = Boolean(pending || degraded || statusText)
  const resolvedStatusText = statusText ?? (pending ? messages.refresh.pending : messages.refresh.degraded)

  const activeInterval = autoRefresh?.intervalMs ?? 0
  useAutoRefresh({
    enabled: Boolean(autoRefresh && activeInterval > 0 && !disabled),
    intervalMs: activeInterval,
    pauseWhenHidden: autoRefresh?.pauseWhenHidden ?? true,
    onRefresh,
  })

  const autoRefreshOptions = useMemo<SelectOption[]>(() => {
    if (!autoRefresh) return []
    const source = autoRefresh.options ?? DEFAULT_AUTO_REFRESH_OPTIONS
    return source.map((opt) => {
      const isOff = opt.value === null || opt.value <= 0
      const valueStr = isOff ? 'off' : String(opt.value)
      const label =
        opt.label ??
        (isOff
          ? messages.refresh.autoRefreshOff
          : formatUiMessage(messages.refresh.autoRefreshEvery, { interval: formatIntervalShort(opt.value!) }))
      return { value: valueStr, label }
    })
  }, [autoRefresh, messages.refresh.autoRefreshOff, messages.refresh.autoRefreshEvery])

  const selectedIntervalValue = activeInterval > 0 ? String(activeInterval) : 'off'

  return (
    <div className={cn('flex flex-col items-end gap-1.5 min-w-0 max-w-full', className)}>
      <div className="flex flex-wrap items-center justify-end gap-2 min-w-0 max-w-full">
        {controls && <div className="flex flex-wrap items-center gap-2 min-w-0 max-w-full">{controls}</div>}
        <div className="flex flex-wrap items-center gap-2 min-w-0 max-w-full">
          {children}
          {autoRefresh && (
            <AppSelect
              layout="inline"
              value={selectedIntervalValue}
              disabled={disabled}
              ariaLabel={autoRefresh.ariaLabel ?? messages.refresh.autoRefresh}
              options={autoRefreshOptions}
              onValueChange={(nextVal) => {
                if (nextVal === 'off' || nextVal === '') {
                  autoRefresh.onIntervalChange(null)
                } else {
                  const parsed = Number(nextVal)
                  autoRefresh.onIntervalChange(Number.isFinite(parsed) && parsed > 0 ? parsed : null)
                }
              }}
            />
          )}
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={loading || disabled}
            onClick={() => void onRefresh()}
          >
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
