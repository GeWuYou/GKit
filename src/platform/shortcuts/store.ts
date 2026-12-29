import { useSyncExternalStore } from 'react'
import type { ShortcutOverrides } from './types.js'

export interface ShortcutStoreSnapshot {
  readonly enabled: boolean
  readonly overrides: ShortcutOverrides
}

export interface ShortcutStoreOptions {
  /** LocalStorage key used to persist `{ enabled, overrides }`. */
  storageKey: string
  defaultEnabled?: boolean
  defaultOverrides?: ShortcutOverrides
  /** Optional custom Storage backend (defaults to `window.localStorage`). */
  storage?: Storage | null
  /** Sync changes across browser tabs via `window` `storage` events. Defaults to `true`. */
  syncCrossTab?: boolean
}

export interface ShortcutStore {
  getSnapshot: () => ShortcutStoreSnapshot
  subscribe: (listener: () => void) => () => void
  setEnabled: (enabled: boolean) => void
  setOverrides: (overrides: ShortcutOverrides) => void
  setCommandKeys: (commandId: string, keys: readonly string[]) => void
  resetCommand: (commandId: string) => void
  resetAll: () => void
  dispose: () => void
}

function sanitizeOverrides(raw: unknown): ShortcutOverrides {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {}
  const out: ShortcutOverrides = {}
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    if (Array.isArray(value) && value.every((item) => typeof item === 'string')) {
      out[key] = [...value]
    }
  }
  return out
}

function readSnapshot(
  storage: Storage | null,
  storageKey: string,
  defaultEnabled: boolean,
  defaultOverrides: ShortcutOverrides,
): ShortcutStoreSnapshot {
  try {
    const raw = storage?.getItem(storageKey)
    if (!raw) return { enabled: defaultEnabled, overrides: { ...defaultOverrides } }
    const parsed = JSON.parse(raw) as unknown
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return { enabled: defaultEnabled, overrides: { ...defaultOverrides } }
    }
    const rec = parsed as Record<string, unknown>
    return {
      enabled: typeof rec.enabled === 'boolean' ? rec.enabled : defaultEnabled,
      overrides: rec.overrides !== undefined ? sanitizeOverrides(rec.overrides) : { ...defaultOverrides },
    }
  } catch {
    return { enabled: defaultEnabled, overrides: { ...defaultOverrides } }
  }
}

function writeSnapshot(storage: Storage | null, storageKey: string, snapshot: ShortcutStoreSnapshot): void {
  try {
    storage?.setItem(storageKey, JSON.stringify({ enabled: snapshot.enabled, overrides: snapshot.overrides }))
  } catch {
    // Ignore storage quota or private-mode failures.
  }
}

/**
 * Persistent, cross-tab synchronized keyboard shortcut preference store.
 * Pairs directly with `<ShortcutProvider>` and `<AppShortcutSettings>`.
 */
export function createShortcutStore(options: ShortcutStoreOptions): ShortcutStore {
  const { storageKey, defaultEnabled = true, defaultOverrides = {}, syncCrossTab = true } = options
  const storage =
    options.storage !== undefined ? options.storage : typeof window !== 'undefined' ? window.localStorage : null

  let snapshot: ShortcutStoreSnapshot = readSnapshot(storage, storageKey, defaultEnabled, defaultOverrides)
  const listeners = new Set<() => void>()

  const notify = (): void => {
    for (const listener of listeners) listener()
  }

  const commit = (next: ShortcutStoreSnapshot, persist = true): void => {
    snapshot = next
    if (persist) writeSnapshot(storage, storageKey, next)
    notify()
  }

  const onStorage = (event: StorageEvent): void => {
    if (event.key !== storageKey) return
    if (event.storageArea && storage && event.storageArea !== storage) return
    commit(readSnapshot(storage, storageKey, defaultEnabled, defaultOverrides), false)
  }

  if (syncCrossTab && typeof window !== 'undefined') {
    window.addEventListener('storage', onStorage)
  }

  return {
    getSnapshot: () => snapshot,
    subscribe(listener) {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    setEnabled(enabled) {
      if (snapshot.enabled === enabled) return
      commit({ ...snapshot, enabled })
    },
    setOverrides(overrides) {
      commit({ ...snapshot, overrides: sanitizeOverrides(overrides) })
    },
    setCommandKeys(commandId, keys) {
      commit({ ...snapshot, overrides: { ...snapshot.overrides, [commandId]: [...keys] } })
    },
    resetCommand(commandId) {
      if (!Object.prototype.hasOwnProperty.call(snapshot.overrides, commandId)) return
      const nextOverrides = { ...snapshot.overrides }
      delete nextOverrides[commandId]
      commit({ ...snapshot, overrides: nextOverrides })
    },
    resetAll() {
      commit({ enabled: defaultEnabled, overrides: { ...defaultOverrides } })
    },
    dispose() {
      listeners.clear()
      if (syncCrossTab && typeof window !== 'undefined') {
        window.removeEventListener('storage', onStorage)
      }
    },
  }
}

/** React hook subscribing to a `ShortcutStore` via `useSyncExternalStore`. */
export function useShortcutStore(store: ShortcutStore): ShortcutStoreSnapshot {
  return useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot)
}
