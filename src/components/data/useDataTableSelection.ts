import { useCallback, useMemo, useRef } from 'react'

export type DataTableRowKey = string | number

export interface AppDataTableSelection<T> {
  selectedKeys: ReadonlySet<DataTableRowKey> | readonly DataTableRowKey[]
  onSelectionChange: (nextKeys: DataTableRowKey[]) => void
  rowCheckable?: (row: T, index: number) => boolean
  rowSelectionLabel?: (row: T, index: number) => string
  selectAllLabel?: string
  /** Preserve selected keys not currently displayed on the active page. Defaults to `true`. */
  preserveOffPage?: boolean
  /** Enable Shift+Click range selection across displayed checkable rows. Defaults to `true`. */
  enableShiftRange?: boolean
}

export interface DataTableSelectionController {
  selectedKeySet: ReadonlySet<DataTableRowKey>
  totalSelectedCount: number
  allChecked: boolean
  indeterminate: boolean
  canToggleAll: boolean
  isRowChecked: (key: DataTableRowKey) => boolean
  isRowCheckable: (index: number) => boolean
  toggleAll: (checked: boolean) => void
  toggleRow: (rowIndex: number, nextChecked: boolean, shiftKey?: boolean) => void
}

export function toKeySet(keys: ReadonlySet<DataTableRowKey> | readonly DataTableRowKey[]): Set<DataTableRowKey> {
  return keys instanceof Set ? new Set(keys) : new Set(keys)
}

export function useDataTableSelection<T>(
  displayedRows: readonly T[],
  rowKey: (row: T, index: number) => DataTableRowKey,
  selection?: AppDataTableSelection<T>,
): DataTableSelectionController | null {
  const lastAnchorKeyRef = useRef<DataTableRowKey | null>(null)

  const selectedKeySet = useMemo<ReadonlySet<DataTableRowKey>>(() => {
    if (!selection) return new Set()
    return selection.selectedKeys instanceof Set ? selection.selectedKeys : new Set(selection.selectedKeys)
  }, [selection])

  const rowEntries = useMemo(() => {
    if (!selection) return []
    return displayedRows.map((row, index) => ({
      key: rowKey(row, index),
      checkable: selection.rowCheckable ? selection.rowCheckable(row, index) : true,
    }))
  }, [displayedRows, rowKey, selection])

  const { checkableKeys, displayedKeySet, allChecked, indeterminate, canToggleAll } = useMemo(() => {
    const displayed = new Set<DataTableRowKey>()
    const checkable: DataTableRowKey[] = []
    for (const entry of rowEntries) {
      displayed.add(entry.key)
      if (entry.checkable) checkable.push(entry.key)
    }
    let checkedOnPage = 0
    for (const key of checkable) {
      if (selectedKeySet.has(key)) checkedOnPage += 1
    }
    return {
      checkableKeys: checkable,
      displayedKeySet: displayed,
      allChecked: checkable.length > 0 && checkedOnPage === checkable.length,
      indeterminate: checkedOnPage > 0 && checkedOnPage < checkable.length,
      canToggleAll: checkable.length > 0,
    }
  }, [rowEntries, selectedKeySet])

  const createBaseNextSet = useCallback((): Set<DataTableRowKey> => {
    const preserveOffPage = selection?.preserveOffPage ?? true
    if (preserveOffPage) {
      return new Set(selectedKeySet)
    }
    const next = new Set<DataTableRowKey>()
    for (const key of selectedKeySet) {
      if (displayedKeySet.has(key)) next.add(key)
    }
    return next
  }, [displayedKeySet, selectedKeySet, selection?.preserveOffPage])

  const toggleAll = useCallback(
    (checked: boolean) => {
      if (!selection || checkableKeys.length === 0) return
      const next = createBaseNextSet()
      for (const key of checkableKeys) {
        if (checked) next.add(key)
        else next.delete(key)
      }
      lastAnchorKeyRef.current = null
      selection.onSelectionChange(Array.from(next))
    },
    [checkableKeys, createBaseNextSet, selection],
  )

  const toggleRow = useCallback(
    (rowIndex: number, nextChecked: boolean, shiftKey = false) => {
      if (!selection) return
      const entry = rowEntries[rowIndex]
      if (!entry || !entry.checkable) return

      const next = createBaseNextSet()
      const enableShiftRange = selection.enableShiftRange ?? true
      const anchorKey = lastAnchorKeyRef.current
      const anchorIndex =
        enableShiftRange && shiftKey && anchorKey !== null ? rowEntries.findIndex((item) => item.key === anchorKey) : -1

      if (anchorIndex !== -1) {
        const start = Math.min(anchorIndex, rowIndex)
        const end = Math.max(anchorIndex, rowIndex)
        for (let i = start; i <= end; i += 1) {
          const item = rowEntries[i]
          if (!item || !item.checkable) continue
          if (nextChecked) next.add(item.key)
          else next.delete(item.key)
        }
      } else if (nextChecked) {
        next.add(entry.key)
      } else {
        next.delete(entry.key)
      }

      lastAnchorKeyRef.current = entry.key
      selection.onSelectionChange(Array.from(next))
    },
    [createBaseNextSet, rowEntries, selection],
  )

  const isRowChecked = useCallback((key: DataTableRowKey) => selectedKeySet.has(key), [selectedKeySet])
  const isRowCheckable = useCallback((index: number) => rowEntries[index]?.checkable ?? true, [rowEntries])

  if (!selection) return null

  return {
    selectedKeySet,
    totalSelectedCount: selectedKeySet.size,
    allChecked,
    indeterminate,
    canToggleAll,
    isRowChecked,
    isRowCheckable,
    toggleAll,
    toggleRow,
  }
}
