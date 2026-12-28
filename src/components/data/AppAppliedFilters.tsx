import { X } from 'lucide-react'
import { useWorkbenchUi } from '../../provider/WorkbenchUiProvider.js'
import { Button } from '../ui/Button.js'

export interface AppliedFilterChip {
  key: string
  label: string
  value: string
  onRemove: () => void
}

export interface AppAppliedFiltersProps {
  filters: readonly AppliedFilterChip[]
  onResetAll?: () => void
}

export function AppAppliedFilters({ filters, onResetAll }: AppAppliedFiltersProps) {
  const { messages } = useWorkbenchUi()
  const t = messages.dataTable

  if (filters.length === 0) return null

  return (
    <div className="flex flex-wrap items-center gap-1.5 pt-1" role="region" aria-label={t.appliedFiltersLabel}>
      <span className="text-[11px] font-medium text-[var(--app-fg-faint)] mr-0.5">{t.appliedFiltersLabel}:</span>
      {filters.map((item) => (
        <span
          key={item.key}
          className="inline-flex items-center gap-1 rounded-full border border-[var(--app-primary-border)] bg-[var(--app-primary-soft)] pl-2.5 pr-1 py-0.5 min-h-7 text-[11px] font-medium text-[var(--app-primary-text)]"
        >
          <span className="text-[var(--app-fg-muted)]">{item.label}:</span>
          <span className="max-w-[14rem] truncate">{item.value}</span>
          <button
            type="button"
            onClick={item.onRemove}
            aria-label={`${t.resetFilters}: ${item.label}`}
            className="inline-flex h-7 w-7 -mr-1 -my-1 items-center justify-center rounded-full hover:bg-[var(--app-primary-soft-strong)] transition-colors cursor-pointer"
          >
            <X className="h-3 w-3" />
          </button>
        </span>
      ))}
      {onResetAll && (
        <Button type="button" variant="ghost" size="sm" className="h-7 px-2 text-[11px]" onClick={onResetAll}>
          <X className="h-3 w-3" />
          <span>{t.resetFilters}</span>
        </Button>
      )}
    </div>
  )
}
