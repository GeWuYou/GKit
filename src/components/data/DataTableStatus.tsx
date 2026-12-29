import type { ReactNode } from 'react'
import { AlertTriangle, RotateCw } from 'lucide-react'
import { Button } from '../ui/Button.js'
import { EmptyState, Skeleton } from '../ui/Controls.js'

export interface DataTableStatusProps {
  loading: boolean
  pending: boolean
  loadingRows: number
  error?: string | ReactNode
  onRetry?: () => void
  empty?: ReactNode
  rowCount: number
  loadingLabel: string
  errorTitle: string
  retryLabel: string
  emptyTitle: string
}

export function DataTableStatus({
  loading,
  pending,
  loadingRows,
  error,
  onRetry,
  empty,
  rowCount,
  loadingLabel,
  errorTitle,
  retryLabel,
  emptyTitle,
}: DataTableStatusProps) {
  if (loading) {
    return (
      <div className="p-4 sm:p-5 space-y-3 min-h-[var(--app-list-status-min-h)]">
        {Array.from({ length: loadingRows }).map((_, idx) => (
          <Skeleton key={idx} className="h-11 w-full" />
        ))}
      </div>
    )
  }

  if (pending && rowCount === 0) {
    return (
      <div
        role="status"
        aria-live="polite"
        data-testid="data-table-pending"
        className="p-4 sm:p-5 min-h-[var(--app-list-status-min-h)]"
      >
        <span className="sr-only">{loadingLabel}</span>
      </div>
    )
  }

  if (error) {
    return (
      <div
        role="alert"
        className="p-6 min-h-[var(--app-list-status-min-h)] flex flex-col items-center justify-center text-center gap-3"
      >
        <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-[var(--app-danger-border)] bg-[var(--app-danger-soft)] text-[var(--app-danger)]">
          <AlertTriangle className="h-5 w-5" aria-hidden="true" />
        </span>
        <div className="text-sm text-[var(--app-fg)]">{typeof error === 'string' ? error || errorTitle : error}</div>
        {onRetry && (
          <Button type="button" variant="outline" size="sm" onClick={onRetry}>
            <RotateCw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{retryLabel}</span>
          </Button>
        )}
      </div>
    )
  }

  if (rowCount === 0) {
    return (
      <div className="p-5 sm:p-6 min-h-[var(--app-list-status-min-h)] flex items-center justify-center">
        <div className="w-full">{empty ?? <EmptyState title={emptyTitle} />}</div>
      </div>
    )
  }

  return null
}
