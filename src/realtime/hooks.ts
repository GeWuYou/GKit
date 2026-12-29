import { useCallback, useEffect, useRef, useState } from 'react'
import type { EventStreamClient, RealtimeConnectionStatus, RealtimeEvent, RealtimeInvalidation } from './eventStream.js'
import { useLiveRefresh } from './liveRefresh.js'

export interface UseEventStreamInvalidationOptions {
  /** Topic names to match (or `['*']` to match all topics). Defaults to `['*']`. */
  topics?: readonly string[]
  /** Optional scope allow-list. */
  scopes?: readonly string[]
  /** Generic callback invoked with deduplicated invalidated topics (zero react-query coupling). */
  onInvalidate: (topics: readonly string[], invalidation: RealtimeInvalidation) => void | Promise<unknown>
  /** Optional callback invoked when the stream recovers from degraded/disconnected state to `'connected'`. */
  onReconnect?: () => void | Promise<unknown>
  /** When `true`, incoming invalidations are buffered and flushed when resumed. Defaults to `false`. */
  paused?: boolean
  /** Maximum number of raw `events` retained while paused (keeps newest). Defaults to `200`. */
  maxBufferedEvents?: number
  /** Optional explicit `EventStreamClient`. When omitted, binds to `<LiveRefreshProvider>`. */
  client?: EventStreamClient | null
}

export interface UseEventStreamInvalidationResult {
  status: RealtimeConnectionStatus
  isPaused: boolean
  bufferedTopics: readonly string[]
  bufferedCount: number
  /** Number of oldest buffered events dropped after exceeding `maxBufferedEvents`. */
  droppedBufferedEventCount: number
  /** `true` when buffered raw events overflowed `maxBufferedEvents` while paused. */
  bufferedEventsOverflowed: boolean
  flush: () => void
  clearBuffer: () => void
}

export const DEFAULT_MAX_BUFFERED_EVENTS = 200
const ALL_TOPICS: readonly string[] = ['*']

function matchesTopicFilter(watched: readonly string[], incoming: readonly string[]): boolean {
  if (watched.length === 0 || incoming.length === 0) return false
  return watched.includes('*') || incoming.some((topic) => watched.includes(topic))
}

function matchesScopeFilter(watched: readonly string[] | undefined, incoming: readonly string[]): boolean {
  if (!watched || watched.length === 0 || incoming.length === 0) return true
  return incoming.some((scope) => watched.includes(scope))
}

/**
 * Product- and query-library-agnostic SSE invalidation bridge with pause/buffer support
 * and automatic reconnect recovery callback (`onReconnect`).
 */
export function useEventStreamInvalidation(
  options: UseEventStreamInvalidationOptions,
): UseEventStreamInvalidationResult {
  const {
    topics = ALL_TOPICS,
    scopes,
    onInvalidate,
    onReconnect,
    paused = false,
    maxBufferedEvents = DEFAULT_MAX_BUFFERED_EVENTS,
    client,
  } = options

  const ctx = useLiveRefresh()
  const [clientStatus, setClientStatus] = useState<RealtimeConnectionStatus>(() => client?.getStatus() ?? 'idle')
  const status = client ? clientStatus : ctx.status

  const [bufferedTopics, setBufferedTopics] = useState<readonly string[]>([])
  const [droppedBufferedEventCount, setDroppedBufferedEventCount] = useState(0)

  const bufferRef = useRef<{
    topics: Set<string>
    scopes: Set<string>
    events: RealtimeEvent[]
    droppedEvents: number
    pendingReconnect: boolean
  }>({
    topics: new Set(),
    scopes: new Set(),
    events: [],
    droppedEvents: 0,
    pendingReconnect: false,
  })

  const latestRef = useRef({ topics, scopes, onInvalidate, onReconnect, paused, maxBufferedEvents })
  latestRef.current = { topics, scopes, onInvalidate, onReconnect, paused, maxBufferedEvents }
  const prevStatusRef = useRef<RealtimeConnectionStatus>(status)
  const hadConnectedOnceRef = useRef(status === 'connected')

  const syncBufferState = useCallback(() => {
    setBufferedTopics(Array.from(bufferRef.current.topics))
    setDroppedBufferedEventCount(bufferRef.current.droppedEvents)
  }, [])

  const clearBuffer = useCallback(() => {
    bufferRef.current.topics.clear()
    bufferRef.current.scopes.clear()
    bufferRef.current.events = []
    bufferRef.current.droppedEvents = 0
    bufferRef.current.pendingReconnect = false
    setBufferedTopics([])
    setDroppedBufferedEventCount(0)
  }, [])

  const flush = useCallback(() => {
    const buf = bufferRef.current
    const shouldReconnect = buf.pendingReconnect
    const hasTopics = buf.topics.size > 0

    if (hasTopics) {
      const mergedTopics = Array.from(buf.topics)
      const mergedPayload: RealtimeInvalidation = {
        topics: mergedTopics,
        scopes: Array.from(buf.scopes),
        events: [...buf.events],
      }
      buf.topics.clear()
      buf.scopes.clear()
      buf.events = []
      buf.droppedEvents = 0
      setBufferedTopics([])
      setDroppedBufferedEventCount(0)
      void latestRef.current.onInvalidate(mergedTopics, mergedPayload)
    }

    if (shouldReconnect) {
      buf.pendingReconnect = false
      void latestRef.current.onReconnect?.()
    }
  }, [])

  useEffect(() => {
    if (!client) return
    setClientStatus(client.getStatus())
    return client.subscribeStatus(setClientStatus)
  }, [client])

  useEffect(() => {
    const handleInvalidation = (invalidation: RealtimeInvalidation) => {
      const current = latestRef.current
      if (!matchesTopicFilter(current.topics, invalidation.topics)) return
      if (!matchesScopeFilter(current.scopes, invalidation.scopes)) return

      if (current.paused) {
        for (const t of invalidation.topics) bufferRef.current.topics.add(t)
        for (const s of invalidation.scopes) bufferRef.current.scopes.add(s)
        if (invalidation.events.length > 0) {
          const cap = Math.max(1, Math.floor(current.maxBufferedEvents))
          bufferRef.current.events.push(...invalidation.events)
          if (bufferRef.current.events.length > cap) {
            const overflow = bufferRef.current.events.length - cap
            bufferRef.current.events = bufferRef.current.events.slice(-cap)
            bufferRef.current.droppedEvents += overflow
          }
        }
        syncBufferState()
        return
      }

      void current.onInvalidate(invalidation.topics, invalidation)
    }

    return client ? client.subscribeInvalidation(handleInvalidation) : ctx.subscribe(handleInvalidation)
  }, [client, ctx, syncBufferState])

  useEffect(() => {
    const prev = prevStatusRef.current
    prevStatusRef.current = status

    if (status === 'connected') {
      const wasDegraded =
        prev === 'reconnecting' ||
        prev === 'unauthorized' ||
        prev === 'unavailable' ||
        (hadConnectedOnceRef.current && prev !== 'connected')
      hadConnectedOnceRef.current = true
      if (wasDegraded) {
        if (latestRef.current.paused) {
          bufferRef.current.pendingReconnect = true
        } else {
          void latestRef.current.onReconnect?.()
        }
      }
    }
  }, [status])

  useEffect(() => {
    if (!paused) {
      flush()
    }
  }, [paused, flush])

  return {
    status,
    isPaused: paused,
    bufferedTopics,
    bufferedCount: bufferedTopics.length,
    droppedBufferedEventCount,
    bufferedEventsOverflowed: droppedBufferedEventCount > 0,
    flush,
    clearBuffer,
  }
}

