import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import {
  createEventStream,
  type EventStreamClient,
  type EventStreamOptions,
  type RealtimeConnectionStatus,
  type RealtimeInvalidation,
} from './eventStream.js'

export type LiveRefreshReason = 'event' | 'visibility' | 'online' | 'reconcile' | 'manual'

export interface LiveRefreshTriggerContext {
  reason: LiveRefreshReason
  topics: readonly string[]
  scopes: readonly string[]
}

export interface LiveRefreshContextValue {
  status: RealtimeConnectionStatus
  invalidate: (topics: readonly string[], scopes?: readonly string[]) => void
  subscribe: (listener: (invalidation: RealtimeInvalidation) => void) => () => void
  reconnect: () => void
  pause: () => void
  resume: () => void
  reconcileIntervalMs: number
  isBlocked: boolean
}

const DEFAULT_RECONCILE_INTERVAL_MS = 60_000
const DEFAULT_MIN_INTERVAL_MS = 1_000

const DEFAULT_CONTEXT: LiveRefreshContextValue = {
  status: 'idle',
  invalidate: () => {},
  subscribe: () => () => {},
  reconnect: () => {},
  pause: () => {},
  resume: () => {},
  reconcileIntervalMs: DEFAULT_RECONCILE_INTERVAL_MS,
  isBlocked: false,
}

const LiveRefreshContext = createContext<LiveRefreshContextValue>(DEFAULT_CONTEXT)

export interface LiveRefreshProviderProps {
  children: ReactNode
  client?: EventStreamClient
  streamOptions?: EventStreamOptions
  autoStart?: boolean
  blocked?: boolean
  reconcileIntervalMs?: number
}

export function LiveRefreshProvider({
  children,
  client: externalClient,
  streamOptions,
  autoStart = true,
  blocked = false,
  reconcileIntervalMs = DEFAULT_RECONCILE_INTERVAL_MS,
}: LiveRefreshProviderProps) {
  const listenersRef = useRef<Set<(invalidation: RealtimeInvalidation) => void>>(new Set())

  const internalClient = useMemo<EventStreamClient | null>(() => {
    if (externalClient || !streamOptions) return null
    return createEventStream(streamOptions)
  }, [externalClient, streamOptions])

  const activeClient = externalClient ?? internalClient
  const [status, setStatus] = useState<RealtimeConnectionStatus>(() => activeClient?.getStatus() ?? 'idle')

  const emitInvalidation = useCallback((invalidation: RealtimeInvalidation): void => {
    for (const listener of listenersRef.current) listener(invalidation)
  }, [])

  useEffect(() => {
    if (!activeClient) {
      setStatus('idle')
      return
    }

    setStatus(activeClient.getStatus())
    const unsubStatus = activeClient.subscribeStatus(setStatus)
    const unsubInvalidation = activeClient.subscribeInvalidation(emitInvalidation)
    if (internalClient && autoStart) internalClient.start()

    return () => {
      unsubStatus()
      unsubInvalidation()
      internalClient?.destroy()
    }
  }, [activeClient, internalClient, autoStart, emitInvalidation])

  const invalidate = useCallback(
    (topics: readonly string[], scopes: readonly string[] = []): void => {
      if (topics.length > 0) emitInvalidation({ topics, scopes, events: [] })
    },
    [emitInvalidation],
  )

  const subscribe = useCallback((listener: (invalidation: RealtimeInvalidation) => void): (() => void) => {
    listenersRef.current.add(listener)
    return () => listenersRef.current.delete(listener)
  }, [])

  const reconnect = useCallback(() => activeClient?.reconnect(), [activeClient])
  const pause = useCallback(() => activeClient?.stop(), [activeClient])
  const resume = useCallback(() => activeClient?.start(), [activeClient])

  const value = useMemo<LiveRefreshContextValue>(
    () => ({ status, invalidate, subscribe, reconnect, pause, resume, reconcileIntervalMs, isBlocked: blocked }),
    [status, invalidate, subscribe, reconnect, pause, resume, reconcileIntervalMs, blocked],
  )

  return <LiveRefreshContext.Provider value={value}>{children}</LiveRefreshContext.Provider>
}

