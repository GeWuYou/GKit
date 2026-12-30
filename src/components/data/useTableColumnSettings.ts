import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'

export interface DataTableColumn<T> {
  key: string
  label: string
  /** Optional custom header renderer; falls back to `label`. */
  headerRender?: () => ReactNode
  /** Mark column as sortable when paired with `AppDataTable` `sort` and `onSortChange` / `onSortModelChange`. */
  sortable?: boolean
  /** Initial sort direction when clicking an unsorted column. Defaults to `'asc'`. */
  defaultSortDirection?: 'asc' | 'desc'
  /** Pinned or required columns cannot be hidden or reordered. */
  required?: boolean
  pinned?: boolean
  /** Hidden by default until toggled on in column settings. */
  defaultHidden?: boolean
  align?: 'left' | 'right' | 'center'
  headerClassName?: string
  cellClassName?: string
  render: (row: T, index: number) => ReactNode
}

export interface TableColumnSettingItem {
  key: string
  label: string
  visible: boolean
  pinned: boolean
  canMoveUp: boolean
  canMoveDown: boolean
}

export interface TableColumnSettingsController<T> {
  tableId: string
  settingsItems: TableColumnSettingItem[]
  visibleColumns: DataTableColumn<T>[]
  setVisible: (key: string, visible: boolean) => void
  move: (key: string, delta: -1 | 1) => void
  reset: () => void
  changed: boolean
}

export interface UseTableColumnSettingsOptions {
  /** LocalStorage key prefix. Defaults to `'gkit.table-columns.v1.'`. */
  storagePrefix?: string
  /** Omit pinned `'actions'`/`'action'` columns from `settingsItems` while keeping them in `visibleColumns`. */
  hidePinnedActionsInSettings?: boolean
}

interface StoredColumnState {
  visibleKeys: string[]
  order: string[]
}

export const DEFAULT_TABLE_COLUMN_STORAGE_PREFIX = 'gkit.table-columns.v1.'

function isPinnedColumn<T>(col: DataTableColumn<T>, index: number): boolean {
  return index === 0 || col.key === 'actions' || Boolean(col.required || col.pinned)
}

function buildDefaultState<T>(columns: readonly DataTableColumn<T>[]): StoredColumnState {
  const order = columns.map((c) => c.key)
  const visibleKeys = columns.filter((c, i) => isPinnedColumn(c, i) || !c.defaultHidden).map((c) => c.key)
  return { visibleKeys, order }
}

function reconcileState<T>(
  columns: readonly DataTableColumn<T>[],
  raw: Partial<StoredColumnState> | null,
): StoredColumnState {
  const defaults = buildDefaultState(columns)
  if (!raw || !Array.isArray(raw.order) || !Array.isArray(raw.visibleKeys)) {
    return defaults
  }

  const colMap = new Map<string, { col: DataTableColumn<T>; idx: number; pinned: boolean }>()
  columns.forEach((col, idx) => {
    colMap.set(col.key, { col, idx, pinned: isPinnedColumn(col, idx) })
  })

  const movableKeys: string[] = []
  columns.forEach((col, idx) => {
    if (!isPinnedColumn(col, idx)) {
      movableKeys.push(col.key)
    }
  })

  const movableSet = new Set(movableKeys)
  const seenSaved = new Set<string>()
  const savedMovable: string[] = []
  for (const k of raw.order) {
    if (typeof k === 'string' && movableSet.has(k) && !seenSaved.has(k)) {
      seenSaved.add(k)
      savedMovable.push(k)
    }
  }
  const missingMovable = movableKeys.filter((k) => !seenSaved.has(k))
  const orderedMovable = [...savedMovable, ...missingMovable]

  let movableCursor = 0
  const order = columns.map((col, idx) => {
    if (isPinnedColumn(col, idx)) return col.key
    return orderedMovable[movableCursor++]!
  })

  const savedVisibleSet = new Set(raw.visibleKeys.filter((k) => typeof k === 'string' && colMap.has(k)))
  const savedOrderSet = new Set(raw.order.filter((k) => typeof k === 'string'))

  const visibleKeys: string[] = []
  for (const key of order) {
    const entry = colMap.get(key)
    if (!entry) continue
    if (entry.pinned) {
      visibleKeys.push(key)
    } else if (savedOrderSet.has(key)) {
      if (savedVisibleSet.has(key)) visibleKeys.push(key)
    } else if (!entry.col.defaultHidden) {
      visibleKeys.push(key)
    }
  }

  return { visibleKeys, order }
}

function readStoredState<T>(
  storagePrefix: string,
  tableId: string,
  columns: readonly DataTableColumn<T>[],
): StoredColumnState {
  if (typeof window === 'undefined') return buildDefaultState(columns)
  try {
    const text = window.localStorage.getItem(`${storagePrefix}${tableId}`)
    if (!text) return buildDefaultState(columns)
    const parsed = JSON.parse(text) as Partial<StoredColumnState>
    return reconcileState(columns, parsed)
  } catch {
    return buildDefaultState(columns)
  }
}

function writeStoredState(storagePrefix: string, tableId: string, state: StoredColumnState): void {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(`${storagePrefix}${tableId}`, JSON.stringify(state))
  } catch {
    // Ignore storage quota or private-mode errors.
  }
}

function removeStoredState(storagePrefix: string, tableId: string): void {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.removeItem(`${storagePrefix}${tableId}`)
  } catch {
    // Ignore storage errors.
  }
}

