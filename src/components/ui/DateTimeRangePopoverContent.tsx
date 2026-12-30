import { useCallback, useEffect, useMemo, useState } from 'react'
import { Globe } from 'lucide-react'
import { browserTimezone, isValidTimezone } from '../../format/index.js'
import { useMediaQuery } from '../../hooks/useMediaQuery.js'
import { cn } from '../../lib/cn.js'
import { useWorkbenchUi } from '../../provider/WorkbenchUiProvider.js'
import { AppHorizontalScroll } from './AppHorizontalScroll.js'
import { AppSegmentedControl } from './AppSegmentedControl.js'
import { AppTimeInput } from './AppTimeInput.js'
import { Badge } from './Badge.js'
import { Button } from './Button.js'
import { CalendarMonthGrid } from './CalendarMonthGrid.js'
import {
  formatDateTimeRangeLabel,
  isDateOutOfBounds,
  parseIsoDate,
  resolveDateTimeRangePreset,
  todayIso,
  toIsoDate,
  type CalendarMonthView,
  type DateTimeRangePreset,
  type DateTimeRangeTimezoneMode,
  type DateTimeRangeValue,
} from './dateCalendarModel.js'

const TIME_TEXT_RE = /^(\d{1,2}):(\d{1,2})(?::(\d{1,2}))?$/

function pad2(n: number): string {
  return String(Math.max(0, Math.floor(n))).padStart(2, '0')
}

export function splitDateTimeIso(
  iso: string | null | undefined,
  mode: DateTimeRangeTimezoneMode,
  showSeconds = false,
): { date: string | null; time: string } {
  const emptyTime = showSeconds ? '00:00:00' : '00:00'
  if (!iso) return { date: null, time: emptyTime }
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return { date: null, time: emptyTime }
  const isUtc = mode === 'utc'
  const date = toIsoDate(
    isUtc ? d.getUTCFullYear() : d.getFullYear(),
    isUtc ? d.getUTCMonth() : d.getMonth(),
    isUtc ? d.getUTCDate() : d.getDate(),
  )
  const h = isUtc ? d.getUTCHours() : d.getHours()
  const m = isUtc ? d.getUTCMinutes() : d.getMinutes()
  const s = isUtc ? d.getUTCSeconds() : d.getSeconds()
  return { date, time: showSeconds ? `${pad2(h)}:${pad2(m)}:${pad2(s)}` : `${pad2(h)}:${pad2(m)}` }
}

export function composeDateTimeIso(
  dateIso: string | null | undefined,
  timeText: string,
  mode: DateTimeRangeTimezoneMode,
): string | null {
  const parsed = parseIsoDate(dateIso)
  if (!parsed) return null
  const tm = TIME_TEXT_RE.exec(timeText.trim())
  const h = tm ? Number(tm[1]) : 0
  const m = tm ? Number(tm[2]) : 0
  const s = tm && tm[3] !== undefined ? Number(tm[3]) : 0
  const date =
    mode === 'utc'
      ? new Date(Date.UTC(parsed.year, parsed.month, parsed.day, h, m, s, 0))
      : new Date(parsed.year, parsed.month, parsed.day, h, m, s, 0)
  return Number.isNaN(date.getTime()) ? null : date.toISOString()
}

export interface DateTimeRangePopoverContentProps {
  value: DateTimeRangeValue
  onValueChange: (next: DateTimeRangeValue) => void
  commitMode: 'apply' | 'immediate'
  defaultMode?: DateTimeRangeTimezoneMode
  allowModeToggle?: boolean
  showSeconds?: boolean
  minDate?: string
  maxDate?: string
  presets?: readonly DateTimeRangePreset[]
  clearable?: boolean
  disabled?: boolean
  timeZone?: string
  onClose?: () => void
  className?: string
}

/**
 * Interactive single-panel date-time range editor combining a responsive presets rail,
 * `<CalendarMonthGrid />`, start/end `<AppTimeInput />`, timezone mode toggle, and Apply/Cancel footer.
 */
