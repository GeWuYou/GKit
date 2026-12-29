import { useCallback, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { Calendar, ChevronLeft, ChevronRight, Globe, X } from 'lucide-react'
import { browserTimezone, formatDateOnly, formatWeekdayLabels, isValidTimezone } from '../../format/index.js'
import { cn } from '../../lib/cn.js'
import { useWorkbenchUi } from '../../provider/WorkbenchUiProvider.js'
import { Badge } from './Badge.js'
import { Button } from './Button.js'
import { Popover, PopoverContent, PopoverTrigger } from './Controls.js'

export interface DateRangeValue {
  /** ISO calendar date (`YYYY-MM-DD`) or `null`. */
  start: string | null
  /** ISO calendar date (`YYYY-MM-DD`) or `null`. */
  end: string | null
}

export interface DateRangePreset {
  key: string
  label: string
  range: DateRangeValue
}

export interface AppDateRangePickerProps {
  value: DateRangeValue
  onValueChange: (next: DateRangeValue) => void
  /** Optional lower date bound (`YYYY-MM-DD`). */
  minDate?: string
  /** Optional upper date bound (`YYYY-MM-DD`). */
  maxDate?: string
  /** Optional quick-pick range presets. */
  presets?: readonly DateRangePreset[]
  clearable?: boolean
  disabled?: boolean
  placeholder?: string
  /** Optional 7-item weekday header labels (Sunday..Saturday). Defaults to locale-formatted `Intl.DateTimeFormat` labels. */
  weekdayLabels?: readonly [string, string, string, string, string, string, string]
  /** Optional explicit IANA timezone shown in the badge/hint. Defaults to runtime `browserTimezone()`. */
  timeZone?: string
  /** Show a subtle timezone badge inside the calendar popover. Defaults to `false` unless `timeZone` is provided. */
  showTimezoneBadge?: boolean
  ariaLabel?: string
  className?: string
}

const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/

function addMonths(iso: string, delta: number): string {
  const parsed = parseIsoDate(iso)
  if (!parsed) return iso
  const targetFirst = new Date(Date.UTC(parsed.year, parsed.month + delta, 1))
  const targetYear = targetFirst.getUTCFullYear()
  const targetMonth = targetFirst.getUTCMonth()
  const lastDay = new Date(Date.UTC(targetYear, targetMonth + 1, 0)).getUTCDate()
  return toIsoDate(targetYear, targetMonth, Math.min(parsed.day, lastDay))
}

function parseIsoDate(iso: string | null | undefined): { year: number; month: number; day: number } | null {
  if (!iso) return null
  const match = ISO_DATE_RE.exec(iso.trim())
  if (!match) return null
  const year = Number(match[1])
  const month = Number(match[2]) - 1
  const day = Number(match[3])
  const d = new Date(Date.UTC(year, month, day))
  if (d.getUTCFullYear() !== year || d.getUTCMonth() !== month || d.getUTCDate() !== day) {
    return null
  }
  return { year, month, day }
}

function toIsoDate(year: number, month: number, day: number): string {
  return `${String(year).padStart(4, '0')}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`
}

function isoToUtcDate(iso: string): Date | null {
  const parsed = parseIsoDate(iso)
  if (!parsed) return null
  return new Date(Date.UTC(parsed.year, parsed.month, parsed.day, 12, 0, 0))
}

function addDays(iso: string, delta: number): string {
  const parsed = parseIsoDate(iso)
  if (!parsed) return iso
  const d = new Date(Date.UTC(parsed.year, parsed.month, parsed.day + delta))
  return toIsoDate(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate())
}

function todayIso(): string {
  const now = new Date()
  return toIsoDate(now.getFullYear(), now.getMonth(), now.getDate())
}

interface CalendarCell {
  iso: string
  day: number
  inCurrentMonth: boolean
  disabled: boolean
}

function buildMonthGrid(year: number, month: number, minDate?: string, maxDate?: string): CalendarCell[][] {
  const firstDay = new Date(Date.UTC(year, month, 1))
  const startOffset = firstDay.getUTCDay()
  const gridStart = new Date(Date.UTC(year, month, 1 - startOffset))

  const rows: CalendarCell[][] = []
  for (let week = 0; week < 6; week += 1) {
    const row: CalendarCell[] = []
    for (let dow = 0; dow < 7; dow += 1) {
      const cellDate = new Date(
        Date.UTC(gridStart.getUTCFullYear(), gridStart.getUTCMonth(), gridStart.getUTCDate() + week * 7 + dow),
      )
      const iso = toIsoDate(cellDate.getUTCFullYear(), cellDate.getUTCMonth(), cellDate.getUTCDate())
      const disabled = Boolean((minDate && iso < minDate) || (maxDate && iso > maxDate))
      row.push({
        iso,
        day: cellDate.getUTCDate(),
        inCurrentMonth: cellDate.getUTCMonth() === month && cellDate.getUTCFullYear() === year,
        disabled,
      })
    }
    rows.push(row)
  }
  return rows
}

/**
 * Custom accessible date-range picker built on Radix Popover + an interactive keyboard-navigable
 * month calendar grid (zero raw `<input type="date">`), supporting hover range preview,
 * presets, clearing, and timezone-aware `formatDateOnly` formatting.
 */
export function AppDateRangePicker({
  value,
  onValueChange,
  minDate,
  maxDate,
  presets,
  clearable = true,
  disabled = false,
  placeholder,
  weekdayLabels,
  timeZone,
  showTimezoneBadge,
  ariaLabel,
  className,
}: AppDateRangePickerProps) {
  const { locale, messages } = useWorkbenchUi()
  const resolvedPlaceholder = placeholder ?? messages.dateRange.placeholder
  const resolvedWeekdays = useMemo(() => weekdayLabels ?? formatWeekdayLabels(locale, 'short'), [locale, weekdayLabels])

  const initialAnchor = parseIsoDate(value.start) ?? parseIsoDate(value.end) ?? parseIsoDate(todayIso())!
  const [open, setOpen] = useState(false)
  const [view, setView] = useState<{ year: number; month: number }>(() => ({
    year: initialAnchor.year,
    month: initialAnchor.month,
  }))
  const [hoveredIso, setHoveredIso] = useState<string | null>(null)
  const [focusedIso, setFocusedIso] = useState<string>(value.start ?? todayIso())

  const cellButtonRefs = useRef<Map<string, HTMLButtonElement>>(new Map())

  const effectiveTz = useMemo(() => {
    if (timeZone && isValidTimezone(timeZone)) return timeZone.trim()
    return browserTimezone()
  }, [timeZone])

  const shouldShowTzBadge = showTimezoneBadge ?? Boolean(timeZone)

  const monthRows = useMemo(
    () => buildMonthGrid(view.year, view.month, minDate, maxDate),
    [view.year, view.month, minDate, maxDate],
  )

  const stepMonth = useCallback((delta: number) => {
    setView((prev) => {
      const nextDate = new Date(Date.UTC(prev.year, prev.month + delta, 1))
      return { year: nextDate.getUTCFullYear(), month: nextDate.getUTCMonth() }
    })
    setFocusedIso((prev) => addMonths(prev, delta))
  }, [])

  const focusDate = useCallback((iso: string) => {
    const parsed = parseIsoDate(iso)
    if (!parsed) return
    setFocusedIso(iso)
    setView({ year: parsed.year, month: parsed.month })
    queueMicrotask(() => {
      cellButtonRefs.current.get(iso)?.focus()
    })
  }, [])

  const selectDate = useCallback(
    (iso: string) => {
      if ((minDate && iso < minDate) || (maxDate && iso > maxDate)) return
      if (!value.start || (value.start && value.end)) {
        onValueChange({ start: iso, end: null })
        setHoveredIso(null)
      } else {
        const ordered = iso < value.start ? { start: iso, end: value.start } : { start: value.start, end: iso }
        onValueChange(ordered)
        setHoveredIso(null)
        setOpen(false)
      }
    },
    [maxDate, minDate, onValueChange, value.end, value.start],
  )

  const handleCellKeyDown = (event: KeyboardEvent<HTMLButtonElement>, iso: string) => {
    if (event.key === 'ArrowLeft') {
      event.preventDefault()
      focusDate(addDays(iso, -1))
    } else if (event.key === 'ArrowRight') {
      event.preventDefault()
      focusDate(addDays(iso, 1))
    } else if (event.key === 'ArrowUp') {
      event.preventDefault()
      focusDate(addDays(iso, -7))
    } else if (event.key === 'ArrowDown') {
      event.preventDefault()
      focusDate(addDays(iso, 7))
    } else if (event.key === 'PageUp') {
      event.preventDefault()
      focusDate(addMonths(iso, -1))
    } else if (event.key === 'PageDown') {
      event.preventDefault()
      focusDate(addMonths(iso, 1))
    } else if (event.key === 'Home') {
      event.preventDefault()
      const parsed = parseIsoDate(iso)
      if (parsed) {
        const dow = new Date(Date.UTC(parsed.year, parsed.month, parsed.day)).getUTCDay()
        focusDate(addDays(iso, -dow))
      }
    } else if (event.key === 'End') {
      event.preventDefault()
      const parsed = parseIsoDate(iso)
      if (parsed) {
        const dow = new Date(Date.UTC(parsed.year, parsed.month, parsed.day)).getUTCDay()
        focusDate(addDays(iso, 6 - dow))
      }
    }
  }

  const formatRangeDate = useCallback(
    (iso: string | null) => {
      if (!iso) return ''
      const date = isoToUtcDate(iso)
      return date ? formatDateOnly(date, { locale, timeZone: 'UTC' }) : iso
    },
    [locale],
  )

  const triggerText = useMemo(() => {
    if (value.start && value.end) {
      return `${formatRangeDate(value.start)} – ${formatRangeDate(value.end)}`
    }
    if (value.start) {
      return `${formatRangeDate(value.start)} – …`
    }
    return resolvedPlaceholder
  }, [formatRangeDate, resolvedPlaceholder, value.end, value.start])

  const previewBounds = useMemo(() => {
    if (!value.start || value.end || !hoveredIso) return null
    return hoveredIso < value.start ? { start: hoveredIso, end: value.start } : { start: value.start, end: hoveredIso }
  }, [hoveredIso, value.end, value.start])

  const hasValue = Boolean(value.start || value.end)
  const monthHeaderLabel = `${view.year}-${String(view.month + 1).padStart(2, '0')}`

  return (
    <div className={cn('inline-flex items-center gap-1', className)}>
      <Popover
        open={open}
        onOpenChange={(next) => {
          if (disabled) return
          setOpen(next)
          if (next) {
            const anchor = parseIsoDate(value.start) ?? parseIsoDate(value.end) ?? parseIsoDate(todayIso())!
            setView({ year: anchor.year, month: anchor.month })
            setFocusedIso(value.start ?? todayIso())
          } else {
            setHoveredIso(null)
          }
        }}
      >
        <PopoverTrigger asChild>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={disabled}
            aria-label={
              ariaLabel
                ? `${ariaLabel}: ${triggerText}`
                : hasValue && resolvedPlaceholder
                  ? `${resolvedPlaceholder}: ${triggerText}`
                  : undefined
            }
            aria-expanded={open}
            className="h-9 min-w-[14rem] justify-between gap-2 px-3 font-normal"
          >
            <span className="inline-flex min-w-0 items-center gap-2">
              <Calendar className="h-3.5 w-3.5 shrink-0 text-[var(--app-fg-muted)]" aria-hidden="true" />
              <span className={cn('truncate text-xs sm:text-sm', !hasValue && 'text-[var(--app-fg-faint)]')}>
                {triggerText}
              </span>
            </span>
          </Button>
        </PopoverTrigger>

        <PopoverContent align="start" className="w-auto min-w-[19rem] max-w-[min(28rem,calc(100vw-2rem))] p-3">
          <div className="flex flex-col gap-3 sm:flex-row">
            {presets && presets.length > 0 && (
              <div className="flex flex-row flex-wrap gap-1 border-b border-[var(--app-border)] pb-2 sm:w-36 sm:flex-col sm:border-r sm:border-b-0 sm:pr-2.5 sm:pb-0">
                {presets.map((preset) => (
                  <Button
                    key={preset.key}
                    type="button"
                    variant="ghost"
                    size="sm"
                    data-action-layout="block"
                    onClick={() => {
                      onValueChange(preset.range)
                      setOpen(false)
                    }}
                    className="h-7 justify-start px-2 text-xs font-normal sm:w-full"
                  >
                    <span className="truncate">{preset.label}</span>
                  </Button>
                ))}
              </div>
            )}

            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <Button
                  type="button"
                  variant="ghost"
                  size="iconSm"
                  aria-label={messages.dateRange.prevMonth}
                  onClick={() => stepMonth(-1)}
                >
                  <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                </Button>
                <span className="font-mono text-xs font-semibold tabular-nums text-[var(--app-fg)]">
                  {monthHeaderLabel}
                </span>
                <Button
                  type="button"
                  variant="ghost"
                  size="iconSm"
                  aria-label={messages.dateRange.nextMonth}
                  onClick={() => stepMonth(1)}
                >
                  <ChevronRight className="h-4 w-4" aria-hidden="true" />
                </Button>
              </div>

              <div role="grid" aria-label={monthHeaderLabel} className="space-y-1">
                <div role="row" className="grid grid-cols-7 gap-1 text-center">
                  {resolvedWeekdays.map((dayLabel, idx) => (
                    <span key={idx} role="columnheader" className="text-[11px] font-medium text-[var(--app-fg-faint)]">
                      {dayLabel}
                    </span>
                  ))}
                </div>

                {monthRows.map((week, rowIdx) => (
                  <div key={rowIdx} role="row" className="grid grid-cols-7 gap-0.5">
                    {week.map((cell) => {
                      const isStart = value.start === cell.iso
                      const isEnd = value.end === cell.iso
                      const isInRange = Boolean(
                        value.start && value.end && cell.iso > value.start && cell.iso < value.end,
                      )
                      const isInPreview = Boolean(
                        previewBounds && cell.iso >= previewBounds.start && cell.iso <= previewBounds.end,
                      )
                      const isFocused = focusedIso === cell.iso
                      const cellDate = isoToUtcDate(cell.iso)
                      const cellAriaLabel = cellDate ? formatDateOnly(cellDate, { locale, timeZone: 'UTC' }) : cell.iso

                      return (
                        <div key={cell.iso} role="gridcell" className="flex items-center justify-center">
                          <button
                            ref={(node) => {
                              if (node) cellButtonRefs.current.set(cell.iso, node)
                              else cellButtonRefs.current.delete(cell.iso)
                            }}
                            type="button"
                            disabled={cell.disabled}
                            tabIndex={isFocused ? 0 : -1}
                            aria-label={cellAriaLabel}
                            aria-pressed={isStart || isEnd}
                            data-date={cell.iso}
                            data-range-start={isStart ? 'true' : undefined}
                            data-range-end={isEnd ? 'true' : undefined}
                            data-in-range={isInRange ? 'true' : undefined}
                            data-in-preview={isInPreview ? 'true' : undefined}
                            onClick={() => selectDate(cell.iso)}
                            onMouseEnter={() => {
                              if (!cell.disabled && value.start && !value.end) {
                                setHoveredIso(cell.iso)
                              }
                            }}
                            onKeyDown={(event) => handleCellKeyDown(event, cell.iso)}
                            className={cn(
                              'inline-flex h-8 w-8 items-center justify-center rounded-md text-xs tabular-nums transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--app-ring)] disabled:pointer-events-none disabled:opacity-35',
                              !cell.inCurrentMonth && 'text-[var(--app-fg-faint)]',
                              cell.inCurrentMonth && 'text-[var(--app-fg)]',
                              isInPreview && !isStart && !isEnd && 'bg-[var(--app-primary-soft)]/60',
                              isInRange && 'bg-[var(--app-primary-soft)] text-[var(--app-primary-text)]',
                              (isStart || isEnd) &&
                                'bg-[var(--app-primary)] font-semibold text-[var(--app-on-primary)]',
                              !isStart && !isEnd && !isInRange && 'hover:bg-[var(--app-surface-hover)]',
                            )}
                          >
                            {cell.day}
                          </button>
                        </div>
                      )
                    })}
                  </div>
                ))}
              </div>

              {(shouldShowTzBadge || (clearable && hasValue)) && (
                <div className="flex items-center justify-between gap-2 border-t border-[var(--app-border)] pt-2">
                  {shouldShowTzBadge ? (
                    <Badge variant="neutral" className="text-[11px]">
                      <Globe className="h-3 w-3" aria-hidden="true" />
                      <span>{effectiveTz}</span>
                    </Badge>
                  ) : (
                    <span />
                  )}
                  {clearable && hasValue && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => onValueChange({ start: null, end: null })}
                      className="h-7 px-2 text-xs"
                    >
                      {messages.common.clear}
                    </Button>
                  )}
                </div>
              )}
            </div>
          </div>
        </PopoverContent>
      </Popover>

      {clearable && hasValue && !disabled && (
        <Button
          type="button"
          variant="ghost"
          size="iconSm"
          aria-label={messages.common.clear}
          onClick={() => onValueChange({ start: null, end: null })}
        >
          <X className="h-3.5 w-3.5" aria-hidden="true" />
        </Button>
      )}
    </div>
  )
}
