import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react'

export interface ContextMenuTarget<T = unknown> {
  readonly revision: number
  readonly x: number
  readonly y: number
  readonly target: T
  readonly returnFocus: HTMLElement
}

export interface UseTouchLongPressContextMenuOptions {
  /** Duration in ms before a touch/pen press opens the menu. Defaults to `500`. */
  longPressMs?: number
  /** Pointer drift radius in px that cancels a pending long-press. Defaults to `10`. */
  driftThresholdPx?: number
  /** Trailing click suppression window in ms after a long-press opens the menu. Defaults to `700`. */
  suppressClickMs?: number
  /** Auto-close the menu when an ancestor of `returnFocus` scrolls. Defaults to `true`. */
  closeOnScroll?: boolean
  /** Optional CSS selector whose matching elements (or descendants) preserve native context menus. */
  excludeSelector?: string
  /** Enable touch/pen long-press trigger on pointerdown. Defaults to `true`. */
  enableTouchLongPress?: boolean
}

export interface ContextMenuTriggerProps {
  onContextMenu: (event: ReactMouseEvent<HTMLElement>) => void
  onKeyDown: (event: ReactKeyboardEvent<HTMLElement>) => void
  onPointerDown: (event: ReactPointerEvent<HTMLElement>) => void
  onPointerMove: (event: ReactPointerEvent<HTMLElement>) => void
  onPointerUp: () => void
  onPointerCancel: () => void
  onPointerLeave: () => void
  onClickCapture: (event: ReactMouseEvent<HTMLElement>) => void
}

const NATIVE_CONTEXT_MENU_SELECTOR =
  'input, textarea, select, [contenteditable]:not([contenteditable="false"]), a[href], img, video, audio, pre, [data-native-context-menu="true"]'

function isEligibleContextMenuOrigin(origin: Element, excludeSelector?: string): boolean {
  if (origin.closest(NATIVE_CONTEXT_MENU_SELECTOR)) return false
  if (excludeSelector && origin.closest(excludeSelector)) return false
  const selectedText = typeof globalThis.getSelection === 'function' ? globalThis.getSelection()?.toString() : ''
  return !selectedText
}

function isKeyboardContextTrigger(event: Pick<KeyboardEvent, 'key' | 'shiftKey'>): boolean {
  return event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10')
}

function buildContextMenuTarget<T>(
  revision: number,
  host: HTMLElement,
  origin: Element,
  target: T,
  x: number,
  y: number,
  keyboard: boolean,
): ContextMenuTarget<T> {
  const closest = origin.closest<HTMLElement>('button, [tabindex]')
  const returnFocus =
    (closest && host.contains(closest) ? closest : null) ??
    host.querySelector<HTMLElement>('button, [tabindex]') ??
    host
  const bounds = returnFocus.getBoundingClientRect()
  return {
    revision,
    x: keyboard ? bounds.left : x,
    y: keyboard ? bounds.bottom : y,
    target,
    returnFocus,
  }
}

interface PendingPress {
  x: number
  y: number
  timer: ReturnType<typeof setTimeout>
}

/**
 * Manages floating context menu state across right-click, keyboard (`Shift+F10` / `ContextMenu`),
 * and cancellable touch/pen long-press (500ms hold, >10px drift cancel, 700ms trailing click suppress),
 * while preserving native menus on editable fields, links, media, and active text selections.
 */
