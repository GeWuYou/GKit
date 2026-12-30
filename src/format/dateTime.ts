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

/** Half-open `[start, end)` epoch millisecond bounds for a calendar day or date range. */
export interface CalendarBounds {
  readonly start: number
  readonly end: number
}

export interface WallClockInstantOptions {
  /**
   * Behavior when a wall-clock time falls inside a spring-forward DST gap:
   * - `'throw'` (default): throw a `RangeError`
   * - `'next'`: shift forward across the gap (useful for midnight-DST zones)
   */
  readonly nonExistent?: 'throw' | 'next'
}

const CALENDAR_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/
const WALL_CLOCK_RE = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,3}))?)?)?$/
const HOUR_MS = 3_600_000

interface CalendarDateParts {
  readonly year: number
  readonly month: number
  readonly day: number
}

interface WallClockParts extends CalendarDateParts {
  readonly hour: number
  readonly minute: number
  readonly second: number
  readonly ms: number
}

function makeUtcDateMs(year: number, month: number, day: number, hour = 0, minute = 0, second = 0, ms = 0): number {
  const d = new Date(0)
  d.setUTCFullYear(year, month - 1, day)
  d.setUTCHours(hour, minute, second, ms)
  return d.getTime()
}

function pad2(n: number): string {
  return String(n).padStart(2, '0')
}

function pad4(n: number): string {
  return String(n).padStart(4, '0')
}

function parseCalendarDateParts(day: string): CalendarDateParts {
  const match = CALENDAR_DATE_RE.exec(day)
  if (!match) {
    throw new RangeError(`Invalid calendar date "${day}": expected YYYY-MM-DD`)
  }
  const year = Number(match[1])
  const month = Number(match[2])
  const dayNum = Number(match[3])
  const check = new Date(makeUtcDateMs(year, month, dayNum))
  if (check.getUTCFullYear() !== year || check.getUTCMonth() + 1 !== month || check.getUTCDate() !== dayNum) {
    throw new RangeError(`Invalid calendar date "${day}": date does not exist`)
  }
  return { year, month, day: dayNum }
}

function parseWallClockParts(value: string): WallClockParts {
  const match = WALL_CLOCK_RE.exec(value.trim())
  if (!match) {
    throw new RangeError(
      `Invalid wall-clock value "${value}": expected YYYY-MM-DD, YYYY-MM-DD HH:MM:SS, or YYYY-MM-DDTHH:MM:SS`,
    )
  }
  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  const hour = match[4] !== undefined ? Number(match[4]) : 0
  const minute = match[5] !== undefined ? Number(match[5]) : 0
  const second = match[6] !== undefined ? Number(match[6]) : 0
  const ms = match[7] !== undefined ? Number(match[7].padEnd(3, '0')) : 0

  const check = new Date(makeUtcDateMs(year, month, day))
  if (check.getUTCFullYear() !== year || check.getUTCMonth() + 1 !== month || check.getUTCDate() !== day) {
    throw new RangeError(`Invalid calendar date in "${value}"`)
  }
  if (hour > 23 || minute > 59 || second > 59) {
    throw new RangeError(`Invalid wall-clock time in "${value}"`)
  }
  return { year, month, day, hour, minute, second, ms }
}

function resolveCalendarTimezone(timeZone?: string): string {
  if (timeZone === undefined) return browserTimezone()
  const trimmed = timeZone.trim()
  if (!isValidTimezone(trimmed)) {
    throw new RangeError(`Invalid IANA timezone "${timeZone}"`)
  }
  return trimmed
}

