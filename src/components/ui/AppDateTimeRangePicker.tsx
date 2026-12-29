import { useCallback, useMemo, useState } from 'react'
import { Globe, X } from 'lucide-react'
import { browserTimezone, formatDateTime, isValidTimezone } from '../../format/index.js'
import { cn } from '../../lib/cn.js'
import { useWorkbenchUi } from '../../provider/WorkbenchUiProvider.js'
import { AppDateRangePicker, type DateRangePreset, type DateRangeValue } from './AppDateRangePicker.js'
import { AppSegmentedControl } from './AppSegmentedControl.js'
import { AppTimeInput } from './AppTimeInput.js'
import { Badge } from './Badge.js'
import { Button } from './Button.js'

export type DateTimeRangeTimezoneMode = 'local' | 'utc'

export interface DateTimeRangeValue {
  /** ISO-8601 UTC timestamp (`YYYY-MM-DDTHH:mm:ss.sssZ`) or `null`. */
  start: string | null
  /** ISO-8601 UTC timestamp (`YYYY-MM-DDTHH:mm:ss.sssZ`) or `null`. */
  end: string | null
  /** Active timezone editing/display mode (`'local'` or `'utc'`). */
  mode?: DateTimeRangeTimezoneMode
}

export interface DateTimeRangePreset {
  key: string
  label: string
  range: DateTimeRangeValue
}

export interface AppDateTimeRangePickerProps {
  value: DateTimeRangeValue
  onValueChange: (next: DateTimeRangeValue) => void
  /** Default timezone editing mode when `value.mode` is omitted. Defaults to `'local'`. */
  defaultMode?: DateTimeRangeTimezoneMode
  /** Allow switching between Local and UTC interpretation. Defaults to `true`. */
  allowModeToggle?: boolean
  /** Include seconds in time inputs (`HH:MM:SS`). Defaults to `false`. */
  showSeconds?: boolean
  /** Optional lower calendar date bound (`YYYY-MM-DD`). */
  minDate?: string
  /** Optional upper calendar date bound (`YYYY-MM-DD`). */
  maxDate?: string
  /** Optional quick-pick presets. */
  presets?: readonly DateTimeRangePreset[]
  clearable?: boolean
  disabled?: boolean
  /** Explicit IANA timezone label for Local mode (defaults to runtime `browserTimezone()`). */
  timeZone?: string
  ariaLabel?: string
  className?: string
}

function pad2(n: number): string {
  return String(Math.max(0, Math.floor(n))).padStart(2, '0')
}

/**
 * Splits an ISO-8601 timestamp into `{ date: 'YYYY-MM-DD', time: 'HH:MM' | 'HH:MM:SS' }`
 * in either local wall-clock time or UTC.
 */
export function splitDateTimeIso(
  iso: string | null | undefined,
  mode: DateTimeRangeTimezoneMode,
  showSeconds = false,
): { date: string | null; time: string } {
  if (!iso) {
    return { date: null, time: showSeconds ? '00:00:00' : '00:00' }
  }
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) {
    return { date: null, time: showSeconds ? '00:00:00' : '00:00' }
  }
  const year = mode === 'utc' ? d.getUTCFullYear() : d.getFullYear()
  const month = mode === 'utc' ? d.getUTCMonth() + 1 : d.getMonth() + 1
  const day = mode === 'utc' ? d.getUTCDate() : d.getDate()
  const hours = mode === 'utc' ? d.getUTCHours() : d.getHours()
  const minutes = mode === 'utc' ? d.getUTCMinutes() : d.getMinutes()
  const seconds = mode === 'utc' ? d.getUTCSeconds() : d.getSeconds()

  const date = `${String(year).padStart(4, '0')}-${pad2(month)}-${pad2(day)}`
  const time = showSeconds ? `${pad2(hours)}:${pad2(minutes)}:${pad2(seconds)}` : `${pad2(hours)}:${pad2(minutes)}`
  return { date, time }
}

/**
 * Composes a calendar date (`YYYY-MM-DD`) and time (`HH:MM` or `HH:MM:SS`) into a canonical
 * ISO-8601 UTC timestamp (`Date.prototype.toISOString()`), interpreting the inputs as either
 * local wall-clock time or UTC.
 */
