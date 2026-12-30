import { ArrowDown, ArrowUp, ArrowUpDown } from 'lucide-react'
import { cn } from '../../lib/cn.js'
import { AppActionTooltip } from '../ui/AppActionTooltip.js'
import { AppCheckbox } from '../ui/AppCheckbox.js'
import type { DataTableSelectionController } from './useDataTableSelection.js'
import type { DataTableColumn } from './useTableColumnSettings.js'

export interface AppDataTableSort {
  key: string
  direction: 'asc' | 'desc'
}

export type AppDataTableSortCycle = 'tri-state' | 'binary'

function oppositeSortDirection(dir: 'asc' | 'desc'): 'asc' | 'desc' {
  return dir === 'asc' ? 'desc' : 'asc'
}

/**
 * Computes the next table sort state for a column click under `'tri-state'` or `'binary'` cycling.
 *
 * - `'binary'`: unsorted -> `firstDir`; active -> opposite direction.
 * - `'tri-state'`:
 *   - Clicking an unsorted column -> `{ key, direction: firstDir }`.
 *   - Clicking the `defaultSort` column toggles cleanly between `defaultSort` and its opposite.
 *   - Clicking a non-default column cycles `firstDir` -> `oppositeDir` -> `defaultSort ?? null`.
 */
export function computeNextTableSort(
  colKey: string,
  colDefaultDir: 'asc' | 'desc' | undefined,
  currentSort: AppDataTableSort | null | undefined,
  defaultSort?: AppDataTableSort | null,
  sortCycle: AppDataTableSortCycle = 'tri-state',
): AppDataTableSort | null {
  const isDefaultCol = defaultSort != null && defaultSort.key === colKey
  const firstDir: 'asc' | 'desc' = colDefaultDir ?? (isDefaultCol ? defaultSort.direction : 'asc')

  if (sortCycle === 'binary') {
    if (currentSort?.key === colKey) {
      return { key: colKey, direction: oppositeSortDirection(currentSort.direction) }
    }
    return { key: colKey, direction: firstDir }
  }

  if (currentSort?.key !== colKey) {
    return { key: colKey, direction: firstDir }
  }

  if (isDefaultCol) {
    if (currentSort.direction === defaultSort.direction) {
      return { key: colKey, direction: oppositeSortDirection(defaultSort.direction) }
    }
    return { key: defaultSort.key, direction: defaultSort.direction }
  }

  if (currentSort.direction === firstDir) {
    return { key: colKey, direction: oppositeSortDirection(firstDir) }
  }
  return defaultSort ? { key: defaultSort.key, direction: defaultSort.direction } : null
}

function resolveNextSortHint(
  colKey: string,
  currentSort: AppDataTableSort | null | undefined,
  nextSort: AppDataTableSort | null,
  defaultSort: AppDataTableSort | null | undefined,
  sortCycle: AppDataTableSortCycle,
  labels: {
    sortAscending: string
    sortDescending: string
    sortResetToDefault: string
    sortClear: string
  },
): string {
  if (nextSort === null) return labels.sortClear
  const isResetToDefault =
    sortCycle === 'tri-state' &&
    defaultSort != null &&
    currentSort?.key === colKey &&
    nextSort.key === defaultSort.key &&
    nextSort.direction === defaultSort.direction
  if (isResetToDefault) return labels.sortResetToDefault
  return nextSort.direction === 'asc' ? labels.sortAscending : labels.sortDescending
}

export interface DataTableHeaderProps<T> {
  columns: readonly DataTableColumn<T>[]
  selectionCtrl: DataTableSelectionController<T> | null
  selectAllLabel: string
  hasExpandable: boolean
  sort?: AppDataTableSort | null
  defaultSort?: AppDataTableSort | null
  sortCycle?: AppDataTableSortCycle
  onSortChange?: (key: string, direction: 'asc' | 'desc') => void
  onSortModelChange?: (next: AppDataTableSort | null) => void
  sortAscendingLabel: string
  sortDescendingLabel: string
  sortResetToDefaultLabel?: string
  sortClearLabel?: string
}

export function alignCellClass(align?: 'left' | 'right' | 'center'): string {
  return align === 'right' ? 'text-right' : align === 'center' ? 'text-center' : 'text-left'
}

