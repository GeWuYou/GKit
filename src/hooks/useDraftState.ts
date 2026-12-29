import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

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
  /** Optional custom deterministic hash function for content comparison. */
  hashValue?: (value: T) => string
  /** Optional custom deep-clone function. Defaults to `structuredClone`. */
  cloneValue?: (value: T) => T
}

export interface DraftUpdateOptions {
  /** Push the pre-edit snapshot onto the undo stack immediately instead of debouncing. */
  immediate?: boolean
}

export interface UseDraftStateResult<T> {
  draft: T | null
  status: DraftSyncStatus
  isDirty: boolean
  hasConflict: boolean
  inTransaction: boolean
  canUndo: boolean
  canRedo: boolean
  /** Update the draft value (object or functional updater). */
  update: (next: T | ((prev: T) => T), options?: DraftUpdateOptions) => void
  /** Start a pointer/drag transaction; intermediate updates will not push separate undo snapshots. */
  beginTransaction: () => void
  /** Commit the active transaction as a single atomic undo entry if the draft changed. */
  commitTransaction: () => void
  /** Cancel the active transaction and restore the pre-transaction snapshot. */
  cancelTransaction: () => void
  undo: () => void
  redo: () => void
  clearHistory: () => void
  /** Keep local edits and dismiss the external conflict banner until the next distinct source change. */
  keepLocal: () => void
  /** Discard local edits and reload from the latest `source`. */
  reloadSource: () => void
  /** Mark current (or provided) value as saved baseline, clearing dirty & conflict states. */
  markSaved: (saved?: T) => void
}

/**
 * Produces a deterministic canonical JSON string with sorted object keys so
 * referentially distinct clones with identical content always hash identically.
 */
