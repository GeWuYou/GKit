import { useCallback, useEffect, useId, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { ArrowLeft, ChevronRight, X } from 'lucide-react'
import { cn, formatNumber } from '../../lib/cn.js'
import { formatUiMessage, useWorkbenchUi } from '../../provider/WorkbenchUiProvider.js'
import { AppCheckbox } from '../ui/AppCheckbox.js'
import { AppDateRangePicker } from '../ui/AppDateRangePicker.js'
import { AppDateTimeRangePicker } from '../ui/AppDateTimeRangePicker.js'
import { AppScrollArea } from '../ui/AppScrollArea.js'
import { AppSelect } from '../ui/AppSelect.js'
import { Button } from '../ui/Button.js'
import { Input, Popover, PopoverContent, PopoverTrigger } from '../ui/Controls.js'
import { AdaptiveFilterSearchInput, AdaptiveFilterTriggerButton } from './AppAppliedFilters.js'
import {
  filterAdaptiveOptions,
  filterFieldsByQuery,
  formatAdaptiveFilterValue,
  getAdaptiveFilterResetValue,
  groupFilterFields,
  isAdaptiveFilterActive,
  parseDateRangeFilterValue,
  parseDateTimeRangeFilterValue,
  serializeDateRangeFilterValue,
  serializeDateTimeRangeFilterValue,
  type AdaptiveFilterField,
  type AdaptiveFilterValue,
} from './adaptiveFilterModel.js'

export { AdaptiveFilterSearchInput, AdaptiveFilterTriggerButton }

export function AdaptiveFilterFieldControl({
  field,
  value,
  onChange,
  inPanel = false,
  optionQuery = '',
}: {
  field: AdaptiveFilterField
  value: AdaptiveFilterValue
  onChange: (value: AdaptiveFilterValue) => void
  inPanel?: boolean
  optionQuery?: string
}) {
  const { messages } = useWorkbenchUi()
  const control = field.control ?? 'select'

  if (control === 'custom' && field.renderField) return <>{field.renderField({ field, value, onChange, inPanel })}</>

  if (control === 'datetime-range' || control === 'date-range') {
    const common = {
      variant: (inPanel ? 'inline' : 'popover') as 'inline' | 'popover',
      minDate: field.minDate,
      maxDate: field.maxDate,
      timeZone: field.timeZone,
      placeholder: field.placeholder ?? field.label,
      disabled: field.disabled,
      ariaLabel: field.label,
      fullWidth: inPanel,
    }
    return control === 'datetime-range' ? (
      <AppDateTimeRangePicker
        {...common}
        value={parseDateTimeRangeFilterValue(value, field.defaultTimezoneMode)}
        onValueChange={(next) => onChange(serializeDateTimeRangeFilterValue(next))}
        commitMode={inPanel ? 'immediate' : 'apply'}
        defaultMode={field.defaultTimezoneMode}
        allowModeToggle={field.allowTimezoneToggle}
        showSeconds={field.showSeconds}
        presets={field.dateTimePresets}
      />
    ) : (
      <AppDateRangePicker
        {...common}
        value={parseDateRangeFilterValue(value)}
        onValueChange={(next) => onChange(serializeDateRangeFilterValue(next))}
        presets={field.datePresets}
      />
    )
  }

  if (control === 'text') {
    const strVal = typeof value === 'string' ? value : ''
    return (
      <div className={cn('relative min-w-0', inPanel ? 'w-full' : 'w-48 max-w-full')}>
        <Input
          value={strVal}
          disabled={field.disabled}
          onChange={(e) => onChange(e.target.value)}
          placeholder={field.placeholder ?? field.label}
          aria-label={field.label}
          className={cn(strVal && 'pr-8')}
        />
        {strVal && !field.disabled && (
          <button
            type="button"
            onClick={() => onChange(getAdaptiveFilterResetValue(field))}
            aria-label={messages.filters.resetField}
            className="absolute right-1 top-1/2 -translate-y-1/2 inline-flex h-7 w-7 items-center justify-center rounded-md text-[var(--app-fg-faint)] hover:text-[var(--app-fg)] hover:bg-[var(--app-surface-muted)] cursor-pointer"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        )}
      </div>
    )
  }

  if (control === 'multi-select') {
    const selected = Array.isArray(value) ? value : []
    const selectedSet = new Set(selected)
    const options = filterAdaptiveOptions(field.options, optionQuery, selectedSet)
    const toggle = (v: string) => onChange(selectedSet.has(v) ? selected.filter((i) => i !== v) : [...selected, v])
    const checklist = (
      <div role="group" aria-label={field.label} className="grid gap-0.5 p-1">
        {options.length > 0 ? (
          options.map((opt) => (
            <label
              key={opt.value}
              className={cn(
                'flex items-center gap-2 rounded-md px-2 py-1.5 text-sm cursor-pointer hover:bg-[var(--app-surface-muted)]',
                opt.disabled && 'opacity-50 pointer-events-none',
              )}
            >
              <AppCheckbox
                checked={selectedSet.has(opt.value)}
                disabled={field.disabled || opt.disabled}
                onCheckedChange={() => toggle(opt.value)}
              />
              <span className="min-w-0 flex-1 truncate text-[var(--app-fg)]">{opt.label}</span>
              {opt.hint && <span className="shrink-0 text-xs text-[var(--app-fg-faint)]">{opt.hint}</span>}
            </label>
          ))
        ) : (
          <p className="m-0 px-2 py-2 text-xs text-[var(--app-fg-muted)]">{messages.common.noResults}</p>
        )}
      </div>
    )
    if (inPanel) {
      return (
        <AppScrollArea
          className="rounded-lg border border-[var(--app-border)] bg-[var(--app-surface)]"
          viewportClassName="max-h-52"
        >
          {checklist}
        </AppScrollArea>
      )
    }
    const summary = formatAdaptiveFilterValue(field, selected)
    return (
      <Popover>
        <PopoverTrigger asChild>
          <Button
            type="button"
            variant="outline"
            disabled={field.disabled}
            aria-label={field.label}
            className="max-w-[14rem] justify-between gap-2 font-normal"
          >
            <span className="truncate">{summary || field.placeholder || field.label}</span>
            {selected.length > 0 && (
              <span className="inline-flex min-w-5 h-5 px-1 items-center justify-center rounded-full bg-[var(--app-primary-soft)] text-[var(--app-primary-text)] text-[11px] font-semibold tabular-nums">
                {selected.length}
              </span>
            )}
          </Button>
        </PopoverTrigger>
        <PopoverContent align="start" className="w-60 p-1.5">
          <AppScrollArea viewportClassName="max-h-56">{checklist}</AppScrollArea>
        </PopoverContent>
      </Popover>
    )
  }

  const strVal = typeof value === 'string' ? value : ''
  return (
    <AppSelect
      layout={inPanel ? 'field' : 'compact'}
      value={strVal}
      onValueChange={onChange}
      options={filterAdaptiveOptions(field.options, optionQuery, new Set(strVal ? [strVal] : []))}
      disabled={field.disabled}
      placeholder={field.placeholder ?? field.label}
      ariaLabel={field.label}
    />
  )
}

export interface AppFilterOverflowEditorProps {
  label: string
  fields: readonly AdaptiveFilterField[]
  open?: boolean
  onOpenChange?: (open: boolean) => void
  onFieldChange: (key: string, value: AdaptiveFilterValue) => void
  onClear?: () => void
  initialFieldKey?: string | null
  onComposingChange?: (composing: boolean) => void
  trigger?: ReactNode
  className?: string
}

/** Two-step searchable grouped overflow filter editor (Tier 2: >= 4 overflow fields). */
export function AppFilterOverflowEditor({
  label,
  fields,
  open: controlledOpen,
  onOpenChange,
  onFieldChange,
  onClear,
  initialFieldKey = null,
  onComposingChange,
  trigger,
  className,
}: AppFilterOverflowEditorProps) {
  const { locale, messages } = useWorkbenchUi()
  const menuIdPrefix = useId()
  const [uncontrolledOpen, setUncontrolledOpen] = useState(false)
  const isOpen = controlledOpen ?? uncontrolledOpen
  const [filterQuery, setFilterQuery] = useState('')
  const [optionQuery, setOptionQuery] = useState('')
  const [activeFieldKey, setActiveFieldKey] = useState<string | null>(null)
  const [highlightedIndex, setHighlightedIndex] = useState(0)
  const isComposingRef = useRef(false)

  const setComposing = useCallback(
    (active: boolean) => {
      if (isComposingRef.current === active) return
      isComposingRef.current = active
      onComposingChange?.(active)
    },
    [onComposingChange],
  )
  const setOpen = useCallback(
    (next: boolean) => {
      if (controlledOpen === undefined) setUncontrolledOpen(next)
      onOpenChange?.(next)
    },
    [controlledOpen, onOpenChange],
  )
  const selectField = (key: string | null) => {
    setActiveFieldKey(key)
    setOptionQuery('')
  }

  useEffect(() => {
    setOptionQuery('')
    if (isOpen) {
      setFilterQuery('')
      setHighlightedIndex(0)
      setActiveFieldKey(initialFieldKey && fields.some((f) => f.key === initialFieldKey) ? initialFieldKey : null)
    } else {
      setActiveFieldKey(null)
      setComposing(false)
    }
  }, [isOpen, initialFieldKey, fields, setComposing])

  useEffect(() => () => setComposing(false), [setComposing])
  useEffect(() => setHighlightedIndex(0), [filterQuery])

  const activeCount = fields.filter((f) => isAdaptiveFilterActive(f, f.value)).length
  const triggerLabel = activeCount
    ? formatUiMessage(messages.filters.activeCount, { count: formatNumber(activeCount, locale) })
    : messages.filters.label
  const groupedFields = useMemo(
    () => groupFilterFields(filterFieldsByQuery(fields, filterQuery)),
    [fields, filterQuery],
  )
  const flatFiltered = useMemo(() => groupedFields.flatMap((group) => group.fields), [groupedFields])
  const activeField = fields.find((f) => f.key === activeFieldKey) ?? null
  const hasManyOptions = Boolean(
    activeField &&
    ((activeField.control ?? 'select') === 'select' || activeField.control === 'multi-select') &&
    (activeField.options?.length ?? 0) > 10,
  )
  const itemId = (key: string) => `${menuIdPrefix}-item-${key}`
  const highlightedField = flatFiltered[highlightedIndex]

  const handleStep1KeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (isComposingRef.current || event.nativeEvent.isComposing) return
    if (event.key === 'Escape') {
      event.preventDefault()
      event.stopPropagation()
      setOpen(false)
    } else if (flatFiltered.length === 0) return
    else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      setHighlightedIndex(
        (prev) => (prev + (event.key === 'ArrowDown' ? 1 : -1) + flatFiltered.length) % flatFiltered.length,
      )
    } else if (event.key === 'Enter' && highlightedField) {
      event.preventDefault()
      selectField(highlightedField.key)
    }
  }

  const isRangeStep2 = Boolean(
    activeField && (activeField.control === 'date-range' || activeField.control === 'datetime-range'),
  )

  return (
    <Popover open={isOpen} onOpenChange={setOpen}>
      {trigger ? (
        <PopoverTrigger asChild>{trigger}</PopoverTrigger>
      ) : (
        <AdaptiveFilterTriggerButton
          open={isOpen}
          activeCount={activeCount}
          label={triggerLabel}
          dataAttribute="overflow"
          asPopoverTrigger
        />
      )}
      <PopoverContent
        align="end"
        aria-label={label}
        className={cn(
          isRangeStep2
            ? 'w-auto min-w-[var(--app-table-column-popover-w)] max-w-[calc(100vw-2rem)] p-3'
            : 'w-[var(--app-table-column-popover-w)] max-w-[calc(100vw-2rem)] p-3',
          className,
        )}
        onEscapeKeyDown={(event) => {
          if (isComposingRef.current) event.preventDefault()
          else if (activeField) {
            event.preventDefault()
            selectField(null)
          }
        }}
      >
        <div
          className="grid gap-2.5 min-w-0"
          onCompositionStart={() => setComposing(true)}
          onCompositionEnd={() => setComposing(false)}
        >
          {activeField ? (
            <>
              <div className="flex items-center justify-between gap-2 border-b border-[var(--app-border)] pb-2 min-w-0">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => selectField(null)}
                  className="h-7 px-2 gap-1 shrink-0"
                >
                  <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{messages.common.back}</span>
                </Button>
                <span className="text-xs font-semibold text-[var(--app-fg)] truncate">{activeField.label}</span>
              </div>
              {hasManyOptions && (
                <AdaptiveFilterSearchInput
                  value={optionQuery}
                  onChange={setOptionQuery}
                  placeholder={messages.filters.searchOptions}
                />
              )}
              <AdaptiveFilterFieldControl
                field={activeField}
                value={activeField.value}
                onChange={(next) => onFieldChange(activeField.key, next)}
                inPanel
                optionQuery={optionQuery}
              />
              {isAdaptiveFilterActive(activeField, activeField.value) && (
                <div className="flex items-center justify-end border-t border-[var(--app-border)] pt-2">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="h-7 px-2 text-xs"
                    onClick={() => onFieldChange(activeField.key, getAdaptiveFilterResetValue(activeField))}
                  >
                    {messages.filters.resetField}
                  </Button>
                </div>
              )}
            </>
          ) : (
            <>
              <AdaptiveFilterSearchInput
                value={filterQuery}
                onChange={setFilterQuery}
                onKeyDown={handleStep1KeyDown}
                placeholder={messages.filters.searchFields}
                activeDescendantId={highlightedField ? itemId(highlightedField.key) : undefined}
              />
              <AppScrollArea viewportClassName="max-h-72">
                {flatFiltered.length > 0 ? (
                  <div role="menu" aria-label={label} className="grid gap-2 min-w-0" onKeyDown={handleStep1KeyDown}>
                    {groupedFields.map((section) => (
                      <div
                        key={section.group ?? '__default'}
                        role="group"
                        aria-label={section.group ?? undefined}
                        className="grid gap-0.5 min-w-0"
                      >
                        {section.group && (
                          <div className="px-2 pt-1 text-[11px] font-semibold text-[var(--app-fg-muted)]">
                            {section.group}
                          </div>
                        )}
                        {section.fields.map((field) => {
                          const isSet = isAdaptiveFilterActive(field, field.value)
                          const summary = isSet ? formatAdaptiveFilterValue(field, field.value) : ''
                          const isHighlighted = highlightedField?.key === field.key
                          return (
                            <button
                              key={field.key}
                              id={itemId(field.key)}
                              type="button"
                              role="menuitem"
                              data-action-layout="tile"
                              data-filter-key={field.key}
                              data-highlighted={isHighlighted ? 'true' : undefined}
                              data-active={isSet ? 'true' : undefined}
                              onClick={() => selectField(field.key)}
                              className={cn(
                                'flex w-full min-w-0 items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-left text-xs text-[var(--app-fg)] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--app-ring)]',
                                isHighlighted ? 'bg-[var(--app-surface-muted)]' : 'hover:bg-[var(--app-surface-muted)]',
                              )}
                            >
                              <span className="min-w-0 flex-1 truncate">{field.label}</span>
                              <span className="inline-flex items-center gap-1 min-w-0 max-w-[50%] text-[var(--app-fg-muted)]">
                                {summary && <span className="truncate text-[11px]">{summary}</span>}
                                {isSet && (
                                  <span
                                    aria-hidden="true"
                                    className="h-2 w-2 shrink-0 rounded-full bg-[var(--app-primary)]"
                                  />
                                )}
                                <ChevronRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                              </span>
                            </button>
                          )
                        })}
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="m-0 py-3 text-center text-xs text-[var(--app-fg-muted)]">
                    {messages.filters.noMatchingFields}
                  </p>
                )}
              </AppScrollArea>
              {activeCount > 0 && onClear && (
                <div className="flex items-center justify-end border-t border-[var(--app-border)] pt-2">
                  <Button type="button" variant="ghost" size="sm" className="h-7 px-2 text-xs" onClick={onClear}>
                    {messages.filters.clearAll}
                  </Button>
                </div>
              )}
            </>
          )}
        </div>
      </PopoverContent>
    </Popover>
  )
}
