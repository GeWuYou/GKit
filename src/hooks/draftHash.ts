/**
 * Produces a deterministic canonical JSON string with sorted object keys so
 * referentially distinct clones with identical content always hash identically.
 */
export function stableSerialize(value: unknown): string {
  if (value === null) return 'null'
  if (value === undefined) return 'undefined'
  if (typeof value === 'number') {
    return Number.isNaN(value) ? '"__NaN__"' : Object.is(value, -0) ? '0' : String(value)
  }
  if (typeof value === 'boolean' || typeof value === 'string') {
    return JSON.stringify(value)
  }
  if (typeof value === 'bigint') {
    return JSON.stringify(`${value.toString()}n`)
  }
  if (value instanceof Date) {
    return JSON.stringify(`__Date__:${Number.isNaN(value.getTime()) ? 'Invalid' : value.toISOString()}`)
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => stableSerialize(item)).join(',')}]`
  }
  if (value instanceof Set) {
    const entries = [...value].map((item) => stableSerialize(item)).sort()
    return `{"__Set__":[${entries.join(',')}]}`
  }
  if (value instanceof Map) {
    const entries = [...value.entries()].map(([k, v]) => `${stableSerialize(k)}:${stableSerialize(v)}`).sort()
    return `{"__Map__":{${entries.join(',')}}}`
  }
  if (typeof value === 'object') {
    const record = value as Record<string, unknown>
    const keys = Object.keys(record).sort()
    const parts: string[] = []
    for (const key of keys) {
      if (record[key] === undefined) continue
      parts.push(`${JSON.stringify(key)}:${stableSerialize(record[key])}`)
    }
    return `{${parts.join(',')}}`
  }
  return JSON.stringify(String(value))
}

/** Fast deterministic FNV-1a 64-bit-ish dual-lane hash over canonical serialization. */
export function hashDraftValue(value: unknown): string {
  const serialized = stableSerialize(value)
  let h1 = 0x811c9dc5
  let h2 = 0x01000193
  for (let i = 0; i < serialized.length; i += 1) {
    const code = serialized.charCodeAt(i)
    h1 ^= code
    h1 = Math.imul(h1, 0x01000193)
    h2 ^= code + ((i + 1) & 0xff)
    h2 = Math.imul(h2, 0x85ebca6b)
  }
  return `${(h1 >>> 0).toString(16).padStart(8, '0')}${(h2 >>> 0).toString(16).padStart(8, '0')}:${serialized.length}`
}
