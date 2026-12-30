import { useCallback, useMemo, useState } from 'react'
import { Calendar, Globe, X } from 'lucide-react'
import { browserTimezone, formatDateOnly, isValidTimezone } from '../../format/index.js'
import { cn } from '../../lib/cn.js'
import { useWorkbenchUi } from '../../provider/WorkbenchUiProvider.js'
import { Badge } from './Badge.js'
import { Button } from './Button.js'
import { CalendarMonthGrid } from './CalendarMonthGrid.js'
import { Popover, PopoverContent, PopoverTrigger } from './Controls.js'
import { isDateOutOfBounds, isoToUtcDate, parseIsoDate, todayIso, type CalendarMonthView } from './dateCalendarModel.js'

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
  /** Rendering mode: `'popover'` (default trigger + floating panel) or `'inline'` (embedded for drawers/panels). */
  variant?: 'popover' | 'inline'
  /** Stretch trigger/container to full width. */
  fullWidth?: boolean
  ariaLabel?: string
  className?: string
}

/**
 * Custom accessible date-range picker built on Radix Popover + `<CalendarMonthGrid />`
 * (zero raw `<input type="date">`), supporting hover range preview, presets, clearing,
 * inline drawer embedding, and timezone-aware `formatDateOnly` formatting.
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
  variant = 'popover',
  fullWidth = false,
  ariaLabel,
  className,
}: AppDateRangePickerProps) {
  const { locale, messages } = useWorkbenchUi()
  const resolvedPlaceholder = placeholder ?? messages.dateRange.placeholder

  const initialAnchor = parseIsoDate(value.start) ?? parseIsoDate(value.end) ?? parseIsoDate(todayIso())!
  const [open, setOpen] = useState(false)
  const [view, setView] = useState<CalendarMonthView>(() => ({
    year: initialAnchor.year,
    month: initialAnchor.month,
  }))
  const [hoveredIso, setHoveredIso] = useState<string | null>(null)
  const [focusedIso, setFocusedIso] = useState<string>(value.start ?? todayIso())

  const effectiveTz = useMemo(() => {
    if (timeZone && isValidTimezone(timeZone)) return timeZone.trim()
    return browserTimezone()
  }, [timeZone])

  const shouldShowTzBadge = showTimezoneBadge ?? Boolean(timeZone)

  const selectDate = useCallback(
    (iso: string) => {
      if (isDateOutOfBounds(iso, minDate, maxDate)) return
      if (!value.start || (value.start && value.end)) {
        onValueChange({ start: iso, end: null })
        setHoveredIso(null)
      } else {
        const ordered = iso < value.start ? { start: iso, end: value.start } : { start: value.start, end: iso }
        onValueChange(ordered)
        setHoveredIso(null)
        if (variant === 'popover') setOpen(false)
      }
    },
    [maxDate, minDate, onValueChange, value.end, value.start, variant],
  )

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

  const hasValue = Boolean(value.start || value.end)

  const calendarContent = (
    <div className="flex flex-col gap-3 sm:flex-row">
      {presets && presets.length > 0 && (
        <div className="flex flex-row flex-wrap gap-1 border-b border-[var(--app-border)] pb-2 sm:w-36 sm:flex-col sm:border-r sm:border-b-0 sm:pr-2.5 sm:pb-0">
          {presets.map((preset) => (
            <Button
              key={preset.key}
              type="button"
              variant="ghost"
              size="sm"
              disabled={disabled}
              data-action-layout="block"
              onClick={() => {
                onValueChange(preset.range)
                if (variant === 'popover') setOpen(false)
              }}
              className="h-7 justify-start px-2 text-xs font-normal sm:w-full"
            >
              <span className="truncate">{preset.label}</span>
            </Button>
          ))}
        </div>
      )}

      <div className="space-y-2.5 min-w-0 flex-1">
        <CalendarMonthGrid
          view={view}
          onViewChange={setView}
          startDate={value.start}
          endDate={value.end}
          onSelectDate={selectDate}
          minDate={minDate}
          maxDate={maxDate}
          disabled={disabled}
          weekdayLabels={weekdayLabels}
          focusedIso={focusedIso}
          onFocusedIsoChange={setFocusedIso}
          hoveredIso={hoveredIso}
          onHoveredIsoChange={setHoveredIso}
        />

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
            {clearable && hasValue && !disabled && (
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
  )

  if (variant === 'inline') {
    return (
      <div
        role="group"
        aria-label={ariaLabel ?? resolvedPlaceholder}
        className={cn(
          'rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)] p-3',
          fullWidth && 'w-full',
          className,
        )}
      >
        {calendarContent}
      </div>
    )
  }

  return (
    <div className={cn('inline-flex items-center gap-1', fullWidth && 'w-full', className)}>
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
            data-action-layout="block"
            aria-label={
              ariaLabel
                ? `${ariaLabel}: ${triggerText}`
                : hasValue && resolvedPlaceholder
                  ? `${resolvedPlaceholder}: ${triggerText}`
                  : undefined
            }
            aria-expanded={open}
            className={cn('h-9 justify-between gap-2 px-3 font-normal', fullWidth ? 'flex-1 min-w-0' : 'min-w-[14rem]')}
          >
            <span className="inline-flex min-w-0 items-center gap-2">
              <Calendar className="h-3.5 w-3.5 shrink-0 text-[var(--app-fg-muted)]" aria-hidden="true" />
              <span
                className={cn('truncate text-xs sm:text-sm tabular-nums', !hasValue && 'text-[var(--app-fg-faint)]')}
              >
                {triggerText}
              </span>
            </span>
          </Button>
        </PopoverTrigger>

        <PopoverContent align="start" className="w-auto min-w-[19rem] max-w-[min(28rem,calc(100vw-2rem))] p-3">
          {calendarContent}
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
