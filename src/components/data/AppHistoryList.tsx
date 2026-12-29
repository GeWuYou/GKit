import type { ReactNode } from 'react'
import { cn } from '../../lib/cn.js'
import { useWorkbenchUi } from '../../provider/WorkbenchUiProvider.js'
import { AppDataLoading } from '../ui/AppDataLoading.js'
import { AppErrorFeedback } from '../ui/AppErrorFeedback.js'
import { EmptyState } from '../ui/Controls.js'

export interface AppHistoryListProps<T> {
  items: readonly T[]
  itemKey: (item: T, index: number) => string | number
  loading?: boolean
  error?: unknown
  onRetry?: () => void
  emptyText?: string
  loadingText?: string
  label: string
  renderSummary: (item: T) => ReactNode
  renderDetails?: (item: T) => ReactNode
  renderActions?: (item: T) => ReactNode
  pagination?: ReactNode
  paginateEmpty?: boolean
  className?: string
}

function resolveErrorMessage(error: unknown, fallback: string): string {
  if (typeof error === 'string' && error.trim().length > 0) return error
  if (error instanceof Error && error.message.trim().length > 0) return error.message
  return fallback
}

/**
 * Generic history/timeline list with unified loading, error-retry, empty state,
 * structured summary/details/actions rows, and pagination slot.
 */
export function AppHistoryList<T>({
  items,
  itemKey,
  loading = false,
  error,
  onRetry,
  emptyText,
  loadingText,
  label,
  renderSummary,
  renderDetails,
  renderActions,
  pagination,
  paginateEmpty = false,
  className,
}: AppHistoryListProps<T>) {
  const { messages } = useWorkbenchUi()
  const hasError = error !== null && error !== undefined && error !== false
  const showPagination = Boolean(pagination) && !loading && !hasError && (items.length > 0 || paginateEmpty)

  return (
    <section aria-label={label} aria-busy={loading} className={cn('grid gap-3 min-w-0', className)}>
      {loading ? (
        <AppDataLoading label={loadingText} />
      ) : hasError ? (
        <AppErrorFeedback message={resolveErrorMessage(error, messages.dataTable.errorTitle)} onRetry={onRetry} />
      ) : items.length === 0 ? (
        <EmptyState title={emptyText ?? messages.dataTable.emptyTitle} size="sm" />
      ) : (
        items.map((item, index) => {
          const details = renderDetails?.(item)
          const actions = renderActions?.(item)
          return (
            <article
              key={itemKey(item, index)}
              className="grid gap-2 rounded-xl border border-[var(--app-border)] bg-[var(--app-surface-muted)]/55 p-3.5 min-w-0"
            >
              <div className="flex flex-wrap items-center gap-2 min-w-0">{renderSummary(item)}</div>
              {details !== null && details !== undefined && details !== false && (
                <div className="min-w-0 text-xs text-[var(--app-fg-muted)]">{details}</div>
              )}
              {actions !== null && actions !== undefined && actions !== false && (
                <div className="flex flex-wrap items-center gap-2 min-w-0">{actions}</div>
              )}
            </article>
          )
        })
      )}
      {showPagination ? pagination : null}
    </section>
  )
}