export function DataTableHeader<T>({
  columns,
  selectionCtrl,
  selectAllLabel,
  hasExpandable,
  sort,
  defaultSort,
  sortCycle,
  onSortChange,
  onSortModelChange,
  sortAscendingLabel,
  sortDescendingLabel,
  sortResetToDefaultLabel = 'Reset to default sort',
  sortClearLabel = 'Clear sort',
}: DataTableHeaderProps<T>) {
  const hasLeadingCol = Boolean(selectionCtrl || hasExpandable)
  const canSort = Boolean(onSortModelChange || onSortChange)
  const resolvedSortCycle: AppDataTableSortCycle =
    sortCycle ?? (onSortModelChange !== undefined || defaultSort !== undefined ? 'tri-state' : 'binary')

  return (
    <thead className="border-b border-[var(--app-border)] bg-[var(--app-surface-muted)]/60 text-xs text-[var(--app-fg-muted)]">
      <tr>
        {selectionCtrl && (
          <th className="w-11 pl-5 pr-2 py-3 text-left align-middle">
            <AppCheckbox
              checked={selectionCtrl.allChecked}
              indeterminate={selectionCtrl.indeterminate}
              disabled={!selectionCtrl.canToggleAll}
              ariaLabel={selectAllLabel}
              onCheckedChange={(checked) => selectionCtrl.toggleAll(checked)}
            />
          </th>
        )}
        {hasExpandable && <th className={cn('w-10 py-3', selectionCtrl ? 'px-1' : 'pl-4 pr-1')} aria-hidden="true" />}
        {columns.map((col, idx) => {
          const isSortable = Boolean(col.sortable && canSort)
          const isSorted = sort?.key === col.key
          const nextSort = isSortable
            ? computeNextTableSort(col.key, col.defaultSortDirection, sort, defaultSort, resolvedSortCycle)
            : null
          const ariaSort = isSortable
            ? isSorted && sort
              ? sort.direction === 'asc'
                ? 'ascending'
                : 'descending'
              : 'none'
            : undefined
          const headerContent = col.headerRender ? col.headerRender() : col.label
          const nextSortHint = isSortable
            ? resolveNextSortHint(col.key, sort, nextSort, defaultSort, resolvedSortCycle, {
                sortAscending: sortAscendingLabel,
                sortDescending: sortDescendingLabel,
                sortResetToDefault: sortResetToDefaultLabel,
                sortClear: sortClearLabel,
              })
            : undefined

          return (
            <th
              key={col.key}
              aria-sort={ariaSort}
              className={cn(
                'py-3 font-semibold whitespace-nowrap',
                idx === 0 && !hasLeadingCol ? 'pl-5 pr-4' : idx === columns.length - 1 ? 'pl-4 pr-5' : 'px-4',
                alignCellClass(col.align),
                col.headerClassName,
              )}
            >
              {isSortable ? (
                <AppActionTooltip content={nextSortHint} side="top">
                  <button
                    type="button"
                    onClick={() => {
                      onSortModelChange?.(nextSort)
                      if (nextSort) {
                        onSortChange?.(nextSort.key, nextSort.direction)
                      }
                    }}
                    className={cn(
                      'inline-flex items-center gap-1 font-semibold hover:text-[var(--app-fg)] transition-colors cursor-pointer rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--app-ring)]',
                      col.align === 'right' && 'flex-row-reverse',
                      col.align === 'center' && 'justify-center',
                    )}
                  >
                    <span>{headerContent}</span>
                    <span className="sr-only"> ({nextSortHint})</span>
                    {isSorted && sort ? (
                      sort.direction === 'asc' ? (
                        <ArrowUp className="h-3.5 w-3.5 text-[var(--app-primary-text)]" aria-hidden="true" />
                      ) : (
                        <ArrowDown className="h-3.5 w-3.5 text-[var(--app-primary-text)]" aria-hidden="true" />
                      )
                    ) : (
                      <ArrowUpDown className="h-3.5 w-3.5 opacity-45" aria-hidden="true" />
                    )}
                  </button>
                </AppActionTooltip>
              ) : (
                headerContent
              )}
            </th>
          )
        })}
      </tr>
    </thead>
  )
}
