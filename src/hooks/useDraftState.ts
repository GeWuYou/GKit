import { useCallback, useEffect, useId, useMemo, useReducer, useRef, useState } from 'react'
import { isEditableTarget } from '../platform/shortcuts/keys.js'
import { useOptionalShortcutRuntime } from '../platform/shortcuts/react.js'
import { hashDraftValue, stableSerialize } from './draftHash.js'
import { draftHistoryReducer, type DraftHistoryEntry } from './draftHistoryReducer.js'

export { hashDraftValue, stableSerialize, type DraftHistoryEntry }

export type DraftSyncStatus = 'clean' | 'dirty' | 'conflict'

export interface UseDraftStateOptions<T> {
  /** Authoritative upstream source value (e.g. from API or disk). */
  source: T | null | undefined
  /** Optional resource identity key; changing it resets draft, conflict, and undo history. */
  resourceKey?: string
  /** Debounce window (ms) for coalescing rapid edits into a single undo snapshot. Defaults to `300`. */
  historyDebounceMs?: number
  /** Maximum undo/redo history entries retained. Defaults to `50`. */
  maxHistory?: number
  /** Bind `Mod+Z` (undo) and `Mod+Shift+Z` / `Ctrl+Y` (redo) shortcuts while mounted. Defaults to `false`. */
  bindShortcuts?: boolean
  /** Optional custom deterministic hash function for content comparison. */
  hashValue?: (value: T) => string
  /** Optional custom deep-clone function. Defaults to `structuredClone`. */
  cloneValue?: (value: T) => T
}

export interface DraftUpdateOptions {
  /** Push the pre-edit snapshot onto the undo stack immediately instead of debouncing. */
  immediate?: boolean
  /** Optional human-readable label recorded on the undo history entry. */
  label?: string
}

export interface UseDraftStateResult<T> {
  draft: T | null
  status: DraftSyncStatus
  isDirty: boolean
  hasConflict: boolean
  inTransaction: boolean
  canUndo: boolean
  canRedo: boolean
  /** Ordered undo history entries (oldest to newest). */
  history: readonly DraftHistoryEntry<T>[]
  /** Ordered redo history entries (next redo first). */
  futureHistory: readonly DraftHistoryEntry<T>[]
  /** Update the draft value (object or functional updater). */
  update: (next: T | ((prev: T) => T), options?: DraftUpdateOptions) => void
  /** Start a pointer/drag transaction; intermediate updates will not push separate undo snapshots. */
  beginTransaction: () => void
  /** Commit the active transaction as a single atomic undo entry if the draft changed. */
  commitTransaction: (label?: string) => void
  /** Cancel the active transaction and restore the pre-transaction snapshot. */
  cancelTransaction: () => void
  undo: () => void
  redo: () => void
  /** Jump directly to a recorded history entry (from `history` or `futureHistory`) by ID. */
  restoreEntry: (id: string) => void
  clearHistory: () => void
  /** Keep local edits and dismiss the external conflict banner until the next distinct source change. */
  keepLocal: () => void
  /** Discard local edits and reload from the latest `source`. */
  reloadSource: () => void
  /** Mark current (or provided) value as saved baseline, clearing dirty & conflict states. */
  markSaved: (saved?: T) => void
}

function defaultClone<T>(value: T): T {
  return structuredClone(value)
}

/**
 * Generic draft-state controller with:
 * - Deterministic content-hash conflict FSM (referential re-fetches with identical content never false-trigger conflict).
 * - Atomic pointer-commit transactions (`beginTransaction` / `commitTransaction` / `cancelTransaction`).
 * - StrictMode-safe atomic Undo/Redo history stack (`undo` / `redo` / `restoreEntry` / `clearHistory`)
 *   with metadata (`id`, `label`, `timestamp`, `snapshot`) and optional `bindShortcuts`.
 */