export function composeDateTimeIso(
  dateIso: string | null | undefined,
  timeText: string,
  mode: DateTimeRangeTimezoneMode,
): string | null {
  if (!dateIso) return null
  const dateMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateIso.trim())
  if (!dateMatch) return null
  const year = Number(dateMatch[1])
  const month = Number(dateMatch[2]) - 1
  const day = Number(dateMatch[3])

  const timeMatch = /^(\d{1,2}):(\d{1,2})(?::(\d{1,2}))?$/.exec(timeText.trim())
  const hours = timeMatch ? Number(timeMatch[1]) : 0
  const minutes = timeMatch ? Number(timeMatch[2]) : 0
  const seconds = timeMatch && timeMatch[3] !== undefined ? Number(timeMatch[3]) : 0

  const date =
    mode === 'utc'
      ? new Date(Date.UTC(year, month, day, hours, minutes, seconds, 0))
      : new Date(year, month, day, hours, minutes, seconds, 0)
  if (Number.isNaN(date.getTime())) return null
  return date.toISOString()
}

/**
 * Timezone-explicit (Local / UTC toggle) date-time range filter composed from
 * `<AppDateRangePicker />`, `<AppTimeInput />`, and `<AppSegmentedControl />`
 * (zero raw `<input type="datetime-local">` controls).
 */
