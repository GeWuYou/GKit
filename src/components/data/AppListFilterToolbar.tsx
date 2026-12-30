import { useState, type ReactNode } from 'react'
import { Search, SlidersHorizontal, X } from 'lucide-react'
import { cn } from '../../lib/cn.js'
import { useWorkbenchUi } from '../../provider/WorkbenchUiProvider.js'
import { AppHorizontalScroll } from '../ui/AppHorizontalScroll.js'
import { Badge } from '../ui/Badge.js'
import { Button } from '../ui/Button.js'
import { Input } from '../ui/Controls.js'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '../ui/Dialog.js'
import { AppAppliedFilters, type AppliedFilterChip } from './AppAppliedFilters.js'

export interface QuickFilterOption {
  id: string
  label: string
}

export interface MobileFilterSheetConfig {
  title: string
  activeCount?: number
  content: ReactNode
  onReset?: () => void
  triggerLabel?: string
}

export interface AppListFilterToolbarProps {
  searchValue?: string
  onSearchChange?: (value: string) => void
  searchPlaceholder?: string
  searchAriaLabel?: string
  /** Inline filter controls (e.g. AppSelect, numeric filter input). */
  filters?: ReactNode
  /** Segmented quick-filter chips (e.g. status buckets with counts). */
  quickFilters?: readonly QuickFilterOption[]
  activeQuickFilter?: string
  onQuickFilterChange?: (id: string) => void
  quickFilterAriaLabel?: string
  /** Render quickFilters inside an `<AppHorizontalScroll>` single-row strip. Defaults to `true`. */
  scrollableQuickFilters?: boolean
  /** Optional mobile filter sheet; hides inline `filters` below `lg` and shows a compact sheet trigger button. */
  mobileFilterSheet?: MobileFilterSheetConfig
  /** Optional filtered / total count badge. */
  countBadge?: string
  /** Optional column settings popover or trailing actions. */
  trailing?: ReactNode
  /** Active applied filter chips shown below the primary bar. */
  appliedFilters?: readonly AppliedFilterChip[]
  onResetAll?: () => void
  className?: string
}