export function stableSerialize(value: unknown): string {
  if (value === null) return 'null'
  if (value === undefined) return 'undefined'
  if (typeof value === 'number') {
    return Number.isNaN(value) ? '"__NaN__"' : Object.is(value, -0) ? '0' : String(value)
  }
  if (typeof value === 'boolean' || typeof value === 'string') {
    return JSON.stringify(value)
  }
  if (typeof value === 'bigint') {
    return JSON.stringify(`${value.toString()}n`)
  }
  if (value instanceof Date) {
    return JSON.stringify(`__Date__:${Number.isNaN(value.getTime()) ? 'Invalid' : value.toISOString()}`)
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => stableSerialize(item)).join(',')}]`
  }
  if (value instanceof Set) {
    const entries = [...value].map((item) => stableSerialize(item)).sort()
    return `{"__Set__":[${entries.join(',')}]}`
  }
  if (value instanceof Map) {
    const entries = [...value.entries()].map(([k, v]) => `${stableSerialize(k)}:${stableSerialize(v)}`).sort()
    return `{"__Map__":{${entries.join(',')}}}`
  }
  if (typeof value === 'object') {
    const record = value as Record<string, unknown>
    const keys = Object.keys(record).sort()
    const parts: string[] = []
    for (const key of keys) {
      if (record[key] === undefined) continue
      parts.push(`${JSON.stringify(key)}:${stableSerialize(record[key])}`)
    }
    return `{${parts.join(',')}}`
  }
  return JSON.stringify(String(value))
}

/** Fast deterministic FNV-1a 64-bit-ish dual-lane hash over canonical serialization. */
export function hashDraftValue(value: unknown): string {
  const serialized = stableSerialize(value)
  let h1 = 0x811c9dc5
  let h2 = 0x01000193
  for (let i = 0; i < serialized.length; i += 1) {
    const code = serialized.charCodeAt(i)
    h1 ^= code
    h1 = Math.imul(h1, 0x01000193)
    h2 ^= code + ((i + 1) & 0xff)
    h2 = Math.imul(h2, 0x85ebca6b)
  }
  return `${(h1 >>> 0).toString(16).padStart(8, '0')}${(h2 >>> 0).toString(16).padStart(8, '0')}:${serialized.length}`
}

function defaultClone<T>(value: T): T {
  return structuredClone(value)
}

/**
 * Generic draft-state controller with:
 * - Deterministic content-hash conflict FSM (referential re-fetches with identical content never false-trigger conflict).
 * - Atomic pointer-commit transactions (`beginTransaction` / `commitTransaction` / `cancelTransaction`).
 * - Debounced Undo/Redo history stack (`undo` / `redo` / `clearHistory`).
 */
export function useDraftState<T>({
  source,
  resourceKey = '__default__',
  historyDebounceMs = 300,
  maxHistory = 50,
  hashValue = hashDraftValue,
  cloneValue = defaultClone,
}: UseDraftStateOptions<T>): UseDraftStateResult<T> {
  const cloneRef = useRef(cloneValue)
  cloneRef.current = cloneValue
  const hashRef = useRef(hashValue)
  hashRef.current = hashValue

  const sourceHash = useMemo(() => (source === null || source === undefined ? null : hashRef.current(source)), [source])

  const [draft, setDraft] = useState<T | null>(() =>
    source === null || source === undefined ? null : cloneRef.current(source),
  )
  const [baselineHash, setBaselineHash] = useState<string | null>(sourceHash)
  const [hasConflict, setHasConflict] = useState(false)
  const [past, setPast] = useState<T[]>([])
  const [future, setFuture] = useState<T[]>([])
  const [inTransaction, setInTransaction] = useState(false)

  const draftRef = useRef<T | null>(draft)
  draftRef.current = draft
  const baselineHashRef = useRef<string | null>(baselineHash)
  baselineHashRef.current = baselineHash
  const lastResourceKeyRef = useRef(resourceKey)
  const lastSeenSourceHashRef = useRef<string | null>(sourceHash)

  // Pending debounced snapshot before a burst of rapid edits
  const pendingSnapshotRef = useRef<T | null>(null)
  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  // Transaction snapshot taken on beginTransaction()
  const transactionStartRef = useRef<T | null>(null)
  const inTransactionRef = useRef(false)
  inTransactionRef.current = inTransaction

  const clearDebounceTimer = useCallback(() => {
    if (debounceTimerRef.current !== null) {
      clearTimeout(debounceTimerRef.current)
      debounceTimerRef.current = null
    }
  }, [])

  const pushPastSnapshot = useCallback(
    (snapshot: T) => {
      const limit = Math.max(1, maxHistory)
      setPast((prev) => [...prev.slice(-(limit - 1)), cloneRef.current(snapshot)])
      setFuture([])
    },
    [maxHistory],
  )

  const flushPendingSnapshot = useCallback(() => {
    clearDebounceTimer()
    const pending = pendingSnapshotRef.current
    if (pending !== null) {
      pendingSnapshotRef.current = null
      const current = draftRef.current
      if (current !== null && hashRef.current(pending) !== hashRef.current(current)) {
        pushPastSnapshot(pending)
      }
    }
  }, [clearDebounceTimer, pushPastSnapshot])

  useEffect(() => () => clearDebounceTimer(), [clearDebounceTimer])

  const draftHash = useMemo(() => (draft === null ? null : hashRef.current(draft)), [draft])
  const isDirty = draftHash !== null && baselineHash !== null && draftHash !== baselineHash
  const isDirtyRef = useRef(isDirty)
  isDirtyRef.current = isDirty

  // Synchronize incoming source changes via deterministic content hash
  useEffect(() => {
    const resourceChanged = lastResourceKeyRef.current !== resourceKey
    lastResourceKeyRef.current = resourceKey

    if (source === null || source === undefined) {
      if (resourceChanged || lastSeenSourceHashRef.current !== null) {
        clearDebounceTimer()
        pendingSnapshotRef.current = null
        transactionStartRef.current = null
        setInTransaction(false)
        setDraft(null)
        setBaselineHash(null)
        setHasConflict(false)
        setPast([])
        setFuture([])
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
      // Real external content change while local draft is dirty -> enter conflict state
      if (nextSourceHash !== baselineHashRef.current) {
        setHasConflict(true)
      }
      return
    }

    clearDebounceTimer()
    pendingSnapshotRef.current = null
    transactionStartRef.current = null
    setInTransaction(false)
    const cloned = cloneRef.current(source)
    setDraft(cloned)
    draftRef.current = cloned
    setBaselineHash(nextSourceHash)
    baselineHashRef.current = nextSourceHash
    setHasConflict(false)
    setPast([])
    setFuture([])
  }, [source, sourceHash, resourceKey, clearDebounceTimer])

  const update = useCallback(
    (next: T | ((prev: T) => T), options?: DraftUpdateOptions) => {
      const current = draftRef.current
      if (current === null) return

      const resolved = typeof next === 'function' ? (next as (prev: T) => T)(cloneRef.current(current)) : next
      const currentH = hashRef.current(current)
      const nextH = hashRef.current(resolved)
      if (currentH === nextH) return

      if (!inTransactionRef.current) {
        if (options?.immediate || historyDebounceMs <= 0) {
          flushPendingSnapshot()
          pushPastSnapshot(current)
        } else {
          if (pendingSnapshotRef.current === null) {
            pendingSnapshotRef.current = cloneRef.current(current)
          }
          clearDebounceTimer()
          debounceTimerRef.current = setTimeout(() => {
            debounceTimerRef.current = null
            const snap = pendingSnapshotRef.current
            pendingSnapshotRef.current = null
            if (
              snap !== null &&
              draftRef.current !== null &&
              hashRef.current(snap) !== hashRef.current(draftRef.current)
            ) {
              pushPastSnapshot(snap)
            }
          }, historyDebounceMs)
          setFuture([])
        }
      }

      const clonedNext = cloneRef.current(resolved)
      draftRef.current = clonedNext
      setDraft(clonedNext)
    },
    [clearDebounceTimer, flushPendingSnapshot, historyDebounceMs, pushPastSnapshot],
  )

  const beginTransaction = useCallback(() => {
    if (draftRef.current === null || inTransactionRef.current) return
    flushPendingSnapshot()
    transactionStartRef.current = cloneRef.current(draftRef.current)
    inTransactionRef.current = true
    setInTransaction(true)
  }, [flushPendingSnapshot])

  const commitTransaction = useCallback(() => {
    if (!inTransactionRef.current) return
    const startSnap = transactionStartRef.current
    transactionStartRef.current = null
    inTransactionRef.current = false
    setInTransaction(false)
    if (startSnap !== null && draftRef.current !== null) {
      if (hashRef.current(startSnap) !== hashRef.current(draftRef.current)) {
        pushPastSnapshot(startSnap)
      }
    }
  }, [pushPastSnapshot])

  const cancelTransaction = useCallback(() => {
    if (!inTransactionRef.current) return
    const startSnap = transactionStartRef.current
    transactionStartRef.current = null
    inTransactionRef.current = false
    setInTransaction(false)
    if (startSnap !== null) {
      const restored = cloneRef.current(startSnap)
      draftRef.current = restored
      setDraft(restored)
    }
  }, [])

  const undo = useCallback(() => {
    const current = draftRef.current
    if (current === null) return

    clearDebounceTimer()
    if (pendingSnapshotRef.current !== null) {
      const pending = pendingSnapshotRef.current
      pendingSnapshotRef.current = null
      if (hashRef.current(pending) !== hashRef.current(current)) {
        const limit = Math.max(1, maxHistory)
        setFuture((prev) => [cloneRef.current(current), ...prev.slice(0, limit - 1)])
        const restored = cloneRef.current(pending)
        draftRef.current = restored
        setDraft(restored)
        return
      }
    }

    setPast((prevPast) => {
      if (prevPast.length === 0) return prevPast
      const previous = prevPast[prevPast.length - 1]!
      const limit = Math.max(1, maxHistory)
      setFuture((prevFuture) => [cloneRef.current(current), ...prevFuture.slice(0, limit - 1)])
      const restored = cloneRef.current(previous)
      draftRef.current = restored
      setDraft(restored)
      return prevPast.slice(0, -1)
    })
  }, [clearDebounceTimer, maxHistory])

  const redo = useCallback(() => {
    const current = draftRef.current
    if (current === null) return
    flushPendingSnapshot()
    setFuture((prevFuture) => {
      if (prevFuture.length === 0) return prevFuture
      const [nextSnap, ...rest] = prevFuture
      const limit = Math.max(1, maxHistory)
      setPast((prevPast) => [...prevPast.slice(-(limit - 1)), cloneRef.current(current)])
      const restored = cloneRef.current(nextSnap!)
      draftRef.current = restored
      setDraft(restored)
      return rest
    })
  }, [flushPendingSnapshot, maxHistory])

  const clearHistory = useCallback(() => {
    clearDebounceTimer()
    pendingSnapshotRef.current = null
    setPast([])
    setFuture([])
  }, [clearDebounceTimer])

  const keepLocal = useCallback(() => {
    setHasConflict(false)
  }, [])

  const reloadSource = useCallback(() => {
    if (source === null || source === undefined) return
    clearDebounceTimer()
    pendingSnapshotRef.current = null
    transactionStartRef.current = null
    inTransactionRef.current = false
    setInTransaction(false)
    const cloned = cloneRef.current(source)
    const nextHash = hashRef.current(source)
    draftRef.current = cloned
    baselineHashRef.current = nextHash
    lastSeenSourceHashRef.current = nextHash
    setDraft(cloned)
    setBaselineHash(nextHash)
    setHasConflict(false)
    setPast([])
    setFuture([])
  }, [source, clearDebounceTimer])

  const markSaved = useCallback(
    (saved?: T) => {
      const target = saved !== undefined ? saved : draftRef.current
      if (target === null || target === undefined) return
      clearDebounceTimer()
      pendingSnapshotRef.current = null
      transactionStartRef.current = null
      inTransactionRef.current = false
      setInTransaction(false)
      const cloned = cloneRef.current(target)
      const nextHash = hashRef.current(target)
      draftRef.current = cloned
      baselineHashRef.current = nextHash
      lastSeenSourceHashRef.current = nextHash
      setDraft(cloned)
      setBaselineHash(nextHash)
      setHasConflict(false)
    },
    [clearDebounceTimer],
  )

  const canUndo = past.length > 0 || pendingSnapshotRef.current !== null
  const canRedo = future.length > 0
  const status: DraftSyncStatus = hasConflict ? 'conflict' : isDirty ? 'dirty' : 'clean'

  return {
    draft,
    status,
    isDirty,
    hasConflict,
    inTransaction,
    canUndo,
    canRedo,
    update,
    beginTransaction,
    commitTransaction,
    cancelTransaction,
    undo,
    redo,
    clearHistory,
    keepLocal,
    reloadSource,
    markSaved,
  }
}
