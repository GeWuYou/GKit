import { createContext, useContext, useMemo, type ReactNode } from 'react'
import { AlertTriangle, RotateCw } from 'lucide-react'
import { cn } from '../../lib/cn.js'
import { useWorkbenchUi } from '../../provider/WorkbenchUiProvider.js'
import { AppPagination } from '../ui/AppPagination.js'
import { AppScrollArea } from '../ui/AppScrollArea.js'
import { Button } from '../ui/Button.js'
import { EmptyState, Skeleton } from '../ui/Controls.js'
import type { DataTableColumn, TableColumnSettingsController } from './useTableColumnSettings.js'

export interface AppDataTableDisplayContextValue {
  compact: boolean
}

const DEFAULT_DISPLAY_CONTEXT: AppDataTableDisplayContextValue = { compact: false }
const COMPACT_DISPLAY_CONTEXT: AppDataTableDisplayContextValue = { compact: true }

export const AppDataTableDisplayContext = createContext<AppDataTableDisplayContextValue>(DEFAULT_DISPLAY_CONTEXT)

export function useAppDataTableCompact(): boolean {
  return useContext(AppDataTableDisplayContext).compact
}

export interface AppDataTablePagination {
  mode: 'client' | 'server'
  page: number
  pageSize: number
  /** Required when mode === 'server'; ignored in client mode (derived from rows.length). */
  total?: number
  pageSizes?: readonly number[]
  disabled?: boolean
  showEmpty?: boolean
  onPageChange: (page: number) => void
  onPageSizeChange?: (pageSize: number) => void
}

export type RowDataAttributes = Record<string, string | number | boolean | undefined>

export interface AppDataTableProps<T> {
  columns: readonly DataTableColumn<T>[]
  /** Optional column settings controller; when passed, overrides raw columns with visibleColumns. */
  columnSettings?: TableColumnSettingsController<T>
  rows: readonly T[]
  rowKey: (row: T, index: number) => string | number
  renderMobileCard: (row: T, index: number) => ReactNode
  mobileCardsTestId: string
  /** Viewport breakpoint switching from mobile cards to desktop table. Defaults to 'lg'. */
  responsiveBreakpoint?: 'md' | 'lg'
  mobileGridClassName?: string
  loading?: boolean
  /** Raw pending flag (e.g. before useDeferredPending) that suppresses empty-state flashes while initial data loads. */
  pending?: boolean
  /** Background refetch indicator applied subtly while keeping existing rows visible. */
  fetching?: boolean
  loadingRows?: number
  error?: string | ReactNode
  onRetry?: () => void
  empty?: ReactNode
  onRowClick?: (row: T, index: number) => void
  isRowSelected?: (row: T, index: number) => boolean
  getRowClassName?: (row: T, index: number) => string | undefined
  getRowDataAttributes?: (row: T, index: number) => RowDataAttributes | undefined
  pagination?: AppDataTablePagination
  tableClassName?: string
}

function normalizeDataAttributes(attrs?: RowDataAttributes): Record<string, string> {
  if (!attrs) return {}
  const normalized: Record<string, string> = {}
  for (const [key, value] of Object.entries(attrs)) {
    if (value === undefined) continue
    const attrKey = key.startsWith('data-') ? key : `data-${key}`
    normalized[attrKey] = String(value)
  }
  return normalized
}

