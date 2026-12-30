import type { KeyboardEvent } from 'react'
import { ListFilter, Search, X } from 'lucide-react'
import { cn, formatNumber } from '../../lib/cn.js'
import { formatUiMessage, useWorkbenchUi } from '../../provider/WorkbenchUiProvider.js'
import { AppActionTooltip } from '../ui/AppActionTooltip.js'
import { Button } from '../ui/Button.js'
import { Input, PopoverTrigger } from '../ui/Controls.js'

export interface AppliedFilterChip {
  key: string
  label: string
  value: string
  onRemove: () => void
  /** Optional click handler on the chip label/value to jump directly to this field's editor. */
  onEdit?: () => void
}

export interface AppAppliedFiltersProps {
  filters: readonly AppliedFilterChip[]
  onResetAll?: () => void
}

export function AppAppliedFilters({ filters, onResetAll }: AppAppliedFiltersProps) {
  const { messages } = useWorkbenchUi()
  const t = messages.dataTable
  const ft = messages.filters

  if (filters.length === 0) return null

  return (
    <div className="flex flex-wrap items-center gap-1.5 pt-1" role="region" aria-label={t.appliedFiltersLabel}>
      <span className="text-[11px] font-medium text-[var(--app-fg-faint)] mr-0.5">{t.appliedFiltersLabel}:</span>
      {filters.map((item) => (
        <span
          key={item.key}
          data-filter-chip={item.key}
          className="inline-flex items-center gap-1 rounded-full border border-[var(--app-primary-border)] bg-[var(--app-primary-soft)] pl-2.5 pr-1 py-0.5 min-h-7 text-[11px] font-medium text-[var(--app-primary-text)]"
        >
          {item.onEdit ? (
            <button
              type="button"
              onClick={item.onEdit}
              aria-label={`${item.label}: ${item.value} (${formatUiMessage(ft.editFilter, { label: item.label })})`}
              className="inline-flex items-center gap-1 min-w-0 cursor-pointer rounded-full px-0.5 text-left hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--app-ring)]"
            >
              <span className="text-[var(--app-fg-muted)]">{item.label}:</span>
              <span className="max-w-[14rem] truncate">{item.value}</span>
            </button>
          ) : (
            <>
              <span className="text-[var(--app-fg-muted)]">{item.label}:</span>
              <span className="max-w-[14rem] truncate">{item.value}</span>
            </>
          )}
          <button
            type="button"
            onClick={item.onRemove}
            aria-label={`${t.resetFilters}: ${item.label}`}
            className="inline-flex h-7 w-7 -mr-1 -my-1 items-center justify-center rounded-full hover:bg-[var(--app-primary-soft-strong)] transition-colors cursor-pointer"
          >
            <X className="h-3 w-3" aria-hidden="true" />
          </button>
        </span>
      ))}
      {onResetAll && (
        <Button type="button" variant="ghost" size="sm" className="h-7 px-2 text-[11px]" onClick={onResetAll}>
          <X className="h-3 w-3" aria-hidden="true" />
          <span>{ft.clearAll || t.resetFilters}</span>
        </Button>
      )}
    </div>
  )
}

export function AdaptiveFilterTriggerButton({
  open,
  activeCount,
  label,
  dataAttribute = 'overflow',
  asPopoverTrigger = false,
  onClick,
}: {
  open: boolean
  activeCount: number
  label: string
  dataAttribute?: 'compact' | 'overflow' | 'mobile'
  asPopoverTrigger?: boolean
  onClick?: () => void
}) {
  const { locale } = useWorkbenchUi()
  const attr = `data-filter-${dataAttribute}-trigger`
  const button = (
    <Button
      type="button"
      variant="outline"
      size="sm"
      aria-haspopup="dialog"
      aria-expanded={open}
      aria-label={label}
      onClick={onClick}
      className="h-9 gap-1.5 px-2.5 shrink-0"
      {...{ [attr]: '' }}
    >
      <ListFilter className="h-4 w-4" aria-hidden="true" />
      {activeCount > 0 && (
        <span
          aria-hidden="true"
          className="inline-flex min-w-4.5 h-4.5 px-1 items-center justify-center rounded-full bg-[var(--app-primary)] text-[var(--app-on-primary)] text-[10px] font-semibold tabular-nums"
        >
          {formatNumber(activeCount, locale)}
        </span>
      )}
    </Button>
  )
  return (
    <AppActionTooltip content={label} disabled={open}>
      {asPopoverTrigger ? <PopoverTrigger asChild>{button}</PopoverTrigger> : button}
    </AppActionTooltip>
  )
}

export function AdaptiveFilterSearchInput({
  value,
  onChange,
  onKeyDown,
  placeholder,
  ariaLabel,
  activeDescendantId,
  clearLabel,
  className,
}: {
  value: string
  onChange: (value: string) => void
  onKeyDown?: (event: KeyboardEvent<HTMLInputElement>) => void
  placeholder: string
  ariaLabel?: string
  activeDescendantId?: string
  clearLabel?: string
  className?: string
}) {
  return (
    <div className="relative min-w-0">
      <Search
        className="h-3.5 w-3.5 text-[var(--app-fg-faint)] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
        aria-hidden="true"
      />
      <Input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={onKeyDown}
        placeholder={placeholder}
        aria-label={ariaLabel ?? placeholder}
        aria-activedescendant={activeDescendantId}
        className={cn('h-8 pl-8 text-xs', value && clearLabel && 'pr-8', className)}
      />
      {value && clearLabel && (
        <button
          type="button"
          onClick={() => onChange('')}
          aria-label={clearLabel}
          className="absolute right-1 top-1/2 -translate-y-1/2 inline-flex h-7 w-7 items-center justify-center rounded-md text-[var(--app-fg-faint)] hover:text-[var(--app-fg)] hover:bg-[var(--app-surface-muted)] cursor-pointer"
        >
          <X className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      )}
    </div>
  )
}
