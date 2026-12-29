import {
  computeBackoffMs,
  createSseFrameParser,
  defaultParseFrame,
  parseRetryAfterMs,
  type RawSseFrame,
  type RealtimeEvent,
} from './sseParser.js'

export { parseRetryAfterMs, type RawSseFrame, type RealtimeEvent }

export type RealtimeConnectionStatus =
  'idle' | 'connecting' | 'connected' | 'reconnecting' | 'unauthorized' | 'unavailable'

export type EventStreamErrorKind =
  'transient_error' | 'unauthorized' | 'unavailable' | 'frame_overflow' | 'watchdog_timeout'

export interface EventStreamError {
  kind: EventStreamErrorKind
  message: string
  status?: number
  retryAfterMs?: number | null
  cause?: unknown
}

export interface RealtimeInvalidation {
  topics: readonly string[]
  scopes: readonly string[]
  events: readonly RealtimeEvent[]
}

export interface EventStreamOptions {
  url: string | (() => string | Promise<string>)
  headers?: Record<string, string> | (() => Record<string, string> | Promise<Record<string, string>>)
  credentials?: RequestCredentials
  fetch?: typeof globalThis.fetch
  maxFrameBytes?: number
  watchdogMs?: number
  baseReconnectDelayMs?: number
  maxReconnectDelayMs?: number
  jitterRatio?: number
  debounceMs?: number
  maxDebounceWaitMs?: number
  pauseWhenHidden?: boolean
  /** Pause active connection on browser `offline` events and reconnect immediately on `online`. Defaults to `true`. */
  reconnectOnOnline?: boolean
  lastEventId?: string
  random?: () => number
  document?: Document
  window?: Window
  refreshToken?: () => boolean | Promise<boolean>
  onStatusChange?: (status: RealtimeConnectionStatus) => void
  onEvent?: (event: RealtimeEvent) => void
  onInvalidate?: (invalidation: RealtimeInvalidation) => void
  onUnauthorized?: (response: Response) => void | boolean | Promise<void | boolean>
  onError?: (error: EventStreamError) => void
  parseEvent?: (raw: RawSseFrame) => RealtimeEvent | null
}

export interface EventStreamClient {
  start: () => void
  stop: () => void
  reconnect: () => void
  destroy: () => void
  getStatus: () => RealtimeConnectionStatus
  getLastEventId: () => string | undefined
  subscribeStatus: (listener: (status: RealtimeConnectionStatus) => void) => () => void
  subscribeEvent: (listener: (event: RealtimeEvent) => void) => () => void
  subscribeInvalidation: (listener: (invalidation: RealtimeInvalidation) => void) => () => void
}

export const DEFAULT_MAX_FRAME_BYTES = 64 * 1024
export const DEFAULT_WATCHDOG_MS = 45_000

