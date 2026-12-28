import type { ReactNode } from 'react'
import { AlertCircle, AlertTriangle, RotateCw } from 'lucide-react'
import { cn } from '../../lib/cn.js'
import { useWorkbenchUi } from '../../provider/WorkbenchUiProvider.js'
import { AppIdentifier } from './AppIdentifier.js'
import { Button } from './Button.js'

export interface AppErrorFeedbackProps {
  tone?: 'error' | 'warning'
  title?: string
  message: string
  onRetry?: () => void
  retryLabel?: string
  diagnosticId?: string
  diagnosticLabel?: string
  details?: ReactNode
  actions?: ReactNode
  className?: string
}

/**
 * Inline `role="alert"` error or warning feedback banner with optional retry action
 * and collapsible diagnostic identifier / technical details.
 */
export function AppErrorFeedback({
  tone = 'error',
  title,
  message,
  onRetry,
  retryLabel,
  diagnosticId,
  diagnosticLabel,
  details,
  actions,
  className,
}: AppErrorFeedbackProps) {
  const { messages } = useWorkbenchUi()
  const isWarning = tone === 'warning'
  const resolvedDiagnosticLabel = diagnosticLabel ?? messages.error.diagnosticId
  const hasDetails = Boolean(diagnosticId || details)

  return (
    <div
      role="alert"
      className={cn(
        'min-w-0 max-w-full rounded-xl border p-3.5 text-sm',
        isWarning
          ? 'border-[var(--app-warning-border)] bg-[var(--app-warning-soft)] text-[var(--app-fg)]'
          : 'border-[var(--app-danger-border)] bg-[var(--app-danger-soft)] text-[var(--app-fg)]',
        className,
      )}
    >
      <div className="flex items-start gap-3 min-w-0">
        <span
          className={cn(
            'mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center',
            isWarning ? 'text-[var(--app-warning)]' : 'text-[var(--app-danger)]',
          )}
          aria-hidden="true"
        >
          {isWarning ? <AlertTriangle className="h-4 w-4" /> : <AlertCircle className="h-4 w-4" />}
        </span>

        <div className="min-w-0 flex-1 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2 min-w-0">
            <div className="min-w-0 flex-1 space-y-0.5">
              {title && <p className="font-semibold text-[var(--app-fg)] break-words">{title}</p>}
              <p className="select-text text-sm text-[var(--app-fg)] break-words">{message}</p>
            </div>
            {(onRetry || actions) && (
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {onRetry && (
                  <Button type="button" variant="outline" size="sm" onClick={onRetry}>
                    <RotateCw className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{retryLabel ?? messages.common.retry}</span>
                  </Button>
                )}
                {actions}
              </div>
            )}
          </div>

          {hasDetails && (
            <details className="min-w-0 text-xs text-[var(--app-fg-muted)]">
              <summary className="w-fit max-w-full cursor-pointer select-none py-1 font-medium text-[var(--app-fg)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--app-ring)] rounded-sm">
                {messages.error.details}
              </summary>
              <div className="mt-2 grid gap-1.5 min-w-0 border-t border-[var(--app-border)] pt-2">
                {diagnosticId && (
                  <div className="flex flex-wrap items-center gap-2 min-w-0">
                    <span className="text-xs text-[var(--app-fg-muted)]">{resolvedDiagnosticLabel}</span>
                    <AppIdentifier value={diagnosticId} label={resolvedDiagnosticLabel} />
                  </div>
                )}
                {details && <div className="min-w-0 break-words">{details}</div>}
              </div>
            </details>
          )}
        </div>
      </div>
    </div>
  )
}
