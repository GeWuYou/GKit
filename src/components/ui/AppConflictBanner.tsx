import { AlertCircle, RefreshCw, ShieldCheck } from 'lucide-react'
import { cn } from '../../lib/cn.js'
import { useWorkbenchUi } from '../../provider/WorkbenchUiProvider.js'
import { Button } from './Button.js'

export interface AppConflictBannerProps {
  onKeepLocal: () => void
  onReloadSource: () => void
  title?: string
  description?: string
  keepLocalLabel?: string
  reloadLabel?: string
  disabled?: boolean
  className?: string
}

/**
 * Product-neutral external conflict notification banner allowing the user to
 * retain local edits or reload the latest upstream resource.
 */
export function AppConflictBanner({
  onKeepLocal,
  onReloadSource,
  title,
  description,
  keepLocalLabel,
  reloadLabel,
  disabled = false,
  className,
}: AppConflictBannerProps) {
  const { messages } = useWorkbenchUi()
  const t = messages.conflict

  return (
    <div
      role="status"
      aria-live="polite"
      data-slot="conflict-banner"
      className={cn(
        'flex flex-wrap items-center justify-between gap-2.5 rounded-[var(--app-radius-control)] border border-[var(--app-warning-border)] bg-[var(--app-warning-soft)] px-3.5 py-2.5 text-xs text-[var(--app-warning)]',
        className,
      )}
    >
      <div className="flex min-w-0 items-start gap-2">
        <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
        <div className="min-w-0 space-y-0.5">
          <div className="font-semibold text-[var(--app-fg)]">{title ?? t.title}</div>
          <div className="text-[11px] leading-relaxed text-[var(--app-fg-muted)]">{description ?? t.body}</div>
        </div>
      </div>

      <div className="flex shrink-0 flex-wrap items-center gap-1.5">
        <Button type="button" size="sm" variant="secondary" disabled={disabled} onClick={onKeepLocal}>
          <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
          <span>{keepLocalLabel ?? t.keepLocal}</span>
        </Button>
        <Button type="button" size="sm" variant="soft" disabled={disabled} onClick={onReloadSource}>
          <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
          <span>{reloadLabel ?? t.reloadSource}</span>
        </Button>
      </div>
    </div>
  )
}
