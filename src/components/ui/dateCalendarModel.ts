import {
  browserTimezone,
  formatShortTimezoneName,
  getZonedDateTimeParts,
  isValidTimezone,
  type ZonedDateTimeParts,
} from '../../format/dateTime.js'

export interface CalendarDateParts {
  readonly year: number
  readonly month: number
  readonly day: number
}

export interface CalendarMonthView {
  readonly year: number
  readonly month: number
}

export interface CalendarCell {
  readonly iso: string
  readonly day: number
  readonly inCurrentMonth: boolean
  readonly disabled: boolean
}

export type DateTimeRangeTimezoneMode = 'local' | 'utc'

export interface DateTimeRangeValue {
  start: string | null
  end: string | null
  mode?: DateTimeRangeTimezoneMode
}

export interface DateTimeRangePreset {
  key: string
  label: string
  range: DateTimeRangeValue | ((mode: DateTimeRangeTimezoneMode) => DateTimeRangeValue)
}

export interface FormatDateTimeRangeLabelOptions {
  locale?: string
  timeZone?: string
  presets?: readonly DateTimeRangePreset[]
  includeTimezone?: boolean
  includeSeconds?: boolean
}

const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/

function pad2(n: number): string {
  return String(Math.max(0, Math.floor(n))).padStart(2, '0')
}

export function toIsoDate(year: number, month: number, day: number): string {
  return `${String(year).padStart(4, '0')}-${pad2(month + 1)}-${pad2(day)}`
}

export function parseIsoDate(iso: string | null | undefined): CalendarDateParts | null {
  if (!iso) return null
  const m = ISO_DATE_RE.exec(iso.trim())
  if (!m) return null
  const [year, month, day] = [Number(m[1]), Number(m[2]) - 1, Number(m[3])]
  const d = new Date(Date.UTC(year, month, day))
  return d.getUTCFullYear() === year && d.getUTCMonth() === month && d.getUTCDate() === day
    ? { year, month, day }
    : null
}

export function isoToUtcDate(iso: string): Date | null {
  const parsed = parseIsoDate(iso)
  return parsed ? new Date(Date.UTC(parsed.year, parsed.month, parsed.day, 12, 0, 0)) : null
}

export function addDays(iso: string, delta: number): string {
  const parsed = parseIsoDate(iso)
  if (!parsed) return iso
  const d = new Date(Date.UTC(parsed.year, parsed.month, parsed.day + delta))
  return toIsoDate(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate())
}

export function addMonths(iso: string, delta: number): string {
  const parsed = parseIsoDate(iso)
  if (!parsed) return iso
  const targetFirst = new Date(Date.UTC(parsed.year, parsed.month + delta, 1))
  const targetYear = targetFirst.getUTCFullYear()
  const targetMonth = targetFirst.getUTCMonth()
  const lastDay = new Date(Date.UTC(targetYear, targetMonth + 1, 0)).getUTCDate()
  return toIsoDate(targetYear, targetMonth, Math.min(parsed.day, lastDay))
}

export function stepCalendarMonth(view: CalendarMonthView, delta: number): CalendarMonthView {
  const nextDate = new Date(Date.UTC(view.year, view.month + delta, 1))
  return { year: nextDate.getUTCFullYear(), month: nextDate.getUTCMonth() }
}

export function formatMonthHeaderLabel(view: CalendarMonthView): string {
  return `${view.year}-${pad2(view.month + 1)}`
}

export function todayIso(mode: DateTimeRangeTimezoneMode = 'local'): string {
  const now = new Date()
  return mode === 'utc'
    ? toIsoDate(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())
    : toIsoDate(now.getFullYear(), now.getMonth(), now.getDate())
}

export function isDateOutOfBounds(iso: string, minDate?: string, maxDate?: string): boolean {
  return Boolean((minDate && iso < minDate) || (maxDate && iso > maxDate))
}

export function getWeekStartIso(iso: string): string {
  const p = parseIsoDate(iso)
  return p ? addDays(iso, -new Date(Date.UTC(p.year, p.month, p.day)).getUTCDay()) : iso
}

export function getWeekEndIso(iso: string): string {
  const p = parseIsoDate(iso)
  return p ? addDays(iso, 6 - new Date(Date.UTC(p.year, p.month, p.day)).getUTCDay()) : iso
}

