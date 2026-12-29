import { lazy, type LazyExoticComponent } from 'react'

export const DEFAULT_CHUNK_RELOAD_STORAGE_KEY = 'gkit:chunk-reload'
export const DEFAULT_CHUNK_RELOAD_COOLDOWN_MS = 30_000

export interface ChunkRecoveryOptions {
  /** SessionStorage key used for the single-shot reload cooldown guard. Defaults to `'gkit:chunk-reload'`. */
  storageKey?: string
  /** Cooldown window in ms preventing reload loops when offline. Defaults to `30000`. */
  cooldownMs?: number
  /** Custom reload callback; defaults to `window.location.reload()`. */
  onReload?: () => void
  /** Optional storage override for testing; defaults to `window.sessionStorage`. */
  storage?: Storage | null
  /** Optional window override for testing; defaults to global `window`. */
  win?: Window | null
  /** Optional clock override for testing; defaults to `Date.now`. */
  now?: () => number
}

interface StoredReloadAttempt {
  at: number
  path: string
}

const DEFAULT_IN_FLIGHT_SCOPE = {}
let inFlightReloadScopes = new WeakMap<object, Set<string>>()

function resolveInFlightScope(win: Window | null, store: Storage | null): object {
  return store ?? win ?? DEFAULT_IN_FLIGHT_SCOPE
}

function makeInFlightKey(storageKey: string, currentPath: string): string {
  return `${storageKey}::${currentPath}`
}

function markReloadInFlight(scope: object, key: string): void {
  let set = inFlightReloadScopes.get(scope)
  if (!set) {
    set = new Set<string>()
    inFlightReloadScopes.set(scope, set)
  }
  set.add(key)
}

/**
 * Returns `true` if a chunk-recovery page reload has already been triggered during the
 * current page lifetime for the matching storage/window scope and path.
 */
export function isChunkReloadInFlight(options: ChunkRecoveryOptions = {}): boolean {
  const win = resolveWindow(options.win)
  const store = resolveStorage(win, options.storage)
  const storageKey = options.storageKey ?? DEFAULT_CHUNK_RELOAD_STORAGE_KEY
  const currentPath = getCurrentPath(win)
  const scope = resolveInFlightScope(win, store)
  return Boolean(inFlightReloadScopes.get(scope)?.has(makeInFlightKey(storageKey, currentPath)))
}

/**
 * Resets in-memory in-flight reload tracking (intended for test suites simulating a fresh page load).
 */
export function resetChunkRecoveryState(): void {
  inFlightReloadScopes = new WeakMap<object, Set<string>>()
}

const CHUNK_ERROR_PATTERNS: readonly RegExp[] = [
  /failed to fetch dynamically imported module/i,
  /importing a module script failed/i,
  /error loading dynamically imported module/i,
  /loading chunk [\w-]+ failed/i,
  /loading css chunk [\w-]+ failed/i,
  /unable to preload css/i,
  /expected a javascript(?:-or-wasm)? module script.*mime type/i,
]

function extractErrorMessage(error: unknown): { name: string; message: string } {
  if (error instanceof Error) {
    return { name: error.name || '', message: error.message || '' }
  }
  if (typeof error === 'object' && error !== null) {
    const rec = error as { name?: unknown; message?: unknown }
    return {
      name: typeof rec.name === 'string' ? rec.name : '',
      message: typeof rec.message === 'string' ? rec.message : '',
    }
  }
  return { name: '', message: typeof error === 'string' ? error : '' }
}

/**
 * Returns true when `error` looks like a stale Vite/ESM dynamic-import or CSS chunk load failure
 * (e.g. after a deployment invalidated previous hashed asset filenames).
 */
export function isChunkLoadError(error: unknown): boolean {
  const { name, message } = extractErrorMessage(error)
  if (name === 'ChunkLoadError') return true
  return CHUNK_ERROR_PATTERNS.some((pattern) => pattern.test(message))
}