export function useLiveRefresh(): LiveRefreshContextValue {
  return useContext(LiveRefreshContext)
}

export interface ScopedLiveRefreshOptions {
  topics: readonly string[]
  scopes?: readonly string[]
  onRefresh: (context: LiveRefreshTriggerContext) => void | Promise<unknown>
  blocked?: boolean
  busy?: boolean
  active?: boolean
  minIntervalMs?: number
  reconcileIntervalMs?: number
  refreshOnVisible?: boolean
  refreshOnOnline?: boolean
}

export interface ScopedLiveRefreshResult {
  trigger: (reason?: LiveRefreshReason) => void
  isRefreshing: boolean
  hasPending: boolean
  lastRefreshedAt: number | null
}

function matchesTopics(watched: readonly string[], incoming: readonly string[]): boolean {
  if (watched.length === 0 || incoming.length === 0) return false
  return watched.includes('*') || incoming.some((topic) => watched.includes(topic))
}

function matchesScopes(watched: readonly string[] | undefined, incoming: readonly string[]): boolean {
  if (!watched || watched.length === 0 || incoming.length === 0) return true
  return incoming.some((scope) => watched.includes(scope))
}

const isVisible = (): boolean => typeof document === 'undefined' || document.visibilityState !== 'hidden'
const isOnline = (): boolean => typeof navigator === 'undefined' || navigator.onLine !== false

interface PendingRefreshState {
  reason: LiveRefreshReason
  topics: Set<string>
  scopes: Set<string>
}

