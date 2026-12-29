import { isResponseRequestId } from './diagnostics.js'

/**
 * Canonical lowercase RFC 9562 UUIDv7 resource identifier regex source
 * (aligned with OpenAPI `ResourceID` schemas).
 */
export const BUSINESS_ID_SOURCE = '[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}'

const BUSINESS_ID_RE = new RegExp(`^${BUSINESS_ID_SOURCE}$`)

const HEX_TABLE: readonly string[] = Array.from({ length: 256 }, (_, idx) => idx.toString(16).padStart(2, '0'))

/**
 * Type guard verifying that `value` is a canonical lowercase UUIDv7 business resource identifier.
 */
export function isBusinessId(value: unknown): value is string {
  return typeof value === 'string' && value.length === 36 && BUSINESS_ID_RE.test(value)
}

/**
 * Generates an RFC 4122 UUIDv4 retry/idempotency key independent of server-owned resource IDs.
 * Prefers `crypto.randomUUID()` and falls back to `crypto.getRandomValues()` when unavailable.
 */
export function newIdempotencyKey(): string {
  const cryptoApi = globalThis.crypto
  if (cryptoApi && typeof cryptoApi.randomUUID === 'function') {
    return cryptoApi.randomUUID()
  }
  if (cryptoApi && typeof cryptoApi.getRandomValues === 'function') {
    const bytes = new Uint8Array(16)
    cryptoApi.getRandomValues(bytes)
    // RFC 4122 version 4 & variant 10xx
    bytes[6] = (bytes[6]! & 0x0f) | 0x40
    bytes[8] = (bytes[8]! & 0x3f) | 0x80
    return (
      `${HEX_TABLE[bytes[0]!]}${HEX_TABLE[bytes[1]!]}${HEX_TABLE[bytes[2]!]}${HEX_TABLE[bytes[3]!]}-` +
      `${HEX_TABLE[bytes[4]!]}${HEX_TABLE[bytes[5]!]}-` +
      `${HEX_TABLE[bytes[6]!]}${HEX_TABLE[bytes[7]!]}-` +
      `${HEX_TABLE[bytes[8]!]}${HEX_TABLE[bytes[9]!]}-` +
      `${HEX_TABLE[bytes[10]!]}${HEX_TABLE[bytes[11]!]}${HEX_TABLE[bytes[12]!]}${HEX_TABLE[bytes[13]!]}${HEX_TABLE[bytes[14]!]}${HEX_TABLE[bytes[15]!]}`
    )
  }
  throw new Error('Secure random generator is unavailable to create an idempotency key')
}

/**
 * Extracts and validates a server request/diagnostic identifier, preferring `bodyId`
 * and falling back to `headerId` (typically `X-Request-ID`). Accepts canonical UUIDv7
 * and legacy 26-character ULIDs; returns `null` if neither value is valid.
 */
export function extractRequestId(bodyId: unknown, headerId?: string | null): string | null {
  if (typeof bodyId === 'string') {
    const trimmed = bodyId.trim()
    if (trimmed && isResponseRequestId(trimmed)) {
      return trimmed
    }
  }
  if (typeof headerId === 'string') {
    const trimmed = headerId.trim()
    if (trimmed && isResponseRequestId(trimmed)) {
      return trimmed
    }
  }
  return null
}
