import { useCallback, useEffect, useState } from 'react'

/** Minimal session contract required for owner-isolated authenticated fetches and 401 refresh. */
export interface AuthorizedSession {
  accessToken: () => string | null
  refresh: () => Promise<boolean>
  clear: () => void
}

export interface SessionOwnerSource {
  readonly ownerId: () => string | null | undefined
  readonly accessToken: () => string | null
  readonly refresh: () => Promise<boolean>
  readonly clear: () => void
}

/**
 * Ties delayed requests, 401 refreshes, and session clears to their initiating account/principal ID
 * so switching accounts or signing out never bleeds tokens or clears a replacement session.
 */
export function authorizeSessionForOwner(
  session: SessionOwnerSource,
  expectedOwnerId = session.ownerId(),
): AuthorizedSession {
  const ownsSession = () => Boolean(expectedOwnerId) && session.ownerId() === expectedOwnerId
  return {
    accessToken: () => (ownsSession() ? session.accessToken() : null),
    refresh: async () => ownsSession() && (await session.refresh()) && ownsSession(),
    clear: () => {
      if (ownsSession()) session.clear()
    },
  }
}

export interface AuthorizedBlobRequestOptions {
  readonly signal: AbortSignal
  readonly session: AuthorizedSession
}

export interface AuthorizedAssetCacheOptions {
  /** Session provider returning the current active session (or null when signed out). */
  getSession: () => AuthorizedSession | null
  /**
   * Optional custom blob fetcher. Defaults to same-origin `fetch` with Bearer `Authorization` header
   * and single-flight 401 token refresh retry.
   */
  fetchBlob?: (url: string, options: AuthorizedBlobRequestOptions) => Promise<Blob>
  /** Optional failure callback (never invoked after abort or generation invalidation). */
  onError?: (error: unknown, url: string) => void
}

export interface AcquiredAssetHandle {
  readonly promise: Promise<string | null>
  readonly release: () => void
}

export interface AuthorizedAssetCache {
  readonly acquire: (url: string, options?: { persistent?: boolean }) => AcquiredAssetHandle
  readonly invalidate: () => void
  readonly getGeneration: () => number
  readonly subscribeGeneration: (listener: () => void) => () => void
  readonly size: () => number
}

interface CacheEntry {
  controller: AbortController
  promise: Promise<string | null>
  objectUrl: string | null
  references: number
  persistent: boolean
}

async function defaultFetchAuthorizedBlob(url: string, options: AuthorizedBlobRequestOptions): Promise<Blob> {
  const { signal, session } = options
  const attempt = async (): Promise<Response> => {
    const token = session.accessToken()
    const headers = new Headers()
    if (token) headers.set('Authorization', `Bearer ${token}`)
    return fetch(url, {
      method: 'GET',
      headers,
      signal,
      cache: 'no-store',
    })
  }

  let res = await attempt()
  if (res.status === 401) {
    const refreshed = await session.refresh()
    if (!refreshed) {
      session.clear()
      throw new Error(`Unauthorized asset request (${res.status})`)
    }
    res = await attempt()
  }
  if (!res.ok) {
    throw new Error(`Asset request failed with HTTP ${res.status}`)
  }
  return res.blob()
}

/**
 * Reference-counted, generation-isolated private Blob/ObjectURL cache for authenticated media.
 * Deduplicates concurrent requests per URL, guards refreshes against session changes, aborts in-flight
 * requests on `invalidate()`, and revokes `blob:` URLs once the final consumer releases its handle.
 */
