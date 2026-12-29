import { formatDateOnly, toValidDate, type DateInput } from './dateTime.js'

export interface RelativeTimeOptions {
  /** Reference epoch timestamp in milliseconds. Defaults to `Date.now()`. */
  nowMs?: number
  /** Optional IANA timezone for the absolute-date fallback beyond `maxRelativeDays`. */
  timeZone?: string
  /** Threshold in days after which an absolute formatted date is returned. Defaults to `7`. */
  maxRelativeDays?: number
  /** RelativeTimeFormat style. Defaults to `'long'`. */
  style?: Intl.RelativeTimeFormatStyle
  /** Fallback string when input is nullish or invalid. Defaults to `'—'`. */
  fallback?: string
}

const rtfCache = new Map<string, Intl.RelativeTimeFormat>()

function getRelativeFormatter(locale: string, style: Intl.RelativeTimeFormatStyle): Intl.RelativeTimeFormat {
  const key = `${locale}:${style}`
  const existing = rtfCache.get(key)
  if (existing) return existing
  const formatter = new Intl.RelativeTimeFormat(locale, { numeric: 'auto', style })
  rtfCache.set(key, formatter)
  return formatter
}

/**
 * Formats a timestamp relative to `nowMs` using `Intl.RelativeTimeFormat`,
 * falling back to a timezone-aware absolute date beyond `maxRelativeDays`.
 */
export function formatRelativeTime(input: DateInput, locale = 'en', options: RelativeTimeOptions = {}): string {
  const date = toValidDate(input)
  if (!date) return options.fallback ?? '—'

  const normalizedLocale = locale.trim().replace(/_/g, '-') || 'en'
  const now = options.nowMs ?? Date.now()
  const diffSeconds = Math.round((date.getTime() - now) / 1000)
  const absSeconds = Math.abs(diffSeconds)
  const maxDays = options.maxRelativeDays ?? 7
  const style = options.style ?? 'long'

  if (absSeconds < 60) {
    return getRelativeFormatter(normalizedLocale, style).format(diffSeconds, 'second')
  }
  if (absSeconds < 3600) {
    return getRelativeFormatter(normalizedLocale, style).format(Math.round(diffSeconds / 60), 'minute')
  }
  if (absSeconds < 86400) {
    return getRelativeFormatter(normalizedLocale, style).format(Math.round(diffSeconds / 3600), 'hour')
  }
  if (absSeconds < maxDays * 86400) {
    return getRelativeFormatter(normalizedLocale, style).format(Math.round(diffSeconds / 86400), 'day')
  }

  return formatDateOnly(date, {
    locale: normalizedLocale,
    timeZone: options.timeZone,
    dateStyle: 'medium',
    fallback: options.fallback,
  })
}
