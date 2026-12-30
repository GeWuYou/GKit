import { useCallback, useMemo, useState } from 'react'
import { ChevronDown, ChevronRight, Ellipsis } from 'lucide-react'
import { useContainerDensityRef } from '../../hooks/useContainerDensity.js'
import { cn, formatNumber } from '../../lib/cn.js'
import { formatUiMessage, useWorkbenchUi } from '../../provider/WorkbenchUiProvider.js'
import { AppActionMenu } from '../ui/AppActionMenu.js'
import { AppActionTooltip } from '../ui/AppActionTooltip.js'
import { AppHorizontalScroll } from '../ui/AppHorizontalScroll.js'
import { Button } from '../ui/Button.js'
import { Popover, PopoverContent } from '../ui/Controls.js'
import { AppDrawer } from '../ui/Dialog.js'
import { AppAppliedFilters } from './AppAppliedFilters.js'
import {
  AdaptiveFilterFieldControl,
  AdaptiveFilterSearchInput,
  AdaptiveFilterTriggerButton,
  AppFilterOverflowEditor,
} from './AppFilterOverflowEditor.js'
import {
  buildAdaptiveFilterDiffPatch,
  buildAdaptiveFilterResetDraft,
  buildAdaptiveFilterResetPatch,
  buildAppliedAdaptiveFilterChips,
  filterFieldsByQuery,
  groupFilterFields,
  isAdaptiveFilterActive,
  mapActionGroupsToMenuActions,
  resolveVisibleActionGroupCount,
  type AdaptiveFilterActionGroup,
  type AdaptiveFilterActionItem,
  type AdaptiveFilterField,
  type AdaptiveFilterValue,
  type AdaptiveQuickFilterOption,
  type AppAdaptiveFilterToolbarProps,
} from './adaptiveFilterModel.js'
import { useAdaptiveFilterLayout } from './useAdaptiveFilterLayout.js'

export type {
  AdaptiveFilterActionGroup,
  AdaptiveFilterActionItem,
  AdaptiveQuickFilterOption,
  AppAdaptiveFilterToolbarProps,
}

function PanelFieldRow({
  field,
  value,
  focused,
  onChange,
}: {
  field: AdaptiveFilterField
  value: AdaptiveFilterValue
  focused: boolean
  onChange: (next: AdaptiveFilterValue) => void
}) {
  return (
    <div
      data-filter-key={field.key}
      data-focused={focused ? 'true' : undefined}
      className={cn(
        'grid gap-1 min-w-0 rounded-lg',
        focused && 'p-1.5 ring-2 ring-[var(--app-ring)] bg-[var(--app-primary-soft)]/40',
      )}
    >
      <span className="text-xs font-medium text-[var(--app-fg-muted)]">{field.label}</span>
      <AdaptiveFilterFieldControl field={field} value={value} onChange={onChange} inPanel />
    </div>
  )
}

function ToolbarActionButton({
  action,
  onSelect,
}: {
  action: AdaptiveFilterActionItem
  onSelect?: (k: string) => void
}) {
  const btn = (
    <Button
      type="button"
      variant={action.selected ? 'soft' : 'outline'}
      size={action.icon ? 'icon' : 'sm'}
      disabled={action.disabled}
      aria-label={action.icon ? action.label : undefined}
      aria-pressed={action.selected}
      onClick={() => {
        action.onSelect?.()
        onSelect?.(action.key)
      }}
    >
      {action.icon ?? action.label}
    </Button>
  )
  return action.icon ? <AppActionTooltip content={action.label}>{btn}</AppActionTooltip> : btn
}

/**
 * Full 4-tier container-width adaptive filter toolbar:
 * `inline` -> `compact-popover` (1-3 overflow) -> `overflow-editor` (>=4 overflow) -> `mobile-drawer` (<640px),
 * with density-tiered trailing actions and clickable editable `<AppAppliedFilters>` chips.
 */
