import {
  Fragment,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
} from 'react'
import { createPortal } from 'react-dom'
import { ChevronRight, Loader2 } from 'lucide-react'
import { cn } from '../../lib/cn.js'
import { useShortcutBoundary } from '../../platform/shortcuts/react.js'
import { AppScrollArea } from './AppScrollArea.js'
import { menuSections, type MenuAction } from './menuActions.js'
import type { ContextMenuTarget } from './useTouchLongPressContextMenu.js'

export interface AppContextMenuProps<T = unknown> {
  menu: ContextMenuTarget<T> | null
  actions: readonly MenuAction[]
  label: string
  onClose: () => void
  onSelect?: (key: string, action: MenuAction) => void
  closeOnScroll?: boolean
  className?: string
}

const VIEWPORT_PADDING = 8

function renderMenuIcon(action: MenuAction) {
  if (action.busy) {
    return <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-[var(--app-fg-muted)]" aria-hidden="true" />
  }
  if (!action.icon) return null
  return (
    <span className="inline-flex h-4 w-4 shrink-0 items-center justify-center" aria-hidden="true">
      {action.icon}
    </span>
  )
}

function getEnabledMenuItems(container: HTMLElement | null): HTMLButtonElement[] {
  if (!container) return []
  return Array.from(container.querySelectorAll<HTMLButtonElement>(':scope > button[role="menuitem"]')).filter(
    (btn) => !btn.disabled && btn.getAttribute('aria-disabled') !== 'true',
  )
}

function getDirectMenuItems(container: HTMLElement | null): HTMLButtonElement[] {
  if (!container) return []
  return Array.from(container.querySelectorAll<HTMLButtonElement>('button[role="menuitem"]')).filter(
    (btn) =>
      btn.closest('[role="menu"]') === container && !btn.disabled && btn.getAttribute('aria-disabled') !== 'true',
  )
}

/**
 * Viewport-clamped floating context menu powered by semantic `MenuAction` groups, nested submenus,
 * and `useTouchLongPressContextMenu`. Auto-closes on Escape, outside pointer, ancestor scroll,
 * and window blur, restoring focus to `menu.returnFocus`.
 */
