import * as React from 'react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ChevronDown, Pin, PinOff, X } from 'lucide-react'
import { cn } from '../../lib/cn.js'
import { isEditableTarget } from '../../platform/shortcuts/keys.js'
import { formatUiMessage, useWorkbenchUi } from '../../provider/WorkbenchUiProvider.js'
import { AppActionMenu } from './AppActionMenu.js'
import { AppContextMenu } from './AppContextMenu.js'
import { AppHorizontalScroll } from './AppHorizontalScroll.js'
import { Button } from './Button.js'
import { Tooltip } from './Controls.js'
import { menuSections, type MenuAction } from './menuActions.js'
import { useTouchLongPressContextMenu } from './useTouchLongPressContextMenu.js'
import { buildTabMenuActions, isWorkbenchTabClosable, type WorkbenchTabItem } from './workbenchTabMenu.js'

export type { WorkbenchTabItem }

export interface WorkbenchTabStripProps {
  tabs: readonly WorkbenchTabItem[]
  activeId: string | null
  onSelect: (id: string) => void
  onClose?: (id: string) => void
  onTogglePin?: (id: string) => void
  onCloseLeft?: (id: string) => void
  onCloseRight?: (id: string) => void
  onCloseOthers?: (id: string) => void
  onCloseAll?: () => void
  onReopenClosed?: () => void
  canReopenClosed?: boolean
  onRefresh?: (id: string) => void
  onCopyUrl?: (id: string, tab: WorkbenchTabItem) => void
  onOpenInNewTab?: (id: string, tab: WorkbenchTabItem) => void
  getTabContextActions?: (tab: WorkbenchTabItem, builtIn: readonly MenuAction[]) => readonly MenuAction[]
  /** Enable built-in per-tab right-click & keyboard (`Shift+F10` / `ContextMenu`) menu. Defaults to `true`. */
  enableContextMenu?: boolean
  /** Show inline pin/unpin icon buttons on tabs when `onTogglePin` is supplied. Defaults to `true`. */
  showInlinePinButton?: boolean
  trailing?: React.ReactNode
  enableShortcuts?: boolean
  ariaLabel?: string
  className?: string
  testId?: string
  /** Optional custom `data-*` attributes applied to each tab wrapper element. */
  getTabDataAttributes?: (tab: WorkbenchTabItem) => Record<string, string | undefined>
}

/**
 * Pure controlled horizontal workspace tab strip built on `<AppHorizontalScroll>`.
 * Implements sibling select/pin/close buttons (never nested buttons), Radix tooltips,
 * built-in per-tab context menu (`AppContextMenu`) synced with the trailing chevron
 * `<AppActionMenu>`, roving arrow/Home/End/Delete keyboard navigation, middle-click close,
 * and optional global `Alt+1..8` / `Alt+Shift+W` shortcuts.
 */