export function AppDataTable<T>({
  columns,
  columnSettings,
  rows,
  rowKey,
  renderMobileCard,
  mobileCardsTestId,
  responsiveBreakpoint = 'lg',
  mobileGridClassName,
  loading = false,
  pending = false,
  fetching = false,
  loadingRows = 3,
  error,
  onRetry,
  empty,
  onRowClick,
  isRowSelected,
  getRowClassName,
  getRowDataAttributes,
  pagination,
  tableClassName,
}: AppDataTableProps<T>) {
  const { messages } = useWorkbenchUi()
  const t = messages.dataTable

  const activeColumns = columnSettings ? columnSettings.visibleColumns : columns

  const totalCount = useMemo(() => {
    if (!pagination) return rows.length
    if (pagination.mode === 'server') return pagination.total ?? rows.length
    return rows.length
  }, [pagination, rows.length])

  const effectivePage = useMemo(() => {
    if (!pagination) return 1
    const safeSize = Math.max(1, pagination.pageSize)
    const totalPages = Math.max(1, Math.ceil(totalCount / safeSize))
    return Math.min(Math.max(1, pagination.page), totalPages)
  }, [pagination, totalCount])

  const displayedRows = useMemo(() => {
    if (!pagination || pagination.mode === 'server') return rows
    const start = (effectivePage - 1) * pagination.pageSize
    return rows.slice(start, start + pagination.pageSize)
  }, [effectivePage, pagination, rows])

  const mobileVisibilityClass = responsiveBreakpoint === 'md' ? 'md:hidden' : 'lg:hidden'
  const desktopVisibilityClass = responsiveBreakpoint === 'md' ? 'hidden md:block' : 'hidden lg:block'

  const alignClass = (align?: 'left' | 'right' | 'center') =>
    align === 'right' ? 'text-right' : align === 'center' ? 'text-center' : 'text-left'

  return (
    <>
      {loading ? (
        <div className="p-4 sm:p-5 space-y-3 min-h-[var(--app-list-status-min-h)]">
          {Array.from({ length: loadingRows }).map((_, idx) => (
            <Skeleton key={idx} className="h-11 w-full" />
          ))}
        </div>
      ) : pending && displayedRows.length === 0 ? (
        <div
          role="status"
          aria-live="polite"
          data-testid="data-table-pending"
          className="p-4 sm:p-5 min-h-[var(--app-list-status-min-h)]"
        >
          <span className="sr-only">{messages.common.loading}</span>
        </div>
      ) : error ? (
        <div
          role="alert"
          className="p-6 min-h-[var(--app-list-status-min-h)] flex flex-col items-center justify-center text-center gap-3"
        >
          <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-[var(--app-danger-border)] bg-[var(--app-danger-soft)] text-[var(--app-danger)]">
            <AlertTriangle className="h-5 w-5" />
          </span>
          <div className="text-sm text-[var(--app-fg)]">
            {typeof error === 'string' ? error || t.errorTitle : error}
          </div>
          {onRetry && (
            <Button type="button" variant="outline" size="sm" onClick={onRetry}>
              <RotateCw className="h-3.5 w-3.5" />
              <span>{t.retry}</span>
            </Button>
          )}
        </div>
      ) : displayedRows.length === 0 ? (
        <div className="p-5 sm:p-6 min-h-[var(--app-list-status-min-h)] flex items-center justify-center">
          <div className="w-full">{empty ?? <EmptyState title={t.emptyTitle} />}</div>
        </div>
      ) : (
        <>
          <AppDataTableDisplayContext.Provider value={COMPACT_DISPLAY_CONTEXT}>
            <div
              className={cn(
                mobileVisibilityClass,
                mobileGridClassName ?? 'p-3.5 grid grid-cols-1 md:grid-cols-2 gap-3',
                fetching && 'opacity-65 transition-opacity',
              )}
              data-testid={mobileCardsTestId}
            >
              {displayedRows.map((row, index) => (
                <div key={rowKey(row, index)}>{renderMobileCard(row, index)}</div>
              ))}
            </div>
          </AppDataTableDisplayContext.Provider>

          <AppScrollArea
            orientation="horizontal"
            viewportTabIndex={0}
            className={cn(desktopVisibilityClass, 'w-full')}
            viewportClassName="focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--app-ring)]"
          >
            <table className={cn('w-full text-left text-sm', tableClassName)}>
              <thead className="border-b border-[var(--app-border)] bg-[var(--app-surface-muted)]/60 text-xs text-[var(--app-fg-muted)]">
                <tr>
                  {activeColumns.map((col, idx) => (
                    <th
                      key={col.key}
                      className={cn(
                        'py-3 font-semibold whitespace-nowrap',
                        idx === 0 ? 'pl-5 pr-4' : idx === activeColumns.length - 1 ? 'pl-4 pr-5' : 'px-4',
                        alignClass(col.align),
                        col.headerClassName,
                      )}
                    >
                      {col.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className={cn('divide-y divide-[var(--app-border)]', fetching && 'opacity-65 transition-opacity')}>
                {displayedRows.map((row, rowIndex) => {
                  const selected = isRowSelected ? isRowSelected(row, rowIndex) : false
                  const dataAttrs = normalizeDataAttributes(getRowDataAttributes?.(row, rowIndex))
                  return (
                    <tr
                      key={rowKey(row, rowIndex)}
                      role="row"
                      tabIndex={onRowClick ? 0 : undefined}
                      onClick={onRowClick ? () => onRowClick(row, rowIndex) : undefined}
                      onKeyDown={
                        onRowClick
                          ? (e) => {
                              if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) {
                                e.preventDefault()
                                onRowClick(row, rowIndex)
                              }
                            }
                          : undefined
                      }
                      className={cn(
                        'transition-colors',
                        onRowClick &&
                          'cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--app-ring)]',
                        selected ? 'bg-[var(--app-primary-soft)]/70' : 'hover:bg-[var(--app-surface-hover)]',
                        getRowClassName?.(row, rowIndex),
                      )}
                      {...dataAttrs}
                    >
                      {activeColumns.map((col, idx) => (
                        <td
                          key={col.key}
                          className={cn(
                            'py-3.5',
                            idx === 0 ? 'pl-5 pr-4' : idx === activeColumns.length - 1 ? 'pl-4 pr-5' : 'px-4',
                            alignClass(col.align),
                            col.cellClassName,
                          )}
                        >
                          {col.render(row, rowIndex)}
                        </td>
                      ))}
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </AppScrollArea>
        </>
      )}

      {pagination && (
        <AppPagination
          page={effectivePage}
          pageSize={pagination.pageSize}
          total={totalCount}
          pageSizes={pagination.pageSizes}
          disabled={pagination.disabled}
          showEmpty={pagination.showEmpty}
          onPageChange={pagination.onPageChange}
          onPageSizeChange={pagination.onPageSizeChange}
        />
      )}
    </>
  )
}