export function DateTimeRangePopoverContent({
  value,
  onValueChange,
  commitMode,
  defaultMode = 'local',
  allowModeToggle = true,
  showSeconds = false,
  minDate,
  maxDate,
  presets,
  clearable = true,
  disabled = false,
  timeZone,
  onClose,
  className,
}: DateTimeRangePopoverContentProps) {
  const { locale, messages } = useWorkbenchUi()
  const t = messages.dateTimeRange
  const isWide = useMediaQuery('(min-width: 640px)', true)

  const [internalMode, setInternalMode] = useState<DateTimeRangeTimezoneMode>(value.mode ?? defaultMode)
  const [draft, setDraft] = useState<DateTimeRangeValue>(() => ({
    start: value.start,
    end: value.end,
    mode: value.mode ?? defaultMode,
  }))

  useEffect(() => {
    setDraft({ start: value.start, end: value.end, mode: value.mode ?? internalMode })
  }, [internalMode, value.end, value.mode, value.start])

  const workingValue: DateTimeRangeValue = useMemo(
    () => (commitMode === 'apply' ? draft : { start: value.start, end: value.end, mode: value.mode ?? internalMode }),
    [commitMode, draft, internalMode, value.end, value.mode, value.start],
  )

  const mode: DateTimeRangeTimezoneMode = workingValue.mode ?? internalMode

  const localTz = useMemo(() => {
    if (timeZone && isValidTimezone(timeZone)) return timeZone.trim()
    return browserTimezone()
  }, [timeZone])
  const effectiveTz = mode === 'utc' ? 'UTC' : localTz

  const startParts = useMemo(
    () => splitDateTimeIso(workingValue.start, mode, showSeconds),
    [workingValue.start, mode, showSeconds],
  )
  const endParts = useMemo(
    () => splitDateTimeIso(workingValue.end, mode, showSeconds),
    [workingValue.end, mode, showSeconds],
  )

  const initialAnchor = parseIsoDate(startParts.date) ?? parseIsoDate(endParts.date) ?? parseIsoDate(todayIso(mode))!
  const [view, setView] = useState<CalendarMonthView>(() => ({
    year: initialAnchor.year,
    month: initialAnchor.month,
  }))
  const [focusedIso, setFocusedIso] = useState<string>(() => startParts.date ?? todayIso(mode))
  const [hoveredIso, setHoveredIso] = useState<string | null>(null)

  const updateWorking = useCallback(
    (updater: (prev: DateTimeRangeValue) => DateTimeRangeValue) => {
      if (commitMode === 'apply') {
        setDraft((prev) => {
          const next = updater(prev)
          return next.start === prev.start && next.end === prev.end && next.mode === prev.mode ? prev : next
        })
      } else {
        const next = updater(workingValue)
        if (next.start !== workingValue.start || next.end !== workingValue.end || next.mode !== workingValue.mode) {
          onValueChange(next)
        }
      }
    },
    [commitMode, onValueChange, workingValue],
  )

  const handleSelectDate = useCallback(
    (iso: string) => {
      if (disabled || isDateOutOfBounds(iso, minDate, maxDate)) return
      const defaultStartTime = showSeconds ? '00:00:00' : '00:00'
      const defaultEndTime = showSeconds ? '23:59:59' : '23:59'

      updateWorking((prev) => {
        const prevMode = prev.mode ?? internalMode
        const prevStart = splitDateTimeIso(prev.start, prevMode, showSeconds)
        const prevEnd = splitDateTimeIso(prev.end, prevMode, showSeconds)
        if (!prevStart.date || (prevStart.date && prevEnd.date)) {
          const startTime = prev.start ? prevStart.time : defaultStartTime
          return { start: composeDateTimeIso(iso, startTime, prevMode), end: null, mode: prevMode }
        }
        const startTime = prev.start ? prevStart.time : defaultStartTime
        const endTime = prev.end ? prevEnd.time : defaultEndTime
        const [startDate, endDate] = iso < prevStart.date ? [iso, prevStart.date] : [prevStart.date, iso]
        return {
          start: composeDateTimeIso(startDate, startTime, prevMode),
          end: composeDateTimeIso(endDate, endTime, prevMode),
          mode: prevMode,
        }
      })
      setHoveredIso(null)
    },
    [disabled, internalMode, maxDate, minDate, showSeconds, updateWorking],
  )

  const handleStartTimeChange = useCallback(
    (nextTime: string) => {
      updateWorking((prev) => {
        const prevMode = prev.mode ?? internalMode
        const prevStart = splitDateTimeIso(prev.start, prevMode, showSeconds)
        const prevEnd = splitDateTimeIso(prev.end, prevMode, showSeconds)
        const targetDate = prevStart.date ?? prevEnd.date ?? todayIso(prevMode)
        return { start: composeDateTimeIso(targetDate, nextTime, prevMode), end: prev.end, mode: prevMode }
      })
    },
    [internalMode, showSeconds, updateWorking],
  )

  const handleEndTimeChange = useCallback(
    (nextTime: string) => {
      updateWorking((prev) => {
        const prevMode = prev.mode ?? internalMode
        const prevStart = splitDateTimeIso(prev.start, prevMode, showSeconds)
        const prevEnd = splitDateTimeIso(prev.end, prevMode, showSeconds)
        const targetDate = prevEnd.date ?? prevStart.date ?? todayIso(prevMode)
        return { start: prev.start, end: composeDateTimeIso(targetDate, nextTime, prevMode), mode: prevMode }
      })
    },
    [internalMode, showSeconds, updateWorking],
  )

  const handleModeChange = useCallback(
    (nextMode: DateTimeRangeTimezoneMode) => {
      setInternalMode(nextMode)
      updateWorking((prev) => ({ start: prev.start, end: prev.end, mode: nextMode }))
    },
    [updateWorking],
  )

  const handlePresetClick = useCallback(
    (preset: DateTimeRangePreset) => {
      if (disabled) return
      const resolved = resolveDateTimeRangePreset(preset, mode)
      if (resolved.mode) setInternalMode(resolved.mode)
      setDraft(resolved)
      onValueChange(resolved)
      onClose?.()
    },
    [disabled, mode, onClose, onValueChange],
  )

  const isInvalidOrder = useMemo(() => {
    if (!workingValue.start || !workingValue.end) return false
    return Date.parse(workingValue.end) < Date.parse(workingValue.start)
  }, [workingValue.end, workingValue.start])

  const hasWorkingValue = Boolean(workingValue.start || workingValue.end)
  const previewText = useMemo(
    () =>
      formatDateTimeRangeLabel(workingValue, {
        locale,
        timeZone: effectiveTz,
        presets,
        includeSeconds: showSeconds,
      }),
    [effectiveTz, locale, presets, showSeconds, workingValue],
  )

  const hasPresets = Boolean(presets && presets.length > 0)

  return (
    <div className={cn('flex flex-col sm:flex-row min-w-0', className)}>
      {hasPresets &&
        (isWide ? (
          <div
            aria-label={t.presetsLabel}
            className="flex w-36 shrink-0 flex-col gap-1 border-r border-[var(--app-border)] p-2.5"
          >
            <span className="px-2 pb-1 text-[11px] font-medium text-[var(--app-fg-muted)]">{t.presetsLabel}</span>
            {presets!.map((preset) => (
              <Button
                key={preset.key}
                type="button"
                variant="ghost"
                size="sm"
                disabled={disabled}
                data-action-layout="block"
                onClick={() => handlePresetClick(preset)}
                className="h-7 w-full justify-start px-2 text-xs font-normal"
              >
                <span className="truncate">{preset.label}</span>
              </Button>
            ))}
          </div>
        ) : (
          <div className="border-b border-[var(--app-border)] px-3 py-2 min-w-0">
            <AppHorizontalScroll className="min-w-0" trackClassName="py-0.5 px-0.5">
              <div role="group" aria-label={t.presetsLabel} className="inline-flex flex-nowrap items-center gap-1.5">
                {presets!.map((preset) => (
                  <Button
                    key={preset.key}
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={disabled}
                    data-horizontal-scroll-item=""
                    onClick={() => handlePresetClick(preset)}
                    className="h-7 shrink-0 whitespace-nowrap px-2.5 text-xs font-normal"
                  >
                    {preset.label}
                  </Button>
                ))}
              </div>
            </AppHorizontalScroll>
          </div>
        ))}

      <div className="flex flex-1 flex-col gap-2.5 p-3 min-w-0">
        <CalendarMonthGrid
          view={view}
          onViewChange={setView}
          startDate={startParts.date}
          endDate={endParts.date}
          onSelectDate={handleSelectDate}
          minDate={minDate}
          maxDate={maxDate}
          disabled={disabled}
          focusedIso={focusedIso}
          onFocusedIsoChange={setFocusedIso}
          hoveredIso={hoveredIso}
          onHoveredIsoChange={setHoveredIso}
          headerTrailing={
            <div className="flex items-center gap-1.5">
              {allowModeToggle && (
                <AppSegmentedControl<DateTimeRangeTimezoneMode>
                  size="xs"
                  ariaLabel={t.timezoneModeLabel}
                  value={mode}
                  onValueChange={handleModeChange}
                  options={[
                    { value: 'local', label: t.modeLocal, disabled },
                    { value: 'utc', label: t.modeUtc, disabled },
                  ]}
                />
              )}
              <Badge variant="neutral" data-testid="date-time-range-tz-badge" className="text-[10px] px-1.5 py-0.5">
                <Globe className="h-3 w-3" aria-hidden="true" />
                <span>{effectiveTz}</span>
              </Badge>
            </div>
          }
        />

        <div className="grid grid-cols-1 gap-2 border-t border-[var(--app-border)] pt-2.5 sm:grid-cols-2">
          <div className="flex items-center justify-between gap-2 sm:justify-start">
            <span className="text-[11px] font-medium text-[var(--app-fg-muted)] whitespace-nowrap">{t.startTime}</span>
            <AppTimeInput
              value={startParts.time}
              onValueChange={handleStartTimeChange}
              showSeconds={showSeconds}
              disabled={disabled}
              ariaLabel={t.startTime}
            />
          </div>
          <div className="flex items-center justify-between gap-2 sm:justify-start">
            <span className="text-[11px] font-medium text-[var(--app-fg-muted)] whitespace-nowrap">{t.endTime}</span>
            <AppTimeInput
              value={endParts.time}
              onValueChange={handleEndTimeChange}
              showSeconds={showSeconds}
              disabled={disabled}
              ariaLabel={t.endTime}
            />
          </div>
        </div>

        {isInvalidOrder && (
          <p role="alert" data-testid="date-time-range-error" className="m-0 text-xs text-[var(--app-danger)]">
            {t.invalidOrder}
          </p>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--app-border)] pt-2.5">
          <span
            data-testid="date-time-range-summary"
            className="min-w-0 truncate font-mono text-[11px] tabular-nums text-[var(--app-fg-muted)]"
          >
            {previewText || t.selectRange}
          </span>
          <div className="ml-auto flex items-center gap-1.5 shrink-0">
            {clearable && hasWorkingValue && !disabled && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-7 px-2 text-xs"
                onClick={() => {
                  setHoveredIso(null)
                  updateWorking((prev) => ({ start: null, end: null, mode: prev.mode ?? internalMode }))
                }}
              >
                {messages.common.clear}
              </Button>
            )}
            {commitMode === 'apply' && (
              <>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-7 px-2.5 text-xs"
                  onClick={() => onClose?.()}
                >
                  {messages.common.cancel}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  disabled={disabled || isInvalidOrder}
                  className="h-7 px-2.5 text-xs"
                  onClick={() => {
                    onValueChange(workingValue)
                    onClose?.()
                  }}
                >
                  {messages.common.apply}
                </Button>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