export function createEventStream(options: EventStreamOptions): EventStreamClient {
  const {
    maxFrameBytes = DEFAULT_MAX_FRAME_BYTES,
    watchdogMs = DEFAULT_WATCHDOG_MS,
    baseReconnectDelayMs = 1_000,
    maxReconnectDelayMs = 30_000,
    jitterRatio = 0.2,
    debounceMs = 150,
    maxDebounceWaitMs = debounceMs * 4,
    pauseWhenHidden = true,
    reconnectOnOnline = true,
    random = Math.random,
    fetch: fetchImpl = globalThis.fetch,
    document: doc = typeof document !== 'undefined' ? document : undefined,
    window: win = typeof window !== 'undefined' ? window : undefined,
  } = options

  let status: RealtimeConnectionStatus = 'idle'
  let lastEventId = options.lastEventId
  let serverRetryMs: number | null = null
  let generation = 0
  let started = false
  let hiddenPaused = false
  let offlinePaused = false
  let reconnectAttempt = 0
  let authRetryUsed = false
  let visibilityAttached = false
  let networkAttached = false
  let activeAbort: AbortController | null = null
  const timers: Record<'reconnect' | 'watchdog' | 'debounce', ReturnType<typeof setTimeout> | null> = {
    reconnect: null,
    watchdog: null,
    debounce: null,
  }
  let debounceStartedAt: number | null = null
  const pending = { topics: new Set<string>(), scopes: new Set<string>(), events: [] as RealtimeEvent[] }
  const listeners = {
    status: new Set<(next: RealtimeConnectionStatus) => void>(),
    event: new Set<(event: RealtimeEvent) => void>(),
    invalidation: new Set<(invalidation: RealtimeInvalidation) => void>(),
  }

  const isPaused = (): boolean => hiddenPaused || offlinePaused

  const clearTimer = (key: keyof typeof timers): void => {
    if (timers[key] !== null) clearTimeout(timers[key])
    timers[key] = null
  }
  const setStatus = (next: RealtimeConnectionStatus): void => {
    if (status === next) return
    status = next
    options.onStatusChange?.(next)
    for (const l of listeners.status) l(next)
  }
  const resetPending = (): void => {
    clearTimer('debounce')
    debounceStartedAt = null
    pending.topics.clear()
    pending.scopes.clear()
    pending.events = []
  }
  const clearConnection = (withDebounce = false): void => {
    clearTimer('reconnect')
    clearTimer('watchdog')
    activeAbort?.abort()
    activeAbort = null
    if (withDebounce) resetPending()
  }
  const flushInvalidations = (): void => {
    if (pending.topics.size === 0 && pending.events.length === 0) return resetPending()
    const payload: RealtimeInvalidation = {
      topics: Array.from(pending.topics),
      scopes: Array.from(pending.scopes),
      events: pending.events,
    }
    resetPending()
    options.onInvalidate?.(payload)
    for (const l of listeners.invalidation) l(payload)
  }
  const queueInvalidation = (event: RealtimeEvent): void => {
    if (event.topics.length === 0) return
    for (const t of event.topics) pending.topics.add(t)
    for (const s of event.scopes) pending.scopes.add(s)
    pending.events.push(event)
    if (debounceMs <= 0) return flushInvalidations()
    const now = Date.now()
    if (debounceStartedAt === null) debounceStartedAt = now
    const elapsed = now - debounceStartedAt
    if (maxDebounceWaitMs > 0 && elapsed >= maxDebounceWaitMs) return flushInvalidations()
    clearTimer('debounce')
    const wait = maxDebounceWaitMs > 0 ? Math.min(debounceMs, Math.max(0, maxDebounceWaitMs - elapsed)) : debounceMs
    timers.debounce = setTimeout(flushInvalidations, wait)
  }
  const emitEvent = (raw: RawSseFrame): void => {
    if (raw.id !== undefined) lastEventId = raw.id
    if (raw.retry !== undefined && raw.retry > 0) serverRetryMs = raw.retry
    const parsed = options.parseEvent ? options.parseEvent(raw) : defaultParseFrame(raw)
    if (!parsed) return
    options.onEvent?.(parsed)
    for (const l of listeners.event) l(parsed)
    queueInvalidation(parsed)
  }
  const scheduleReconnect = (gen: number, explicitDelayMs: number | null, error?: EventStreamError): void => {
    if (gen !== generation || !started || isPaused()) return
    clearConnection()
    const base = serverRetryMs ?? baseReconnectDelayMs
    const delayMs =
      explicitDelayMs ?? computeBackoffMs(reconnectAttempt, base, maxReconnectDelayMs, jitterRatio, random)
    reconnectAttempt += 1
    setStatus('reconnecting')
    if (error) options.onError?.(error)
    timers.reconnect = setTimeout(() => {
      if (gen === generation && started && !isPaused()) void connectAttempt(gen)
    }, delayMs)
  }
  const armWatchdog = (gen: number, controller: AbortController): void => {
    if (watchdogMs <= 0) return
    clearTimer('watchdog')
    timers.watchdog = setTimeout(() => {
      if (gen !== generation) return
      controller.abort()
      scheduleReconnect(gen, null, { kind: 'watchdog_timeout', message: `Watchdog timed out after ${watchdogMs}ms` })
    }, watchdogMs)
  }
  const stopTerminal = (kind: 'unauthorized' | 'unavailable', statusCode: number): void => {
    clearConnection()
    setStatus(kind)
    options.onError?.({ kind, status: statusCode, message: `Event stream ${kind} (${statusCode})` })
  }

  const connectAttempt = async (gen: number): Promise<void> => {
    if (gen !== generation || !started || isPaused()) return
    clearConnection()
    const controller = new AbortController()
    activeAbort = controller
    setStatus(reconnectAttempt === 0 ? 'connecting' : 'reconnecting')

    try {
      const url = typeof options.url === 'function' ? await options.url() : options.url
      if (gen !== generation) return
      const extraHeaders = typeof options.headers === 'function' ? await options.headers() : options.headers
      if (gen !== generation) return
      const headers: Record<string, string> = { Accept: 'text/event-stream', ...extraHeaders }
      if (lastEventId) headers['Last-Event-ID'] = lastEventId
      const res = await fetchImpl(url, {
        method: 'GET',
        headers,
        credentials: options.credentials,
        signal: controller.signal,
      })
      if (gen !== generation) return

      if (res.status === 401 || res.status === 403) {
        if (!authRetryUsed) {
          authRetryUsed = true
          const ok = options.refreshToken ? await options.refreshToken() : Boolean(await options.onUnauthorized?.(res))
          if (gen !== generation) return
          if (ok) return void connectAttempt(gen)
        } else {
          await options.onUnauthorized?.(res)
          if (gen !== generation) return
        }
        return stopTerminal('unauthorized', res.status)
      }
      if (res.status === 404 || res.status === 405 || res.status === 501) return stopTerminal('unavailable', res.status)
      if (!res.ok || !res.body) {
        const retryAfterMs = parseRetryAfterMs(res.headers.get('retry-after'))
        return scheduleReconnect(gen, retryAfterMs, {
          kind: 'transient_error',
          status: res.status,
          retryAfterMs,
          message: `Event stream HTTP error (${res.status})`,
        })
      }

      reconnectAttempt = 0
      authRetryUsed = false
      setStatus('connected')
      armWatchdog(gen, controller)

      const reader = res.body.getReader()
      const decoder = new TextDecoder('utf-8')
      const parser = createSseFrameParser(
        maxFrameBytes,
        (frame) => {
          if (gen === generation) emitEvent(frame)
        },
        (bytes) => {
          if (gen === generation) {
            options.onError?.({ kind: 'frame_overflow', message: `Frame exceeded cap (${bytes} > ${maxFrameBytes})` })
          }
        },
      )

      try {
        while (gen === generation) {
          const { done, value } = await reader.read()
          if (gen !== generation) return void reader.cancel().catch(() => {})
          if (done) {
            parser.flush()
            break
          }
          if (value?.byteLength) {
            armWatchdog(gen, controller)
            parser.feed(decoder.decode(value, { stream: true }))
          }
        }
      } finally {
        reader.releaseLock()
      }
      if (gen === generation && started && !isPaused()) {
        scheduleReconnect(gen, null, { kind: 'transient_error', message: 'Event stream closed unexpectedly' })
      }
    } catch (err) {
      if (gen !== generation || !started || isPaused()) return
      const message = err instanceof Error ? err.message : 'Event stream connection failed'
      scheduleReconnect(gen, null, { kind: 'transient_error', message, cause: err })
    }
  }

  const pauseForVisibility = (): void => {
    hiddenPaused = true
    generation += 1
    clearConnection()
    if (status !== 'unauthorized' && status !== 'unavailable') setStatus('idle')
  }

  const onVisibilityChange = (): void => {
    if (!pauseWhenHidden || !started || !doc) return
    if (doc.visibilityState === 'hidden' && !hiddenPaused) pauseForVisibility()
    else if (doc.visibilityState === 'visible' && hiddenPaused) {
      hiddenPaused = false
      if (offlinePaused || status === 'unauthorized' || status === 'unavailable') return
      reconnectAttempt = 0
      generation += 1
      void connectAttempt(generation)
    }
  }

  const onOffline = (): void => {
    if (!reconnectOnOnline || !started) return
    offlinePaused = true
    generation += 1
    clearConnection()
    if (status !== 'unauthorized' && status !== 'unavailable') setStatus('reconnecting')
  }

  const onOnline = (): void => {
    if (!reconnectOnOnline || !started) return
    const wasOffline = offlinePaused
    offlinePaused = false
    if (hiddenPaused || status === 'unauthorized' || status === 'unavailable') return
    if (wasOffline || status !== 'connected') {
      reconnectAttempt = 0
      generation += 1
      void connectAttempt(generation)
    }
  }

  const setVisibility = (attach: boolean): void => {
    if (!doc || !pauseWhenHidden || visibilityAttached === attach) return
    if (attach) doc.addEventListener('visibilitychange', onVisibilityChange)
    else doc.removeEventListener('visibilitychange', onVisibilityChange)
    visibilityAttached = attach
  }

  const setNetworkListeners = (attach: boolean): void => {
    if (!win || !reconnectOnOnline || networkAttached === attach) return
    if (attach) {
      win.addEventListener('online', onOnline)
      win.addEventListener('offline', onOffline)
    } else {
      win.removeEventListener('online', onOnline)
      win.removeEventListener('offline', onOffline)
    }
    networkAttached = attach
  }

  const begin = (force: boolean): void => {
    if (!force && started && status !== 'unauthorized' && status !== 'unavailable') return
    started = true
    reconnectAttempt = 0
    authRetryUsed = false
    setVisibility(true)
    setNetworkListeners(true)
    if (pauseWhenHidden && doc?.visibilityState === 'hidden') return pauseForVisibility()
    if (reconnectOnOnline && typeof navigator !== 'undefined' && navigator.onLine === false) {
      offlinePaused = true
      setStatus('reconnecting')
      return
    }
    hiddenPaused = false
    offlinePaused = false
    generation += 1
    void connectAttempt(generation)
  }

  const stop = (): void => {
    started = false
    hiddenPaused = false
    offlinePaused = false
    generation += 1
    clearConnection(true)
    setVisibility(false)
    setNetworkListeners(false)
    setStatus('idle')
  }

  const sub = <T>(set: Set<T>, listener: T): (() => void) => {
    set.add(listener)
    return () => {
      set.delete(listener)
    }
  }

  return {
    start: () => begin(false),
    stop,
    reconnect: () => begin(true),
    destroy() {
      stop()
      listeners.status.clear()
      listeners.event.clear()
      listeners.invalidation.clear()
    },
    getStatus: () => status,
    getLastEventId: () => lastEventId,
    subscribeStatus: (l) => sub(listeners.status, l),
    subscribeEvent: (l) => sub(listeners.event, l),
    subscribeInvalidation: (l) => sub(listeners.invalidation, l),
  }
}

export function connectEventStream(options: EventStreamOptions): EventStreamClient {
  const client = createEventStream(options)
  client.start()
  return client
}
