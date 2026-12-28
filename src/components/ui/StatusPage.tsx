import type { ReactNode } from 'react'
import { AlertCircle, AlertTriangle, Info } from 'lucide-react'
import { cn } from '../../lib/cn.js'
import { useWorkbenchUi } from '../../provider/WorkbenchUiProvider.js'
import { AppIdentifier } from './AppIdentifier.js'

export interface StatusPageProps {
  tone?: 'error' | 'warning' | 'info'
  code?: string | number
  title: string
  description?: string
  diagnosticId?: string
  diagnosticLabel?: string
  details?: ReactNode
  primaryAction?: ReactNode
  secondaryAction?: ReactNode
  icon?: ReactNode
  className?: string
}

const TONE_STYLES: Record<'error' | 'warning' | 'info', { badge: string; code: string }> = {
  error: {
    badge: 'border-[var(--app-danger-border)] bg-[var(--app-danger-soft)] text-[var(--app-danger)]',
    code: 'text-[var(--app-danger)]',
  },
  warning: {
    badge: 'border-[var(--app-warning-border)] bg-[var(--app-warning-soft)] text-[var(--app-warning)]',
    code: 'text-[var(--app-warning)]',
  },
  info: {
    badge: 'border-[var(--app-info-border)] bg-[var(--app-info-soft)] text-[var(--app-info)]',
    code: 'text-[var(--app-info)]',
  },
}

function DefaultToneIcon({ tone }: { tone: 'error' | 'warning' | 'info' }) {
  if (tone === 'warning') return <AlertTriangle className="h-6 w-6" aria-hidden="true" />
  if (tone === 'info') return <Info className="h-6 w-6" aria-hidden="true" />
  return <AlertCircle className="h-6 w-6" aria-hidden="true" />
}

/**
 * Theme-aware standalone status surface for ErrorBoundary, 403, 404, offline, and service degraded pages.
 */
export function StatusPage({
  tone = 'error',
  code,
  title,
  description,
  diagnosticId,
  diagnosticLabel,
  details,
  primaryAction,
  secondaryAction,
  icon,
  className,
}: StatusPageProps) {
  const { messages } = useWorkbenchUi()
  const styles = TONE_STYLES[tone]
  const resolvedDiagnosticLabel = diagnosticLabel ?? messages.error.diagnosticId
  const hasDetails = Boolean(diagnosticId || details)

  return (
    <section
      role="status"
      aria-live="polite"
      className={cn(
        'mx-auto flex w-full max-w-lg min-w-0 flex-col items-center justify-center rounded-2xl border border-[var(--app-border)] bg-[var(--app-surface)] px-6 py-10 text-center shadow-[var(--app-shadow-card)]',
        className,
      )}
    >
      <span
        className={cn('mb-4 inline-flex h-12 w-12 items-center justify-center rounded-2xl border', styles.badge)}
        aria-hidden="true"
      >
        {icon ?? <DefaultToneIcon tone={tone} />}
      </span>

      {code !== undefined && code !== '' && (
        <p className={cn('mb-1 font-mono text-2xl font-bold tracking-tight', styles.code)}>{code}</p>
      )}

      <h1 className="text-lg sm:text-xl font-semibold tracking-tight text-[var(--app-fg)] break-words">{title}</h1>

      {description && (
        <p className="mt-2 max-w-md text-sm leading-relaxed text-[var(--app-fg-muted)] break-words">{description}</p>
      )}

      {(primaryAction || secondaryAction) && (
        <div className="mt-6 flex flex-wrap items-center justify-center gap-3 min-w-0">
          {primaryAction}
          {secondaryAction}
        </div>
      )}

      {hasDetails && (
        <details className="mt-6 w-full min-w-0 rounded-xl border border-[var(--app-border)] bg-[var(--app-surface-muted)]/50 px-3.5 py-2 text-left text-xs text-[var(--app-fg-muted)]">
          <summary className="cursor-pointer select-none py-1 font-medium text-[var(--app-fg)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--app-ring)] rounded-sm">
            {messages.error.details}
          </summary>
          <div className="mt-2 grid gap-2 min-w-0 border-t border-[var(--app-border)] pt-2">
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
    </section>
  )
}
