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

const CANCELLATION_NAMES = new Set(['AbortError', 'CancelledError', 'CanceledError', 'ERR_CANCELED'])
const CANCELLATION_CODES = new Set(['ERR_CANCELED', 'ABORT_ERR'])
const REGION_RESTRICTED_CODES = new Set(['COMMON_REGION_RESTRICTED', 'REGION_RESTRICTED'])
const NETWORK_ERROR_CODES = new Set([
  'ECONNABORTED',
  'ECONNREFUSED',
  'ECONNRESET',
  'ENOTFOUND',
  'ETIMEDOUT',
  'ERR_NETWORK',
  'NETWORK_ERROR',
  'TIMEOUT',
  'UND_ERR_CONNECT_TIMEOUT',
])
const NETWORK_ERROR_NAMES = new Set(['NetworkError', 'TimeoutError'])
const FETCH_TYPE_ERROR_RE = /failed to fetch|network\s?error|load failed|network request failed|fetch failed/i
const NETWORK_MESSAGE_RE = /network\s?error|timed?\s?out|econnrefused|err_network/i

export type PageFailureStatus = 401 | 403 | 404 | 429 | 500 | 503

export type PageFailure = Readonly<{
  status: PageFailureStatus
  reason?: string
}>

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : null
}

function readStringField(record: Record<string, unknown> | null, key: string): string | undefined {
  if (!record) return undefined
  const value = record[key]
  return typeof value === 'string' && value.trim().length > 0 ? value.trim() : undefined
}

function readNumberField(record: Record<string, unknown> | null, key: string): number | undefined {
  if (!record) return undefined
  const value = record[key]
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined
}

/**
 * Recognizes request cancellation errors across Fetch (`AbortError`), TanStack Query (`CancelledError`),
 * and Axios (`CanceledError` / `ERR_CANCELED`).
 */
export function isCancellation(err: unknown): boolean {
  const rec = asRecord(err)
  if (!rec) return false
  const name = readStringField(rec, 'name')
  if (name && CANCELLATION_NAMES.has(name)) return true
  const code = readStringField(rec, 'code')
  if (code && CANCELLATION_CODES.has(code)) return true
  return false
}

function extractHttpStatus(rec: Record<string, unknown>): number | undefined {
  const direct = readNumberField(rec, 'status') ?? readNumberField(rec, 'statusCode')
  if (direct !== undefined) return direct
  const response = asRecord(rec.response)
  return readNumberField(response, 'status') ?? readNumberField(response, 'statusCode')
}

function extractErrorCode(rec: Record<string, unknown>): string | undefined {
  const direct = readStringField(rec, 'code') ?? readStringField(rec, 'errorCode')
  if (direct) return direct.toUpperCase()
  const data = asRecord(rec.data)
  const body = asRecord(rec.body)
  const responseData = asRecord(asRecord(rec.response)?.data)
  const nested = readStringField(data, 'code') ?? readStringField(body, 'code') ?? readStringField(responseData, 'code')
  return nested ? nested.toUpperCase() : undefined
}

function isNetworkOrTimeoutError(err: unknown, rec: Record<string, unknown>, code: string | undefined): boolean {
  if (rec.isNetworkError === true || rec.isTimeout === true || rec.timeout === true) return true
  const name = readStringField(rec, 'name')
  if (name && NETWORK_ERROR_NAMES.has(name)) return true
  if (code && NETWORK_ERROR_CODES.has(code)) return true
  const message = readStringField(rec, 'message')
  if (message) {
    if (err instanceof TypeError && FETCH_TYPE_ERROR_RE.test(message)) return true
    if (err instanceof Error && NETWORK_MESSAGE_RE.test(message)) return true
  }
  return false
}

function normalizePageStatus(status: number): PageFailureStatus | null {
  if (status === 401 || status === 403 || status === 404 || status === 429 || status === 500 || status === 503) {
    return status
  }
  if (status === 502 || status === 504) return 503
  if (status >= 500 && status < 600) return 500
  return null
}

/**
 * Classifies an error into a page-blocking failure status (`401 | 403 | 404 | 429 | 500 | 503`)
 * with an optional semantic `reason` (such as `'region-restricted'`), or returns `null` for
 * cancellations and non-blocking inline errors (e.g. HTTP 400/409/422).
 */
export function resolvePageFailure(err: unknown): PageFailure | null {
  if (err === null || err === undefined || isCancellation(err)) return null
  const rec = asRecord(err)
  if (!rec) return null

  const status = extractHttpStatus(rec)
  const code = extractErrorCode(rec)
  const isRegionRestricted = Boolean(code && REGION_RESTRICTED_CODES.has(code))

  if (status !== undefined && status > 0) {
    if (isRegionRestricted && (status === 403 || status === 451)) {
      return { status: 403, reason: 'region-restricted' }
    }
    const pageStatus = normalizePageStatus(status)
    if (pageStatus !== null) {
      return isRegionRestricted ? { status: pageStatus, reason: 'region-restricted' } : { status: pageStatus }
    }
    return null
  }

  if (isRegionRestricted) {
    return { status: 403, reason: 'region-restricted' }
  }

  if (status === 0 || isNetworkOrTimeoutError(err, rec, code)) {
    return { status: 503 }
  }

  return null
}