export function useDraftState<T>({
  source,
  resourceKey = '__default__',
  historyDebounceMs = 300,
  maxHistory = 50,
  bindShortcuts = false,
  hashValue = hashDraftValue,
  cloneValue = defaultClone,
}: UseDraftStateOptions<T>): UseDraftStateResult<T> {
  const cloneRef = useRef(cloneValue)
  cloneRef.current = cloneValue
  const hashRef = useRef(hashValue)
  hashRef.current = hashValue
  const shortcutRuntime = useOptionalShortcutRuntime()
  const instanceId = useId()

  const sourceHash = useMemo(() => (source === null || source === undefined ? null : hashRef.current(source)), [source])

  const [historyState, dispatch] = useReducer(draftHistoryReducer<T>, source, (initialSource) => ({
    draft: initialSource === null || initialSource === undefined ? null : cloneRef.current(initialSource),
    past: [],
    future: [],
  }))
  const { draft, past, future } = historyState

  const [baselineHash, setBaselineHash] = useState<string | null>(sourceHash)
  const [hasConflict, setHasConflict] = useState(false)
  const [inTransaction, setInTransaction] = useState(false)

  const draftRef = useRef<T | null>(draft)
  draftRef.current = draft
  const baselineHashRef = useRef<string | null>(baselineHash)
  baselineHashRef.current = baselineHash
  const lastResourceKeyRef = useRef(resourceKey)
  const lastSeenSourceHashRef = useRef<string | null>(sourceHash)
  const entrySeqRef = useRef(0)

  const pendingEntryRef = useRef<DraftHistoryEntry<T> | null>(null)
  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const transactionStartRef = useRef<T | null>(null)
  const inTransactionRef = useRef(false)
  inTransactionRef.current = inTransaction

  const nextEntryId = useCallback(() => {
    entrySeqRef.current += 1
    return `draft-entry-${entrySeqRef.current}`
  }, [])

  const makeEntry = useCallback(
    (snapshot: T, label?: string): DraftHistoryEntry<T> => ({
      id: nextEntryId(),
      label,
      timestamp: Date.now(),
      snapshot: cloneRef.current(snapshot),
    }),
    [nextEntryId],
  )

  const clearDebounceTimer = useCallback(() => {
    if (debounceTimerRef.current !== null) {
      clearTimeout(debounceTimerRef.current)
      debounceTimerRef.current = null
    }
  }, [])

  const flushPendingSnapshot = useCallback(() => {
    clearDebounceTimer()
    const pending = pendingEntryRef.current
    if (pending !== null) {
      pendingEntryRef.current = null
      const current = draftRef.current
      if (current !== null && hashRef.current(pending.snapshot) !== hashRef.current(current)) {
        dispatch({ type: 'PUSH_PAST', entry: pending, maxHistory })
      }
    }
  }, [clearDebounceTimer, maxHistory])

  useEffect(() => () => clearDebounceTimer(), [clearDebounceTimer])

  const draftHash = useMemo(() => (draft === null ? null : hashRef.current(draft)), [draft])
  const isDirty = draftHash !== null && baselineHash !== null && draftHash !== baselineHash
  const isDirtyRef = useRef(isDirty)
  isDirtyRef.current = isDirty

  useEffect(() => {
    const resourceChanged = lastResourceKeyRef.current !== resourceKey
    lastResourceKeyRef.current = resourceKey

    if (source === null || source === undefined) {
      if (resourceChanged || lastSeenSourceHashRef.current !== null) {
        clearDebounceTimer()
        pendingEntryRef.current = null
        transactionStartRef.current = null
        setInTransaction(false)
        dispatch({ type: 'RESET', draft: null })
        setBaselineHash(null)
        setHasConflict(false)
        draftRef.current = null
        baselineHashRef.current = null
        lastSeenSourceHashRef.current = null
      }
      return
    }

    const nextSourceHash = sourceHash
    if (!resourceChanged && nextSourceHash === lastSeenSourceHashRef.current) {
      return
    }

    lastSeenSourceHashRef.current = nextSourceHash

    if (!resourceChanged && baselineHashRef.current !== null && isDirtyRef.current) {
      if (nextSourceHash !== baselineHashRef.current) {
        setHasConflict(true)
      }
      return
    }

    clearDebounceTimer()
    pendingEntryRef.current = null
    transactionStartRef.current = null
    setInTransaction(false)
    const cloned = cloneRef.current(source)
    draftRef.current = cloned
    dispatch({ type: 'RESET', draft: cloned })
    setBaselineHash(nextSourceHash)
    baselineHashRef.current = nextSourceHash
    setHasConflict(false)
  }, [source, sourceHash, resourceKey, clearDebounceTimer])

  const update = useCallback(
    (next: T | ((prev: T) => T), options?: DraftUpdateOptions) => {
      const current = draftRef.current
      if (current === null) return

      const resolved = typeof next === 'function' ? (next as (prev: T) => T)(cloneRef.current(current)) : next
      const currentH = hashRef.current(current)
      const nextH = hashRef.current(resolved)
      if (currentH === nextH) return

      const clonedNext = cloneRef.current(resolved)
      draftRef.current = clonedNext

      if (!inTransactionRef.current) {
        if (options?.immediate || historyDebounceMs <= 0) {
          flushPendingSnapshot()
          const entry = makeEntry(current, options?.label)
          dispatch({ type: 'SET_DRAFT', draft: clonedNext, pushPast: entry, clearFuture: true, maxHistory })
          return
        }

        if (pendingEntryRef.current === null) {
          pendingEntryRef.current = makeEntry(current, options?.label)
        } else if (options?.label !== undefined) {
          pendingEntryRef.current = { ...pendingEntryRef.current, label: options.label }
        }
        clearDebounceTimer()
        debounceTimerRef.current = setTimeout(() => {
          debounceTimerRef.current = null
          const snap = pendingEntryRef.current
          pendingEntryRef.current = null
          if (
            snap !== null &&
            draftRef.current !== null &&
            hashRef.current(snap.snapshot) !== hashRef.current(draftRef.current)
          ) {
            dispatch({ type: 'PUSH_PAST', entry: snap, maxHistory })
          }
        }, historyDebounceMs)
        dispatch({ type: 'SET_DRAFT', draft: clonedNext, clearFuture: true, maxHistory })
        return
      }

      dispatch({ type: 'SET_DRAFT', draft: clonedNext, maxHistory })
    },
    [clearDebounceTimer, flushPendingSnapshot, historyDebounceMs, makeEntry, maxHistory],
  )

  const beginTransaction = useCallback(() => {
    if (draftRef.current === null || inTransactionRef.current) return
    flushPendingSnapshot()
    transactionStartRef.current = cloneRef.current(draftRef.current)
    inTransactionRef.current = true
    setInTransaction(true)
  }, [flushPendingSnapshot])

  const commitTransaction = useCallback(
    (label?: string) => {
      if (!inTransactionRef.current) return
      const startSnap = transactionStartRef.current
      transactionStartRef.current = null
      inTransactionRef.current = false
      setInTransaction(false)
      if (startSnap !== null && draftRef.current !== null) {
        if (hashRef.current(startSnap) !== hashRef.current(draftRef.current)) {
          dispatch({ type: 'PUSH_PAST', entry: makeEntry(startSnap, label), maxHistory })
        }
      }
    },
    [makeEntry, maxHistory],
  )

  const cancelTransaction = useCallback(() => {
    if (!inTransactionRef.current) return
    const startSnap = transactionStartRef.current
    transactionStartRef.current = null
    inTransactionRef.current = false
    setInTransaction(false)
    if (startSnap !== null) {
      const restored = cloneRef.current(startSnap)
      draftRef.current = restored
      dispatch({ type: 'SET_DRAFT', draft: restored, maxHistory })
    }
  }, [maxHistory])

  const undo = useCallback(() => {
    if (draftRef.current === null) return
    clearDebounceTimer()
    const pendingEntry = pendingEntryRef.current
    pendingEntryRef.current = null
    dispatch({
      type: 'UNDO',
      pendingEntry,
      currentEntryId: nextEntryId(),
      timestamp: Date.now(),
      maxHistory,
      clone: cloneRef.current,
      hash: hashRef.current,
    })
  }, [clearDebounceTimer, maxHistory, nextEntryId])

  const redo = useCallback(() => {
    if (draftRef.current === null) return
    flushPendingSnapshot()
    dispatch({
      type: 'REDO',
      currentEntryId: nextEntryId(),
      timestamp: Date.now(),
      maxHistory,
      clone: cloneRef.current,
    })
  }, [flushPendingSnapshot, maxHistory, nextEntryId])

  const restoreEntry = useCallback(
    (entryId: string) => {
      if (draftRef.current === null) return
      flushPendingSnapshot()
      dispatch({
        type: 'RESTORE_ENTRY',
        entryId,
        currentEntryId: nextEntryId(),
        timestamp: Date.now(),
        maxHistory,
        clone: cloneRef.current,
      })
    },
    [flushPendingSnapshot, maxHistory, nextEntryId],
  )

  const clearHistory = useCallback(() => {
    clearDebounceTimer()
    pendingEntryRef.current = null
    dispatch({ type: 'CLEAR_HISTORY' })
  }, [clearDebounceTimer])

  const keepLocal = useCallback(() => {
    setHasConflict(false)
  }, [])

  const reloadSource = useCallback(() => {
    if (source === null || source === undefined) return
    clearDebounceTimer()
    pendingEntryRef.current = null
    transactionStartRef.current = null
    inTransactionRef.current = false
    setInTransaction(false)
    const cloned = cloneRef.current(source)
    const nextHash = hashRef.current(source)
    draftRef.current = cloned
    baselineHashRef.current = nextHash
    lastSeenSourceHashRef.current = nextHash
    dispatch({ type: 'RESET', draft: cloned })
    setBaselineHash(nextHash)
    setHasConflict(false)
  }, [source, clearDebounceTimer])

  const markSaved = useCallback(
    (saved?: T) => {
      const target = saved !== undefined ? saved : draftRef.current
      if (target === null || target === undefined) return
      clearDebounceTimer()
      pendingEntryRef.current = null
      transactionStartRef.current = null
      inTransactionRef.current = false
      setInTransaction(false)
      const cloned = cloneRef.current(target)
      const nextHash = hashRef.current(target)
      draftRef.current = cloned
      baselineHashRef.current = nextHash
      lastSeenSourceHashRef.current = nextHash
      dispatch({ type: 'SET_DRAFT', draft: cloned, maxHistory })
      setBaselineHash(nextHash)
      setHasConflict(false)
    },
    [clearDebounceTimer, maxHistory],
  )

  const canUndo = past.length > 0 || pendingEntryRef.current !== null
  const canRedo = future.length > 0
  const status: DraftSyncStatus = hasConflict ? 'conflict' : isDirty ? 'dirty' : 'clean'

  const actionsRef = useRef({ undo, redo, canUndo, canRedo })
  actionsRef.current = { undo, redo, canUndo, canRedo }

  useEffect(() => {
    if (!bindShortcuts) return
    if (shortcutRuntime) {
      const undoId = `draft.undo.${instanceId}`
      const redoId = `draft.redo.${instanceId}`
      return shortcutRuntime.register(
        { id: `draft-shortcuts-${instanceId}`, kind: 'page', active: () => true },
        [
          {
            id: undoId,
            label: 'Undo',
            canExecute: () => actionsRef.current.canUndo,
            execute: () => actionsRef.current.undo(),
          },
          {
            id: redoId,
            label: 'Redo',
            canExecute: () => actionsRef.current.canRedo,
            execute: () => actionsRef.current.redo(),
          },
        ],
        [
          { command: undoId, keys: ['Mod+Z'], category: 'action' },
          { command: redoId, keys: ['Mod+Shift+Z', 'Ctrl+Y'], category: 'action' },
        ],
      )
    }

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || isEditableTarget(event.target)) return
      const mod = event.metaKey || event.ctrlKey
      if (!mod || event.altKey) return
      const key = event.key.toLowerCase()
      if (key === 'z' && !event.shiftKey && actionsRef.current.canUndo) {
        event.preventDefault()
        actionsRef.current.undo()
      } else if (
        ((key === 'z' && event.shiftKey) || (key === 'y' && event.ctrlKey && !event.metaKey)) &&
        actionsRef.current.canRedo
      ) {
        event.preventDefault()
        actionsRef.current.redo()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [bindShortcuts, instanceId, shortcutRuntime])

  return {
    draft,
    status,
    isDirty,
    hasConflict,
    inTransaction,
    canUndo,
    canRedo,
    history: past,
    futureHistory: future,
    update,
    beginTransaction,
    commitTransaction,
    cancelTransaction,
    undo,
    redo,
    restoreEntry,
    clearHistory,
    keepLocal,
    reloadSource,
    markSaved,
  }
}
