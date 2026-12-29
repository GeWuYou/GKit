import { toValidDate, type DateInput } from './dateTime.js'

export interface FormatDurationOptions {
  /** Fallback string for invalid/negative values. Defaults to `'—'`. */
  fallback?: string
  /** Show sub-second milliseconds when `< 1s`. Defaults to `false`. */
  showMilliseconds?: boolean
}

export interface FormatBytesOptions {
  /** Use decimal SI units (1000) instead of binary IEC base (1024). Defaults to `false` (1024). */
  decimal?: boolean
  /** Fallback string for invalid/negative values. Defaults to `'—'`. */
  fallback?: string
}

export interface FormatPercentOptions {
  /** Treat input as a `0..1` ratio and multiply by 100 before formatting. Defaults to `false` (already `0..100`). */
  ratio?: boolean
  /** Maximum fraction digits. Defaults to `1`. */
  maximumFractionDigits?: number
  /** Fallback string for invalid values. Defaults to `'—'`. */
  fallback?: string
}

const numberFormatters = new Map<string, Intl.NumberFormat>()

function formatLocalizedNumber(value: number, locale: string, maxFractionDigits?: number): string {
  const normLocale = locale.trim().replace(/_/g, '-') || 'en'
  const key = `${normLocale}:${maxFractionDigits ?? 'default'}`
  let fmt = numberFormatters.get(key)
  if (!fmt) {
    fmt = new Intl.NumberFormat(
      normLocale,
      maxFractionDigits !== undefined ? { maximumFractionDigits: maxFractionDigits } : undefined,
    )
    numberFormatters.set(key, fmt)
  }
  return fmt.format(value)
}

/** Formats a duration in seconds (e.g. `95` -> `'1m 35s'`, `3660` -> `'1h 1m'`). */
export function formatDuration(seconds: number | null | undefined, options: FormatDurationOptions = {}): string {
  const fallback = options.fallback ?? '—'
  if (seconds === undefined || seconds === null || !Number.isFinite(seconds) || seconds < 0) return fallback
  if (options.showMilliseconds && seconds > 0 && seconds < 1) {
    return `${Math.round(seconds * 1000)}ms`
  }
  const total = Math.round(seconds)
  if (total < 60) return `${total}s`
  const min = Math.floor(total / 60)
  const remSec = total % 60
  if (min < 60) return remSec > 0 ? `${min}m ${remSec}s` : `${min}m`
  const hr = Math.floor(min / 60)
  const remMin = min % 60
  if (hr < 24) return remMin > 0 ? `${hr}h ${remMin}m` : `${hr}h`
  const days = Math.floor(hr / 24)
  const remHr = hr % 24
  return remHr > 0 ? `${days}d ${remHr}h` : `${days}d`
}

/** Formats elapsed time since a past timestamp using `formatDuration`. */
export function formatElapsedSince(
  input: DateInput,
  nowMs: number = Date.now(),
  options?: FormatDurationOptions,
): string {
  const date = toValidDate(input)
  if (!date) return options?.fallback ?? '—'
  return formatDuration(Math.max(0, Math.floor((nowMs - date.getTime()) / 1000)), options)
}

/** Formats a byte count into human-readable units (`B`, `KB`, `MB`, `GB`, `TB`). */
export function formatBytes(bytes: number | null | undefined, locale = 'en', options: FormatBytesOptions = {}): string {
  const fallback = options.fallback ?? '—'
  if (bytes === undefined || bytes === null || !Number.isFinite(bytes) || bytes < 0) return fallback
  const step = options.decimal ? 1000 : 1024
  if (bytes < step) return `${formatLocalizedNumber(Math.round(bytes), locale, 0)} B`
  const units = ['KB', 'MB', 'GB', 'TB', 'PB'] as const
  let value = bytes / step
  let index = 0
  while (value >= step && index < units.length - 1) {
    value /= step
    index += 1
  }
  const maxFrac = value >= 10 ? 0 : 1
  const rounded = maxFrac === 0 ? Math.round(value) : Math.round(value * 10) / 10
  return `${formatLocalizedNumber(rounded, locale, maxFrac)} ${units[index]}`
}

/** Formats a percentage value (either `0..100` by default or `0..1` when `options.ratio` is `true`). */
export function formatPercent(value: number | null | undefined, options: FormatPercentOptions = {}): string {
  const fallback = options.fallback ?? '—'
  if (value === undefined || value === null || !Number.isFinite(value)) return fallback
  const pct = options.ratio ? value * 100 : value
  const digits = options.maximumFractionDigits ?? 1
  const factor = 10 ** digits
  const rounded = Math.round(pct * factor) / factor
  return `${Number.isInteger(rounded) ? rounded.toFixed(0) : rounded.toFixed(digits)}%`
}