export function useTouchLongPressContextMenu<T = unknown>(options: UseTouchLongPressContextMenuOptions = {}) {
  const {
    longPressMs = 500,
    driftThresholdPx = 10,
    suppressClickMs = 700,
    closeOnScroll = true,
    excludeSelector,
    enableTouchLongPress = true,
  } = options

  const [menu, setMenu] = useState<ContextMenuTarget<T> | null>(null)
  const revisionRef = useRef(0)
  const pressRef = useRef<PendingPress | null>(null)
  const suppressClickUntilRef = useRef(0)

  const cancelPress = useCallback(() => {
    if (pressRef.current !== null) {
      clearTimeout(pressRef.current.timer)
      pressRef.current = null
    }
  }, [])

  const close = useCallback(() => {
    cancelPress()
    setMenu(null)
  }, [cancelPress])

  const openAt = useCallback(
    (host: HTMLElement, origin: Element, target: T, x: number, y: number, keyboard: boolean) => {
      revisionRef.current += 1
      setMenu(buildContextMenuTarget(revisionRef.current, host, origin, target, x, y, keyboard))
    },
    [],
  )

  const open = useCallback(
    (
      event: ReactMouseEvent<HTMLElement> | ReactKeyboardEvent<HTMLElement> | MouseEvent | KeyboardEvent,
      target: T,
    ): boolean => {
      const isKeyboard = 'key' in event && typeof event.key === 'string'
      if (isKeyboard && !isKeyboardContextTrigger(event)) return false
      if (event.defaultPrevented) return false

      const origin = event.target
      const host = event.currentTarget
      if (!(origin instanceof Element) || !(host instanceof HTMLElement)) return false
      if (!isEligibleContextMenuOrigin(origin, excludeSelector)) return false

      event.preventDefault()
      event.stopPropagation()

      const clientX = isKeyboard || !('clientX' in event) ? 0 : event.clientX
      const clientY = isKeyboard || !('clientY' in event) ? 0 : event.clientY
      openAt(host, origin, target, clientX, clientY, isKeyboard)
      return true
    },
    [excludeSelector, openAt],
  )

  const pointerDown = useCallback(
    (event: ReactPointerEvent<HTMLElement> | PointerEvent, target: T, beforeOpen?: () => void) => {
      cancelPress()
      if (!enableTouchLongPress) return
      const isTouchOrPen = event.pointerType === 'touch' || event.pointerType === 'pen'
      if (!isTouchOrPen || event.defaultPrevented || !event.isPrimary || event.button !== 0) return
      const host = event.currentTarget
      const origin = event.target
      if (!(host instanceof HTMLElement) || !(origin instanceof Element)) return
      if (!isEligibleContextMenuOrigin(origin, excludeSelector)) return

      const { clientX: x, clientY: y } = event
      pressRef.current = {
        x,
        y,
        timer: setTimeout(() => {
          pressRef.current = null
          if (!host.isConnected || !isEligibleContextMenuOrigin(origin, excludeSelector)) return
          suppressClickUntilRef.current = Date.now() + suppressClickMs
          beforeOpen?.()
          openAt(host, origin, target, x, y, false)
        }, longPressMs),
      }
    },
    [cancelPress, enableTouchLongPress, excludeSelector, longPressMs, openAt, suppressClickMs],
  )

  const pointerMove = useCallback(
    (event: ReactPointerEvent<HTMLElement> | PointerEvent) => {
      const active = pressRef.current
      if (!active) return
      if (Math.hypot(event.clientX - active.x, event.clientY - active.y) > driftThresholdPx) {
        cancelPress()
      }
    },
    [cancelPress, driftThresholdPx],
  )

  const suppressClick = useCallback((event: ReactMouseEvent<HTMLElement> | MouseEvent) => {
    if (Date.now() >= suppressClickUntilRef.current) return
    event.preventDefault()
    event.stopPropagation()
    suppressClickUntilRef.current = 0
  }, [])

  useEffect(() => {
    if (!menu) return

    const handleScroll = (event: Event) => {
      if (!closeOnScroll) return
      if (event.target instanceof Node && menu.returnFocus && event.target.contains(menu.returnFocus)) {
        close()
      }
    }
    const handleBlur = () => close()

    document.addEventListener('scroll', handleScroll, true)
    window.addEventListener('blur', handleBlur)
    return () => {
      document.removeEventListener('scroll', handleScroll, true)
      window.removeEventListener('blur', handleBlur)
    }
  }, [menu, closeOnScroll, close])

  useEffect(() => cancelPress, [cancelPress])

  const getTriggerProps = useCallback(
    (target: T, triggerOptions?: { beforeOpen?: () => void }): ContextMenuTriggerProps => ({
      onContextMenu: (event) => {
        open(event, target)
      },
      onKeyDown: (event) => {
        open(event, target)
      },
      onPointerDown: (event) => {
        pointerDown(event, target, triggerOptions?.beforeOpen)
      },
      onPointerMove: (event) => {
        pointerMove(event)
      },
      onPointerUp: cancelPress,
      onPointerCancel: cancelPress,
      onPointerLeave: cancelPress,
      onClickCapture: (event) => {
        suppressClick(event)
      },
    }),
    [open, pointerDown, pointerMove, cancelPress, suppressClick],
  )

  return {
    menu,
    open,
    close,
    pointerDown,
    pointerMove,
    cancelPress,
    suppressClick,
    getTriggerProps,
  }
}
