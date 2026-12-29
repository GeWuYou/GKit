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

export interface RawSseFrame {
  id?: string
  event: string
  data: string
  retry?: number
}

export interface RealtimeEvent<T = unknown> {
  id?: string
  event: string
  data: string
  parsed?: T
  topic?: string
  scope?: string
  topics: readonly string[]
  scopes: readonly string[]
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
  lastEventId?: string
  random?: () => number
  document?: Document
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
const IGNORED_TOPICS = new Set(['message', 'ping', 'heartbeat', 'keepalive'])
const encoder = new TextEncoder()

export function parseRetryAfterMs(headerValue: string | null | undefined, now: number = Date.now()): number | null {
  const trimmed = headerValue?.trim()
  if (!trimmed) return null
  if (/^\d+(\.\d+)?$/.test(trimmed)) {
    const seconds = Number(trimmed)
    return Number.isFinite(seconds) && seconds >= 0 ? Math.round(seconds * 1000) : null
  }
  const parsedDate = Date.parse(trimmed)
  return Number.isNaN(parsedDate) ? null : Math.max(0, parsedDate - now)
}

function computeBackoffMs(attempt: number, baseMs: number, maxMs: number, jitter: number, rng: () => number): number {
  const exp = Math.min(maxMs, baseMs * Math.pow(2, Math.max(0, attempt)))
  return jitter <= 0 ? Math.round(exp) : Math.max(0, Math.round(exp + (rng() * 2 - 1) * exp * jitter))
}

function defaultParseFrame(raw: RawSseFrame): RealtimeEvent {
  let parsed: unknown
  try {
    parsed = raw.data ? JSON.parse(raw.data) : undefined
  } catch {
    parsed = undefined
  }
  const add = (set: Set<string>, v: unknown): void => {
    for (const item of Array.isArray(v) ? v : [v]) if (typeof item === 'string' && item.trim()) set.add(item.trim())
  }
  const topicSet = new Set<string>()
  const scopeSet = new Set<string>()
  if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
    const rec = parsed as Record<string, unknown>
    add(topicSet, rec.topics)
    add(topicSet, rec.topic)
    add(scopeSet, rec.scopes)
    add(scopeSet, rec.scope)
  }
  if (topicSet.size === 0 && raw.event && !IGNORED_TOPICS.has(raw.event)) topicSet.add(raw.event)
  const topics = Array.from(topicSet)
  const scopes = Array.from(scopeSet)
  return { id: raw.id, event: raw.event, data: raw.data, parsed, topic: topics[0], scope: scopes[0], topics, scopes }
}

function createSseFrameParser(
  maxFrameBytes: number,
  onFrame: (frame: RawSseFrame) => void,
  onOverflow: (bytes: number) => void,
): { feed: (chunk: string) => void; flush: () => void } {
  let pending = ''
  let pendingBytes = 0
  let frameBytes = 0
  let dropping = false
  let frame: { id?: string; event: string; data: string[]; retry?: number; hasField: boolean } = {
    event: 'message',
    data: [],
    hasField: false,
  }

  const emit = (): void => {
    if (!dropping && frame.hasField) {
      onFrame({ id: frame.id, event: frame.event, data: frame.data.join('\n'), retry: frame.retry })
    }
    frameBytes = 0
    dropping = false
    frame = { event: 'message', data: [], hasField: false }
  }

  const overflow = (bytes: number): void => {
    dropping = true
    pending = ''
    pendingBytes = 0
    frame.data = []
    onOverflow(bytes)
  }

  const processLine = (line: string): void => {
    if (line === '') return emit()
    if (dropping) return
    frameBytes += encoder.encode(line).byteLength + 1
    if (frameBytes > maxFrameBytes) return overflow(frameBytes)
    if (line.startsWith(':')) return
    const colon = line.indexOf(':')
    const field = colon === -1 ? line : line.slice(0, colon)
    const rawVal = colon === -1 ? '' : line.slice(colon + 1)
    const value = rawVal.startsWith(' ') ? rawVal.slice(1) : rawVal
    if (field === 'data') frame.data.push(value)
    else if (field === 'event') frame.event = value || 'message'
    else if (field === 'id' && !value.includes('\0')) frame.id = value
    else if (field === 'retry' && /^\d+$/.test(value)) frame.retry = Number(value)
    else return
    frame.hasField = true
  }

  return {
    feed(chunk: string): void {
      if (!chunk) return
      const lines = chunk.replace(/\r\n?/g, '\n').split('\n')
      for (let i = 0; i < lines.length - 1; i += 1) {
        const line = pending + lines[i]
        pending = ''
        pendingBytes = 0
        if (dropping) {
          if (line === '') emit()
        } else processLine(line)
      }
      const tail = lines[lines.length - 1]
      if (!tail || dropping) return
      const tailBytes = encoder.encode(tail).byteLength
      if (frameBytes + pendingBytes + tailBytes > maxFrameBytes) return overflow(frameBytes + pendingBytes + tailBytes)
      pending += tail
      pendingBytes += tailBytes
    },
    flush(): void {
      if (pending && !dropping) processLine(pending)
      pending = ''
      pendingBytes = 0
      emit()
    },
  }
}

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
    random = Math.random,
    fetch: fetchImpl = globalThis.fetch,
    document: doc = typeof document !== 'undefined' ? document : undefined,
  } = options

  let status: RealtimeConnectionStatus = 'idle'
  let lastEventId = options.lastEventId
  let serverRetryMs: number | null = null
  let generation = 0
  let started = false
  let paused = false
  let reconnectAttempt = 0
  let authRetryUsed = false
  let visibilityAttached = false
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
    if (gen !== generation || !started || paused) return
    clearConnection()
    const base = serverRetryMs ?? baseReconnectDelayMs
    const delayMs =
      explicitDelayMs ?? computeBackoffMs(reconnectAttempt, base, maxReconnectDelayMs, jitterRatio, random)
    reconnectAttempt += 1
    setStatus('reconnecting')
    if (error) options.onError?.(error)
    timers.reconnect = setTimeout(() => {
      if (gen === generation && started && !paused) void connectAttempt(gen)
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
    if (gen !== generation || !started || paused) return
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
      if (gen === generation && started && !paused) {
        scheduleReconnect(gen, null, { kind: 'transient_error', message: 'Event stream closed unexpectedly' })
      }
    } catch (err) {
      if (gen !== generation || !started || paused) return
      const message = err instanceof Error ? err.message : 'Event stream connection failed'
      scheduleReconnect(gen, null, { kind: 'transient_error', message, cause: err })
    }
  }

  const pauseForVisibility = (): void => {
    paused = true
    generation += 1
    clearConnection()
    if (status !== 'unauthorized' && status !== 'unavailable') setStatus('idle')
  }

  const onVisibilityChange = (): void => {
    if (!pauseWhenHidden || !started || !doc) return
    if (doc.visibilityState === 'hidden' && !paused) pauseForVisibility()
    else if (doc.visibilityState === 'visible' && paused) {
      paused = false
      if (status === 'unauthorized' || status === 'unavailable') return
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

  const begin = (force: boolean): void => {
    if (!force && started && status !== 'unauthorized' && status !== 'unavailable') return
    started = true
    reconnectAttempt = 0
    authRetryUsed = false
    setVisibility(true)
    if (pauseWhenHidden && doc?.visibilityState === 'hidden') return pauseForVisibility()
    paused = false
    generation += 1
    void connectAttempt(generation)
  }

  const stop = (): void => {
    started = false
    paused = false
    generation += 1
    clearConnection(true)
    setVisibility(false)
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