export function WorkbenchTabStrip({
  tabs,
  activeId,
  onSelect,
  onClose,
  onTogglePin,
  onCloseLeft,
  onCloseRight,
  onCloseOthers,
  onCloseAll,
  onReopenClosed,
  canReopenClosed = false,
  onRefresh,
  onCopyUrl,
  onOpenInNewTab,
  getTabContextActions,
  enableContextMenu = true,
  showInlinePinButton = true,
  trailing,
  enableShortcuts = true,
  ariaLabel,
  className,
  testId = 'workbench-tab-bar',
  getTabDataAttributes,
}: WorkbenchTabStripProps) {
  const { messages } = useWorkbenchUi()
  const t = messages.workspaceTabs
  const tabButtonRefs = useRef<Map<string, HTMLButtonElement>>(new Map())
  const [actionsMenuOpen, setActionsMenuOpen] = useState(false)
  const contextMenu = useTouchLongPressContextMenu<WorkbenchTabItem>({ enableTouchLongPress: false })

  const registerTabButton = useCallback((id: string, node: HTMLButtonElement | null) => {
    if (node) tabButtonRefs.current.set(id, node)
    else tabButtonRefs.current.delete(id)
  }, [])

  useEffect(() => {
    if (!enableShortcuts) return
    function onKeyDown(e: KeyboardEvent) {
      if (isEditableTarget(e.target)) return
      if (e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey && /^Digit[1-8]$/.test(e.code)) {
        const index = Number(e.code.slice(5)) - 1
        const targetTab = tabs[index]
        if (targetTab) {
          e.preventDefault()
          onSelect(targetTab.id)
        }
        return
      }
      if (e.altKey && e.shiftKey && !e.ctrlKey && !e.metaKey && e.code === 'KeyW') {
        if (!activeId || !onClose) return
        const current = tabs.find((tab) => tab.id === activeId)
        if (current && isWorkbenchTabClosable(current)) {
          e.preventDefault()
          onClose(current.id)
        }
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [enableShortcuts, tabs, activeId, onSelect, onClose])

  const activeIdx = activeId !== null ? tabs.findIndex((tab) => tab.id === activeId) : -1
  const activeTab = activeIdx >= 0 ? (tabs[activeIdx] ?? null) : null

  const getActionsForTab = useCallback(
    (tab: WorkbenchTabItem | null, isContextMenu: boolean) =>
      buildTabMenuActions(tab, {
        tabs,
        messages: t,
        isContextMenu,
        onRefresh,
        onReopenClosed,
        canReopenClosed,
        onTogglePin,
        onClose,
        onCloseLeft,
        onCloseRight,
        onCloseOthers,
        onCloseAll,
        onCopyUrl,
        onOpenInNewTab,
        getTabContextActions,
      }),
    [
      tabs,
      t,
      onRefresh,
      onReopenClosed,
      canReopenClosed,
      onTogglePin,
      onClose,
      onCloseLeft,
      onCloseRight,
      onCloseOthers,
      onCloseAll,
      onCopyUrl,
      onOpenInNewTab,
      getTabContextActions,
    ],
  )

  const chevronActions = useMemo(() => getActionsForTab(activeTab, false), [activeTab, getActionsForTab])
  const hasActionsMenu = useMemo(() => menuSections(chevronActions).length > 0, [chevronActions])

  const contextTargetTab = useMemo(() => {
    if (!contextMenu.menu) return null
    return tabs.find((tab) => tab.id === contextMenu.menu?.target.id) ?? contextMenu.menu.target
  }, [contextMenu.menu, tabs])

  const contextMenuActions = useMemo(
    () => (contextTargetTab ? getActionsForTab(contextTargetTab, true) : []),
    [contextTargetTab, getActionsForTab],
  )

  const focusAndSelectIndex = useCallback(
    (nextIndex: number) => {
      const target = tabs[nextIndex]
      if (!target) return
      onSelect(target.id)
      tabButtonRefs.current.get(target.id)?.focus()
    },
    [onSelect, tabs],
  )

  const handleTabKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLButtonElement>, idx: number, tab: WorkbenchTabItem) => {
      if (tabs.length === 0) return
      if (enableContextMenu && (e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10'))) {
        const actions = getActionsForTab(tab, true)
        if (menuSections(actions).length > 0) {
          contextMenu.open(e, tab)
        }
        return
      }
      if (e.key === 'ArrowRight') {
        e.preventDefault()
        focusAndSelectIndex((idx + 1) % tabs.length)
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault()
        focusAndSelectIndex((idx - 1 + tabs.length) % tabs.length)
      } else if (e.key === 'Home') {
        e.preventDefault()
        focusAndSelectIndex(0)
      } else if (e.key === 'End') {
        e.preventDefault()
        focusAndSelectIndex(tabs.length - 1)
      } else if (e.key === 'Delete' && onClose && isWorkbenchTabClosable(tab)) {
        e.preventDefault()
        e.stopPropagation()
        onClose(tab.id)
      }
    },
    [contextMenu, enableContextMenu, focusAndSelectIndex, getActionsForTab, onClose, tabs.length],
  )

  return (
    <div
      data-testid={testId}
      className={cn(
        'hidden lg:flex h-10 shrink-0 items-center border-b border-[var(--app-border)] bg-[var(--app-surface)]/85 backdrop-blur-sm px-3 lg:px-4 gap-2',
        className,
      )}
    >
      <AppHorizontalScroll className="min-w-0 flex-1" trackClassName="py-1 px-0.5">
        <nav aria-label={ariaLabel ?? t.ariaLabel} className="inline-flex items-center gap-1 pr-8">
          {tabs.map((tab, idx) => {
            const active = tab.id === activeId
            const closable = isWorkbenchTabClosable(tab)
            const canToggleInlinePin = Boolean(onTogglePin && showInlinePinButton && tab.pinnable !== false)
            const showPassivePin = Boolean(tab.pinned && !canToggleInlinePin)
            const isContextTarget = enableContextMenu && contextMenu.menu?.target.id === tab.id
            const Icon = tab.icon
            const tabIndex = active || (activeIdx === -1 && idx === 0) ? 0 : -1
            const closeLabel = formatUiMessage(t.closeTab, { label: tab.label })
            const pinLabel = formatUiMessage(tab.pinned ? t.unpinTab : t.pinTab, { label: tab.label })
            const extraDataAttrs = getTabDataAttributes?.(tab) ?? {}

            const selectButton = (
              <button
                ref={(node) => registerTabButton(tab.id, node)}
                type="button"
                aria-current={active ? 'page' : undefined}
                aria-keyshortcuts={closable && onClose ? 'Delete' : undefined}
                tabIndex={tabIndex}
                onClick={() => onSelect(tab.id)}
                onKeyDown={(e) => handleTabKeyDown(e, idx, tab)}
                className={cn(
                  'inline-flex items-center gap-1.5 h-full text-xs font-medium whitespace-nowrap cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--app-ring)] rounded-lg',
                  (closable && onClose) || canToggleInlinePin ? 'pl-2.5 pr-1' : 'px-2.5',
                )}
              >
                {Icon && <Icon className="h-3.5 w-3.5 shrink-0" />}
                <span>{tab.label}</span>
                {showPassivePin && (
                  <Pin
                    data-workbench-tab-pin-indicator=""
                    className="h-2.5 w-2.5 shrink-0 opacity-60"
                    aria-hidden="true"
                  />
                )}
                {tab.badge}
                {typeof tab.badgeCount === 'number' && tab.badgeCount > 0 && (
                  <span className="inline-flex min-w-4 h-4 px-1 items-center justify-center rounded-full bg-[var(--app-primary-soft-strong)] text-[var(--app-primary-text)] border border-[var(--app-primary-border)] text-[10px] font-semibold tabular-nums">
                    {tab.badgeCount}
                  </span>
                )}
              </button>
            )

            return (
              <div
                key={tab.id}
                data-horizontal-scroll-item=""
                data-workbench-tab={tab.id}
                data-active={active ? 'true' : 'false'}
                data-context-open={isContextTarget ? 'true' : undefined}
                {...extraDataAttrs}
                onContextMenu={(e) => {
                  if (!enableContextMenu) return
                  const actions = getActionsForTab(tab, true)
                  if (menuSections(actions).length === 0) return
                  contextMenu.open(e, tab)
                }}
                onAuxClick={(e) => {
                  if (e.button === 1 && closable && onClose) {
                    e.preventDefault()
                    onClose(tab.id)
                  }
                }}
                className={cn(
                  'group inline-flex items-center gap-0.5 rounded-lg border transition-colors shrink-0 h-8',
                  active
                    ? 'border-[var(--app-primary-border)] bg-[var(--app-primary-soft)] text-[var(--app-primary-text)] shadow-2xs'
                    : 'border-transparent text-[var(--app-fg-muted)] hover:bg-[var(--app-surface-muted)] hover:text-[var(--app-fg)]',
                  isContextTarget && 'ring-1 ring-inset ring-[var(--app-primary-border)]',
                )}
              >
                {tab.tooltip ? (
                  <Tooltip content={tab.tooltip} side="bottom">
                    {selectButton}
                  </Tooltip>
                ) : (
                  selectButton
                )}

                {canToggleInlinePin && onTogglePin && (
                  <Tooltip content={pinLabel} side="bottom">
                    <button
                      type="button"
                      aria-label={pinLabel}
                      aria-pressed={Boolean(tab.pinned)}
                      onClick={() => onTogglePin(tab.id)}
                      className={cn(
                        'inline-flex h-6 w-6 items-center justify-center rounded-md transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--app-ring)]',
                        !closable && 'mr-0.5',
                        active
                          ? 'text-[var(--app-primary-text)]/80 hover:bg-[var(--app-primary-soft-strong)] hover:text-[var(--app-primary-text)]'
                          : 'text-[var(--app-fg-faint)] hover:bg-[var(--app-surface-hover)] hover:text-[var(--app-fg)]',
                      )}
                    >
                      {tab.pinned ? <PinOff className="h-3 w-3" /> : <Pin className="h-3 w-3" />}
                    </button>
                  </Tooltip>
                )}

                {closable && onClose && (
                  <Tooltip content={closeLabel} side="bottom">
                    <button
                      type="button"
                      aria-label={closeLabel}
                      onClick={() => onClose(tab.id)}
                      className={cn(
                        'inline-flex h-6 w-6 mr-0.5 items-center justify-center rounded-md transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--app-ring)]',
                        active
                          ? 'text-[var(--app-primary-text)]/80 hover:bg-[var(--app-primary-soft-strong)] hover:text-[var(--app-primary-text)]'
                          : 'text-[var(--app-fg-faint)] hover:bg-[var(--app-surface-hover)] hover:text-[var(--app-fg)]',
                      )}
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </Tooltip>
                )}
              </div>
            )
          })}
        </nav>
      </AppHorizontalScroll>

      {trailing && <div className="flex items-center gap-1.5 shrink-0">{trailing}</div>}

      {hasActionsMenu && (
        <Tooltip content={t.actionsMenu} side="bottom" disabled={actionsMenuOpen}>
          <span className="inline-flex shrink-0">
            <AppActionMenu
              actions={chevronActions}
              label={t.actionsMenu}
              open={actionsMenuOpen}
              onOpenChange={setActionsMenuOpen}
              align="end"
              className="min-w-[11rem]"
            >
              <Button
                type="button"
                variant="ghost"
                size="iconSm"
                className="h-7 w-7 shrink-0"
                aria-label={t.actionsMenu}
              >
                <ChevronDown className="h-3.5 w-3.5" />
              </Button>
            </AppActionMenu>
          </span>
        </Tooltip>
      )}

      {enableContextMenu && (
        <AppContextMenu
          menu={contextMenu.menu}
          actions={contextMenuActions}
          label={t.tabContextMenu}
          onClose={contextMenu.close}
        />
      )}
    </div>
  )
}