export function AppDateTimeRangePicker({
  value,
  onValueChange,
  defaultMode = 'local',
  allowModeToggle = true,
  showSeconds = false,
  minDate,
  maxDate,
  presets,
  clearable = true,
  disabled = false,
  timeZone,
  ariaLabel,
  className,
}: AppDateTimeRangePickerProps) {
  const { locale, messages } = useWorkbenchUi()
  const t = messages.dateTimeRange
  const [internalMode, setInternalMode] = useState<DateTimeRangeTimezoneMode>(value.mode ?? defaultMode)
  const mode: DateTimeRangeTimezoneMode = value.mode ?? internalMode

  const localTz = useMemo(() => {
    if (timeZone && isValidTimezone(timeZone)) return timeZone.trim()
    return browserTimezone()
  }, [timeZone])

  const effectiveTz = mode === 'utc' ? 'UTC' : localTz

  const startParts = useMemo(() => splitDateTimeIso(value.start, mode, showSeconds), [value.start, mode, showSeconds])
  const endParts = useMemo(() => splitDateTimeIso(value.end, mode, showSeconds), [value.end, mode, showSeconds])

  const dateRangeValue: DateRangeValue = useMemo(
    () => ({ start: startParts.date, end: endParts.date }),
    [startParts.date, endParts.date],
  )

  const datePresets: readonly DateRangePreset[] | undefined = useMemo(() => {
    if (!presets || presets.length === 0) return undefined
    return presets.map((preset) => ({
      key: preset.key,
      label: preset.label,
      range: {
        start: splitDateTimeIso(preset.range.start, mode, showSeconds).date,
        end: splitDateTimeIso(preset.range.end, mode, showSeconds).date,
      },
    }))
  }, [mode, presets, showSeconds])

  const handleDateRangeChange = useCallback(
    (nextRange: DateRangeValue) => {
      const startTime = value.start ? startParts.time : showSeconds ? '00:00:00' : '00:00'
      const endTime = value.end ? endParts.time : showSeconds ? '23:59:59' : '23:59'
      onValueChange({
        start: composeDateTimeIso(nextRange.start, startTime, mode),
        end: composeDateTimeIso(nextRange.end, endTime, mode),
        mode,
      })
    },
    [endParts.time, mode, onValueChange, showSeconds, startParts.time, value.end, value.start],
  )

  const handleStartTimeChange = useCallback(
    (nextTime: string) => {
      if (!startParts.date) return
      onValueChange({
        start: composeDateTimeIso(startParts.date, nextTime, mode),
        end: value.end,
        mode,
      })
    },
    [mode, onValueChange, startParts.date, value.end],
  )

  const handleEndTimeChange = useCallback(
    (nextTime: string) => {
      if (!endParts.date) return
      onValueChange({
        start: value.start,
        end: composeDateTimeIso(endParts.date, nextTime, mode),
        mode,
      })
    },
    [endParts.date, mode, onValueChange, value.start],
  )

  const handleModeChange = useCallback(
    (nextMode: DateTimeRangeTimezoneMode) => {
      setInternalMode(nextMode)
      onValueChange({
        start: value.start,
        end: value.end,
        mode: nextMode,
      })
    },
    [onValueChange, value.end, value.start],
  )

  const isInvalidOrder = useMemo(() => {
    if (!value.start || !value.end) return false
    return Date.parse(value.end) < Date.parse(value.start)
  }, [value.end, value.start])

  const formattedSummary = useMemo(() => {
    if (!value.start && !value.end) return null
    const fmt = (iso: string | null) =>
      iso ? formatDateTime(new Date(iso), { locale, timeZone: effectiveTz, includeSeconds: showSeconds }) : '…'
    return `${fmt(value.start)} – ${fmt(value.end)}`
  }, [effectiveTz, locale, showSeconds, value.end, value.start])

  const hasValue = Boolean(value.start || value.end)

  return (
    <div
      role="group"
      aria-label={ariaLabel ?? t.timezoneModeLabel}
      data-testid="date-time-range-picker"
      data-timezone-mode={mode}
      className={cn(
        'flex flex-col gap-2 rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)] p-3',
        className,
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <AppDateRangePicker
            value={dateRangeValue}
            onValueChange={handleDateRangeChange}
            minDate={minDate}
            maxDate={maxDate}
            presets={datePresets}
            clearable={false}
            disabled={disabled}
            timeZone={effectiveTz}
            showTimezoneBadge
            ariaLabel={ariaLabel}
          />
          <Badge variant="neutral" data-testid="date-time-range-tz-badge" className="text-[11px]">
            <Globe className="h-3 w-3" aria-hidden="true" />
            <span>{effectiveTz}</span>
          </Badge>
        </div>

        <div className="flex items-center gap-1.5">
          {allowModeToggle && (
            <AppSegmentedControl<DateTimeRangeTimezoneMode>
              size="sm"
              ariaLabel={t.timezoneModeLabel}
              value={mode}
              onValueChange={handleModeChange}
              options={[
                { value: 'local', label: t.modeLocal, disabled },
                { value: 'utc', label: t.modeUtc, disabled },
              ]}
            />
          )}
          {clearable && hasValue && !disabled && (
            <Button
              type="button"
              variant="ghost"
              size="iconSm"
              aria-label={messages.common.clear}
              data-testid="date-time-range-clear"
              onClick={() => onValueChange({ start: null, end: null, mode })}
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </Button>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <div className="inline-flex items-center gap-2">
          <span className="text-xs text-[var(--app-fg-muted)]">{t.startTime}</span>
          <AppTimeInput
            value={startParts.time}
            onValueChange={handleStartTimeChange}
            showSeconds={showSeconds}
            disabled={disabled || !startParts.date}
            ariaLabel={t.startTime}
          />
        </div>
        <div className="inline-flex items-center gap-2">
          <span className="text-xs text-[var(--app-fg-muted)]">{t.endTime}</span>
          <AppTimeInput
            value={endParts.time}
            onValueChange={handleEndTimeChange}
            showSeconds={showSeconds}
            disabled={disabled || !endParts.date}
            ariaLabel={t.endTime}
          />
        </div>
      </div>

      {presets && presets.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          {presets.map((preset) => (
            <Button
              key={preset.key}
              type="button"
              size="sm"
              variant="outline"
              disabled={disabled}
              onClick={() => onValueChange({ ...preset.range, mode: preset.range.mode ?? mode })}
              className="h-7 px-2 text-xs"
            >
              {preset.label}
            </Button>
          ))}
        </div>
      )}

      {formattedSummary && (
        <p data-testid="date-time-range-summary" className="m-0 font-mono text-[11px] text-[var(--app-fg-muted)]">
          {formattedSummary} ({effectiveTz})
        </p>
      )}

      {isInvalidOrder && (
        <p role="alert" data-testid="date-time-range-error" className="m-0 text-xs text-[var(--app-danger)]">
          {t.invalidOrder}
        </p>
      )}
    </div>
  )
}
