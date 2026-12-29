import { isCancellation } from './diagnostics.js'
import { extractRequestId } from './identifiers.js'

export type ApiFailureKind = 'http' | 'contract' | 'network' | 'timeout' | 'client' | 'validation'

export interface ApiLocalizedMessage {
  readonly key: string
  readonly fallback: string
}

export interface ApiValidationIssue {
  readonly path: string
  readonly keyword: string
  readonly message?: string
  readonly messageKey?: string | null
}

export interface ApiErrorDetail {
  readonly location: 'path' | 'query' | 'header' | 'body'
  readonly path: string
  readonly code: string
  readonly message: string
  readonly messageKey: string | null
}

export interface ApiRequestContext {
  readonly status?: number | null
  readonly retryAfterSeconds?: number
  readonly requestId?: string
  readonly method?: string
  readonly operation?: string
}

export interface ApiErrorOptions extends ErrorOptions, ApiRequestContext {
  readonly kind?: ApiFailureKind
  readonly messageKey?: string
  readonly messageParams?: Readonly<Record<string, string | number>>
  readonly localizedMessage?: ApiLocalizedMessage
  readonly validationErrors?: readonly ApiValidationIssue[]
  readonly details?: readonly ApiErrorDetail[]
  readonly reasons?: readonly string[]
  readonly body?: unknown
}

/**
 * Structured HTTP/contract error preserving status code, machine-readable `code`,
 * `X-Request-ID`, `Retry-After`, validation issues/details, and localization keys/params.
 */
export class ApiError extends Error {
  readonly status: number | null
  readonly code: string
  readonly kind: ApiFailureKind
  readonly requestId: string | undefined
  readonly retryAfterSeconds: number | undefined
  readonly messageKey: string | undefined
  readonly messageParams: Readonly<Record<string, string | number>> | undefined
  readonly localizedMessage: ApiLocalizedMessage | undefined
  readonly validationErrors: readonly ApiValidationIssue[]
  readonly details: readonly ApiErrorDetail[]
  readonly reasons: readonly string[]
  readonly method: string | undefined
  readonly operation: string | undefined
  readonly body: unknown

  constructor(status: number | null, code: string, message: string, options: ApiErrorOptions = {}) {
    super(message || code, options.cause !== undefined ? { cause: options.cause } : undefined)
    this.name = 'ApiError'
    this.status = status
    this.code = code
    this.kind =
      options.kind ??
      (code.startsWith('CLIENT_INVALID_') && code !== 'CLIENT_INVALID_ERROR_RESPONSE' ? 'contract' : 'http')
    this.requestId = options.requestId
    this.retryAfterSeconds = options.retryAfterSeconds
    this.messageKey = options.messageKey ?? options.localizedMessage?.key
    this.messageParams = options.messageParams
    this.localizedMessage = options.localizedMessage
    this.validationErrors = options.validationErrors ?? []
    this.details = options.details ?? []
    this.reasons = options.reasons ?? []
    this.method = options.method
    this.operation = options.operation
    this.body = options.body
  }
}

/**
 * Transport-layer fetch failure (offline, DNS, connection reset, CORS).
 * Only raised at the Fetch boundary so adapter TypeErrors remain programming bugs.
 */
export class NetworkError extends TypeError {
  readonly kind = 'network' as const
  readonly method: string | undefined
  readonly operation: string | undefined

  constructor(cause?: unknown, context: Pick<ApiRequestContext, 'method' | 'operation'> = {}) {
    super('Network request failed', cause !== undefined ? { cause } : undefined)
    this.name = 'NetworkError'
    this.method = context.method
    this.operation = context.operation
  }
}

/**
 * Client-side request timeout error raised when `timeoutMs` or `AbortSignal.timeout()` elapses.
 */
export class TimeoutError extends Error {
  readonly kind = 'timeout' as const
  readonly timeoutMs: number | undefined
  readonly method: string | undefined
  readonly operation: string | undefined

  constructor(
    message = 'Request timed out',
    options: Pick<ApiRequestContext, 'method' | 'operation'> & { timeoutMs?: number; cause?: unknown } = {},
  ) {
    super(message, options.cause !== undefined ? { cause: options.cause } : undefined)
    this.name = 'TimeoutError'
    this.timeoutMs = options.timeoutMs
    this.method = options.method
    this.operation = options.operation
  }
}

function parseRetryAfterHeader(header: string | null): number | undefined {
  if (!header) return undefined
  const trimmed = header.trim()
  if (/^\d+$/.test(trimmed)) {
    const seconds = Number(trimmed)
    return Number.isSafeInteger(seconds) && seconds >= 0 ? seconds : undefined
  }
  const targetMs = Date.parse(trimmed)
  if (!Number.isNaN(targetMs)) {
    return Math.max(0, Math.ceil((targetMs - Date.now()) / 1000))
  }
  return undefined
}

