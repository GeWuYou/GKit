import { Fragment, createContext, useCallback, useContext, useMemo, type ReactNode } from 'react'
import { AlertTriangle, ChevronDown, ChevronRight, RotateCw } from 'lucide-react'
import { cn } from '../../lib/cn.js'
import { useWorkbenchUi } from '../../provider/WorkbenchUiProvider.js'
import { AppCheckbox } from '../ui/AppCheckbox.js'
import { AppPagination } from '../ui/AppPagination.js'
import { AppScrollArea } from '../ui/AppScrollArea.js'
import { Button } from '../ui/Button.js'
import { EmptyState, Skeleton } from '../ui/Controls.js'
import { DataTableHeader, type AppDataTableSort } from './DataTableHeader.js'
import {
  toKeySet,
  useDataTableSelection,
  type AppDataTableSelection,
  type DataTableRowKey,
} from './useDataTableSelection.js'
import type { DataTableColumn, TableColumnSettingsController } from './useTableColumnSettings.js'

export type { AppDataTableSort }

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
  hidePagerOnSinglePage?: boolean
  showTotal?: boolean
  showSizePicker?: boolean
  showQuickJumper?: boolean
  simple?: boolean
  onPageChange: (page: number) => void
  onPageSizeChange?: (pageSize: number) => void
}

export interface AppDataTableExpandable<T> {
  expandedRowKeys: ReadonlySet<DataTableRowKey> | readonly DataTableRowKey[]
  onExpandedRowKeysChange: (nextKeys: DataTableRowKey[]) => void
  isRowExpandable?: (row: T, index: number) => boolean
  renderExpandedRow: (row: T, index: number) => ReactNode
  expandLabel?: (row: T, index: number) => string
  collapseLabel?: (row: T, index: number) => string
}

export type RowDataAttributes = Record<string, string | number | boolean | undefined>

export interface AppDataTableProps<T> {
  columns: readonly DataTableColumn<T>[]
  /** Optional column settings controller; when passed, overrides raw columns with visibleColumns. */
  columnSettings?: TableColumnSettingsController<T>
  rows: readonly T[]
  rowKey: (row: T, index: number) => DataTableRowKey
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
  /** Visual highlight for the active/focused row (e.g. open detail drawer), distinct from checkbox selection. */
  isRowActive?: (row: T, index: number) => boolean
  getRowClassName?: (row: T, index: number) => string | undefined
  getRowDataAttributes?: (row: T, index: number) => RowDataAttributes | undefined
  selection?: AppDataTableSelection<T>
  expandable?: AppDataTableExpandable<T>
  sort?: AppDataTableSort
  onSortChange?: (key: string, direction: 'asc' | 'desc') => void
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
  isRowActive,
  getRowClassName,
  getRowDataAttributes,
  selection,
  expandable,
  sort,
  onSortChange,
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

  const selectionCtrl = useDataTableSelection(displayedRows, rowKey, selection)

  const expandedKeySet = useMemo<ReadonlySet<DataTableRowKey>>(() => {
    if (!expandable) return new Set()
    return expandable.expandedRowKeys instanceof Set ? expandable.expandedRowKeys : new Set(expandable.expandedRowKeys)
  }, [expandable])

  const toggleExpandRow = useCallback(
    (key: DataTableRowKey) => {
      if (!expandable) return
      const next = toKeySet(expandable.expandedRowKeys)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      expandable.onExpandedRowKeysChange(Array.from(next))
    },
    [expandable],
  )

