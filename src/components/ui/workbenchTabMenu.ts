import { createElement, type ComponentType, type ReactNode } from 'react'
import { ExternalLink, Link2, Pin, PinOff, RefreshCw, RotateCcw, X } from 'lucide-react'
import type { WorkbenchUiMessages } from '../../provider/messageTypes.js'
import { formatUiMessage } from '../../provider/WorkbenchUiProvider.js'
import { MENU_GROUPS, type MenuAction } from './menuActions.js'

export interface WorkbenchTabItem {
  id: string
  label: string
  icon?: ComponentType<{ className?: string }>
  pinned?: boolean
  closable?: boolean
  /** Whether this tab can be pinned or unpinned. Defaults to `true`. */
  pinnable?: boolean
  /** Optional URL associated with this tab for link copy or opening in a new browser tab. */
  href?: string
  badge?: ReactNode
  badgeCount?: number
  tooltip?: ReactNode
}

export interface BuildTabMenuActionsOptions {
  tabs: readonly WorkbenchTabItem[]
  messages: WorkbenchUiMessages['workspaceTabs']
  isContextMenu: boolean
  onRefresh?: (id: string) => void
  onReopenClosed?: () => void
  canReopenClosed?: boolean
  onTogglePin?: (id: string) => void
  onClose?: (id: string) => void
  onCloseLeft?: (id: string) => void
  onCloseRight?: (id: string) => void
  onCloseOthers?: (id: string) => void
  onCloseAll?: () => void
  onCopyUrl?: (id: string, tab: WorkbenchTabItem) => void
  onOpenInNewTab?: (id: string, tab: WorkbenchTabItem) => void
  getTabContextActions?: (tab: WorkbenchTabItem, builtIn: readonly MenuAction[]) => readonly MenuAction[]
}

export function isWorkbenchTabClosable(tab: WorkbenchTabItem): boolean {
  if (tab.pinned) return false
  return tab.closable ?? true
}

/**
 * Single source of truth for building workspace tab actions shared by per-tab right-click
 * context menus and the trailing chevron dropdown menu.
 */
export function buildTabMenuActions(
  targetTab: WorkbenchTabItem | null,
  options: BuildTabMenuActionsOptions,
): readonly MenuAction[] {
  const {
    tabs,
    messages,
    isContextMenu,
    onRefresh,
    onReopenClosed,
    canReopenClosed = false,
    onTogglePin,
    onClose,
    onCloseLeft,
    onCloseRight,
    onCloseOthers,
    onCloseAll,
    onCopyUrl,
    onOpenInNewTab,
    getTabContextActions,
  } = options

  const targetIdx = targetTab ? tabs.findIndex((tab) => tab.id === targetTab.id) : -1
  const canCloseTarget = Boolean(targetTab && isWorkbenchTabClosable(targetTab))
  const canCloseLeft = targetIdx > 0 && tabs.slice(0, targetIdx).some(isWorkbenchTabClosable)
  const canCloseRight = targetIdx >= 0 && tabs.slice(targetIdx + 1).some(isWorkbenchTabClosable)
  const canCloseOthers = Boolean(
    targetTab && tabs.some((tab) => tab.id !== targetTab.id && isWorkbenchTabClosable(tab)),
  )
  const canCloseAll = tabs.some(isWorkbenchTabClosable)
  const canTogglePin = Boolean(targetTab && targetTab.pinnable !== false)

  const builtIn: MenuAction[] = []

  // Primary group: Refresh, Reopen closed
  if (onRefresh) {
    builtIn.push({
      key: 'refresh',
      group: MENU_GROUPS.primary,
      order: 10,
      label: messages.refreshTab,
      icon: createElement(RefreshCw, { className: 'h-3.5 w-3.5' }),
      disabled: !targetTab,
      onSelect: () => {
        if (targetTab) onRefresh(targetTab.id)
      },
    })
  }

  if (onReopenClosed) {
    builtIn.push({
      key: 'reopen-closed',
      group: MENU_GROUPS.primary,
      order: 20,
      label: messages.reopenClosed,
      icon: createElement(RotateCcw, { className: 'h-3.5 w-3.5' }),
      disabled: !canReopenClosed,
      onSelect: () => onReopenClosed(),
    })
  }

  // Organize group: Pin/Unpin, Close, Close Left, Close Right, Close Others, Close All
  if (onTogglePin && targetTab) {
    builtIn.push({
      key: 'toggle-pin',
      group: MENU_GROUPS.organize,
      order: 10,
      label: formatUiMessage(targetTab.pinned ? messages.unpinTab : messages.pinTab, { label: targetTab.label }),
      icon: createElement(targetTab.pinned ? PinOff : Pin, { className: 'h-3.5 w-3.5' }),
      disabled: !canTogglePin,
      onSelect: () => {
        if (canTogglePin) onTogglePin(targetTab.id)
      },
    })
  }

  if (onClose) {
    builtIn.push({
      key: 'close',
      group: MENU_GROUPS.organize,
      order: 20,
      label:
        isContextMenu && targetTab
          ? formatUiMessage(messages.closeTab, { label: targetTab.label })
          : messages.closeCurrent,
      icon: createElement(X, { className: 'h-3.5 w-3.5' }),
      disabled: !canCloseTarget,
      onSelect: () => {
        if (targetTab && isWorkbenchTabClosable(targetTab)) onClose(targetTab.id)
      },
    })
  }

  if (onCloseLeft) {
    builtIn.push({
      key: 'close-left',
      group: MENU_GROUPS.organize,
      order: 30,
      label: messages.closeLeft,
      disabled: !canCloseLeft,
      onSelect: () => {
        if (targetTab) onCloseLeft(targetTab.id)
      },
    })
  }

  if (onCloseRight) {
    builtIn.push({
      key: 'close-right',
      group: MENU_GROUPS.organize,
      order: 40,
      label: messages.closeRight,
      disabled: !canCloseRight,
      onSelect: () => {
        if (targetTab) onCloseRight(targetTab.id)
      },
    })
  }

  if (onCloseOthers) {
    builtIn.push({
      key: 'close-others',
      group: MENU_GROUPS.organize,
      order: 50,
      label: messages.closeOthers,
      disabled: !canCloseOthers,
      onSelect: () => {
        if (targetTab) onCloseOthers(targetTab.id)
      },
    })
  }

  if (onCloseAll) {
    builtIn.push({
      key: 'close-all',
      group: MENU_GROUPS.organize,
      order: 60,
      label: messages.closeAll,
      disabled: !canCloseAll,
      onSelect: () => onCloseAll(),
    })
  }

  // Share group: Copy URL, Open in New Tab
  if (onCopyUrl) {
    builtIn.push({
      key: 'copy-url',
      group: MENU_GROUPS.share,
      order: 10,
      label: messages.copyTabUrl,
      icon: createElement(Link2, { className: 'h-3.5 w-3.5' }),
      disabled: !targetTab,
      onSelect: () => {
        if (targetTab) onCopyUrl(targetTab.id, targetTab)
      },
    })
  }

  if (onOpenInNewTab) {
    builtIn.push({
      key: 'open-in-new-tab',
      group: MENU_GROUPS.share,
      order: 20,
      label: messages.openInNewTab,
      icon: createElement(ExternalLink, { className: 'h-3.5 w-3.5' }),
      disabled: !targetTab,
      onSelect: () => {
        if (targetTab) onOpenInNewTab(targetTab.id, targetTab)
      },
    })
  }

  if (getTabContextActions && targetTab) {
    return getTabContextActions(targetTab, builtIn)
  }

  return builtIn
}