export function useTableColumnSettings<T>(
  tableId: string,
  columns: readonly DataTableColumn<T>[],
  options: UseTableColumnSettingsOptions = {},
): TableColumnSettingsController<T> {
  const storagePrefix = options.storagePrefix ?? DEFAULT_TABLE_COLUMN_STORAGE_PREFIX
  const hidePinnedActionsInSettings = options.hidePinnedActionsInSettings ?? false

  const columnSchemaKey = useMemo(
    () => columns.map((c) => `${c.key}:${c.defaultHidden ? '0' : '1'}:${c.required || c.pinned ? 'p' : 'm'}`).join('|'),
    [columns],
  )

  const [state, setState] = useState<StoredColumnState>(() => readStoredState(storagePrefix, tableId, columns))

  useEffect(() => {
    setState(readStoredState(storagePrefix, tableId, columns))
    // Re-reconcile only when storagePrefix, tableId, or column schema changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [storagePrefix, tableId, columnSchemaKey])

  const defaultState = useMemo(() => buildDefaultState(columns), [columns])

  const colMeta = useMemo(() => {
    const map = new Map<string, { col: DataTableColumn<T>; pinned: boolean }>()
    columns.forEach((col, idx) => {
      map.set(col.key, { col, pinned: isPinnedColumn(col, idx) })
    })
    return map
  }, [columns])

  const reconciled = useMemo(() => reconcileState(columns, state), [columns, state])
  const orderedKeys = reconciled.order
  const visibleSet = useMemo(() => new Set(reconciled.visibleKeys), [reconciled.visibleKeys])

  const setVisible = useCallback(
    (key: string, visible: boolean) => {
      const meta = colMeta.get(key)
      if (!meta || meta.pinned) return
      setState((prev) => {
        const current = reconcileState(columns, prev)
        const nextSet = new Set(current.visibleKeys)
        if (visible) nextSet.add(key)
        else nextSet.delete(key)
        const next: StoredColumnState = {
          order: current.order,
          visibleKeys: current.order.filter((k) => nextSet.has(k)),
        }
        writeStoredState(storagePrefix, tableId, next)
        return next
      })
    },
    [colMeta, columns, storagePrefix, tableId],
  )

  const move = useCallback(
    (key: string, delta: -1 | 1) => {
      const meta = colMeta.get(key)
      if (!meta || meta.pinned) return
      setState((prev) => {
        const current = reconcileState(columns, prev)
        const movableIndices: number[] = []
        current.order.forEach((k, i) => {
          if (!colMeta.get(k)?.pinned) movableIndices.push(i)
        })
        const currentIdx = current.order.indexOf(key)
        const movablePos = movableIndices.indexOf(currentIdx)
        const targetMovablePos = movablePos + delta
        if (movablePos < 0 || targetMovablePos < 0 || targetMovablePos >= movableIndices.length) {
          return prev
        }
        const swapIdx = movableIndices[targetMovablePos]
        const nextOrder = [...current.order]
        const tmp = nextOrder[currentIdx]
        nextOrder[currentIdx] = nextOrder[swapIdx]
        nextOrder[swapIdx] = tmp
        const visSet = new Set(current.visibleKeys)
        const next: StoredColumnState = {
          order: nextOrder,
          visibleKeys: nextOrder.filter((k) => visSet.has(k)),
        }
        writeStoredState(storagePrefix, tableId, next)
        return next
      })
    },
    [colMeta, columns, storagePrefix, tableId],
  )

  const reset = useCallback(() => {
    removeStoredState(storagePrefix, tableId)
    setState(buildDefaultState(columns))
  }, [columns, storagePrefix, tableId])

  const settingsItems = useMemo<TableColumnSettingItem[]>(() => {
    const movableKeys = orderedKeys.filter((k) => !colMeta.get(k)?.pinned)
    return orderedKeys
      .map((key) => {
        const entry = colMeta.get(key)
        if (!entry) return null
        if (hidePinnedActionsInSettings && entry.pinned && (key === 'actions' || key === 'action')) {
          return null
        }
        const movablePos = entry.pinned ? -1 : movableKeys.indexOf(key)
        return {
          key,
          label: entry.col.label,
          visible: visibleSet.has(key),
          pinned: entry.pinned,
          canMoveUp: !entry.pinned && movablePos > 0,
          canMoveDown: !entry.pinned && movablePos >= 0 && movablePos < movableKeys.length - 1,
        }
      })
      .filter((item): item is TableColumnSettingItem => item !== null)
  }, [colMeta, hidePinnedActionsInSettings, orderedKeys, visibleSet])

  const visibleColumns = useMemo<DataTableColumn<T>[]>(() => {
    return orderedKeys
      .filter((k) => visibleSet.has(k))
      .map((k) => colMeta.get(k)?.col)
      .filter((col): col is DataTableColumn<T> => Boolean(col))
  }, [colMeta, orderedKeys, visibleSet])

  const changed = useMemo(() => {
    if (orderedKeys.length !== defaultState.order.length) return true
    for (let i = 0; i < orderedKeys.length; i++) {
      if (orderedKeys[i] !== defaultState.order[i]) return true
    }
    if (visibleSet.size !== defaultState.visibleKeys.length) return true
    for (const k of defaultState.visibleKeys) {
      if (!visibleSet.has(k)) return true
    }
    return false
  }, [defaultState, orderedKeys, visibleSet])

  return {
    tableId,
    settingsItems,
    visibleColumns,
    setVisible,
    move,
    reset,
    changed,
  }
}
