import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { Clock, Globe } from 'lucide-react'
import { browserTimezone, formatDateTime, formatTimeOnly, isValidTimezone } from '../../format/index.js'
import { cn } from '../../lib/cn.js'
import { useWorkbenchUi } from '../../provider/WorkbenchUiProvider.js'

export interface AppTimeInputProps {
  /** Time value in `'HH:MM'` or `'HH:MM:SS'` 24-hour format. */
  value: string
  onValueChange: (value: string) => void
  /** Include seconds segment (`HH:MM:SS`). Defaults to `false`. */
  showSeconds?: boolean
  /** Minute increment for `ArrowUp`/`ArrowDown`. Defaults to `1`. */
  minuteStep?: number
  disabled?: boolean
  /** Optional explicit IANA timezone (never hardcoded; falls back to runtime `browserTimezone()`). */
  timeZone?: string
  /** Optional reference date (`YYYY-MM-DD` or `Date`) used when computing the local/timezone preview. */
  referenceDate?: string | Date
  /** Show a formatted preview badge/hint using `formatTimeOnly` / `formatDateTime`. Defaults to `false`. */
  showLocalPreview?: boolean
  /** Accessible group label. */
  ariaLabel?: string
  hoursAriaLabel?: string
  minutesAriaLabel?: string
  secondsAriaLabel?: string
  className?: string
}

interface ParsedTime {
  hours: number
  minutes: number
  seconds: number
  valid: boolean
}

function pad2(n: number): string {
  return String(Math.max(0, Math.floor(n))).padStart(2, '0')
}

function parseTimeString(raw: string): ParsedTime {
  const trimmed = raw.trim()
  const match = /^(\d{1,2}):(\d{1,2})(?::(\d{1,2}))?$/.exec(trimmed)
  if (!match) return { hours: 0, minutes: 0, seconds: 0, valid: false }
  const hours = Number(match[1])
  const minutes = Number(match[2])
  const seconds = match[3] !== undefined ? Number(match[3]) : 0
  const valid =
    Number.isInteger(hours) &&
    hours >= 0 &&
    hours <= 23 &&
    Number.isInteger(minutes) &&
    minutes >= 0 &&
    minutes <= 59 &&
    Number.isInteger(seconds) &&
    seconds >= 0 &&
    seconds <= 59
  return {
    hours: valid ? hours : 0,
    minutes: valid ? minutes : 0,
    seconds: valid ? seconds : 0,
    valid,
  }
}

function formatSegments(hours: number, minutes: number, seconds: number, showSeconds: boolean): string {
  return showSeconds ? `${pad2(hours)}:${pad2(minutes)}:${pad2(seconds)}` : `${pad2(hours)}:${pad2(minutes)}`
}

function wrapValue(val: number, maxExclusive: number): number {
  return ((val % maxExclusive) + maxExclusive) % maxExclusive
}

function buildReferenceDate(hours: number, minutes: number, seconds: number, referenceDate?: string | Date): Date {
  if (referenceDate instanceof Date && !Number.isNaN(referenceDate.getTime())) {
    return new Date(
      referenceDate.getFullYear(),
      referenceDate.getMonth(),
      referenceDate.getDate(),
      hours,
      minutes,
      seconds,
    )
  }
  if (typeof referenceDate === 'string') {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(referenceDate.trim())
    if (match) {
      return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]), hours, minutes, seconds)
    }
  }
  const now = new Date()
  return new Date(now.getFullYear(), now.getMonth(), now.getDate(), hours, minutes, seconds)
}

/**
 * Accessible segmented `HH:MM(:SS)` time input (zero raw `<input type="time">`) with
 * `spinbutton` keyboard stepping, validation feedback, and optional timezone/local preview
 * powered by `@gewuyou/gkit-ui/format`.
 */
