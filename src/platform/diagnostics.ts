const UUID_V7_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/
const LEGACY_ULID_RE = /^[0-7][0-9A-HJKMNP-TV-Z]{25}$/
const STACK_FRAME_RE = /(?:^|[\s(/\\])([\w.-]+\.(?:js|ts|tsx|mjs|cjs)):(\d+):(\d+)/
const SAFE_CODE_RE = /^[A-Z][A-Z0-9_]{0,100}$/

const HEX_TABLE: readonly string[] = Array.from({ length: 256 }, (_, idx) => idx.toString(16).padStart(2, '0'))

const identifiers = /* @__PURE__ */ new WeakMap<object, string>()
const reportedObjects = /* @__PURE__ */ new WeakSet<object>()
const primitiveEvents = /* @__PURE__ */ new Map<unknown, { id: string; reported: boolean }>()

export type DiagnosticOrigin = 'frontend' | 'backend' | 'unknown'

export interface DiagnosticFailurePayload {
  readonly diagnostic_id: string | undefined
  readonly diagnostic_origin: DiagnosticOrigin
  readonly source: string
  readonly error_type: 'TypeError' | 'SyntaxError' | 'RangeError' | 'Error' | 'unknown'
  readonly status?: number
  readonly code?: string
  readonly request_id?: string
  readonly stack: readonly string[]
  readonly cause_stack: readonly string[]
}

export interface ReportFailureOptions {
  readonly source?: string
  readonly sink?: (payload: DiagnosticFailurePayload) => void
}

export function isDiagnosticId(value: string): boolean {
  return value.length === 36 && UUID_V7_RE.test(value)
}

/**
 * Validates server `X-Request-ID` headers, accepting RFC 9562 UUIDv7 and 26-char legacy ULIDs.
 */
export function isResponseRequestId(value: string): boolean {
  return isDiagnosticId(value) || (value.length === 26 && LEGACY_ULID_RE.test(value))
}

/**
 * Zero-dependency RFC 9562 UUIDv7 generator backed by `crypto.getRandomValues`.
 * Returns `undefined` safely if a cryptographically secure random source is unavailable.
 */
export function newDiagnosticId(): string | undefined {
  try {
    const cryptoApi = globalThis.crypto
    if (!cryptoApi || typeof cryptoApi.getRandomValues !== 'function') return undefined

    const bytes = new Uint8Array(16)
    cryptoApi.getRandomValues(bytes)

    const ms = Date.now()
    bytes[0] = Math.floor(ms / 0x10000000000) & 0xff
    bytes[1] = Math.floor(ms / 0x100000000) & 0xff
    bytes[2] = (ms >>> 24) & 0xff
    bytes[3] = (ms >>> 16) & 0xff
    bytes[4] = (ms >>> 8) & 0xff
    bytes[5] = ms & 0xff

    // Version 7 (0111) in the high nibble of byte 6
    bytes[6] = (bytes[6] & 0x0f) | 0x70
    // RFC 9562 variant (10xx) in the high 2 bits of byte 8
    bytes[8] = (bytes[8] & 0x3f) | 0x80

    const formatted =
      `${HEX_TABLE[bytes[0]]}${HEX_TABLE[bytes[1]]}${HEX_TABLE[bytes[2]]}${HEX_TABLE[bytes[3]]}-` +
      `${HEX_TABLE[bytes[4]]}${HEX_TABLE[bytes[5]]}-` +
      `${HEX_TABLE[bytes[6]]}${HEX_TABLE[bytes[7]]}-` +
      `${HEX_TABLE[bytes[8]]}${HEX_TABLE[bytes[9]]}-` +
      `${HEX_TABLE[bytes[10]]}${HEX_TABLE[bytes[11]]}${HEX_TABLE[bytes[12]]}${HEX_TABLE[bytes[13]]}${HEX_TABLE[bytes[14]]}${HEX_TABLE[bytes[15]]}`

    return isDiagnosticId(formatted) ? formatted : undefined
  } catch {
    return undefined
  }
}

function extractRequestId(error: unknown): string | undefined {
  if (typeof error !== 'object' || error === null) return undefined
  const candidate = (error as { requestId?: unknown }).requestId
  return typeof candidate === 'string' && isResponseRequestId(candidate) ? candidate : undefined
}

function getOrCreateEventId(error: unknown): string {
  if (typeof error === 'object' && error !== null) {
    const existing = identifiers.get(error)
    if (existing !== undefined) return existing
    const id = newDiagnosticId() ?? ''
    identifiers.set(error, id)
    return id
  }

  const existing = primitiveEvents.get(error)
  if (existing) return existing.id
  const id = newDiagnosticId() ?? ''
  if (primitiveEvents.size >= 64) {
    const oldestKey = primitiveEvents.keys().next().value
    primitiveEvents.delete(oldestKey)
  }
  primitiveEvents.set(error, { id, reported: false })
  return id
}

/**
 * Returns a stable diagnostic correlation identifier for any thrown value:
 * prefers a validated backend `requestId`, otherwise lazily attaches a frontend UUIDv7.
 */
export function diagnosticId(error: unknown): string {
  return extractRequestId(error) ?? getOrCreateEventId(error)
}

export function diagnosticOrigin(error: unknown): DiagnosticOrigin {
  if (extractRequestId(error)) return 'backend'
  return diagnosticId(error) ? 'frontend' : 'unknown'
}

/**
 * Scrubs an Error stack trace so only asset basenames and `line:col` locations remain
 * (`file.(js|ts|tsx|mjs|cjs):line:col`). Error messages, URLs, paths, query strings,
 * headers, and bodies are stripped.
 */
export function scrubStack(error: unknown): string[] {
  if (!(error instanceof Error)) return []
  return (error.stack ?? '')
    .split('\n')
    .slice(1, 12)
    .flatMap((line) => {
      const match = line.match(STACK_FRAME_RE)
      return match ? [`${match[1]}:${match[2]}:${match[3]}`] : []
    })
}

function markReported(error: unknown): boolean {
  if (typeof error === 'object' && error !== null) {
    if (reportedObjects.has(error)) return false
    reportedObjects.add(error)
    return true
  }
  getOrCreateEventId(error)
  const record = primitiveEvents.get(error)
  if (record?.reported) return false
  if (record) record.reported = true
  return true
}

function resolveErrorType(error: unknown): DiagnosticFailurePayload['error_type'] {
  if (error instanceof TypeError) return 'TypeError'
  if (error instanceof SyntaxError) return 'SyntaxError'
  if (error instanceof RangeError) return 'RangeError'
  return error instanceof Error ? 'Error' : 'unknown'
}

function buildPayload(error: unknown, source: string): DiagnosticFailurePayload {
  const reqId = extractRequestId(error)
  const rawStatus = typeof error === 'object' && error !== null ? (error as { status?: unknown }).status : undefined
  const rawCode = typeof error === 'object' && error !== null ? (error as { code?: unknown }).code : undefined

  return {
    diagnostic_id: diagnosticId(error) || undefined,
    diagnostic_origin: diagnosticOrigin(error),
    source,
    error_type: resolveErrorType(error),
    ...(typeof rawStatus === 'number' && Number.isFinite(rawStatus) ? { status: rawStatus } : {}),
    ...(typeof rawCode === 'string' && SAFE_CODE_RE.test(rawCode) ? { code: rawCode } : {}),
    ...(reqId ? { request_id: reqId } : {}),
    stack: scrubStack(error),
    cause_stack: error instanceof Error ? scrubStack(error.cause) : [],
  }
}

/**
 * Privacy-safe, deduplicated failure reporter. Logs only structural diagnostic fields and
 * scrubbed `file:line:col` stack locations — never raw error messages, bodies, headers, or URLs.
 */
export function reportFailure(
  error: unknown,
  options: string | ReportFailureOptions = 'interaction',
): DiagnosticFailurePayload | null {
  try {
    if (!markReported(error)) return null
    const source = typeof options === 'string' ? options : (options.source ?? 'interaction')
    const sink =
      typeof options === 'object' && options.sink
        ? options.sink
        : (payload: DiagnosticFailurePayload) => {
            console.error('Application operation failed', payload)
          }
    const payload = buildPayload(error, source)
    sink(payload)
    return payload
  } catch {
    return null
  }
}