function resolveWindow(win?: Window | null): Window | null {
  if (win !== undefined) return win
  return typeof window !== 'undefined' ? window : null
}

function resolveStorage(win: Window | null, storage?: Storage | null): Storage | null {
  if (storage !== undefined) return storage
  try {
    return win?.sessionStorage ?? null
  } catch {
    return null
  }
}

function getCurrentPath(win: Window | null): string {
  try {
    const loc = win?.location
    return loc ? `${loc.pathname}${loc.search}` : '/'
  } catch {
    return '/'
  }
}

/**
 * Triggers at most one page reload within `cooldownMs` for the current URL to recover from stale
 * post-deployment chunks without risking an infinite reload loop when offline.
 * Returns `true` when a reload was triggered, or `false` when suppressed by the cooldown guard.
 */
export function attemptChunkReload(options: ChunkRecoveryOptions = {}): boolean {
  const win = resolveWindow(options.win)
  if (!win && !options.onReload) return false

  const storageKey = options.storageKey ?? DEFAULT_CHUNK_RELOAD_STORAGE_KEY
  const cooldownMs = Math.max(0, options.cooldownMs ?? DEFAULT_CHUNK_RELOAD_COOLDOWN_MS)
  const now = options.now ?? Date.now
  const currentTime = now()
  const currentPath = getCurrentPath(win)
  const store = resolveStorage(win, options.storage)

  if (store && cooldownMs > 0) {
    try {
      const raw = store.getItem(storageKey)
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<StoredReloadAttempt>
        if (
          typeof parsed.at === 'number' &&
          parsed.path === currentPath &&
          currentTime - parsed.at >= 0 &&
          currentTime - parsed.at < cooldownMs
        ) {
          return false
        }
      }
    } catch {
      // Ignore malformed storage entries and proceed with recovery attempt.
    }
  }

  if (store) {
    try {
      const entry: StoredReloadAttempt = { at: currentTime, path: currentPath }
      store.setItem(storageKey, JSON.stringify(entry))
    } catch {
      // Ignore storage quota or private-mode failures.
    }
  }

  markReloadInFlight(resolveInFlightScope(win, store), makeInFlightKey(storageKey, currentPath))

  if (options.onReload) {
    options.onReload()
  } else {
    win?.location.reload()
  }
  return true
}

/**
 * Installs a window `vite:preloadError` listener that prevents unhandled preload rejections
 * and performs a single cooldown-guarded page reload to fetch the latest entry manifest.
 */
export function installChunkErrorRecovery(options: ChunkRecoveryOptions = {}): () => void {
  const win = resolveWindow(options.win)
  if (!win) return () => {}

  const handlePreloadError = (event: Event) => {
    event.preventDefault()
    attemptChunkReload(options)
  }

  win.addEventListener('vite:preloadError', handlePreloadError)
  return () => {
    win.removeEventListener('vite:preloadError', handlePreloadError)
  }
}

export type LazyChunkComponent = Parameters<typeof lazy>[0] extends () => Promise<{ default: infer C }> ? C : never

/**
 * Wraps `React.lazy` with stale-chunk recovery. On a chunk load error, triggers a single
 * cooldown-guarded reload (keeping the lazy promise pending while navigation restarts so no
 * transient error flash appears); if already inside the cooldown window or on non-chunk errors,
 * rethrows the error to the nearest `<AppErrorBoundary>`.
 */
export function lazyWithChunkRecovery<T extends LazyChunkComponent>(
  factory: () => Promise<{ default: T }>,
  options?: ChunkRecoveryOptions,
): LazyExoticComponent<T> {
  return lazy<T>(async () => {
    try {
      return await factory()
    } catch (error) {
      if (isChunkLoadError(error) && (attemptChunkReload(options) || isChunkReloadInFlight(options))) {
        return new Promise<{ default: T }>(() => {})
      }
      throw error
    }
  })
}
