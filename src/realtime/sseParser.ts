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

export function computeBackoffMs(
  attempt: number,
  baseMs: number,
  maxMs: number,
  jitter: number,
  rng: () => number,
): number {
  const exp = Math.min(maxMs, baseMs * Math.pow(2, Math.max(0, attempt)))
  return jitter <= 0 ? Math.round(exp) : Math.max(0, Math.round(exp + (rng() * 2 - 1) * exp * jitter))
}

export function defaultParseFrame(raw: RawSseFrame): RealtimeEvent {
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

export function createSseFrameParser(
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
