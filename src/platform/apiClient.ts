import {
  ApiError,
  NetworkError,
  TimeoutError,
  createApiError,
  parseResponseContext,
  resolveApiErrorMessage,
  type ApiErrorDetail,
  type ApiErrorMessageCatalog,
  type ApiErrorOptions,
  type ApiFailureKind,
  type ApiLocalizedMessage,
  type ApiRequestContext,
  type ApiValidationIssue,
  type ResolveApiErrorMessageOptions,
} from './apiErrors.js'
import { isCancellation } from './diagnostics.js'

export {
  ApiError,
  NetworkError,
  TimeoutError,
  createApiError,
  parseResponseContext,
  resolveApiErrorMessage,
  type ApiErrorDetail,
  type ApiErrorMessageCatalog,
  type ApiErrorOptions,
  type ApiFailureKind,
  type ApiLocalizedMessage,
  type ApiRequestContext,
  type ApiValidationIssue,
  type ResolveApiErrorMessageOptions,
}

export type ApiQueryPrimitive = string | number | boolean
export type ApiQueryParams = Readonly<
  Record<string, ApiQueryPrimitive | readonly ApiQueryPrimitive[] | null | undefined>
>

/**
 * Encodes query parameters into a `?key=value` string, omitting `undefined`, `null`, and empty strings.
 */
export function buildQuery(params: ApiQueryParams): string {
  const search = new URLSearchParams()
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === '') continue
    if (Array.isArray(value)) {
      for (const item of value) {
        if (item !== undefined && item !== null && item !== '') {
          search.append(key, String(item))
        }
      }
      continue
    }
    search.set(key, String(value))
  }
  const encoded = search.toString()
  return encoded ? `?${encoded}` : ''
}

export interface RequestJsonOptions<T = unknown> extends Omit<RequestInit, 'body' | 'headers'> {
  headers?: HeadersInit
  /** Query parameters appended via `buildQuery`. */
  query?: ApiQueryParams
  /** Request body. Plain objects/arrays are JSON-serialized automatically unless a native `BodyInit` is passed. */
  body?: BodyInit | unknown
  /** Explicit JSON payload shorthand (serialized with `Content-Type: application/json`). */
  json?: unknown
  /** Optimistic concurrency `If-Match` header value. */
  ifMatch?: string
  /** Idempotency key sent via `Idempotency-Key` header. */
  idempotencyKey?: string
  /** Optional client timeout in milliseconds; raises `TimeoutError` when exceeded. */
  timeoutMs?: number
  /** Logical operation name attached to thrown errors for diagnostics. */
  operation?: string
  /** Optional runtime validator/transformer for the parsed JSON response body. */
  parse?: (body: unknown) => T | Promise<T>
  /** Custom fetch implementation (defaults to `globalThis.fetch`). */
  fetchImpl?: typeof fetch
}

function isNativeBodyInit(value: unknown): value is BodyInit {
  if (typeof value === 'string') return true
  if (typeof Blob !== 'undefined' && value instanceof Blob) return true
  if (typeof FormData !== 'undefined' && value instanceof FormData) return true
  if (typeof URLSearchParams !== 'undefined' && value instanceof URLSearchParams) return true
  if (typeof ArrayBuffer !== 'undefined' && (value instanceof ArrayBuffer || ArrayBuffer.isView(value))) return true
  if (typeof ReadableStream !== 'undefined' && value instanceof ReadableStream) return true
  return false
}

/**
 * Typed JSON HTTP client with query encoding, `If-Match`/`Idempotency-Key` headers,
 * `timeoutMs` support, structured `ApiError`/`NetworkError`/`TimeoutError` classification,
 * and optional response body parsing.
 */