/**
 * Extracts HTTP status, `Retry-After` (seconds), and validated `X-Request-ID` from a `Response`.
 */
export function parseResponseContext(response: Response): ApiRequestContext {
  const retryAfterSeconds = parseRetryAfterHeader(response.headers.get('Retry-After'))
  const requestId = extractRequestId(undefined, response.headers.get('X-Request-ID')) ?? undefined
  return {
    status: response.status,
    ...(retryAfterSeconds !== undefined ? { retryAfterSeconds } : {}),
    ...(requestId ? { requestId } : {}),
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isSafeJsonPointer(pathValue: string): boolean {
  if (pathValue.length > 512 || !pathValue.startsWith('/')) return false
  for (const char of pathValue) {
    const code = char.charCodeAt(0)
    if (code < 32 || (code >= 127 && code <= 159)) return false
  }
  return !/~(?![01])/.test(pathValue)
}

function parseValidationErrors(raw: unknown): ApiValidationIssue[] {
  if (!Array.isArray(raw)) return []
  const out: ApiValidationIssue[] = []
  for (const item of raw) {
    if (!isRecord(item)) continue
    if (typeof item.path !== 'string' || typeof item.keyword !== 'string') continue
    if (!isSafeJsonPointer(item.path) || !/^[A-Za-z][A-Za-z0-9_]*$/.test(item.keyword)) continue
    out.push({
      path: item.path,
      keyword: item.keyword,
      ...(typeof item.message === 'string' && item.message ? { message: item.message } : {}),
      ...(typeof item.message_key === 'string' && item.message_key
        ? { messageKey: item.message_key }
        : typeof item.messageKey === 'string' && item.messageKey
          ? { messageKey: item.messageKey }
          : {}),
    })
  }
  return out
}

function parseErrorDetails(raw: unknown): ApiErrorDetail[] {
  if (!Array.isArray(raw)) return []
  const out: ApiErrorDetail[] = []
  for (const item of raw) {
    if (!isRecord(item)) continue
    const loc = item.location
    if (loc !== 'path' && loc !== 'query' && loc !== 'header' && loc !== 'body') continue
    if (typeof item.code !== 'string' || typeof item.message !== 'string') continue
    const messageKey =
      typeof item.message_key === 'string' && item.message_key
        ? item.message_key
        : typeof item.messageKey === 'string' && item.messageKey
          ? item.messageKey
          : null
    out.push({
      location: loc,
      path: typeof item.path === 'string' ? item.path : '',
      code: item.code,
      message: item.message,
      messageKey,
    })
  }
  return out
}

function parseMessageParams(raw: unknown): Readonly<Record<string, string | number>> | undefined {
  if (!isRecord(raw)) return undefined
  const out: Record<string, string | number> = {}
  let hasAny = false
  for (const [key, val] of Object.entries(raw)) {
    if (typeof val === 'string' || (typeof val === 'number' && Number.isFinite(val))) {
      out[key] = val
      hasAny = true
    }
  }
  return hasAny ? out : undefined
}

function parseLocalizedMessage(raw: unknown): ApiLocalizedMessage | undefined {
  if (!isRecord(raw)) return undefined
  if (typeof raw.key === 'string' && raw.key.trim() && typeof raw.fallback === 'string' && raw.fallback.trim()) {
    return { key: raw.key.trim(), fallback: raw.fallback.trim() }
  }
  return undefined
}

function parseReasons(raw: unknown): string[] {
  if (!Array.isArray(raw)) return []
  return raw.filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
}

/**
 * Parses a non-OK HTTP `Response` into a structured `ApiError`, supporting nested
 * `{ error: { code, message: string | { key, fallback }, reasons } }` envelopes as well as
 * flat `{ code, message, msg, message_key/messageKey, message_params/messageParams, request_id/requestId, details, validation_errors }` payloads.
 */
export async function createApiError(response: Response, context: ApiRequestContext = {}): Promise<ApiError> {
  const responseMeta = parseResponseContext(response)
  const fallbackMessage = response.statusText || `HTTP ${response.status}`
  let rawText = ''

  try {
    rawText = await response.text()
  } catch (cause) {
    if (isCancellation(cause)) throw cause
    return new ApiError(response.status, 'CLIENT_INVALID_ERROR_RESPONSE', fallbackMessage, {
      ...context,
      ...responseMeta,
      cause,
      kind: 'http',
    })
  }

  let body: unknown
  if (rawText.trim().length > 0) {
    try {
      body = JSON.parse(rawText) as unknown
    } catch (cause) {
      return new ApiError(response.status, 'CLIENT_INVALID_ERROR_RESPONSE', fallbackMessage, {
        ...context,
        ...responseMeta,
        cause,
        kind: 'http',
        body: rawText,
      })
    }
  }

  if (isRecord(body)) {
    const nested = isRecord(body.error) ? body.error : undefined
    const source = nested ?? body

    const code =
      typeof source.code === 'string' && source.code.trim()
        ? source.code.trim()
        : typeof body.code === 'string' && body.code.trim()
          ? body.code.trim()
          : `HTTP_${response.status}`

    const localizedMessage = parseLocalizedMessage(source.message) ?? parseLocalizedMessage(body.message)
    const message =
      localizedMessage?.fallback ??
      (typeof source.message === 'string' && source.message.trim()
        ? source.message
        : typeof body.message === 'string' && body.message.trim()
          ? body.message
          : typeof source.msg === 'string' && source.msg.trim()
            ? source.msg
            : typeof body.msg === 'string' && body.msg.trim()
              ? body.msg
              : fallbackMessage)

    const messageKey =
      localizedMessage?.key ??
      (typeof source.message_key === 'string' && source.message_key.trim()
        ? source.message_key.trim()
        : typeof source.messageKey === 'string' && source.messageKey.trim()
          ? source.messageKey.trim()
          : typeof body.message_key === 'string' && body.message_key.trim()
            ? body.message_key.trim()
            : typeof body.messageKey === 'string' && body.messageKey.trim()
              ? body.messageKey.trim()
              : undefined)

    const messageParams =
      parseMessageParams(source.message_params) ??
      parseMessageParams(source.messageParams) ??
      parseMessageParams(body.message_params) ??
      parseMessageParams(body.messageParams)

    const bodyRequestId = source.request_id ?? source.requestId ?? body.request_id ?? body.requestId
    const requestId = extractRequestId(bodyRequestId, response.headers.get('X-Request-ID')) ?? undefined

    const validationErrors = parseValidationErrors(
      body.validation_errors ?? body.validationErrors ?? source.validation_errors ?? source.validationErrors,
    )
    const details = parseErrorDetails(body.details ?? source.details)
    const reasons = parseReasons(source.reasons ?? body.reasons)
    const kind: ApiFailureKind =
      response.status === 422 && (validationErrors.length > 0 || details.length > 0) ? 'validation' : 'http'

    return new ApiError(response.status, code, message, {
      ...context,
      ...responseMeta,
      ...(requestId ? { requestId } : {}),
      kind,
      messageKey,
      messageParams,
      localizedMessage,
      validationErrors,
      details,
      reasons,
      body,
    })
  }

  return new ApiError(response.status, `HTTP_${response.status}`, fallbackMessage, {
    ...context,
    ...responseMeta,
    kind: 'http',
    body,
  })
}

export type ApiErrorMessageCatalog = Readonly<Record<string, string>>

export interface ResolveApiErrorMessageOptions {
  readonly fallback?: string
  readonly codePrefix?: string
}

function interpolateParams(template: string, params?: Readonly<Record<string, string | number>>): string {
  if (!params) return template
  return template.replace(/\{([A-Za-z0-9_.-]+)\}/g, (full, key: string) =>
    Object.prototype.hasOwnProperty.call(params, key) ? String(params[key]) : full,
  )
}

/**
 * Resolves a human-readable localized error string from an `ApiError`, `TimeoutError`,
 * `NetworkError`, or arbitrary thrown value against a flat key-value message catalog.
 */
export function resolveApiErrorMessage(
  err: unknown,
  catalog: ApiErrorMessageCatalog = {},
  options: ResolveApiErrorMessageOptions = {},
): string {
  const codePrefix = options.codePrefix ?? 'error.'

  if (err instanceof ApiError) {
    if (err.messageKey && catalog[err.messageKey]) {
      return interpolateParams(catalog[err.messageKey]!, err.messageParams)
    }
    if (err.localizedMessage?.key && catalog[err.localizedMessage.key]) {
      return interpolateParams(catalog[err.localizedMessage.key]!, err.messageParams)
    }
    const prefixedCode = `${codePrefix}${err.code}`
    if (catalog[prefixedCode]) {
      return interpolateParams(catalog[prefixedCode]!, err.messageParams)
    }
    if (catalog[err.code]) {
      return interpolateParams(catalog[err.code]!, err.messageParams)
    }
    if (err.localizedMessage?.fallback) {
      return interpolateParams(err.localizedMessage.fallback, err.messageParams)
    }
    return interpolateParams(err.message, err.messageParams)
  }

  if (err instanceof TimeoutError) {
    return (
      catalog[`${codePrefix}TIMEOUT`] ??
      catalog['client.timeout'] ??
      catalog['client.network_error'] ??
      err.message ??
      options.fallback ??
      'Request timed out'
    )
  }

  if (err instanceof NetworkError) {
    return (
      catalog[`${codePrefix}NETWORK_ERROR`] ??
      catalog['client.network_error'] ??
      err.message ??
      options.fallback ??
      'Network request failed'
    )
  }

  if (err instanceof Error && err.message) {
    return err.message
  }

  return options.fallback ?? String(err)
}
