import { ArrowDown, ArrowUp, ArrowUpDown } from 'lucide-react'
import { cn } from '../../lib/cn.js'
import { AppCheckbox } from '../ui/AppCheckbox.js'
import type { DataTableSelectionController } from './useDataTableSelection.js'
import type { DataTableColumn } from './useTableColumnSettings.js'

export interface AppDataTableSort {
  key: string
  direction: 'asc' | 'desc'
}

export interface DataTableHeaderProps<T> {
  columns: readonly DataTableColumn<T>[]
  selectionCtrl: DataTableSelectionController<T> | null
  selectAllLabel: string
  hasExpandable: boolean
  sort?: AppDataTableSort
  onSortChange?: (key: string, direction: 'asc' | 'desc') => void
  sortAscendingLabel: string
  sortDescendingLabel: string
}

function alignClass(align?: 'left' | 'right' | 'center'): string {
  return align === 'right' ? 'text-right' : align === 'center' ? 'text-center' : 'text-left'
}

export function DataTableHeader<T>({
  columns,
  selectionCtrl,
  selectAllLabel,
  hasExpandable,
  sort,
  onSortChange,
  sortAscendingLabel,
  sortDescendingLabel,
}: DataTableHeaderProps<T>) {
  const hasLeadingCol = Boolean(selectionCtrl || hasExpandable)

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
          const isSortable = Boolean(col.sortable && onSortChange)
          const isSorted = sort?.key === col.key
          const nextDirection: 'asc' | 'desc' = isSorted && sort.direction === 'asc' ? 'desc' : 'asc'
          const ariaSort = isSortable
            ? isSorted
              ? sort.direction === 'asc'
                ? 'ascending'
                : 'descending'
              : 'none'
            : undefined
          const headerContent = col.headerRender ? col.headerRender() : col.label
          const nextSortHint = nextDirection === 'asc' ? sortAscendingLabel : sortDescendingLabel

          return (
            <th
              key={col.key}
              aria-sort={ariaSort}
              className={cn(
                'py-3 font-semibold whitespace-nowrap',
                idx === 0 && !hasLeadingCol ? 'pl-5 pr-4' : idx === columns.length - 1 ? 'pl-4 pr-5' : 'px-4',
                alignClass(col.align),
                col.headerClassName,
              )}
            >
              {isSortable ? (
                <button
                  type="button"
                  onClick={() => onSortChange?.(col.key, nextDirection)}
                  className={cn(
                    'inline-flex items-center gap-1 font-semibold hover:text-[var(--app-fg)] transition-colors cursor-pointer rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--app-ring)]',
                    col.align === 'right' && 'flex-row-reverse',
                    col.align === 'center' && 'justify-center',
                  )}
                >
                  <span>{headerContent}</span>
                  <span className="sr-only"> ({nextSortHint})</span>
                  {isSorted ? (
                    sort.direction === 'asc' ? (
                      <ArrowUp className="h-3.5 w-3.5 text-[var(--app-primary-text)]" aria-hidden="true" />
                    ) : (
                      <ArrowDown className="h-3.5 w-3.5 text-[var(--app-primary-text)]" aria-hidden="true" />
                    )
                  ) : (
                    <ArrowUpDown className="h-3.5 w-3.5 opacity-45" aria-hidden="true" />
                  )}
                </button>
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
