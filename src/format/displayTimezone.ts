import { useSyncExternalStore } from 'react'
import { browserTimezone, isValidTimezone } from './dateTime.js'

export const AUTO_TIMEZONE = 'auto' as const

export type DisplayTimezonePreference = typeof AUTO_TIMEZONE | string

export type TimezoneStorageLike = Pick<Storage, 'getItem' | 'setItem'>

export interface DisplayTimezoneSnapshot {
  /** Raw user preference (`'auto'` or a validated IANA timezone name). */
  readonly preference: DisplayTimezonePreference
  /** Resolved effective IANA timezone used by formatting helpers. */
  readonly resolvedTimezone: string
}

export interface DisplayTimezoneControllerOptions {
  /** localStorage key for persistence. Defaults to `'gkit_display_timezone'`. */
  storageKey?: string
  /** Optional custom storage (defaults to `window.localStorage` when available). */
  storage?: TimezoneStorageLike | null
  /** Synchronize preference changes across tabs via `window` `storage` events. Defaults to `true`. */
  syncCrossTab?: boolean
  /** Override detected browser timezone (useful in SSR or deterministic tests). */
  detectedTimezone?: () => string
}

export interface DisplayTimezoneController {
  readonly getSnapshot: () => DisplayTimezoneSnapshot
  readonly subscribe: (listener: () => void) => () => void
  readonly setPreference: (preference: DisplayTimezonePreference) => boolean
  readonly dispose: () => void
}

function resolveDefaultStorage(storage?: TimezoneStorageLike | null): TimezoneStorageLike | null {
  if (storage !== undefined) return storage
  try {
    return typeof window === 'undefined' ? null : window.localStorage
  } catch {
    return null
  }
}

export function normalizeDisplayTimezonePreference(candidate: unknown): DisplayTimezonePreference | null {
  if (candidate === AUTO_TIMEZONE) return AUTO_TIMEZONE
  return isValidTimezone(candidate) ? candidate : null
}

/**
 * Headless persisted display-timezone controller supporting `'auto'` (follows browser timezone)
 * or any validated IANA timezone name, with safe storage fallbacks and cross-tab sync.
 */
export function createDisplayTimezoneController(
  options: DisplayTimezoneControllerOptions = {},
): DisplayTimezoneController {
  const storageKey = options.storageKey ?? 'gkit_display_timezone'
  const storage = resolveDefaultStorage(options.storage)
  const syncCrossTab = options.syncCrossTab ?? true
  const detect = options.detectedTimezone ?? browserTimezone

  const resolveEffective = (pref: DisplayTimezonePreference): string => (pref === AUTO_TIMEZONE ? detect() : pref)

  let initialPref: DisplayTimezonePreference = AUTO_TIMEZONE
  try {
    initialPref = normalizeDisplayTimezonePreference(storage?.getItem(storageKey)) ?? AUTO_TIMEZONE
  } catch {
    initialPref = AUTO_TIMEZONE
  }

  let snapshot: DisplayTimezoneSnapshot = {
    preference: initialPref,
    resolvedTimezone: resolveEffective(initialPref),
  }

  const listeners = new Set<() => void>()

  const emitIfChanged = (nextPref: DisplayTimezonePreference): void => {
    const nextResolved = resolveEffective(nextPref)
    if (snapshot.preference === nextPref && snapshot.resolvedTimezone === nextResolved) return
    snapshot = { preference: nextPref, resolvedTimezone: nextResolved }
    for (const listener of listeners) listener()
  }

  const onStorage = (event: StorageEvent): void => {
    if (event.storageArea && storage && event.storageArea !== storage) return
    if (event.key !== null && event.key !== storageKey) return
    let raw: string | null = event.newValue
    if (event.key === null) {
      try {
        raw = storage?.getItem(storageKey) ?? null
      } catch {
        raw = null
      }
    }
    const parsed = normalizeDisplayTimezonePreference(raw) ?? AUTO_TIMEZONE
    emitIfChanged(parsed)
  }

  if (syncCrossTab && typeof window !== 'undefined') {
    window.addEventListener('storage', onStorage)
  }

  return {
    getSnapshot: () => snapshot,
    subscribe: (listener) => {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    setPreference: (preference) => {
      const normalized = normalizeDisplayTimezonePreference(preference)
      if (!normalized) return false
      try {
        storage?.setItem(storageKey, normalized)
      } catch {
        // Keep in-memory switching working when storage is restricted.
      }
      emitIfChanged(normalized)
      return true
    },
    dispose: () => {
      listeners.clear()
      if (syncCrossTab && typeof window !== 'undefined') {
        window.removeEventListener('storage', onStorage)
      }
    },
  }
}

/** React hook subscribing to a `DisplayTimezoneController` instance. */
export function useDisplayTimezone(controller: DisplayTimezoneController): DisplayTimezoneSnapshot {
  return useSyncExternalStore(controller.subscribe, controller.getSnapshot, controller.getSnapshot)
}