export function AppListFilterToolbar({
  searchValue,
  onSearchChange,
  searchPlaceholder,
  searchAriaLabel,
  filters,
  quickFilters,
  activeQuickFilter,
  onQuickFilterChange,
  quickFilterAriaLabel,
  scrollableQuickFilters = true,
  mobileFilterSheet,
  countBadge,
  trailing,
  appliedFilters = [],
  onResetAll,
  className,
}: AppListFilterToolbarProps) {
  const { messages } = useWorkbenchUi()
  const t = messages.dataTable
  const [sheetOpen, setSheetOpen] = useState(false)

  const hasSearch = typeof onSearchChange === 'function'
  const mobileActiveCount = mobileFilterSheet?.activeCount ?? 0

  const renderQuickFilterButtons = () =>
    quickFilters?.map((chip) => {
      const active = activeQuickFilter === chip.id
      return (
        <button
          key={chip.id}
          type="button"
          data-horizontal-scroll-item={scrollableQuickFilters ? '' : undefined}
          aria-pressed={active}
          onClick={() => onQuickFilterChange?.(chip.id)}
          className={cn(
            'rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap tabular-nums shrink-0',
            active
              ? 'border-[var(--app-primary-border)] bg-[var(--app-primary-soft)] text-[var(--app-primary-text)]'
              : 'border-[var(--app-border)] bg-[var(--app-surface)] text-[var(--app-fg-muted)] hover:text-[var(--app-fg)] hover:bg-[var(--app-surface-hover)]',
          )}
        >
          {chip.label}
        </button>
      )
    })

  return (
    <div
      className={cn('px-4 sm:px-5 py-3.5 sm:py-4 border-b border-[var(--app-border)] flex flex-col gap-3', className)}
    >
      <div className="flex flex-col lg:flex-row lg:items-center gap-2.5 sm:gap-3 min-w-0">
        <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 sm:gap-3 flex-1 min-w-0">
          {(hasSearch || mobileFilterSheet) && (
            <div className="flex items-center gap-2 w-full sm:w-auto min-w-0">
              {hasSearch && (
                <div className="relative flex-1 sm:flex-none sm:w-72 lg:w-80 min-w-0">
                  <Search className="h-4 w-4 text-[var(--app-fg-faint)] absolute left-3 top-2.5 pointer-events-none" />
                  <Input
                    value={searchValue ?? ''}
                    onChange={(e) => onSearchChange(e.target.value)}
                    placeholder={searchPlaceholder ?? t.searchPlaceholder}
                    aria-label={searchAriaLabel ?? searchPlaceholder ?? t.searchPlaceholder}
                    className={cn('pl-9', searchValue && 'pr-9')}
                  />
                  {searchValue && (
                    <button
                      type="button"
                      onClick={() => onSearchChange('')}
                      aria-label={messages.common.clear}
                      className="absolute right-1 top-1/2 -translate-y-1/2 inline-flex h-7 w-7 items-center justify-center rounded-md text-[var(--app-fg-faint)] hover:text-[var(--app-fg)] hover:bg-[var(--app-surface-muted)] transition-colors cursor-pointer"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              )}

              {mobileFilterSheet && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setSheetOpen(true)}
                  className="lg:hidden h-9 shrink-0 gap-1.5"
                >
                  <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
                  <span>{mobileFilterSheet.triggerLabel ?? t.filtersButton}</span>
                  {mobileActiveCount > 0 && (
                    <span className="inline-flex min-w-4.5 h-4.5 px-1 items-center justify-center rounded-full bg-[var(--app-primary)] text-[var(--app-on-primary)] text-[10px] font-semibold tabular-nums">
                      {mobileActiveCount}
                    </span>
                  )}
                </Button>
              )}
            </div>
          )}

          {filters && (
            <div
              className={cn(
                mobileFilterSheet
                  ? 'hidden lg:flex lg:flex-wrap lg:items-center gap-2.5 min-w-0'
                  : 'flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-2.5 min-w-0',
              )}
            >
              {filters}
            </div>
          )}
        </div>

        {(countBadge || trailing) && (
          <div className="flex items-center justify-between lg:justify-end gap-2 shrink-0 min-h-9">
            {countBadge && (
              <Badge variant="neutral" className="shrink-0 tabular-nums">
                {countBadge}
              </Badge>
            )}
            {trailing && <div className="flex items-center gap-2 min-h-9">{trailing}</div>}
          </div>
        )}
      </div>

      {quickFilters &&
        quickFilters.length > 0 &&
        onQuickFilterChange &&
        (scrollableQuickFilters ? (
          <AppHorizontalScroll className="min-w-0" trackClassName="py-0.5 px-0.5">
            <div
              role="group"
              aria-label={quickFilterAriaLabel}
              className="inline-flex flex-nowrap items-center gap-1.5"
            >
              {renderQuickFilterButtons()}
            </div>
          </AppHorizontalScroll>
        ) : (
          <div role="group" aria-label={quickFilterAriaLabel} className="flex flex-wrap items-center gap-1.5">
            {renderQuickFilterButtons()}
          </div>
        ))}

      <AppAppliedFilters filters={appliedFilters} onResetAll={onResetAll} />

      {mobileFilterSheet && (
        <Dialog open={sheetOpen} onOpenChange={setSheetOpen}>
          <DialogContent mobileSheet sheetBreakpoint="md" showSheetHandle>
            <DialogHeader>
              <DialogTitle>{mobileFilterSheet.title}</DialogTitle>
              <DialogDescription className="sr-only">{mobileFilterSheet.title}</DialogDescription>
            </DialogHeader>
            <div className="mt-4 space-y-3">{mobileFilterSheet.content}</div>
            <DialogFooter>
              {mobileFilterSheet.onReset && (
                <Button type="button" variant="outline" onClick={() => mobileFilterSheet.onReset?.()}>
                  {t.resetFilters}
                </Button>
              )}
              <Button type="button" onClick={() => setSheetOpen(false)}>
                {t.filtersApply}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </div>
  )
}
