import { useCallback, useEffect, useRef, useState } from 'react'
import { useRegisterUnsavedChanges } from '../platform/unsavedChanges.js'

export type PersistedDraftStatus = 'idle' | 'saving' | 'saved' | 'error'

export interface DraftStorageLike {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
  removeItem(key: string): void
}

export interface UsePersistedDraftOptions<T> {
  /** Stable localStorage key (e.g. `'app:compose:draft:v1:user-1'`). */
  readonly storageKey: string
  /** Current draft payload to persist. */
  readonly value: T
  /** Whether the draft currently has unsaved user edits worth persisting. */
  readonly dirty: boolean
  /** Debounce delay in milliseconds before writing to storage. Defaults to `400`. */
  readonly debounceMs?: number
  /**
   * Set true when non-persistable state is active (e.g. in-flight uploads or unsaved binary attachments)
   * so navigation triggers a confirmation dialog instead of silently auto-persisting.
   */
  readonly hasUnpersistableRisk?: boolean
  /** Optional custom storage backend (defaults to `window.localStorage`). */
  readonly storage?: DraftStorageLike | null
  /** Optional serializer (defaults to `JSON.stringify`). */
  readonly serialize?: (value: T) => string
  /** Optional parser (defaults to `JSON.parse`). */
  readonly deserialize?: (raw: string) => T
  /** Register with `UnsavedChangesProvider` for `pagehide` flush and risk-based leave guards. Defaults to `true`. */
  readonly registerUnsavedChanges?: boolean
  /** Label shown in unsaved-changes prompts if escalated to `'confirm'`. */
  readonly unsavedLabel?: string
}

export interface UsePersistedDraftResult<T> {
  readonly status: PersistedDraftStatus
  readonly restoredValue: T | null
  readonly hasStoredDraft: boolean
  readonly flushNow: () => boolean
  readonly clearDraft: () => void
}

function getDefaultDraftStorage(): DraftStorageLike | null {
  try {
    if (typeof globalThis.localStorage !== 'undefined') return globalThis.localStorage
  } catch {
    return null
  }
  return null
}

/**
 * Auto-persisting draft hook with debounced storage writes, synchronous `pagehide` / leave-guard
 * flushing, and risk-tiered `UnsavedChangesProvider` integration: cleanly persisted text drafts
 * flush without nagging confirmation prompts, while save failures or `hasUnpersistableRisk`
 * escalate to explicit leave confirmation.
 */
export function usePersistedDraft<T>({
  storageKey,
  value,
  dirty,
  debounceMs = 400,
  hasUnpersistableRisk = false,
  storage: explicitStorage,
  serialize = JSON.stringify,
  deserialize = (raw: string) => JSON.parse(raw) as T,
  registerUnsavedChanges = true,
  unsavedLabel,
}: UsePersistedDraftOptions<T>): UsePersistedDraftResult<T> {
  const storage = explicitStorage === undefined ? getDefaultDraftStorage() : explicitStorage
  const [restoredValue, setRestoredValue] = useState<T | null>(() => {
    if (!storage) return null
    try {
      const raw = storage.getItem(storageKey)
      return raw ? deserialize(raw) : null
    } catch {
      return null
    }
  })
  const [hasStoredDraft, setHasStoredDraft] = useState<boolean>(() => restoredValue !== null)
  const [status, setStatus] = useState<PersistedDraftStatus>(restoredValue !== null ? 'saved' : 'idle')

  const valueRef = useRef(value)
  valueRef.current = value
  const dirtyRef = useRef(dirty)
  dirtyRef.current = dirty
  const serializeRef = useRef(serialize)
  serializeRef.current = serialize
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const lastWrittenRef = useRef<string | null>(null)

  const clearTimer = useCallback(() => {
    if (timerRef.current !== null) {
      clearTimeout(timerRef.current)
      timerRef.current = null
    }
  }, [])

  const flushNow = useCallback((): boolean => {
    clearTimer()
    if (!dirtyRef.current) return true
    if (!storage) {
      setStatus('error')
      return false
    }
    try {
      const serialized = serializeRef.current(valueRef.current)
      if (serialized !== lastWrittenRef.current) {
        storage.setItem(storageKey, serialized)
        lastWrittenRef.current = serialized
      }
      setHasStoredDraft(true)
      setStatus('saved')
      return true
    } catch {
      setStatus('error')
      return false
    }
  }, [clearTimer, storage, storageKey])

  const clearDraft = useCallback(() => {
    clearTimer()
    lastWrittenRef.current = null
    setRestoredValue(null)
    setHasStoredDraft(false)
    setStatus('idle')
    if (!storage) return
    try {
      storage.removeItem(storageKey)
    } catch {
      // Ignore storage failures during cleanup.
    }
  }, [clearTimer, storage, storageKey])

  useEffect(() => {
    if (!dirty) {
      clearTimer()
      return
    }
    setStatus('saving')
    clearTimer()
    if (debounceMs <= 0) {
      flushNow()
      return
    }
    timerRef.current = setTimeout(() => {
      timerRef.current = null
      flushNow()
    }, debounceMs)
    return clearTimer
  }, [dirty, value, debounceMs, clearTimer, flushNow])

  useEffect(() => {
    if (typeof window === 'undefined') return
    const onPageHide = () => {
      if (dirtyRef.current) flushNow()
    }
    window.addEventListener('pagehide', onPageHide)
    return () => {
      window.removeEventListener('pagehide', onPageHide)
      clearTimer()
    }
  }, [flushNow, clearTimer])

  const needsConfirm = hasUnpersistableRisk || status === 'error'
  useRegisterUnsavedChanges(storageKey, registerUnsavedChanges && (dirty || needsConfirm), {
    label: unsavedLabel,
    flush: flushNow,
    risk: needsConfirm ? 'confirm' : 'auto-persist',
  })

  return {
    status,
    restoredValue,
    hasStoredDraft,
    flushNow,
    clearDraft,
  }
}