function getWallClockPartsFormatter(timeZone: string): Intl.DateTimeFormat {
  return getCachedFormatter(`wc:${timeZone}`, 'en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  })
}

function zonedWallClockAt(epochMs: number, timeZone: string): Omit<WallClockParts, 'ms'> {
  const parts = getWallClockPartsFormatter(timeZone).formatToParts(new Date(epochMs))
  let year = 0
  let month = 1
  let day = 1
  let hour = 0
  let minute = 0
  let second = 0
  for (const part of parts) {
    if (part.type === 'year') year = Number(part.value)
    else if (part.type === 'month') month = Number(part.value)
    else if (part.type === 'day') day = Number(part.value)
    else if (part.type === 'hour') hour = Number(part.value)
    else if (part.type === 'minute') minute = Number(part.value)
    else if (part.type === 'second') second = Number(part.value)
  }
  if (hour === 24) hour = 0
  return { year, month, day, hour, minute, second }
}

function wallClockAsUtcMs(epochMs: number, timeZone: string): number {
  const p = zonedWallClockAt(epochMs, timeZone)
  return makeUtcDateMs(p.year, p.month, p.day, p.hour, p.minute, p.second, 0)
}

function timezoneOffsetMsAt(epochMs: number, timeZone: string): number {
  const wholeSecondMs = Math.floor(epochMs / 1000) * 1000
  return wallClockAsUtcMs(wholeSecondMs, timeZone) - wholeSecondMs
}

/**
 * Shifts a `YYYY-MM-DD` calendar date by `days` in UTC without DST drift.
 */
export function shiftCalendarDate(day: string, days: number): string {
  const parsed = parseCalendarDateParts(day)
  if (!Number.isFinite(days) || !Number.isInteger(days)) {
    throw new RangeError(`Calendar day shift must be a finite integer, got ${String(days)}`)
  }
  const shifted = new Date(makeUtcDateMs(parsed.year, parsed.month, parsed.day + days))
  return `${pad4(shifted.getUTCFullYear())}-${pad2(shifted.getUTCMonth() + 1)}-${pad2(shifted.getUTCDate())}`
}

/**
 * Formats an instant into `'YYYY-MM-DD'` in the target IANA timezone (defaults to `browserTimezone()`).
 * Returns `''` when `input` is nullish or invalid.
 */
export function formatCalendarDate(input: DateInput, timeZone?: string): string {
  const tz = resolveCalendarTimezone(timeZone)
  const date = toValidDate(input)
  if (!date) return ''
  const p = zonedWallClockAt(date.getTime(), tz)
  return `${pad4(p.year)}-${pad2(p.month)}-${pad2(p.day)}`
}

/**
 * Resolves a local wall-clock timestamp (`'YYYY-MM-DD'`, `'YYYY-MM-DD HH:MM:SS'`, or `'YYYY-MM-DDTHH:MM:SS'`)
 * in an IANA timezone (defaults to `browserTimezone()`) to epoch milliseconds using iterative
 * `Intl.DateTimeFormat` convergence.
 *
 * - For ambiguous fall-back times, returns the earlier occurrence.
 * - For non-existent spring-forward DST gaps, throws a `RangeError` by default (`nonExistent: 'throw'`)
 *   or shifts forward across the gap when `nonExistent: 'next'`.
 */
export function wallClockInstant(value: string, timeZone?: string, options: WallClockInstantOptions = {}): number {
  const tz = resolveCalendarTimezone(timeZone)
  const parts = parseWallClockParts(value)
  const targetUtcMs = makeUtcDateMs(parts.year, parts.month, parts.day, parts.hour, parts.minute, parts.second, 0)
  const nonExistent = options.nonExistent ?? 'throw'

  let guess = targetUtcMs
  let converged = false

  for (let iter = 0; iter < 6; iter += 1) {
    const actualUtcMs = wallClockAsUtcMs(guess, tz)
    const diff = targetUtcMs - actualUtcMs
    if (diff === 0) {
      converged = true
      break
    }
    guess += diff
  }

  if (converged) {
    // Disambiguate repeated fall-back wall-clock times by preferring the earlier occurrence.
    const earlierOffset = timezoneOffsetMsAt(guess - 3 * HOUR_MS, tz)
    const earlierCandidate = targetUtcMs - earlierOffset
    if (earlierCandidate < guess && wallClockAsUtcMs(earlierCandidate, tz) === targetUtcMs) {
      guess = earlierCandidate
    }
    return guess + parts.ms
  }

  if (nonExistent === 'throw') {
    throw new RangeError(`Non-existent wall-clock time "${value}" in timezone "${tz}"`)
  }

  // Forward-shift across a spring-forward DST gap using the pre-transition offset.
  const offsetBefore = timezoneOffsetMsAt(guess - 4 * HOUR_MS, tz)
  return targetUtcMs - offsetBefore + parts.ms
}

/**
 * Returns half-open `[start, end)` epoch millisecond bounds covering `[day 00:00:00, nextDay 00:00:00)`
 * in the target timezone (23h on spring-forward days, 25h on fall-back days, and safe in midnight-DST zones).
 */
export function calendarDayBounds(day: string, timeZone?: string): CalendarBounds {
  const tz = resolveCalendarTimezone(timeZone)
  const nextDay = shiftCalendarDate(day, 1)
  return {
    start: wallClockInstant(day, tz, { nonExistent: 'next' }),
    end: wallClockInstant(nextDay, tz, { nonExistent: 'next' }),
  }
}

/**
 * Returns half-open `[start, end)` epoch millisecond bounds covering the inclusive calendar date range
 * `[startDay 00:00:00, shiftCalendarDate(endDay ?? startDay, 1) 00:00:00)`.
 *
 * Also supports single-day timezone ergonomics: `calendarRange('2026-03-08', 'America/New_York')`.
 */
export function calendarRange(startDay: string, endDay?: string, timeZone?: string): CalendarBounds {
  let resolvedEndDay = startDay
  let resolvedTz = timeZone

  if (endDay !== undefined) {
    if (timeZone === undefined && !CALENDAR_DATE_RE.test(endDay) && isValidTimezone(endDay)) {
      resolvedTz = endDay
    } else {
      resolvedEndDay = endDay
    }
  }

  const tz = resolveCalendarTimezone(resolvedTz)
  parseCalendarDateParts(startDay)
  parseCalendarDateParts(resolvedEndDay)
  if (resolvedEndDay < startDay) {
    throw new RangeError(`Calendar range end "${resolvedEndDay}" precedes start "${startDay}"`)
  }

  return {
    start: wallClockInstant(startDay, tz, { nonExistent: 'next' }),
    end: wallClockInstant(shiftCalendarDate(resolvedEndDay, 1), tz, { nonExistent: 'next' }),
  }
}

export interface ZonedDateTimeParts {
  readonly year: number
  readonly month: number
  readonly day: number
  readonly hour: number
  readonly minute: number
  readonly second: number
}

/**
 * Extracts numeric calendar date and 24-hour wall-clock parts for `input` in `timeZone`
 * (defaults to `browserTimezone()`). Returns `null` when `input` is nullish or invalid.
 */
export function getZonedDateTimeParts(input: DateInput, timeZone?: string): ZonedDateTimeParts | null {
  const date = toValidDate(input)
  if (!date) return null
  const tz = resolveTimezone(timeZone) ?? browserTimezone()
  if (tz === 'UTC') {
    return {
      year: date.getUTCFullYear(),
      month: date.getUTCMonth() + 1,
      day: date.getUTCDate(),
      hour: date.getUTCHours(),
      minute: date.getUTCMinutes(),
      second: date.getUTCSeconds(),
    }
  }
  try {
    return zonedWallClockAt(date.getTime(), tz)
  } catch {
    return {
      year: date.getFullYear(),
      month: date.getMonth() + 1,
      day: date.getDate(),
      hour: date.getHours(),
      minute: date.getMinutes(),
      second: date.getSeconds(),
    }
  }
}

/**
 * Returns a concise short timezone abbreviation (e.g. `'UTC'`, `'EST'`, `'GMT+8'`) for an IANA timezone.
 */
export function formatShortTimezoneName(timeZone: string, locale?: string): string {
  const trimmed = timeZone.trim()
  if (!trimmed || trimmed === 'UTC') return 'UTC'
  const normalizedLocale = normalizeIntlLocale(locale)
  const tz = resolveTimezone(trimmed)
  if (tz) {
    try {
      const formatter = getCachedFormatter(`tzn:${normalizedLocale}:${tz}`, normalizedLocale, {
        timeZone: tz,
        timeZoneName: 'short',
      })
      const tzName = formatter
        .formatToParts(new Date())
        .find((p) => p.type === 'timeZoneName')
        ?.value?.trim()
      if (tzName && tzName.length <= 10) return tzName
    } catch {
      // Fallback below
    }
  }
  const tail = trimmed.split('/').pop()?.replace(/_/g, ' ')
  return tail && tail.length <= 10 ? tail : trimmed
}
