import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

export type DataTableRowKey = string | number

export interface AppDataTableSelection<T> {
  selectedKeys: ReadonlySet<DataTableRowKey> | readonly DataTableRowKey[]
  onSelectionChange: (nextKeys: DataTableRowKey[]) => void
  /** Optional callback receiving the resolved selected row snapshots (including preserved off-page rows). */
  onSelectedRowsChange?: (rows: readonly T[]) => void
  rowCheckable?: (row: T, index: number) => boolean
  rowSelectionLabel?: (row: T, index: number) => string
  selectAllLabel?: string
  /** Preserve selected keys and row snapshots not currently displayed on the active page. Defaults to `true`. */
  preserveOffPage?: boolean
  /** Enable Shift+Click range selection across displayed checkable rows. Defaults to `true`. */
  enableShiftRange?: boolean
}

export interface DataTableSelectionController<T = unknown> {
  selectedKeySet: ReadonlySet<DataTableRowKey>
  totalSelectedCount: number
  /** Number of selected keys that are currently not on the displayed page. */
  offPageSelectedCount: number
  /** Cached row snapshots for all currently selected keys (preserving off-page rows when `preserveOffPage: true`). */
  selectedRows: readonly T[]
  getSelectedRowSnapshot: (key: DataTableRowKey) => T | undefined
  allChecked: boolean
  indeterminate: boolean
  canToggleAll: boolean
  isRowChecked: (key: DataTableRowKey) => boolean
  isRowCheckable: (index: number) => boolean
  toggleAll: (checked: boolean) => void
  toggleRow: (rowIndex: number, nextChecked: boolean, shiftKey?: boolean) => void
  toggleRowByKey: (key: DataTableRowKey, nextChecked?: boolean, shiftKey?: boolean) => void
}

export function toKeySet(keys: ReadonlySet<DataTableRowKey> | readonly DataTableRowKey[]): Set<DataTableRowKey> {
  return keys instanceof Set ? new Set(keys) : new Set(keys)
}

