/**
 * Timezone-parameterized date/time formatters.
 * Never hardcodes a regional timezone; defaults to the runtime's local IANA timezone.
 */

export type DateInput = string | number | Date | null | undefined

export interface DateTimeFormatOptions {
  /** BCP-47 locale tag (e.g. `'en'`, `'en-US'`, `'zh-CN'`). Defaults to `'en'`. */
  locale?: string
  /** Optional explicit IANA timezone (e.g. `'UTC'`, `'America/New_York'`, `'Europe/London'`). Defaults to runtime timezone. */
  timeZone?: string
  /** Custom fallback string when input is nullish or invalid. Defaults to `'—'`. */
  fallback?: string
  /** Include seconds in formatted time outputs. Defaults to `true`. */
  includeSeconds?: boolean
  /** Override Intl dateStyle (`'full' | 'long' | 'medium' | 'short'`). */
  dateStyle?: 'full' | 'long' | 'medium' | 'short'
  /** Override Intl timeStyle (`'full' | 'long' | 'medium' | 'short'`). */
  timeStyle?: 'full' | 'long' | 'medium' | 'short'
}

const formatterCache = new Map<string, Intl.DateTimeFormat>()
const MAX_FORMATTER_CACHE = 128

function normalizeIntlLocale(locale?: string): string {
  const trimmed = (locale ?? 'en').trim().replace(/_/g, '-')
  return trimmed || 'en'
}

export function toValidDate(input: DateInput): Date | null {
  if (input === undefined || input === null || input === '') return null
  const date = input instanceof Date ? input : new Date(input)
  return Number.isNaN(date.getTime()) ? null : date
}

/** Returns the runtime's detected IANA timezone, or `'UTC'` if unavailable. */
export function browserTimezone(): string {
  try {
    const detected = Intl.DateTimeFormat().resolvedOptions().timeZone
    return detected || 'UTC'
  } catch {
    return 'UTC'
  }
}

/** Reports whether the candidate string is a valid IANA timezone recognized by the runtime. */
export function isValidTimezone(candidate: unknown): candidate is string {
  if (typeof candidate !== 'string' || candidate.trim().length === 0) return false
  try {
    new Intl.DateTimeFormat(undefined, { timeZone: candidate.trim() })
    return true
  } catch {
    return false
  }
}

function resolveTimezone(timeZone?: string): string | undefined {
  if (!timeZone) return undefined
  const trimmed = timeZone.trim()
  return isValidTimezone(trimmed) ? trimmed : undefined
}

function getCachedFormatter(
  cacheKey: string,
  locale: string,
  options: Intl.DateTimeFormatOptions,
): Intl.DateTimeFormat {
  const existing = formatterCache.get(cacheKey)
  if (existing) return existing
  if (formatterCache.size >= MAX_FORMATTER_CACHE) {
    const firstKey = formatterCache.keys().next().value
    if (firstKey !== undefined) formatterCache.delete(firstKey)
  }
  const formatter = new Intl.DateTimeFormat(locale, options)
  formatterCache.set(cacheKey, formatter)
  return formatter
}

export function formatDateTime(input: DateInput, options: DateTimeFormatOptions = {}): string {
  const date = toValidDate(input)
  if (!date) return options.fallback ?? '—'
  const locale = normalizeIntlLocale(options.locale)
  const tz = resolveTimezone(options.timeZone)
  const includeSeconds = options.includeSeconds ?? true

  const intlOptions: Intl.DateTimeFormatOptions =
    options.dateStyle || options.timeStyle
      ? {
          ...(options.dateStyle ? { dateStyle: options.dateStyle } : {}),
          ...(options.timeStyle ? { timeStyle: options.timeStyle } : {}),
          ...(tz ? { timeZone: tz } : {}),
        }
      : {
          year: 'numeric',
          month: 'short',
          day: 'numeric',
          hour: '2-digit',
          minute: '2-digit',
          ...(includeSeconds ? { second: '2-digit' } : {}),
          ...(tz ? { timeZone: tz } : {}),
        }

  const key = `dt:${locale}:${tz ?? 'local'}:${options.dateStyle ?? ''}:${options.timeStyle ?? ''}:${includeSeconds ? '1' : '0'}`
  return getCachedFormatter(key, locale, intlOptions).format(date)
}

export function formatDateOnly(
  input: DateInput,
  options: Omit<DateTimeFormatOptions, 'includeSeconds' | 'timeStyle'> = {},
): string {
  const date = toValidDate(input)
  if (!date) return options.fallback ?? '—'
  const locale = normalizeIntlLocale(options.locale)
  const tz = resolveTimezone(options.timeZone)

  const intlOptions: Intl.DateTimeFormatOptions = options.dateStyle
    ? { dateStyle: options.dateStyle, ...(tz ? { timeZone: tz } : {}) }
    : {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
        ...(tz ? { timeZone: tz } : {}),
      }

  const key = `d:${locale}:${tz ?? 'local'}:${options.dateStyle ?? ''}`
  return getCachedFormatter(key, locale, intlOptions).format(date)
}

export function formatTimeOnly(input: DateInput, options: Omit<DateTimeFormatOptions, 'dateStyle'> = {}): string {
  const date = toValidDate(input)
  if (!date) return options.fallback ?? '—'
  const locale = normalizeIntlLocale(options.locale)
  const tz = resolveTimezone(options.timeZone)
  const includeSeconds = options.includeSeconds ?? true

  const intlOptions: Intl.DateTimeFormatOptions = options.timeStyle
    ? { timeStyle: options.timeStyle, ...(tz ? { timeZone: tz } : {}) }
    : {
        hour: '2-digit',
        minute: '2-digit',
        ...(includeSeconds ? { second: '2-digit' } : {}),
        ...(tz ? { timeZone: tz } : {}),
      }

  const key = `t:${locale}:${tz ?? 'local'}:${options.timeStyle ?? ''}:${includeSeconds ? '1' : '0'}`
  return getCachedFormatter(key, locale, intlOptions).format(date)
}

/**
 * Formats 7 localized weekday labels starting from Sunday (`[Sun..Sat]`) using cached `Intl.DateTimeFormat`.
 */
export function formatWeekdayLabels(
  locale?: string,
  style: 'narrow' | 'short' | 'long' = 'short',
): readonly [string, string, string, string, string, string, string] {
  const normalized = normalizeIntlLocale(locale)
  const key = `wd:${normalized}:${style}`
  const formatter = getCachedFormatter(key, normalized, { weekday: style, timeZone: 'UTC' })
  // 2024-01-07 is a Sunday in UTC
  return [
    formatter.format(new Date(Date.UTC(2024, 0, 7))),
    formatter.format(new Date(Date.UTC(2024, 0, 8))),
    formatter.format(new Date(Date.UTC(2024, 0, 9))),
    formatter.format(new Date(Date.UTC(2024, 0, 10))),
    formatter.format(new Date(Date.UTC(2024, 0, 11))),
    formatter.format(new Date(Date.UTC(2024, 0, 12))),
    formatter.format(new Date(Date.UTC(2024, 0, 13))),
  ] as const
}