export function AppTimeInput({
  value,
  onValueChange,
  showSeconds = false,
  minuteStep = 1,
  disabled = false,
  timeZone,
  referenceDate,
  showLocalPreview = false,
  ariaLabel = 'Time',
  hoursAriaLabel = 'Hours',
  minutesAriaLabel = 'Minutes',
  secondsAriaLabel = 'Seconds',
  className,
}: AppTimeInputProps) {
  const { locale } = useWorkbenchUi()
  const parsed = useMemo(() => parseTimeString(value), [value])

  const [hourText, setHourText] = useState(() => pad2(parsed.hours))
  const [minuteText, setMinuteText] = useState(() => pad2(parsed.minutes))
  const [secondText, setSecondText] = useState(() => pad2(parsed.seconds))
  const [invalidSegment, setInvalidSegment] = useState<boolean>(false)

  const hourRef = useRef<HTMLInputElement | null>(null)
  const minuteRef = useRef<HTMLInputElement | null>(null)
  const secondRef = useRef<HTMLInputElement | null>(null)

  useEffect(() => {
    setHourText(pad2(parsed.hours))
    setMinuteText(pad2(parsed.minutes))
    setSecondText(pad2(parsed.seconds))
    setInvalidSegment(!parsed.valid && value.trim().length > 0)
  }, [parsed.hours, parsed.minutes, parsed.seconds, parsed.valid, value])

  const emitTime = useCallback(
    (h: number, m: number, s: number) => {
      setInvalidSegment(false)
      onValueChange(formatSegments(h, m, s, showSeconds))
    },
    [onValueChange, showSeconds],
  )

  const commitSegmentText = useCallback(
    (segment: 'h' | 'm' | 's', raw: string) => {
      const cleaned = raw.trim()
      if (cleaned === '') {
        setHourText(pad2(parsed.hours))
        setMinuteText(pad2(parsed.minutes))
        setSecondText(pad2(parsed.seconds))
        setInvalidSegment(false)
        return
      }
      const num = Number(cleaned)
      const maxVal = segment === 'h' ? 23 : 59
      if (!Number.isInteger(num) || num < 0 || num > maxVal) {
        setInvalidSegment(true)
        return
      }
      const nextH = segment === 'h' ? num : parsed.hours
      const nextM = segment === 'm' ? num : parsed.minutes
      const nextS = segment === 's' ? num : parsed.seconds
      setHourText(pad2(nextH))
      setMinuteText(pad2(nextM))
      setSecondText(pad2(nextS))
      emitTime(nextH, nextM, nextS)
    },
    [emitTime, parsed.hours, parsed.minutes, parsed.seconds],
  )

  const handleSegmentKeyDown = (segment: 'h' | 'm' | 's', event: KeyboardEvent<HTMLInputElement>) => {
    if (disabled) return
    const safeMinuteStep = Math.max(1, minuteStep)

    if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
      event.preventDefault()
      const dir = event.key === 'ArrowUp' ? 1 : -1
      if (segment === 'h') {
        const delta = event.shiftKey ? 4 : 1
        emitTime(wrapValue(parsed.hours + dir * delta, 24), parsed.minutes, parsed.seconds)
      } else if (segment === 'm') {
        const delta = event.shiftKey ? Math.max(5, safeMinuteStep * 5) : safeMinuteStep
        emitTime(parsed.hours, wrapValue(parsed.minutes + dir * delta, 60), parsed.seconds)
      } else {
        const delta = event.shiftKey ? 5 : 1
        emitTime(parsed.hours, parsed.minutes, wrapValue(parsed.seconds + dir * delta, 60))
      }
    } else if (event.key === 'ArrowRight') {
      if (segment === 'h') {
        event.preventDefault()
        minuteRef.current?.focus()
        minuteRef.current?.select()
      } else if (segment === 'm' && showSeconds) {
        event.preventDefault()
        secondRef.current?.focus()
        secondRef.current?.select()
      }
    } else if (event.key === 'ArrowLeft') {
      if (segment === 's') {
        event.preventDefault()
        minuteRef.current?.focus()
        minuteRef.current?.select()
      } else if (segment === 'm') {
        event.preventDefault()
        hourRef.current?.focus()
        hourRef.current?.select()
      }
    } else if (event.key === 'Enter') {
      event.preventDefault()
      commitSegmentText(segment, event.currentTarget.value)
    }
  }

  const effectiveTimeZone = useMemo(() => {
    if (timeZone && isValidTimezone(timeZone)) return timeZone.trim()
    return browserTimezone()
  }, [timeZone])

  const previewText = useMemo(() => {
    if (!showLocalPreview && !timeZone) return null
    const date = buildReferenceDate(parsed.hours, parsed.minutes, parsed.seconds, referenceDate)
    const formatted = referenceDate
      ? formatDateTime(date, { locale, timeZone: effectiveTimeZone, includeSeconds: showSeconds })
      : formatTimeOnly(date, { locale, timeZone: effectiveTimeZone, includeSeconds: showSeconds })
    return `${formatted} (${effectiveTimeZone})`
  }, [
    effectiveTimeZone,
    locale,
    parsed.hours,
    parsed.minutes,
    parsed.seconds,
    referenceDate,
    showLocalPreview,
    showSeconds,
    timeZone,
  ])

  const segmentClass =
    'w-8 rounded-md bg-transparent py-1 text-center font-mono text-sm tabular-nums text-[var(--app-fg)] focus:bg-[var(--app-primary-soft)] focus:text-[var(--app-primary-text)] focus:outline-none disabled:opacity-50'

  return (
    <div className={cn('inline-flex flex-col gap-1', className)}>
      <div
        role="group"
        aria-label={ariaLabel}
        data-invalid={invalidSegment ? 'true' : undefined}
        className={cn(
          'inline-flex h-9 items-center gap-0.5 rounded-lg border bg-[var(--app-surface)] px-2.5 shadow-2xs transition-colors focus-within:ring-2 focus-within:ring-[var(--app-ring)]',
          invalidSegment
            ? 'border-[var(--app-danger)] focus-within:border-[var(--app-danger)]'
            : 'border-[var(--app-border-control)] focus-within:border-[var(--app-primary)]',
          disabled && 'opacity-50',
        )}
      >
        <Clock className="mr-1 h-3.5 w-3.5 shrink-0 text-[var(--app-fg-muted)]" aria-hidden="true" />
        <input
          ref={hourRef}
          type="text"
          inputMode="numeric"
          role="spinbutton"
          aria-label={hoursAriaLabel}
          aria-valuemin={0}
          aria-valuemax={23}
          aria-valuenow={parsed.hours}
          aria-invalid={invalidSegment || undefined}
          disabled={disabled}
          maxLength={2}
          value={hourText}
          onFocus={(e) => e.currentTarget.select()}
          onChange={(e) => {
            const next = e.target.value.replace(/[^\d]/g, '').slice(0, 2)
            setHourText(next)
            if (next.length === 2) {
              const num = Number(next)
              if (num >= 0 && num <= 23) {
                emitTime(num, parsed.minutes, parsed.seconds)
                minuteRef.current?.focus()
                minuteRef.current?.select()
              } else {
                setInvalidSegment(true)
              }
            }
          }}
          onBlur={(e) => commitSegmentText('h', e.currentTarget.value)}
          onKeyDown={(e) => handleSegmentKeyDown('h', e)}
          className={segmentClass}
        />

        <span aria-hidden="true" className="font-mono text-sm text-[var(--app-fg-faint)]">
          :
        </span>

        <input
          ref={minuteRef}
          type="text"
          inputMode="numeric"
          role="spinbutton"
          aria-label={minutesAriaLabel}
          aria-valuemin={0}
          aria-valuemax={59}
          aria-valuenow={parsed.minutes}
          aria-invalid={invalidSegment || undefined}
          disabled={disabled}
          maxLength={2}
          value={minuteText}
          onFocus={(e) => e.currentTarget.select()}
          onChange={(e) => {
            const next = e.target.value.replace(/[^\d]/g, '').slice(0, 2)
            setMinuteText(next)
            if (next.length === 2) {
              const num = Number(next)
              if (num >= 0 && num <= 59) {
                emitTime(parsed.hours, num, parsed.seconds)
                if (showSeconds) {
                  secondRef.current?.focus()
                  secondRef.current?.select()
                }
              } else {
                setInvalidSegment(true)
              }
            }
          }}
          onBlur={(e) => commitSegmentText('m', e.currentTarget.value)}
          onKeyDown={(e) => handleSegmentKeyDown('m', e)}
          className={segmentClass}
        />

        {showSeconds && (
          <>
            <span aria-hidden="true" className="font-mono text-sm text-[var(--app-fg-faint)]">
              :
            </span>
            <input
              ref={secondRef}
              type="text"
              inputMode="numeric"
              role="spinbutton"
              aria-label={secondsAriaLabel}
              aria-valuemin={0}
              aria-valuemax={59}
              aria-valuenow={parsed.seconds}
              aria-invalid={invalidSegment || undefined}
              disabled={disabled}
              maxLength={2}
              value={secondText}
              onFocus={(e) => e.currentTarget.select()}
              onChange={(e) => {
                const next = e.target.value.replace(/[^\d]/g, '').slice(0, 2)
                setSecondText(next)
                if (next.length === 2) {
                  const num = Number(next)
                  if (num >= 0 && num <= 59) {
                    emitTime(parsed.hours, parsed.minutes, num)
                  } else {
                    setInvalidSegment(true)
                  }
                }
              }}
              onBlur={(e) => commitSegmentText('s', e.currentTarget.value)}
              onKeyDown={(e) => handleSegmentKeyDown('s', e)}
              className={segmentClass}
            />
          </>
        )}
      </div>

      {previewText && (
        <div
          data-slot="time-preview"
          className="inline-flex items-center gap-1.5 text-[11px] tabular-nums text-[var(--app-fg-muted)]"
        >
          <Globe className="h-3 w-3 shrink-0 text-[var(--app-fg-faint)]" aria-hidden="true" />
          <span>{previewText}</span>
        </div>
      )}
    </div>
  )
}