export function useDataTableSelection<T>(
  displayedRows: readonly T[],
  rowKey: (row: T, index: number) => DataTableRowKey,
  selection?: AppDataTableSelection<T>,
): DataTableSelectionController<T> | null {
  const lastAnchorKeyRef = useRef<DataTableRowKey | null>(null)
  const snapshotMapRef = useRef<Map<DataTableRowKey, T>>(new Map())
  const [snapshotVersion, setSnapshotVersion] = useState(0)

  const selectedKeySet = useMemo<ReadonlySet<DataTableRowKey>>(() => {
    if (!selection) return new Set()
    return selection.selectedKeys instanceof Set ? selection.selectedKeys : new Set(selection.selectedKeys)
  }, [selection])

  const rowEntries = useMemo(() => {
    if (!selection) return []
    return displayedRows.map((row, index) => ({
      key: rowKey(row, index),
      row,
      checkable: selection.rowCheckable ? selection.rowCheckable(row, index) : true,
    }))
  }, [displayedRows, rowKey, selection])

  const preserveOffPage = selection?.preserveOffPage ?? true

  // Synchronize cross-page row snapshot cache with currently selected keys and displayed rows.
  useEffect(() => {
    if (!selection) {
      if (snapshotMapRef.current.size > 0) {
        snapshotMapRef.current.clear()
      }
      return
    }

    const cache = snapshotMapRef.current
    let changed = false

    const displayedByKey = new Map<DataTableRowKey, T>()
    for (const entry of rowEntries) {
      displayedByKey.set(entry.key, entry.row)
    }

    // Prune deselected keys (and off-page keys when preserveOffPage is false)
    for (const existingKey of Array.from(cache.keys())) {
      if (!selectedKeySet.has(existingKey) || (!preserveOffPage && !displayedByKey.has(existingKey))) {
        cache.delete(existingKey)
        changed = true
      }
    }

    // Upsert snapshots for selected rows present on the current page
    for (const key of selectedKeySet) {
      if (displayedByKey.has(key)) {
        const freshRow = displayedByKey.get(key)!
        if (cache.get(key) !== freshRow) {
          cache.set(key, freshRow)
          changed = true
        }
      }
    }

    if (changed) {
      setSnapshotVersion((v) => v + 1)
    }
  }, [selection, rowEntries, selectedKeySet, preserveOffPage])

  const { checkableKeys, displayedKeySet, allChecked, indeterminate, canToggleAll, offPageSelectedCount } =
    useMemo(() => {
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
      let offPage = 0
      for (const key of selectedKeySet) {
        if (!displayed.has(key)) offPage += 1
      }
      return {
        checkableKeys: checkable,
        displayedKeySet: displayed,
        allChecked: checkable.length > 0 && checkedOnPage === checkable.length,
        indeterminate: checkedOnPage > 0 && checkedOnPage < checkable.length,
        canToggleAll: checkable.length > 0,
        offPageSelectedCount: offPage,
      }
    }, [rowEntries, selectedKeySet])

  const selectedRows = useMemo<readonly T[]>(() => {
    if (!selection || snapshotVersion < 0) return []
    const displayedByKey = new Map<DataTableRowKey, T>()
    for (const entry of rowEntries) {
      displayedByKey.set(entry.key, entry.row)
    }
    const out: T[] = []
    for (const key of selectedKeySet) {
      const fresh = displayedByKey.get(key)
      if (fresh !== undefined) {
        out.push(fresh)
      } else if (preserveOffPage) {
        const cached = snapshotMapRef.current.get(key)
        if (cached !== undefined) out.push(cached)
      }
    }
    return out
  }, [selection, rowEntries, selectedKeySet, preserveOffPage, snapshotVersion])

  const emitSelection = useCallback(
    (nextKeys: DataTableRowKey[]) => {
      if (!selection) return
      const nextSet = new Set(nextKeys)
      const cache = snapshotMapRef.current
      const displayedByKey = new Map<DataTableRowKey, T>()
      for (const entry of rowEntries) {
        displayedByKey.set(entry.key, entry.row)
      }

      for (const key of Array.from(cache.keys())) {
        if (!nextSet.has(key) || (!preserveOffPage && !displayedByKey.has(key))) {
          cache.delete(key)
        }
      }
      for (const key of nextKeys) {
        const row = displayedByKey.get(key)
        if (row !== undefined) cache.set(key, row)
      }

      selection.onSelectionChange(nextKeys)
      if (selection.onSelectedRowsChange) {
        const resolvedRows: T[] = []
        for (const key of nextKeys) {
          const row = displayedByKey.get(key) ?? (preserveOffPage ? cache.get(key) : undefined)
          if (row !== undefined) resolvedRows.push(row)
        }
        selection.onSelectedRowsChange(resolvedRows)
      }
    },
    [preserveOffPage, rowEntries, selection],
  )

  const createBaseNextSet = useCallback((): Set<DataTableRowKey> => {
    if (preserveOffPage) {
      return new Set(selectedKeySet)
    }
    const next = new Set<DataTableRowKey>()
    for (const key of selectedKeySet) {
      if (displayedKeySet.has(key)) next.add(key)
    }
    return next
  }, [displayedKeySet, preserveOffPage, selectedKeySet])

  const toggleAll = useCallback(
    (checked: boolean) => {
      if (!selection || checkableKeys.length === 0) return
      const next = createBaseNextSet()
      for (const key of checkableKeys) {
        if (checked) next.add(key)
        else next.delete(key)
      }
      lastAnchorKeyRef.current = null
      emitSelection(Array.from(next))
    },
    [checkableKeys, createBaseNextSet, emitSelection, selection],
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
      emitSelection(Array.from(next))
    },
    [createBaseNextSet, emitSelection, rowEntries, selection],
  )

  const toggleRowByKey = useCallback(
    (key: DataTableRowKey, nextChecked?: boolean, shiftKey = false) => {
      const idx = rowEntries.findIndex((entry) => entry.key === key)
      if (idx === -1) return
      const desired = nextChecked ?? !selectedKeySet.has(key)
      toggleRow(idx, desired, shiftKey)
    },
    [rowEntries, selectedKeySet, toggleRow],
  )

  const isRowChecked = useCallback((key: DataTableRowKey) => selectedKeySet.has(key), [selectedKeySet])
  const isRowCheckable = useCallback((index: number) => rowEntries[index]?.checkable ?? true, [rowEntries])
  const getSelectedRowSnapshot = useCallback(
    (key: DataTableRowKey): T | undefined => {
      const current = rowEntries.find((e) => e.key === key)?.row
      if (current !== undefined && selectedKeySet.has(key)) return current
      return preserveOffPage ? snapshotMapRef.current.get(key) : undefined
    },
    [preserveOffPage, rowEntries, selectedKeySet],
  )

  if (!selection) return null

  return {
    selectedKeySet,
    totalSelectedCount: selectedKeySet.size,
    offPageSelectedCount,
    selectedRows,
    getSelectedRowSnapshot,
    allChecked,
    indeterminate,
    canToggleAll,
    isRowChecked,
    isRowCheckable,
    toggleAll,
    toggleRow,
    toggleRowByKey,
  }
}