export function AppAdaptiveFilterToolbar({
  label,
  fields,
  onFieldChange,
  onCommit,
  onResetAll,
  searchValue,
  onSearchChange,
  searchPlaceholder,
  searchAriaLabel,
  searchPending = false,
  maxInline,
  showInlineChips = false,
  actionGroups = [],
  onSelectAction,
  quickFilters,
  activeQuickFilter,
  onQuickFilterChange,
  quickFilterAriaLabel,
  leading,
  sorting,
  trailing,
  className,
}: AppAdaptiveFilterToolbarProps) {
  const { locale, messages } = useWorkbenchUi()
  const { ref: densityRef, density } = useContainerDensityRef<HTMLDivElement>('comfortable')
  const [rootEl, setRootEl] = useState<HTMLDivElement | null>(null)
  const setContainerNode = useCallback(
    (node: HTMLDivElement | null) => {
      densityRef(node)
      setRootEl(node)
    },
    [densityRef],
  )

  const [activePanel, setActivePanel] = useState<'compact' | 'editor' | 'drawer' | null>(null)
  const [focusedKey, setFocusedKey] = useState<string | null>(null)
  const [isComposing, setIsComposing] = useState(false)
  const [drawerQuery, setDrawerQuery] = useState('')
  const [drawerDraft, setDrawerDraft] = useState<Record<string, AdaptiveFilterValue>>({})
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({})

  const hasSearch = typeof onSearchChange === 'function'
  const estimatedReservedWidth =
    (hasSearch || leading ? 240 : 0) + (sorting ? 188 : 0) + (actionGroups.length > 0 || trailing ? 64 : 0)

  const { layout } = useAdaptiveFilterLayout(rootEl, fields, {
    frozen: activePanel !== null || isComposing || searchPending,
    maxInline,
    estimatedReservedWidth,
  })

  const setPanelOpen = (panel: 'compact' | 'editor' | 'drawer', open: boolean) => {
    setActivePanel(open ? panel : null)
    if (!open) {
      setFocusedKey(null)
      if (panel === 'editor') setIsComposing(false)
    }
  }

  const commitPatch = useCallback(
    (patch: Record<string, AdaptiveFilterValue>) => {
      if (Object.keys(patch).length === 0) return
      if (onCommit) onCommit(patch)
      else for (const [key, val] of Object.entries(patch)) onFieldChange?.(key, val)
    },
    [onCommit, onFieldChange],
  )
  const updateSingle = useCallback(
    (key: string, val: AdaptiveFilterValue) => commitPatch({ [key]: val }),
    [commitPatch],
  )
  const resetFields = (targets: readonly AdaptiveFilterField[]) => commitPatch(buildAdaptiveFilterResetPatch(targets))
  const handleClearAll = () => (onResetAll ? onResetAll() : resetFields(fields))

  const openDrawer = useCallback(
    (focusFieldKey: string | null) => {
      setDrawerDraft(Object.fromEntries(fields.map((f) => [f.key, f.value])))
      setDrawerQuery('')
      setFocusedKey(focusFieldKey)
      const target = focusFieldKey ? fields.find((f) => f.key === focusFieldKey) : undefined
      if (target?.group) setCollapsedGroups((prev) => ({ ...prev, [target.group!]: false }))
      setActivePanel('drawer')
    },
    [fields],
  )

  const handleEditFilter = useCallback(
    (key: string) => {
      setFocusedKey(key)
      if (layout.tier === 'compact-popover') setActivePanel('compact')
      else if (layout.tier === 'overflow-editor') setActivePanel('editor')
      else if (layout.tier === 'mobile-drawer') openDrawer(key)
    },
    [layout.tier, openDrawer],
  )

  const appliedChips = useMemo(
    () =>
      buildAppliedAdaptiveFilterChips({
        fields,
        overflowKeys: layout.overflowKeys,
        tier: layout.tier,
        showInlineChips,
        onRemoveField: updateSingle,
        onEditField: handleEditFilter,
      }),
    [fields, layout.overflowKeys, layout.tier, showInlineChips, updateSingle, handleEditFilter],
  )

  const allActiveCount = fields.filter((f) => isAdaptiveFilterActive(f, f.value)).length
  const overflowActiveCount = layout.overflowFields.filter((f) => isAdaptiveFilterActive(f, f.value)).length
  const countLabel = (count: number) =>
    count > 0
      ? formatUiMessage(messages.filters.activeCount, { count: formatNumber(count, locale) })
      : messages.filters.label

  const visibleGroups = resolveVisibleActionGroupCount(actionGroups.length, density)
  const inlineActionGroups = actionGroups.slice(0, visibleGroups)
  const overflowMenuActions = useMemo(
    () => mapActionGroupsToMenuActions(actionGroups.slice(visibleGroups), onSelectAction),
    [actionGroups, visibleGroups, onSelectAction],
  )
  const drawerGroups = useMemo(() => groupFilterFields(filterFieldsByQuery(fields, drawerQuery)), [fields, drawerQuery])

  return (
    <div
      ref={setContainerNode}
      role="search"
      aria-label={label}
      data-filter-tier={layout.tier}
      data-density={density}
      onCompositionStart={() => setIsComposing(true)}
      onCompositionEnd={() => setIsComposing(false)}
      className={cn('px-4 sm:px-5 py-3.5 border-b border-[var(--app-border)] flex flex-col gap-2.5 min-w-0', className)}
    >
      <div className="flex flex-wrap items-center justify-between gap-2.5 min-w-0">
        <div className="flex flex-wrap items-center gap-2.5 flex-1 min-w-0">
          {hasSearch && (
            <div data-filter-reserved="search" className="w-full sm:w-64 lg:w-72 min-w-0">
              <AdaptiveFilterSearchInput
                value={searchValue ?? ''}
                onChange={onSearchChange}
                placeholder={searchPlaceholder ?? messages.dataTable.searchPlaceholder}
                ariaLabel={searchAriaLabel}
                clearLabel={messages.common.clear}
                className="h-9 text-sm"
              />
            </div>
          )}

          {leading}

          {layout.inlineFields.map((field) => (
            <div key={field.key} data-filter-inline-key={field.key} className="min-w-0">
              <AdaptiveFilterFieldControl
                field={field}
                value={field.value}
                onChange={(next) => updateSingle(field.key, next)}
              />
            </div>
          ))}

          {sorting && (
            <div data-filter-reserved="sorting" className="min-w-0">
              {sorting}
            </div>
          )}

          {layout.tier === 'compact-popover' && (
            <Popover open={activePanel === 'compact'} onOpenChange={(next) => setPanelOpen('compact', next)}>
              <AdaptiveFilterTriggerButton
                open={activePanel === 'compact'}
                activeCount={overflowActiveCount}
                label={countLabel(overflowActiveCount)}
                dataAttribute="compact"
                asPopoverTrigger
              />
              <PopoverContent
                align="end"
                aria-label={label}
                className={cn(
                  layout.overflowFields.some((f) => f.control === 'date-range' || f.control === 'datetime-range')
                    ? 'w-auto min-w-[var(--app-table-column-popover-w)] max-w-[calc(100vw-2rem)] p-3'
                    : 'w-[var(--app-table-column-popover-w)] max-w-[calc(100vw-2rem)] p-3',
                )}
              >
                <div className="grid gap-3 min-w-0">
                  {layout.overflowFields.map((field) => (
                    <PanelFieldRow
                      key={field.key}
                      field={field}
                      value={field.value}
                      focused={focusedKey === field.key}
                      onChange={(next) => updateSingle(field.key, next)}
                    />
                  ))}
                  {overflowActiveCount > 0 && (
                    <div className="flex items-center justify-end border-t border-[var(--app-border)] pt-2">
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="h-7 px-2 text-xs"
                        onClick={() => resetFields(layout.overflowFields)}
                      >
                        {messages.filters.clearAll}
                      </Button>
                    </div>
                  )}
                </div>
              </PopoverContent>
            </Popover>
          )}

          {layout.tier === 'overflow-editor' && (
            <AppFilterOverflowEditor
              label={label}
              fields={layout.overflowFields}
              open={activePanel === 'editor'}
              onOpenChange={(next) => setPanelOpen('editor', next)}
              initialFieldKey={focusedKey}
              onFieldChange={updateSingle}
              onClear={() => resetFields(layout.overflowFields)}
              onComposingChange={setIsComposing}
            />
          )}

          {layout.tier === 'mobile-drawer' && (
            <AdaptiveFilterTriggerButton
              open={activePanel === 'drawer'}
              activeCount={allActiveCount}
              label={countLabel(allActiveCount)}
              dataAttribute="mobile"
              onClick={() => openDrawer(null)}
            />
          )}

          {(allActiveCount >= 2 || overflowActiveCount > 0) && appliedChips.length === 0 && (
            <Button type="button" variant="ghost" size="sm" className="h-9 px-2.5 text-xs" onClick={handleClearAll}>
              {messages.filters.clearAll}
            </Button>
          )}
        </div>

        {(inlineActionGroups.length > 0 || overflowMenuActions.length > 0 || trailing) && (
          <div data-filter-reserved="trailing" className="flex items-center gap-2 shrink-0">
            {inlineActionGroups.map((group) => (
              <div
                key={group.key}
                role={group.label ? 'group' : undefined}
                aria-label={group.label}
                className="inline-flex items-center gap-1"
              >
                {group.actions.map((action) => (
                  <ToolbarActionButton key={action.key} action={action} onSelect={onSelectAction} />
                ))}
              </div>
            ))}
            {overflowMenuActions.length > 0 && (
              <AppActionMenu actions={overflowMenuActions} label={messages.common.moreActions}>
                <Button type="button" variant="outline" size="icon" aria-label={messages.common.moreActions}>
                  <Ellipsis className="h-4 w-4" aria-hidden="true" />
                </Button>
              </AppActionMenu>
            )}
            {trailing}
          </div>
        )}
      </div>

      {quickFilters && quickFilters.length > 0 && onQuickFilterChange && (
        <AppHorizontalScroll className="min-w-0" trackClassName="py-0.5 px-0.5">
          <div role="group" aria-label={quickFilterAriaLabel} className="inline-flex flex-nowrap items-center gap-1.5">
            {quickFilters.map((chip) => {
              const active = activeQuickFilter === chip.id
              return (
                <button
                  key={chip.id}
                  type="button"
                  data-horizontal-scroll-item=""
                  aria-pressed={active}
                  onClick={() => onQuickFilterChange(chip.id)}
                  className={cn(
                    'rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0',
                    active
                      ? 'border-[var(--app-primary-border)] bg-[var(--app-primary-soft)] text-[var(--app-primary-text)]'
                      : 'border-[var(--app-border)] bg-[var(--app-surface)] text-[var(--app-fg-muted)] hover:text-[var(--app-fg)] hover:bg-[var(--app-surface-hover)]',
                  )}
                >
                  {chip.label}
                </button>
              )
            })}
          </div>
        </AppHorizontalScroll>
      )}

      <AppAppliedFilters filters={appliedChips} onResetAll={handleClearAll} />

      {layout.tier === 'mobile-drawer' && (
        <AppDrawer
          open={activePanel === 'drawer'}
          onOpenChange={(next) => setPanelOpen('drawer', next)}
          side="bottom"
          title={label}
          footer={
            <div className="flex w-full flex-wrap items-center justify-between gap-2">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setDrawerDraft(buildAdaptiveFilterResetDraft(fields, drawerDraft))}
              >
                {messages.filters.clearAll}
              </Button>
              <div className="flex items-center gap-2 ml-auto">
                <Button type="button" variant="outline" size="sm" onClick={() => setPanelOpen('drawer', false)}>
                  {messages.common.cancel}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  onClick={() => {
                    commitPatch(buildAdaptiveFilterDiffPatch(fields, drawerDraft))
                    setPanelOpen('drawer', false)
                  }}
                >
                  {messages.common.apply}
                </Button>
              </div>
            </div>
          }
        >
          <div className="grid gap-4 min-w-0">
            {fields.length > 5 && (
              <AdaptiveFilterSearchInput
                value={drawerQuery}
                onChange={setDrawerQuery}
                placeholder={messages.filters.searchFields}
                className="h-9 text-sm"
              />
            )}
            {drawerGroups.length > 0 ? (
              drawerGroups.map((section) => {
                const collapsed = section.group !== null && collapsedGroups[section.group] === true
                const active = section.fields.filter((f) =>
                  isAdaptiveFilterActive(f, drawerDraft[f.key] ?? f.value),
                ).length
                const Chevron = collapsed ? ChevronRight : ChevronDown
                return (
                  <section key={section.group ?? '__default'} className="grid gap-2.5 min-w-0">
                    {section.group && (
                      <button
                        type="button"
                        data-action-layout="tile"
                        aria-expanded={!collapsed}
                        onClick={() =>
                          setCollapsedGroups((prev) => ({ ...prev, [section.group!]: !prev[section.group!] }))
                        }
                        className="flex w-full items-center justify-between gap-2 rounded-lg bg-[var(--app-surface-muted)] px-2.5 py-2 text-left text-xs font-semibold text-[var(--app-fg)] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--app-ring)]"
                      >
                        <span className="inline-flex items-center gap-1.5 min-w-0">
                          <Chevron className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                          <span className="truncate">{section.group}</span>
                        </span>
                        {active > 0 && (
                          <span className="text-[11px] text-[var(--app-fg-muted)] tabular-nums">{active}</span>
                        )}
                      </button>
                    )}
                    {!collapsed && (
                      <div className="grid gap-3 min-w-0">
                        {section.fields.map((field) => (
                          <PanelFieldRow
                            key={field.key}
                            field={field}
                            value={drawerDraft[field.key] ?? field.value}
                            focused={focusedKey === field.key}
                            onChange={(next) => setDrawerDraft((prev) => ({ ...prev, [field.key]: next }))}
                          />
                        ))}
                      </div>
                    )}
                  </section>
                )
              })
            ) : (
              <p className="m-0 py-4 text-center text-xs text-[var(--app-fg-muted)]">
                {messages.filters.noMatchingFields}
              </p>
            )}
          </div>
        </AppDrawer>
      )}
    </div>
  )
}