export type AdaptivePollStatus = RealtimeConnectionStatus | 'disconnected' | 'polling'

export interface UseAdaptivePollIntervalOptions {
  /** Realtime connection status; defaults to `useLiveRefresh().status`. */
  status?: AdaptivePollStatus
  /** Poll interval (ms) when stream is `'connected'`, or `false` to disable. Defaults to `60_000`. */
  connectedIntervalMs?: number | false
  /** Poll interval (ms) when stream is degraded/reconnecting/idle/disconnected, or `false`. Defaults to `5_000`. */
  degradedIntervalMs?: number | false
  /** Poll interval (ms) while tab is hidden, or `false` to pause. Defaults to `false`. */
  hiddenIntervalMs?: number | false
  /** Poll interval (ms) while browser is offline, or `false` to pause. Defaults to `false`. */
  offlineIntervalMs?: number | false
  /** Master enable flag. Defaults to `true`. */
  enabled?: boolean
}

function readHidden(): boolean {
  return typeof document !== 'undefined' && document.visibilityState === 'hidden'
}

function readOffline(): boolean {
  return typeof navigator !== 'undefined' && navigator.onLine === false
}

/**
 * Computes an adaptive polling interval (`number | false`) based on realtime SSE connection health,
 * document visibility, and browser online/offline state. Plugs directly into TanStack Query
 * `refetchInterval`, SWR `refreshInterval`, or custom timers with zero third-party coupling.
 */
export function useAdaptivePollInterval(options: UseAdaptivePollIntervalOptions = {}): number | false {
  const ctx = useLiveRefresh()
  const {
    status = ctx.status,
    connectedIntervalMs = 60_000,
    degradedIntervalMs = 5_000,
    hiddenIntervalMs = false,
    offlineIntervalMs = false,
    enabled = true,
  } = options

  const [hidden, setHidden] = useState<boolean>(readHidden)
  const [offline, setOffline] = useState<boolean>(readOffline)

  useEffect(() => {
    if (typeof document === 'undefined') return
    const onVisibility = () => setHidden(readHidden())
    document.addEventListener('visibilitychange', onVisibility)
    return () => document.removeEventListener('visibilitychange', onVisibility)
  }, [])

  useEffect(() => {
    if (typeof window === 'undefined') return
    const onOnline = () => setOffline(false)
    const onOffline = () => setOffline(true)
    window.addEventListener('online', onOnline)
    window.addEventListener('offline', onOffline)
    return () => {
      window.removeEventListener('online', onOnline)
      window.removeEventListener('offline', onOffline)
    }
  }, [])

  if (!enabled) return false
  if (offline) return offlineIntervalMs && offlineIntervalMs > 0 ? offlineIntervalMs : false
  if (hidden) return hiddenIntervalMs && hiddenIntervalMs > 0 ? hiddenIntervalMs : false
  const interval = status === 'connected' ? connectedIntervalMs : degradedIntervalMs
  return interval && interval > 0 ? interval : false
}