export async function requestJson<T = unknown>(path: string, options: RequestJsonOptions<T> = {}): Promise<T> {
  const {
    query,
    json,
    body: rawBody,
    ifMatch,
    idempotencyKey,
    timeoutMs,
    operation,
    parse,
    fetchImpl = globalThis.fetch,
    headers: initHeaders,
    signal: callerSignal,
    ...restInit
  } = options

  const method = (restInit.method ?? 'GET').toUpperCase()
  const context: Pick<ApiRequestContext, 'method' | 'operation'> = {
    method,
    ...(operation ? { operation } : {}),
  }

  const headers = new Headers(initHeaders)
  if (!headers.has('Accept')) {
    headers.set('Accept', 'application/json')
  }
  if (ifMatch) {
    headers.set('If-Match', ifMatch)
  }
  if (idempotencyKey) {
    headers.set('Idempotency-Key', idempotencyKey)
  }

  let body: BodyInit | undefined
  if (json !== undefined) {
    if (!headers.has('Content-Type')) headers.set('Content-Type', 'application/json')
    body = JSON.stringify(json)
  } else if (rawBody !== undefined && rawBody !== null) {
    if (isNativeBodyInit(rawBody)) {
      body = rawBody
    } else {
      if (!headers.has('Content-Type')) headers.set('Content-Type', 'application/json')
      body = JSON.stringify(rawBody)
    }
  }

  const url = query ? `${path}${path.includes('?') ? buildQuery(query).replace(/^\?/, '&') : buildQuery(query)}` : path

  let controller: AbortController | undefined
  let timeoutId: ReturnType<typeof setTimeout> | undefined
  let onCallerAbort: (() => void) | undefined
  let timedOut = false
  let effectiveSignal = callerSignal

  if (typeof timeoutMs === 'number' && timeoutMs > 0) {
    controller = new AbortController()
    onCallerAbort = () => controller?.abort(callerSignal?.reason)
    if (callerSignal) {
      if (callerSignal.aborted) {
        controller.abort(callerSignal.reason)
      } else {
        callerSignal.addEventListener('abort', onCallerAbort, { once: true })
      }
    }
    timeoutId = setTimeout(() => {
      timedOut = true
      controller?.abort(new TimeoutError(`Request timed out after ${timeoutMs}ms`, { ...context, timeoutMs }))
    }, timeoutMs)
    effectiveSignal = controller.signal
  }

  let response: Response
  try {
    response = await fetchImpl(url, {
      ...restInit,
      method,
      headers,
      body,
      signal: effectiveSignal,
    })
  } catch (error) {
    if (timedOut) {
      throw new TimeoutError(`Request timed out after ${timeoutMs}ms`, { ...context, timeoutMs, cause: error })
    }
    if (error instanceof TimeoutError) {
      throw error
    }
    if (error instanceof Error && error.name === 'TimeoutError') {
      throw new TimeoutError(error.message || 'Request timed out', { ...context, timeoutMs, cause: error })
    }
    if (callerSignal?.aborted || isCancellation(error)) {
      throw error
    }
    if (error instanceof TypeError) {
      throw new NetworkError(error, context)
    }
    throw error
  } finally {
    if (timeoutId !== undefined) {
      clearTimeout(timeoutId)
    }
    if (callerSignal && onCallerAbort) {
      callerSignal.removeEventListener('abort', onCallerAbort)
    }
  }

  if (!response.ok) {
    throw await createApiError(response, context)
  }

  if (response.status === 204 || response.status === 205) {
    return undefined as T
  }

  let parsedBody: unknown
  try {
    const text = await response.text()
    if (text.trim().length === 0) {
      return undefined as T
    }
    parsedBody = JSON.parse(text) as unknown
  } catch (error) {
    if (callerSignal?.aborted || isCancellation(error)) throw error
    if (error instanceof TypeError) throw new NetworkError(error, context)
    throw new ApiError(response.status, 'CLIENT_INVALID_JSON_RESPONSE', 'Invalid JSON response', {
      ...context,
      ...parseResponseContext(response),
      cause: error,
      kind: 'contract',
    })
  }

  if (!parse) {
    return parsedBody as T
  }

  try {
    return await parse(parsedBody)
  } catch (error) {
    if (isCancellation(error)) throw error
    if (error instanceof ApiError) throw error
    throw new ApiError(response.status, 'CLIENT_UNEXPECTED_ERROR', 'Unexpected client response error', {
      ...context,
      ...parseResponseContext(response),
      cause: error,
      kind: 'client',
    })
  }
}
