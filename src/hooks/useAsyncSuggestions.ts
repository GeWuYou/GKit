import { useCallback, useEffect, useRef, useState } from 'react'
import { isCancellation } from '../platform/diagnostics.js'

export interface AsyncSuggestionsPage<T> {
  readonly items: readonly T[]
  readonly hasMore?: boolean
  readonly total?: number
}

export type AsyncSuggestionsFetcher<T> = (params: {
  query: string
  page: number
  signal: AbortSignal
}) => Promise<AsyncSuggestionsPage<T> | readonly T[]>

export interface UseAsyncSuggestionsOptions<T> {
  /** Abortable paginated fetcher receiving `{ query, page, signal }`. */
  fetchPage: AsyncSuggestionsFetcher<T>
  /** Search query text. Changes abort any in-flight request and reset to `initialPage`. */
  query: string
  /** Enable fetching (for example, when a popover/dropdown is open). Defaults to `true`. */
  enabled?: boolean
  /** Debounce delay in ms before querying page 1. Defaults to `200`. */
  debounceMs?: number
  /** Minimum trimmed query length required before triggering fetches. Defaults to `0`. */
  minQueryLength?: number
  /** Starting page index (typically `1`). Defaults to `1`. */
  initialPage?: number
  /** Optional deduplication key across appended pages. */
  dedupeKey?: (item: T) => string
}

export interface UseAsyncSuggestionsResult<T> {
  items: readonly T[]
  loading: boolean
  loadingMore: boolean
  error: unknown
  hasMore: boolean
  page: number
  total: number | undefined
  loadMore: () => void
  refresh: () => void
  reset: () => void
}

function normalizePageResult<T>(result: AsyncSuggestionsPage<T> | readonly T[]): AsyncSuggestionsPage<T> {
  if (Array.isArray(result)) {
    return { items: result, hasMore: false }
  }
  const page = result as AsyncSuggestionsPage<T>
  return {
    items: page.items,
    hasMore: Boolean(page.hasMore),
    total: page.total,
  }
}

function mergeItems<T>(prev: readonly T[], next: readonly T[], dedupeKey?: (item: T) => string): T[] {
  if (!dedupeKey) return [...prev, ...next]
  const seen = new Set(prev.map(dedupeKey))
  const merged = [...prev]
  for (const item of next) {
    const key = dedupeKey(item)
    if (seen.has(key)) continue
    seen.add(key)
    merged.push(item)
  }
  return merged
}

/**
 * Debounced, abortable, paginated async suggestion search hook.
 * Automatically aborts stale in-flight requests on query changes, disable, or unmount,
 * ignores cancellation errors, and appends paginated results via `loadMore()`.
 */
export function useAsyncSuggestions<T>({
  fetchPage,
  query,
  enabled = true,
  debounceMs = 200,
  minQueryLength = 0,
  initialPage = 1,
  dedupeKey,
}: UseAsyncSuggestionsOptions<T>): UseAsyncSuggestionsResult<T> {
  const [items, setItems] = useState<readonly T[]>([])
  const [loading, setLoading] = useState(false)
  const [loadingMore, setLoadingMore] = useState(false)
  const [error, setError] = useState<unknown>(null)
  const [hasMore, setHasMore] = useState(false)
  const [page, setPage] = useState(initialPage)
  const [total, setTotal] = useState<number | undefined>(undefined)
  const [refreshTick, setRefreshTick] = useState(0)

  const fetchRef = useRef(fetchPage)
  fetchRef.current = fetchPage
  const dedupeRef = useRef(dedupeKey)
  dedupeRef.current = dedupeKey

  const requestIdRef = useRef(0)
  const abortControllerRef = useRef<AbortController | null>(null)
  const stateRef = useRef({ enabled, query, loading, loadingMore, hasMore, page, minQueryLength })
  stateRef.current = { enabled, query, loading, loadingMore, hasMore, page, minQueryLength }

  const cancelInFlight = useCallback(() => {
    requestIdRef.current += 1
    if (abortControllerRef.current) {
      abortControllerRef.current.abort()
      abortControllerRef.current = null
    }
  }, [])

  const runFetch = useCallback(
    (targetQuery: string, targetPage: number, append: boolean) => {
      cancelInFlight()
      const requestId = requestIdRef.current
      const controller = new AbortController()
      abortControllerRef.current = controller

      setError(null)
      if (append) {
        setLoadingMore(true)
      } else {
        setLoading(true)
      }

      Promise.resolve()
        .then(() => fetchRef.current({ query: targetQuery, page: targetPage, signal: controller.signal }))
        .then((raw) => {
          if (requestIdRef.current !== requestId || controller.signal.aborted) return
          const normalized = normalizePageResult(raw)
          setItems((prev) => (append ? mergeItems(prev, normalized.items, dedupeRef.current) : [...normalized.items]))
          setHasMore(Boolean(normalized.hasMore))
          setTotal(normalized.total)
          setPage(targetPage)
          setLoading(false)
          setLoadingMore(false)
        })
        .catch((err: unknown) => {
          if (requestIdRef.current !== requestId || controller.signal.aborted || isCancellation(err)) {
            return
          }
          setError(err)
          setLoading(false)
          setLoadingMore(false)
        })
    },
    [cancelInFlight],
  )

  useEffect(() => {
    if (!enabled) {
      cancelInFlight()
      setLoading(false)
      setLoadingMore(false)
      return
    }

    if (query.trim().length < minQueryLength) {
      cancelInFlight()
      setItems([])
      setHasMore(false)
      setTotal(undefined)
      setError(null)
      setPage(initialPage)
      setLoading(false)
      setLoadingMore(false)
      return
    }

    const delay = Math.max(0, debounceMs)
    if (delay === 0) {
      runFetch(query, initialPage, false)
      return () => cancelInFlight()
    }

    const timer = setTimeout(() => {
      runFetch(query, initialPage, false)
    }, delay)

    return () => {
      clearTimeout(timer)
      cancelInFlight()
    }
  }, [enabled, query, debounceMs, minQueryLength, initialPage, refreshTick, runFetch, cancelInFlight])

  const loadMore = useCallback(() => {
    const current = stateRef.current
    if (!current.enabled || current.loading || current.loadingMore || !current.hasMore) return
    if (current.query.trim().length < current.minQueryLength) return
    runFetch(current.query, current.page + 1, true)
  }, [runFetch])

  const refresh = useCallback(() => {
    setRefreshTick((tick) => tick + 1)
  }, [])

  const reset = useCallback(() => {
    cancelInFlight()
    setItems([])
    setHasMore(false)
    setTotal(undefined)
    setError(null)
    setPage(initialPage)
    setLoading(false)
    setLoadingMore(false)
  }, [cancelInFlight, initialPage])

  return {
    items,
    loading,
    loadingMore,
    error,
    hasMore,
    page,
    total,
    loadMore,
    refresh,
    reset,
  }
}
