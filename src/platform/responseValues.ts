export interface ResponseValueReaders {
  readonly record: (value: unknown) => Record<string, unknown>
  readonly str: (value: unknown) => string
  readonly optStr: (value: unknown) => string | undefined
  readonly num: (value: unknown) => number
  readonly bool: (value: unknown) => boolean
  readonly arr: (value: unknown) => unknown[]
}

/**
 * Lightweight, zero-dependency runtime boundary narrowing helpers for handwritten API adapters.
 * Delegates contract failure handling to the caller-owned `onInvalid` callback.
 */
export function responseValues(onInvalid: () => never): ResponseValueReaders {
  return {
    record(value: unknown): Record<string, unknown> {
      if (!value || typeof value !== 'object' || Array.isArray(value)) return onInvalid()
      return value as Record<string, unknown>
    },
    str(value: unknown): string {
      return typeof value === 'string' ? value : onInvalid()
    },
    optStr(value: unknown): string | undefined {
      if (value === undefined || value === null) return undefined
      return typeof value === 'string' ? value : onInvalid()
    },
    num(value: unknown): number {
      return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : onInvalid()
    },
    bool(value: unknown): boolean {
      return typeof value === 'boolean' ? value : onInvalid()
    },
    arr(value: unknown): unknown[] {
      return Array.isArray(value) ? value : onInvalid()
    },
  }
}