export function AppContextMenu<T = unknown>({
  menu,
  actions,
  label,
  onClose,
  onSelect,
  closeOnScroll = true,
  className,
}: AppContextMenuProps<T>) {
  const id = useId()
  const rootRef = useRef<HTMLDivElement | null>(null)
  const subMenuRef = useRef<HTMLDivElement | null>(null)
  const [coords, setCoords] = useState<{ left: number; top: number }>({ left: 0, top: 0 })
  const [openSubKey, setOpenSubKey] = useState<string | null>(null)
  const [subSide, setSubSide] = useState<'right' | 'left'>('right')
  const [subCoords, setSubCoords] = useState<{ left: number; top: number }>({ left: 0, top: 0 })

  const sections = useMemo(() => menuSections(actions), [actions])
  const isOpen = menu !== null && sections.length > 0
  const openSubAction = useMemo(() => {
    if (!openSubKey) return null
    for (const section of sections) {
      const match = section.actions.find((a) => a.key === openSubKey && a.children && a.children.length > 0)
      if (match) return match
    }
    return null
  }, [openSubKey, sections])

  useShortcutBoundary({
    id: `context-menu-${id}`,
    active: isOpen,
    blocking: true,
  })

  const restoreFocus = useCallback(() => {
    const target = menu?.returnFocus
    if (target && target.isConnected) {
      target.focus({ preventScroll: true })
    }
  }, [menu])

  const closeMenu = useCallback(
    (shouldRestoreFocus: boolean) => {
      setOpenSubKey(null)
      onClose()
      if (shouldRestoreFocus) restoreFocus()
    },
    [onClose, restoreFocus],
  )

  useEffect(() => {
    setOpenSubKey(null)
  }, [menu?.revision])

  useLayoutEffect(() => {
    if (!isOpen || !menu) return
    const el = rootRef.current
    const vw = typeof window !== 'undefined' ? window.innerWidth : 1024
    const vh = typeof window !== 'undefined' ? window.innerHeight : 768
    const rect = el?.getBoundingClientRect()
    const width = rect && rect.width > 0 ? rect.width : 208
    const height = rect && rect.height > 0 ? rect.height : 160
    const left = Math.max(VIEWPORT_PADDING, Math.min(menu.x, vw - width - VIEWPORT_PADDING))
    const top = Math.max(VIEWPORT_PADDING, Math.min(menu.y, vh - height - VIEWPORT_PADDING))
    setCoords({ left, top })
    setSubSide(left + width + 200 > vw - VIEWPORT_PADDING ? 'left' : 'right')
  }, [isOpen, menu])

  useEffect(() => {
    if (!isOpen) return
    const items = getDirectMenuItems(rootRef.current)
    const first = items[0] ?? getEnabledMenuItems(rootRef.current)[0]
    if (first) first.focus({ preventScroll: true })
    else rootRef.current?.focus({ preventScroll: true })
  }, [isOpen, menu?.revision])

  useEffect(() => {
    if (!isOpen || !menu) return

    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target
      if (!(target instanceof Node)) return
      if (rootRef.current?.contains(target)) return
      closeMenu(false)
    }

    const handleScroll = (event: Event) => {
      if (!closeOnScroll) return
      if (event.target instanceof Node && menu.returnFocus && event.target.contains(menu.returnFocus)) {
        closeMenu(false)
      }
    }

    const handleBlur = () => closeMenu(false)

    const handleKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        event.stopPropagation()
        if (openSubKey) {
          const parentBtn = rootRef.current?.querySelector<HTMLButtonElement>(`button[data-action-key="${openSubKey}"]`)
          setOpenSubKey(null)
          parentBtn?.focus({ preventScroll: true })
        } else {
          closeMenu(true)
        }
      }
    }

    document.addEventListener('pointerdown', handlePointerDown, true)
    document.addEventListener('scroll', handleScroll, true)
    document.addEventListener('keydown', handleKeyDown, true)
    window.addEventListener('blur', handleBlur)

    return () => {
      document.removeEventListener('pointerdown', handlePointerDown, true)
      document.removeEventListener('scroll', handleScroll, true)
      document.removeEventListener('keydown', handleKeyDown, true)
      window.removeEventListener('blur', handleBlur)
    }
  }, [isOpen, menu, closeOnScroll, closeMenu, openSubKey])

  const triggerAction = useCallback(
    (action: MenuAction) => {
      if (action.disabled || action.busy || (action.children && action.children.length > 0)) return
      closeMenu(true)
      action.onSelect?.()
      onSelect?.(action.key, action)
    },
    [closeMenu, onSelect],
  )

  const handleMenuKeyDown = (event: KeyboardEvent<HTMLDivElement>, isSubmenu: boolean) => {
    const container = event.currentTarget
    const items = getDirectMenuItems(container)
    const activeIndex = items.findIndex((item) => item === document.activeElement)

    if (event.key === 'ArrowDown') {
      event.preventDefault()
      if (items.length === 0) return
      items[(activeIndex + 1 + items.length) % items.length]?.focus({ preventScroll: true })
    } else if (event.key === 'ArrowUp') {
      event.preventDefault()
      if (items.length === 0) return
      items[(activeIndex - 1 + items.length) % items.length]?.focus({ preventScroll: true })
    } else if (event.key === 'Home') {
      event.preventDefault()
      items[0]?.focus({ preventScroll: true })
    } else if (event.key === 'End') {
      event.preventDefault()
      items[items.length - 1]?.focus({ preventScroll: true })
    } else if (event.key === 'Tab') {
      event.preventDefault()
      closeMenu(true)
    } else if (event.key === 'ArrowLeft' && isSubmenu) {
      event.preventDefault()
      event.stopPropagation()
      const parentKey = openSubKey
      setOpenSubKey(null)
      if (parentKey) {
        rootRef.current
          ?.querySelector<HTMLButtonElement>(`button[data-action-key="${parentKey}"]`)
          ?.focus({ preventScroll: true })
      }
    }
  }

  useLayoutEffect(() => {
    if (!openSubKey || !isOpen) return
    const parentBtn = rootRef.current?.querySelector<HTMLButtonElement>(`button[data-action-key="${openSubKey}"]`)
    const subEl = subMenuRef.current
    if (!parentBtn) return
    const vw = typeof window !== 'undefined' ? window.innerWidth : 1024
    const vh = typeof window !== 'undefined' ? window.innerHeight : 768
    const parentRect = parentBtn.getBoundingClientRect()
    const subRect = subEl?.getBoundingClientRect()
    const subWidth = subRect && subRect.width > 0 ? subRect.width : 176
    const subHeight = subRect && subRect.height > 0 ? subRect.height : 120

    const preferredLeft =
      subSide === 'right' && parentRect.right + 4 + subWidth <= vw - VIEWPORT_PADDING
        ? parentRect.right + 4
        : parentRect.left - subWidth - 4
    const left = Math.max(VIEWPORT_PADDING, Math.min(preferredLeft, vw - subWidth - VIEWPORT_PADDING))

    const preferredTop = parentRect.top - 4
    const flippedTop =
      preferredTop + subHeight > vh - VIEWPORT_PADDING ? parentRect.bottom + 4 - subHeight : preferredTop
    const top = Math.max(VIEWPORT_PADDING, Math.min(flippedTop, vh - subHeight - VIEWPORT_PADDING))
    setSubCoords({ left, top })
  }, [openSubKey, isOpen, subSide, coords])

  useEffect(() => {
    if (!openSubKey) return
    const frame = requestAnimationFrame(() => {
      getDirectMenuItems(subMenuRef.current)[0]?.focus({ preventScroll: true })
    })
    return () => cancelAnimationFrame(frame)
  }, [openSubKey])

  if (!isOpen || typeof document === 'undefined') return null

  return createPortal(
    <div
      ref={rootRef}
      role="menu"
      tabIndex={-1}
      aria-label={label}
      data-slot="context-menu"
      style={{ left: `${coords.left}px`, top: `${coords.top}px` }}
      onContextMenu={(event) => event.preventDefault()}
      onKeyDown={(event) => handleMenuKeyDown(event, false)}
      className={cn(
        'fixed z-[var(--app-z-popover)] min-w-[12rem] max-w-[calc(100vw-1rem)] rounded-xl border border-[var(--app-border)] bg-[var(--app-surface-raised)] text-[var(--app-fg)] shadow-[var(--app-shadow-floating)] focus:outline-none app-popover-motion',
        className,
      )}
    >
      <AppScrollArea viewportClassName="max-h-[calc(100dvh-1rem)] p-1">
        {sections.map((section, sectionIndex) => (
          <Fragment key={section.group.key}>
            {sectionIndex > 0 && <div role="separator" className="-mx-1 my-1 h-px bg-[var(--app-border)]" />}
            {section.actions.map((action) => {
              const isDisabled = Boolean(action.disabled || action.busy)
              const hasChildren = Boolean(action.children && action.children.length > 0)
              const isSubOpen = hasChildren && openSubKey === action.key

              return (
                <div
                  key={action.key}
                  className="relative"
                  onPointerEnter={() => {
                    if (hasChildren && !isDisabled) setOpenSubKey(action.key)
                    else if (openSubKey && !hasChildren) setOpenSubKey(null)
                  }}
                >
                  <button
                    type="button"
                    role="menuitem"
                    data-action-layout="tile"
                    data-action-key={action.key}
                    disabled={isDisabled}
                    aria-disabled={isDisabled || undefined}
                    aria-busy={action.busy || undefined}
                    aria-haspopup={hasChildren ? 'menu' : undefined}
                    aria-expanded={hasChildren ? isSubOpen : undefined}
                    onClick={() => {
                      if (hasChildren) setOpenSubKey((prev) => (prev === action.key ? null : action.key))
                      else triggerAction(action)
                    }}
                    onKeyDown={(event) => {
                      if (hasChildren && (event.key === 'ArrowRight' || event.key === 'Enter')) {
                        event.preventDefault()
                        event.stopPropagation()
                        setOpenSubKey(action.key)
                      }
                    }}
                    className={cn(
                      'flex w-full cursor-pointer select-none items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs sm:text-sm outline-none transition-colors disabled:pointer-events-none disabled:opacity-50',
                      action.destructive
                        ? 'text-[var(--app-danger)] hover:bg-[var(--app-danger-soft)] focus-visible:bg-[var(--app-danger-soft)]'
                        : 'text-[var(--app-fg)] hover:bg-[var(--app-primary-soft)] hover:text-[var(--app-primary-text)] focus-visible:bg-[var(--app-primary-soft)] focus-visible:text-[var(--app-primary-text)]',
                    )}
                  >
                    {renderMenuIcon(action)}
                    <span className="min-w-0 flex-1 truncate">{action.label}</span>
                    {action.hint && (
                      <span className="ml-auto pl-3 text-xs text-[var(--app-fg-muted)]">{action.hint}</span>
                    )}
                    {hasChildren && (
                      <ChevronRight
                        className="ml-auto h-3.5 w-3.5 shrink-0 text-[var(--app-fg-muted)]"
                        aria-hidden="true"
                      />
                    )}
                  </button>
                </div>
              )
            })}
          </Fragment>
        ))}
      </AppScrollArea>

      {openSubAction?.children && (
        <div
          ref={subMenuRef}
          role="menu"
          tabIndex={-1}
          aria-label={typeof openSubAction.label === 'string' ? openSubAction.label : openSubAction.key}
          style={{ left: `${subCoords.left}px`, top: `${subCoords.top}px` }}
          onKeyDown={(event) => {
            event.stopPropagation()
            handleMenuKeyDown(event, true)
          }}
          className="fixed z-[var(--app-z-popover)] min-w-[11rem] max-w-[calc(100vw-1rem)] rounded-xl border border-[var(--app-border)] bg-[var(--app-surface-raised)] text-[var(--app-fg)] shadow-[var(--app-shadow-floating)] focus:outline-none app-popover-motion"
        >
          <AppScrollArea viewportClassName="max-h-[calc(100dvh-1rem)] p-1">
            {menuSections(openSubAction.children).map((subSection, subIndex) => (
              <Fragment key={subSection.group.key}>
                {subIndex > 0 && <div role="separator" className="-mx-1 my-1 h-px bg-[var(--app-border)]" />}
                {subSection.actions.map((child) => {
                  const childDisabled = Boolean(child.disabled || child.busy)
                  return (
                    <button
                      key={child.key}
                      type="button"
                      role="menuitem"
                      data-action-layout="tile"
                      data-action-key={child.key}
                      disabled={childDisabled}
                      aria-disabled={childDisabled || undefined}
                      aria-busy={child.busy || undefined}
                      onClick={() => triggerAction(child)}
                      className={cn(
                        'flex w-full cursor-pointer select-none items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs sm:text-sm outline-none transition-colors disabled:pointer-events-none disabled:opacity-50',
                        child.destructive
                          ? 'text-[var(--app-danger)] hover:bg-[var(--app-danger-soft)] focus-visible:bg-[var(--app-danger-soft)]'
                          : 'text-[var(--app-fg)] hover:bg-[var(--app-primary-soft)] hover:text-[var(--app-primary-text)] focus-visible:bg-[var(--app-primary-soft)] focus-visible:text-[var(--app-primary-text)]',
                      )}
                    >
                      {renderMenuIcon(child)}
                      <span className="min-w-0 flex-1 truncate">{child.label}</span>
                      {child.hint && (
                        <span className="ml-auto pl-3 text-xs text-[var(--app-fg-muted)]">{child.hint}</span>
                      )}
                    </button>
                  )
                })}
              </Fragment>
            ))}
          </AppScrollArea>
        </div>
      )}
    </div>,
    document.body,
  )
}