  const mobileVisibilityClass = responsiveBreakpoint === 'md' ? 'md:hidden' : 'lg:hidden'
  const desktopVisibilityClass = responsiveBreakpoint === 'md' ? 'hidden md:block' : 'hidden lg:block'
  const selectAllLabel = selection?.selectAllLabel ?? t.selectAll
  const hasLeadingCol = Boolean(selectionCtrl || expandable)
  const totalCols = activeColumns.length + (selectionCtrl ? 1 : 0) + (expandable ? 1 : 0)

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
            {selectionCtrl && (
              <div
                data-testid={`${mobileCardsTestId}-select-all`}
                className={cn(
                  mobileVisibilityClass,
                  'flex items-center justify-between gap-2 px-3.5 pt-3 pb-1.5 border-b border-[var(--app-border)]/60 text-xs text-[var(--app-fg-muted)]',
                )}
              >
                <label className="inline-flex items-center gap-2 cursor-pointer select-none">
                  <AppCheckbox
                    checked={selectionCtrl.allChecked}
                    indeterminate={selectionCtrl.indeterminate}
                    disabled={!selectionCtrl.canToggleAll}
                    ariaLabel={selectAllLabel}
                    onCheckedChange={(checked) => selectionCtrl.toggleAll(checked)}
                  />
                  <span className="font-medium text-[var(--app-fg)]">{selectAllLabel}</span>
                </label>
                {selectionCtrl.totalSelectedCount > 0 && (
                  <span className="tabular-nums font-semibold text-[var(--app-primary-text)]">
                    {selectionCtrl.totalSelectedCount}
                  </span>
                )}
              </div>
            )}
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
              <DataTableHeader
                columns={activeColumns}
                selectionCtrl={selectionCtrl}
                selectAllLabel={selectAllLabel}
                hasExpandable={Boolean(expandable)}
                sort={sort}
                onSortChange={onSortChange}
                sortAscendingLabel={t.sortAscending}
                sortDescendingLabel={t.sortDescending}
              />
              <tbody className={cn('divide-y divide-[var(--app-border)]', fetching && 'opacity-65 transition-opacity')}>
                {displayedRows.map((row, rowIndex) => {
                  const key = rowKey(row, rowIndex)
                  const checked = selectionCtrl ? selectionCtrl.isRowChecked(key) : false
                  const checkable = selectionCtrl ? selectionCtrl.isRowCheckable(rowIndex) : false
                  const legacySelected = isRowSelected ? isRowSelected(row, rowIndex) : false
                  const selected = checked || legacySelected
                  const active = isRowActive ? isRowActive(row, rowIndex) : false
                  const rowExpandable = expandable
                    ? expandable.isRowExpandable
                      ? expandable.isRowExpandable(row, rowIndex)
                      : true
                    : false
                  const expanded = rowExpandable && expandedKeySet.has(key)
                  const dataAttrs = normalizeDataAttributes(getRowDataAttributes?.(row, rowIndex))

                  return (
                    <Fragment key={key}>
                      <tr
                        role="row"
                        tabIndex={onRowClick ? 0 : undefined}
                        aria-selected={selectionCtrl ? checked : undefined}
                        data-selected={selected ? 'true' : undefined}
                        data-active={active ? 'true' : undefined}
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
                          active && selected
                            ? 'bg-[var(--app-primary-soft)]/85 ring-1 ring-inset ring-[var(--app-primary-border)]'
                            : active
                              ? 'bg-[var(--app-surface-muted)] ring-1 ring-inset ring-[var(--app-primary-border)]'
                              : selected
                                ? 'bg-[var(--app-primary-soft)]/70'
                                : 'hover:bg-[var(--app-surface-hover)]',
                          getRowClassName?.(row, rowIndex),
                        )}
                        {...dataAttrs}
                      >
                        {selectionCtrl && (
                          <td
                            className="w-11 pl-5 pr-2 py-3.5 align-middle"
                            onClick={(e) => {
                              e.stopPropagation()
                            }}
                          >
                            <AppCheckbox
                              checked={checked}
                              disabled={!checkable}
                              ariaLabel={selection?.rowSelectionLabel?.(row, rowIndex) ?? t.selectRow}
                              onClick={(e) => {
                                e.stopPropagation()
                                e.preventDefault()
                                selectionCtrl.toggleRow(rowIndex, !checked, e.shiftKey)
                              }}
                              onCheckedChange={(nextChecked) => selectionCtrl.toggleRow(rowIndex, nextChecked, false)}
                            />
                          </td>
                        )}
                        {expandable && (
                          <td
                            className={cn('w-10 py-3.5 align-middle', selectionCtrl ? 'px-1' : 'pl-4 pr-1')}
                            onClick={(e) => {
                              e.stopPropagation()
                            }}
                          >
                            {rowExpandable && (
                              <button
                                type="button"
                                aria-expanded={expanded}
                                aria-label={
                                  expanded
                                    ? (expandable.collapseLabel?.(row, rowIndex) ?? t.collapseRow)
                                    : (expandable.expandLabel?.(row, rowIndex) ?? t.expandRow)
                                }
                                onClick={(e) => {
                                  e.stopPropagation()
                                  toggleExpandRow(key)
                                }}
                                className="inline-flex h-7 w-7 items-center justify-center rounded-md text-[var(--app-fg-muted)] hover:bg-[var(--app-surface-muted)] hover:text-[var(--app-fg)] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--app-ring)]"
                              >
                                {expanded ? (
                                  <ChevronDown className="h-4 w-4" aria-hidden="true" />
                                ) : (
                                  <ChevronRight className="h-4 w-4" aria-hidden="true" />
                                )}
                              </button>
                            )}
                          </td>
                        )}
                        {activeColumns.map((col, idx) => (
                          <td
                            key={col.key}
                            className={cn(
                              'py-3.5',
                              idx === 0 && !hasLeadingCol
                                ? 'pl-5 pr-4'
                                : idx === activeColumns.length - 1
                                  ? 'pl-4 pr-5'
                                  : 'px-4',
                              alignClass(col.align),
                              col.cellClassName,
                            )}
                          >
                            {col.render(row, rowIndex)}
                          </td>
                        ))}
                      </tr>
                      {expanded && expandable && (
                        <tr data-expanded-row={String(key)}>
                          <td colSpan={totalCols} className="bg-[var(--app-surface-muted)]/35 px-5 py-3.5">
                            {expandable.renderExpandedRow(row, rowIndex)}
                          </td>
                        </tr>
                      )}
                    </Fragment>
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
          hidePagerOnSinglePage={pagination.hidePagerOnSinglePage}
          showTotal={pagination.showTotal}
          showSizePicker={pagination.showSizePicker}
          showQuickJumper={pagination.showQuickJumper}
          simple={pagination.simple}
          onPageChange={pagination.onPageChange}
          onPageSizeChange={pagination.onPageSizeChange}
        />
      )}
    </>
  )
}
