import { useCallback, useMemo, useState } from 'react'
import { Calendar, X } from 'lucide-react'
import { browserTimezone, isValidTimezone } from '../../format/index.js'
import { useMediaQuery } from '../../hooks/useMediaQuery.js'
import { cn } from '../../lib/cn.js'
import { useWorkbenchUi } from '../../provider/WorkbenchUiProvider.js'
import { Popover, PopoverContent, PopoverTrigger } from './Controls.js'
import { AppDrawer } from './Dialog.js'
import { composeDateTimeIso, DateTimeRangePopoverContent, splitDateTimeIso } from './DateTimeRangePopoverContent.js'
import {
  formatDateTimeRangeLabel,
  formatShortTimezoneLabel,
  resolveDateTimeRangePreset,
  type DateTimeRangePreset,
  type DateTimeRangeTimezoneMode,
  type DateTimeRangeValue,
  type FormatDateTimeRangeLabelOptions,
} from './dateCalendarModel.js'

export {
  composeDateTimeIso,
  formatDateTimeRangeLabel,
  resolveDateTimeRangePreset,
  splitDateTimeIso,
  type DateTimeRangePreset,
  type DateTimeRangeTimezoneMode,
  type DateTimeRangeValue,
  type FormatDateTimeRangeLabelOptions,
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
  /** Optional quick-pick presets (static ranges or fresh `Date.now()` factories). */
  presets?: readonly DateTimeRangePreset[]
  clearable?: boolean
  disabled?: boolean
  /** Explicit IANA timezone label for Local mode (defaults to runtime `browserTimezone()`). */
  timeZone?: string
  /** Rendering mode: `'popover'` (default single-row `h-9` trigger + floating panel) or `'inline'` (embedded for drawers/cards). */
  variant?: 'popover' | 'inline'
  /** Commit strategy: `'apply'` batches edits until Apply (default for `'popover'`), `'immediate'` emits on each edit (default for `'inline'`). */
  commitMode?: 'apply' | 'immediate'
  /** Custom placeholder when no start/end is selected. */
  placeholder?: string
  /** Stretch trigger or inline container to fill available width. */
  fullWidth?: boolean
  ariaLabel?: string
  className?: string
}