export function useScopedLiveRefresh(options: ScopedLiveRefreshOptions): ScopedLiveRefreshResult {
  const {
    topics,
    scopes,
    onRefresh,
    blocked = false,
    busy = false,
    active = true,
    minIntervalMs = DEFAULT_MIN_INTERVAL_MS,
    reconcileIntervalMs: optionReconcileMs,
    refreshOnVisible = true,
    refreshOnOnline = true,
  } = options

  const ctx = useLiveRefresh()
  const effectiveBlocked = blocked || ctx.isBlocked
  const reconcileIntervalMs = optionReconcileMs ?? ctx.reconcileIntervalMs

  const [isRefreshing, setIsRefreshing] = useState(false)
  const [hasPending, setHasPending] = useState(false)
  const [lastRefreshedAt, setLastRefreshedAt] = useState<number | null>(null)

  const onRefreshRef = useRef(onRefresh)
  onRefreshRef.current = onRefresh
  const topicsRef = useRef(topics)
  topicsRef.current = topics
  const scopesRef = useRef(scopes)
  scopesRef.current = scopes
  const stateRef = useRef({ blocked: effectiveBlocked, busy, active, minIntervalMs })
  stateRef.current = { blocked: effectiveBlocked, busy, active, minIntervalMs }

  const inFlightRef = useRef(false)
  const lastRunAtRef = useRef<number | null>(null)
  const pendingRef = useRef<PendingRefreshState | null>(null)
  const throttleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const mountedRef = useRef(true)

  const clearThrottleTimer = useCallback((): void => {
    if (throttleTimerRef.current !== null) {
      clearTimeout(throttleTimerRef.current)
      throttleTimerRef.current = null
    }
  }, [])

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
      clearThrottleTimer()
    }
  }, [clearThrottleTimer])

  const canRunNow = useCallback((): boolean => {
    const s = stateRef.current
    return s.active && !s.blocked && !s.busy && !inFlightRef.current && isVisible() && isOnline()
  }, [])

  const flushPendingRef = useRef<() => void>(() => {})

  const executePending = useCallback((): void => {
    const pending = pendingRef.current
    if (!pending) return

    clearThrottleTimer()
    pendingRef.current = null
    if (mountedRef.current) setHasPending(false)

    const context: LiveRefreshTriggerContext = {
      reason: pending.reason,
      topics: Array.from(pending.topics),
      scopes: Array.from(pending.scopes),
    }

    const now = Date.now()
    lastRunAtRef.current = now
    inFlightRef.current = true
    if (mountedRef.current) {
      setIsRefreshing(true)
      setLastRefreshedAt(now)
    }

    const finalize = (): void => {
      inFlightRef.current = false
      if (mountedRef.current) setIsRefreshing(false)
      if (pendingRef.current) flushPendingRef.current()
    }

    try {
      const result = onRefreshRef.current(context)
      if (result && typeof (result as PromiseLike<unknown>).then === 'function') {
        Promise.resolve(result).then(finalize, finalize)
      } else {
        finalize()
      }
    } catch {
      finalize()
    }
  }, [clearThrottleTimer])

  const flushPending = useCallback((): void => {
    if (!mountedRef.current || !pendingRef.current || !canRunNow()) return
    const minMs = stateRef.current.minIntervalMs
    const elapsed = lastRunAtRef.current !== null ? Date.now() - lastRunAtRef.current : Infinity
    if (minMs > 0 && elapsed < minMs) {
      if (throttleTimerRef.current === null) {
        throttleTimerRef.current = setTimeout(() => {
          throttleTimerRef.current = null
          if (mountedRef.current && pendingRef.current && canRunNow()) executePending()
        }, minMs - elapsed)
      }
      return
    }
    executePending()
  }, [canRunNow, executePending])

  flushPendingRef.current = flushPending

  const scheduleRefresh = useCallback(
    (
      reason: LiveRefreshReason,
      incomingTopics: readonly string[] = [],
      incomingScopes: readonly string[] = [],
    ): void => {
      if (!pendingRef.current) {
        pendingRef.current = { reason, topics: new Set(incomingTopics), scopes: new Set(incomingScopes) }
      } else {
        for (const t of incomingTopics) pendingRef.current.topics.add(t)
        for (const s of incomingScopes) pendingRef.current.scopes.add(s)
        if (reason === 'event' || reason === 'manual') pendingRef.current.reason = reason
      }
      if (mountedRef.current) setHasPending(true)
      flushPending()
    },
    [flushPending],
  )

  useEffect(() => {
    return ctx.subscribe((invalidation) => {
      if (!matchesTopics(topicsRef.current, invalidation.topics)) return
      if (!matchesScopes(scopesRef.current, invalidation.scopes)) return
      scheduleRefresh('event', invalidation.topics, invalidation.scopes)
    })
  }, [ctx, scheduleRefresh])

  useEffect(() => {
    if (!effectiveBlocked && !busy && active) flushPending()
  }, [effectiveBlocked, busy, active, flushPending])

  useEffect(() => {
    if (typeof document === 'undefined' || !refreshOnVisible) return
    const onVisibilityChange = (): void => {
      if (document.visibilityState !== 'visible') return
      if (pendingRef.current) flushPending()
      else if (stateRef.current.active && !stateRef.current.blocked) {
        scheduleRefresh('visibility', topicsRef.current, scopesRef.current ?? [])
      }
    }
    document.addEventListener('visibilitychange', onVisibilityChange)
    return () => document.removeEventListener('visibilitychange', onVisibilityChange)
  }, [refreshOnVisible, flushPending, scheduleRefresh])

  useEffect(() => {
    if (typeof window === 'undefined' || !refreshOnOnline) return
    const onOnline = (): void => {
      if (pendingRef.current) flushPending()
      else if (stateRef.current.active && !stateRef.current.blocked) {
        scheduleRefresh('online', topicsRef.current, scopesRef.current ?? [])
      }
    }
    window.addEventListener('online', onOnline)
    return () => window.removeEventListener('online', onOnline)
  }, [refreshOnOnline, flushPending, scheduleRefresh])

  useEffect(() => {
    if (!active || reconcileIntervalMs <= 0) return
    const timer = setInterval(() => {
      if (canRunNow()) scheduleRefresh('reconcile', topicsRef.current, scopesRef.current ?? [])
    }, reconcileIntervalMs)
    return () => clearInterval(timer)
  }, [active, reconcileIntervalMs, canRunNow, scheduleRefresh])

  const trigger = useCallback(
    (reason: LiveRefreshReason = 'manual'): void => {
      scheduleRefresh(reason, topicsRef.current, scopesRef.current ?? [])
    },
    [scheduleRefresh],
  )

  return { trigger, isRefreshing, hasPending, lastRefreshedAt }
}