export function createAuthorizedAssetCache(options: AuthorizedAssetCacheOptions): AuthorizedAssetCache {
  const entries = new Map<string, CacheEntry>()
  const generationListeners = new Set<() => void>()
  let generation = 0
  let inFlightRefresh: Promise<boolean> | null = null
  const fetchBlob = options.fetchBlob ?? defaultFetchAuthorizedBlob

  const disposeEntry = (entry: CacheEntry): void => {
    entry.controller.abort()
    if (entry.objectUrl && typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
      URL.revokeObjectURL(entry.objectUrl)
    }
    entry.objectUrl = null
  }

  const invalidate = (): void => {
    for (const entry of entries.values()) {
      disposeEntry(entry)
    }
    entries.clear()
    inFlightRefresh = null
    generation += 1
    for (const listener of generationListeners) listener()
  }

  const acquire = (url: string, acquireOpts?: { persistent?: boolean }): AcquiredAssetHandle => {
    const session = options.getSession()
    if (!url || !session?.accessToken()) {
      return { promise: Promise.resolve(null), release: () => {} }
    }

    let entry = entries.get(url)
    if (!entry) {
      const capturedGeneration = generation
      const controller = new AbortController()
      const isActive = () => !controller.signal.aborted && generation === capturedGeneration

      const guardedSession: AuthorizedSession = {
        accessToken: () => (isActive() ? session.accessToken() : null),
        refresh: async () => {
          if (!isActive()) return false
          if (!inFlightRefresh) {
            inFlightRefresh = session.refresh().finally(() => {
              inFlightRefresh = null
            })
          }
          const ok = await inFlightRefresh
          return ok && isActive()
        },
        clear: () => {
          if (isActive()) session.clear()
        },
      }

      const created: CacheEntry = {
        controller,
        objectUrl: null,
        references: 0,
        persistent: false,
        promise: Promise.resolve(null),
      }

      created.promise = fetchBlob(url, { signal: controller.signal, session: guardedSession })
        .then((blob) => {
          if (!isActive()) return null
          if (typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function') return null
          created.objectUrl = URL.createObjectURL(blob)
          return created.objectUrl
        })
        .catch((err: unknown) => {
          if (isActive()) {
            options.onError?.(err, url)
          }
          if (entries.get(url) === created) {
            entries.delete(url)
          }
          return null
        })

      entry = created
      entries.set(url, entry)
    }

    entry.references += 1
    entry.persistent = entry.persistent || Boolean(acquireOpts?.persistent)
    const retained = entry
    let released = false

    return {
      promise: retained.promise,
      release: () => {
        if (released) return
        released = true
        retained.references -= 1
        if (retained.references <= 0 && !retained.persistent) {
          disposeEntry(retained)
          if (entries.get(url) === retained) {
            entries.delete(url)
          }
        }
      },
    }
  }

  return {
    acquire,
    invalidate,
    getGeneration: () => generation,
    subscribeGeneration: (listener) => {
      generationListeners.add(listener)
      return () => {
        generationListeners.delete(listener)
      }
    },
    size: () => entries.size,
  }
}

export interface UseAuthorizedAssetUrlResult {
  readonly src: string | null
  readonly loading: boolean
  readonly failed: boolean
  readonly retry: () => void
}

/**
 * React hook owning a single authenticated Blob asset URL across source changes,
 * retries, session invalidations, and component unmount.
 */
export function useAuthorizedAssetUrl(
  cache: AuthorizedAssetCache | null | undefined,
  url: string | null | undefined,
): UseAuthorizedAssetUrlResult {
  const [src, setSrc] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [generation, setGeneration] = useState(() => cache?.getGeneration() ?? 0)

  useEffect(() => {
    if (!cache) return undefined
    setGeneration(cache.getGeneration())
    return cache.subscribeGeneration(() => {
      setGeneration(cache.getGeneration())
    })
  }, [cache])

  useEffect(() => {
    setSrc(null)
    setFailed(false)
    if (!cache || !url) {
      setLoading(false)
      return undefined
    }
    let active = true
    setLoading(true)
    const handle = cache.acquire(url)
    void handle.promise.then((resolved) => {
      if (!active) return
      setLoading(false)
      setFailed(resolved === null)
      setSrc(resolved)
    })
    return () => {
      active = false
      handle.release()
    }
  }, [cache, url, generation, attempt])

  const retry = useCallback(() => {
    setAttempt((n) => n + 1)
  }, [])

  return { src, loading, failed, retry }
}