/**
 * Timezone-explicit (Local / UTC toggle) date-time range picker with a single-row `h-9`
 * popover trigger on desktop, bottom `<AppDrawer>` on mobile, zero nested popovers,
 * and an `'inline'` variant for drawers and filter panels.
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
  variant = 'popover',
  commitMode,
  placeholder,
  fullWidth = false,
  ariaLabel,
  className,
}: AppDateTimeRangePickerProps) {
  const { locale, messages } = useWorkbenchUi()
  const t = messages.dateTimeRange
  const isDesktop = useMediaQuery('(min-width: 768px)', true)
  const [open, setOpen] = useState(false)

  const resolvedCommitMode = commitMode ?? (variant === 'inline' ? 'immediate' : 'apply')
  const mode: DateTimeRangeTimezoneMode = value.mode ?? defaultMode

  const localTz = useMemo(() => {
    if (timeZone && isValidTimezone(timeZone)) return timeZone.trim()
    return browserTimezone()
  }, [timeZone])
  const effectiveTz = mode === 'utc' ? 'UTC' : localTz

  const hasValue = Boolean(value.start || value.end)
  const isInvalidValue = Boolean(value.start && value.end && Date.parse(value.end) < Date.parse(value.start))
  const resolvedPlaceholder = placeholder ?? t.selectRange

  const formattedLabel = useMemo(
    () =>
      formatDateTimeRangeLabel(value, {
        locale,
        timeZone: effectiveTz,
        presets,
        includeSeconds: showSeconds,
      }),
    [effectiveTz, locale, presets, showSeconds, value],
  )

  const tzPillLabel = useMemo(() => formatShortTimezoneLabel(mode, effectiveTz, locale), [effectiveTz, locale, mode])

  const handleOpenChange = useCallback(
    (next: boolean) => {
      if (disabled) return
      setOpen(next)
    },
    [disabled],
  )

  const handleQuickClear = useCallback(() => {
    onValueChange({ start: null, end: null, mode })
  }, [mode, onValueChange])

  const panelContent = (
    <DateTimeRangePopoverContent
      value={value}
      onValueChange={onValueChange}
      commitMode={resolvedCommitMode}
      defaultMode={defaultMode}
      allowModeToggle={allowModeToggle}
      showSeconds={showSeconds}
      minDate={minDate}
      maxDate={maxDate}
      presets={presets}
      clearable={clearable}
      disabled={disabled}
      timeZone={timeZone}
      onClose={variant === 'popover' ? () => setOpen(false) : undefined}
    />
  )

  if (variant === 'inline') {
    return (
      <div
        role="group"
        aria-label={ariaLabel ?? t.timezoneModeLabel}
        data-testid="date-time-range-picker"
        data-timezone-mode={mode}
        data-variant="inline"
        className={cn(
          'rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)] min-w-0',
          fullWidth && 'w-full',
          className,
        )}
      >
        {panelContent}
      </div>
    )
  }

  const showClear = clearable && hasValue && !disabled
  const triggerText = formattedLabel || resolvedPlaceholder
  const triggerAriaLabel = ariaLabel
    ? `${ariaLabel}: ${triggerText}`
    : hasValue && resolvedPlaceholder
      ? `${resolvedPlaceholder}: ${triggerText}`
      : undefined

  const triggerButton = (
    <button
      type="button"
      disabled={disabled}
      data-action-layout="block"
      aria-label={triggerAriaLabel}
      aria-haspopup="dialog"
      aria-expanded={open}
      data-testid="date-time-range-trigger"
      onClick={isDesktop ? undefined : () => handleOpenChange(true)}
      className={cn(
        'inline-flex h-9 items-center gap-2 border border-[var(--app-border-control)] bg-[var(--app-surface)] px-3 text-left text-[var(--app-fg)] shadow-2xs transition-colors hover:bg-[var(--app-surface-hover)] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--app-ring)] focus-visible:border-[var(--app-primary)] disabled:pointer-events-none disabled:opacity-50',
        showClear ? 'rounded-l-lg rounded-r-none border-r-0' : 'rounded-lg',
        fullWidth ? 'flex-1 min-w-0' : 'min-w-[13rem] max-w-[22rem]',
        isInvalidValue && 'border-[var(--app-danger)]',
      )}
    >
      <Calendar className="h-4 w-4 shrink-0 text-[var(--app-fg-muted)]" aria-hidden="true" />
      <span
        className={cn(
          'min-w-0 flex-1 truncate text-xs sm:text-sm tabular-nums',
          !hasValue && 'text-[var(--app-fg-faint)]',
        )}
      >
        {triggerText}
      </span>
      {(allowModeToggle || hasValue) && (
        <span
          data-testid="date-time-range-tz-pill"
          className="shrink-0 rounded bg-[var(--app-surface-muted)] px-1.5 py-0.5 font-mono text-[10px] font-medium text-[var(--app-fg-muted)]"
        >
          {tzPillLabel}
        </span>
      )}
    </button>
  )

  return (
    <div
      data-testid="date-time-range-picker"
      data-timezone-mode={mode}
      data-variant="popover"
      className={cn('inline-flex items-center', fullWidth && 'w-full', className)}
    >
      {isDesktop ? (
        <Popover open={open} onOpenChange={handleOpenChange}>
          <PopoverTrigger asChild>{triggerButton}</PopoverTrigger>
          <PopoverContent align="start" className="w-auto max-w-[calc(100vw-2rem)] p-0">
            {panelContent}
          </PopoverContent>
        </Popover>
      ) : (
        <>
          {triggerButton}
          <AppDrawer
            open={open}
            onOpenChange={handleOpenChange}
            side="bottom"
            title={ariaLabel ?? t.selectRange}
            bodyClassName="p-0"
          >
            {panelContent}
          </AppDrawer>
        </>
      )}

      {showClear && (
        <button
          type="button"
          data-testid="date-time-range-clear"
          aria-label={messages.common.clear}
          onClick={handleQuickClear}
          className={cn(
            'inline-flex h-9 w-8 shrink-0 items-center justify-center rounded-r-lg border border-[var(--app-border-control)] bg-[var(--app-surface)] text-[var(--app-fg-muted)] shadow-2xs transition-colors hover:bg-[var(--app-surface-muted)] hover:text-[var(--app-fg)] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--app-ring)]',
            isInvalidValue && 'border-[var(--app-danger)]',
          )}
        >
          <X className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      )}
    </div>
  )
}