export function buildMonthGrid(year: number, month: number, minDate?: string, maxDate?: string): CalendarCell[][] {
  const startOffset = new Date(Date.UTC(year, month, 1)).getUTCDay()
  const gridStart = new Date(Date.UTC(year, month, 1 - startOffset))
  const rows: CalendarCell[][] = []
  for (let week = 0; week < 6; week += 1) {
    const row: CalendarCell[] = []
    for (let dow = 0; dow < 7; dow += 1) {
      const cellDate = new Date(
        Date.UTC(gridStart.getUTCFullYear(), gridStart.getUTCMonth(), gridStart.getUTCDate() + week * 7 + dow),
      )
      const iso = toIsoDate(cellDate.getUTCFullYear(), cellDate.getUTCMonth(), cellDate.getUTCDate())
      row.push({
        iso,
        day: cellDate.getUTCDate(),
        inCurrentMonth: cellDate.getUTCMonth() === month && cellDate.getUTCFullYear() === year,
        disabled: isDateOutOfBounds(iso, minDate, maxDate),
      })
    }
    rows.push(row)
  }
  return rows
}

/** Resolves a static or factory-based `DateTimeRangePreset` at click time so relative presets stay fresh. */
export function resolveDateTimeRangePreset(
  preset: DateTimeRangePreset,
  mode: DateTimeRangeTimezoneMode,
): DateTimeRangeValue {
  const resolved = typeof preset.range === 'function' ? preset.range(mode) : preset.range
  return { start: resolved.start, end: resolved.end, mode: resolved.mode ?? mode }
}

export function formatShortTimezoneLabel(
  mode: DateTimeRangeTimezoneMode,
  effectiveTz: string,
  locale?: string,
): string {
  return mode === 'utc' || effectiveTz === 'UTC' ? 'UTC' : formatShortTimezoneName(effectiveTz, locale)
}

function matchesTs(a: string | null, b: string | null, tolMs: number): boolean {
  if (a === b) return true
  if (!a || !b) return false
  const tA = Date.parse(a)
  const tB = Date.parse(b)
  return !Number.isNaN(tA) && !Number.isNaN(tB) && Math.abs(tA - tB) <= tolMs
}

/** Formats a `DateTimeRangeValue` into concise, `tabular-nums`-friendly text (matching preset label or compact dates). */
export function formatDateTimeRangeLabel(
  value: DateTimeRangeValue | null | undefined,
  options: FormatDateTimeRangeLabelOptions = {},
): string {
  if (!value || (!value.start && !value.end)) return ''
  const mode: DateTimeRangeTimezoneMode = value.mode ?? (options.timeZone === 'UTC' ? 'utc' : 'local')
  const localTz = options.timeZone && isValidTimezone(options.timeZone) ? options.timeZone.trim() : browserTimezone()
  const effectiveTz = mode === 'utc' ? 'UTC' : localTz
  const tzSuffix = options.includeTimezone ? ` (${formatShortTimezoneLabel(mode, effectiveTz, options.locale)})` : ''

  for (const preset of options.presets ?? []) {
    const resolved = resolveDateTimeRangePreset(preset, mode)
    const tol = typeof preset.range === 'function' ? 30_000 : 0
    if (matchesTs(value.start, resolved.start, tol) && matchesTs(value.end, resolved.end, tol)) {
      return `${preset.label}${tzSuffix}`
    }
  }

  const startP = value.start ? getZonedDateTimeParts(value.start, effectiveTz) : null
  const endP = value.end ? getZonedDateTimeParts(value.end, effectiveTz) : null
  const nowP = getZonedDateTimeParts(new Date(), effectiveTz)
  const includeYear = Boolean(
    (startP && nowP && startP.year !== nowP.year) ||
    (endP && nowP && endP.year !== nowP.year) ||
    (startP && endP && startP.year !== endP.year),
  )
  const fmtDate = (p: ZonedDateTimeParts) =>
    includeYear ? toIsoDate(p.year, p.month - 1, p.day) : `${pad2(p.month)}/${pad2(p.day)}`
  const fmtTime = (p: ZonedDateTimeParts) =>
    options.includeSeconds ? `${pad2(p.hour)}:${pad2(p.minute)}:${pad2(p.second)}` : `${pad2(p.hour)}:${pad2(p.minute)}`
  const sameDay = Boolean(
    startP && endP && startP.year === endP.year && startP.month === endP.month && startP.day === endP.day,
  )
  const core =
    startP && endP
      ? sameDay
        ? `${fmtDate(startP)} ${fmtTime(startP)} – ${fmtTime(endP)}`
        : `${fmtDate(startP)} ${fmtTime(startP)} – ${fmtDate(endP)} ${fmtTime(endP)}`
      : startP
        ? `${fmtDate(startP)} ${fmtTime(startP)} – …`
        : endP
          ? `… – ${fmtDate(endP)} ${fmtTime(endP)}`
          : ''
  return core ? `${core}${tzSuffix}` : ''
}
