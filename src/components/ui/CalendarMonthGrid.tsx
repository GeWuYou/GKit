import { useCallback, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { formatDateOnly, formatWeekdayLabels } from '../../format/index.js'
import { cn } from '../../lib/cn.js'
import { useWorkbenchUi } from '../../provider/WorkbenchUiProvider.js'
import { Button } from './Button.js'
import {
  addDays,
  addMonths,
  buildMonthGrid,
  formatMonthHeaderLabel,
  getWeekEndIso,
  getWeekStartIso,
  isoToUtcDate,
  parseIsoDate,
  stepCalendarMonth,
  todayIso,
  type CalendarMonthView,
} from './dateCalendarModel.js'

export interface CalendarMonthGridProps {
  view: CalendarMonthView
  onViewChange: (next: CalendarMonthView) => void
  startDate: string | null
  endDate: string | null
  onSelectDate: (iso: string) => void
  minDate?: string
  maxDate?: string
  disabled?: boolean
  weekdayLabels?: readonly [string, string, string, string, string, string, string]
  focusedIso?: string
  onFocusedIsoChange?: (iso: string) => void
  hoveredIso?: string | null
  onHoveredIsoChange?: (iso: string | null) => void
  /** Optional right-side header controls (e.g. timezone mode toggle). */
  headerTrailing?: ReactNode
  /** Hide the built-in month navigation header when caller provides a custom header. */
  hideHeader?: boolean
  className?: string
}

/**
 * Reusable accessible single-month calendar grid with range highlight, hover preview,
 * and keyboard Arrow / PageUp / PageDown / Home / End navigation.
 */
export function CalendarMonthGrid({
  view,
  onViewChange,
  startDate,
  endDate,
  onSelectDate,
  minDate,
  maxDate,
  disabled = false,
  weekdayLabels,
  focusedIso: controlledFocusedIso,
  onFocusedIsoChange,
  hoveredIso: controlledHoveredIso,
  onHoveredIsoChange,
  headerTrailing,
  hideHeader = false,
  className,
}: CalendarMonthGridProps) {
  const { locale, messages } = useWorkbenchUi()
  const [internalFocusedIso, setInternalFocusedIso] = useState<string>(() => startDate ?? todayIso())
  const [internalHoveredIso, setInternalHoveredIso] = useState<string | null>(null)
  const cellButtonRefs = useRef<Map<string, HTMLButtonElement>>(new Map())

  const activeFocusedIso = controlledFocusedIso ?? internalFocusedIso
  const activeHoveredIso = controlledHoveredIso !== undefined ? controlledHoveredIso : internalHoveredIso

  const setFocusedIso = useCallback(
    (next: string) => {
      if (controlledFocusedIso === undefined) setInternalFocusedIso(next)
      onFocusedIsoChange?.(next)
    },
    [controlledFocusedIso, onFocusedIsoChange],
  )

  const setHoveredIso = useCallback(
    (next: string | null) => {
      if (controlledHoveredIso === undefined) setInternalHoveredIso(next)
      onHoveredIsoChange?.(next)
    },
    [controlledHoveredIso, onHoveredIsoChange],
  )

  const resolvedWeekdays = useMemo(() => weekdayLabels ?? formatWeekdayLabels(locale, 'short'), [locale, weekdayLabels])
  const monthRows = useMemo(
    () => buildMonthGrid(view.year, view.month, minDate, maxDate),
    [view.year, view.month, minDate, maxDate],
  )
  const monthHeaderLabel = formatMonthHeaderLabel(view)

  const stepMonth = useCallback(
    (delta: number) => {
      onViewChange(stepCalendarMonth(view, delta))
      setFocusedIso(addMonths(activeFocusedIso, delta))
    },
    [activeFocusedIso, onViewChange, setFocusedIso, view],
  )

  const focusDate = useCallback(
    (iso: string) => {
      const parsed = parseIsoDate(iso)
      if (!parsed) return
      setFocusedIso(iso)
      onViewChange({ year: parsed.year, month: parsed.month })
      queueMicrotask(() => {
        cellButtonRefs.current.get(iso)?.focus()
      })
    },
    [onViewChange, setFocusedIso],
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
      focusDate(getWeekStartIso(iso))
    } else if (event.key === 'End') {
      event.preventDefault()
      focusDate(getWeekEndIso(iso))
    }
  }

  const previewBounds = useMemo(() => {
    if (!startDate || endDate || !activeHoveredIso) return null
    return activeHoveredIso < startDate
      ? { start: activeHoveredIso, end: startDate }
      : { start: startDate, end: activeHoveredIso }
  }, [activeHoveredIso, endDate, startDate])

  return (
    <div className={cn('space-y-2.5', className)}>
      {!hideHeader && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className={cn('flex items-center gap-1', !headerTrailing && 'w-full justify-between')}>
            <Button
              type="button"
              variant="ghost"
              size="iconSm"
              disabled={disabled}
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
              disabled={disabled}
              aria-label={messages.dateRange.nextMonth}
              onClick={() => stepMonth(1)}
            >
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </Button>
          </div>
          {headerTrailing}
        </div>
      )}

      <div role="grid" aria-label={monthHeaderLabel} className="space-y-1" onMouseLeave={() => setHoveredIso(null)}>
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
              const isStart = startDate === cell.iso
              const isEnd = endDate === cell.iso
              const isInRange = Boolean(startDate && endDate && cell.iso > startDate && cell.iso < endDate)
              const isInPreview = Boolean(
                previewBounds && cell.iso >= previewBounds.start && cell.iso <= previewBounds.end,
              )
              const isFocused = activeFocusedIso === cell.iso
              const cellDate = isoToUtcDate(cell.iso)
              const cellAriaLabel = cellDate ? formatDateOnly(cellDate, { locale, timeZone: 'UTC' }) : cell.iso
              const cellDisabled = disabled || cell.disabled

              return (
                <div key={cell.iso} role="gridcell" className="flex items-center justify-center">
                  <button
                    ref={(node) => {
                      if (node) cellButtonRefs.current.set(cell.iso, node)
                      else cellButtonRefs.current.delete(cell.iso)
                    }}
                    type="button"
                    disabled={cellDisabled}
                    tabIndex={isFocused ? 0 : -1}
                    aria-label={cellAriaLabel}
                    aria-pressed={isStart || isEnd}
                    data-date={cell.iso}
                    data-range-start={isStart ? 'true' : undefined}
                    data-range-end={isEnd ? 'true' : undefined}
                    data-in-range={isInRange ? 'true' : undefined}
                    data-in-preview={isInPreview ? 'true' : undefined}
                    onClick={() => onSelectDate(cell.iso)}
                    onMouseEnter={() => {
                      if (!cellDisabled && startDate && !endDate) {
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
                      (isStart || isEnd) && 'bg-[var(--app-primary)] font-semibold text-[var(--app-on-primary)]',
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
    </div>
  )
}
