import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type FocusEvent,
  type KeyboardEvent,
  type PointerEvent,
} from 'react'

export const DEFAULT_OVERFLOW_TOOLTIP_OPEN_DELAY_MS = 200
export const DEFAULT_OVERFLOW_TOOLTIP_CLOSE_DELAY_MS = 120

export interface UseOverflowTooltipOptions {
  /** Disable tooltip opening entirely. Defaults to `false`. */
  disabled?: boolean
  /** Open delay on mouse hover in ms. Defaults to `200`. */
  openDelayMs?: number
  /** Hover-bridge grace period before closing when moving from trigger to tooltip content (ms). Defaults to `120`. */
  closeDelayMs?: number
  /** Allow truncated text elements to receive keyboard focus (`tabIndex={0}`) when overflowing (WCAG 1.4.13). Defaults to `true`. */
  focusable?: boolean
  /** Dependency list that should trigger a synchronous overflow re-measure. */
  deps?: readonly unknown[]
}

export interface OverflowTooltipTriggerProps {
  tabIndex?: number
  'data-overflowing': 'true' | 'false'
  onPointerEnter: (event: PointerEvent<HTMLElement>) => void
  onPointerLeave: () => void
  onPointerDown: () => void
  onFocus: (event: FocusEvent<HTMLElement>) => void
  onBlur: () => void
  onKeyDown: (event: KeyboardEvent<HTMLElement>) => void
}

export interface OverflowTooltipContentProps {
  onPointerEnter: (event: PointerEvent<HTMLElement>) => void
  onPointerLeave: () => void
}

export interface UseOverflowTooltipResult {
  containerRef: (node: HTMLElement | null) => void
  innerRef: (node: HTMLElement | null) => void
  isOverflowing: boolean
  overflowPx: number
  open: boolean
  setOpen: (open: boolean) => void
  dismiss: () => void
  measure: () => void
  triggerProps: OverflowTooltipTriggerProps
  contentProps: OverflowTooltipContentProps
}

/**
 * WCAG 1.4.13 compliant overflow-tooltip controller:
 * - Detects horizontal and vertical text truncation via `ResizeObserver`
 * - Exposes `tabIndex={0}` only when overflowing (keyboard-focusable)
 * - Supports hover-bridge grace period (`closeDelayMs`) so pointers can move onto the tooltip content
 * - Dismisses immediately on `Escape`, blur, scroll, or window blur
 */
export function useOverflowTooltip(options: UseOverflowTooltipOptions = {}): UseOverflowTooltipResult {
  const {
    disabled = false,
    openDelayMs = DEFAULT_OVERFLOW_TOOLTIP_OPEN_DELAY_MS,
    closeDelayMs = DEFAULT_OVERFLOW_TOOLTIP_CLOSE_DELAY_MS,
    focusable = true,
    deps = [],
  } = options

  const containerElRef = useRef<HTMLElement | null>(null)
  const innerElRef = useRef<HTMLElement | null>(null)
  const [observedContainer, setObservedContainer] = useState<HTMLElement | null>(null)
  const [observedInner, setObservedInner] = useState<HTMLElement | null>(null)
  const [isOverflowing, setIsOverflowing] = useState(false)
  const [overflowPx, setOverflowPx] = useState(0)
  const [open, setOpenState] = useState(false)

  const hoveredTriggerRef = useRef(false)
  const hoveredContentRef = useRef(false)
  const focusedRef = useRef(false)
  const pointerFocusRef = useRef(false)
  const openTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const closeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  const clearTimers = useCallback(() => {
    if (openTimerRef.current !== null) {
      clearTimeout(openTimerRef.current)
      openTimerRef.current = null
    }
    if (closeTimerRef.current !== null) {
      clearTimeout(closeTimerRef.current)
      closeTimerRef.current = null
    }
  }, [])

  const dismiss = useCallback(() => {
    clearTimers()
    hoveredTriggerRef.current = false
    hoveredContentRef.current = false
    focusedRef.current = false
    setOpenState(false)
  }, [clearTimers])

  const setOpen = useCallback(
    (next: boolean) => {
      if (!next) {
        dismiss()
        return
      }
      if (!disabled && isOverflowing) {
        clearTimers()
        setOpenState(true)
      }
    },
    [clearTimers, disabled, dismiss, isOverflowing],
  )

  const measure = useCallback(() => {
    const el = containerElRef.current
    if (!el) return
    const inner = innerElRef.current
    const scrollW = inner ? Math.max(el.scrollWidth, inner.scrollWidth) : el.scrollWidth
    const overflowX = scrollW - el.clientWidth
    const overflowY = el.scrollHeight - el.clientHeight
    const overflowing = overflowX > 0 || overflowY > 0
    setIsOverflowing(overflowing)
    setOverflowPx(Math.max(0, Math.ceil(overflowX)))
  }, [])

  const containerRef = useCallback((node: HTMLElement | null) => {
    containerElRef.current = node
    setObservedContainer(node)
  }, [])

  const innerRef = useCallback((node: HTMLElement | null) => {
    innerElRef.current = node
    setObservedInner(node)
  }, [])

  useLayoutEffect(() => {
    measure()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [measure, observedContainer, observedInner, ...deps])

  useEffect(() => {
    if (!observedContainer || typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(() => measure())
    observer.observe(observedContainer)
    if (observedInner) observer.observe(observedInner)
    return () => observer.disconnect()
  }, [measure, observedContainer, observedInner])

  useEffect(() => {
    if (disabled || !isOverflowing) {
      dismiss()
    }
  }, [disabled, isOverflowing, dismiss])

  useEffect(() => {
    if (!open) return

    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') {
        dismiss()
      }
    }
    const onScroll = () => dismiss()
    const onBlur = () => dismiss()

    document.addEventListener('keydown', onKeyDown, true)
    document.addEventListener('scroll', onScroll, true)
    window.addEventListener('blur', onBlur)

    return () => {
      document.removeEventListener('keydown', onKeyDown, true)
      document.removeEventListener('scroll', onScroll, true)
      window.removeEventListener('blur', onBlur)
    }
  }, [open, dismiss])

  useEffect(() => clearTimers, [clearTimers])

  const scheduleClose = useCallback(() => {
    if (closeTimerRef.current !== null) {
      clearTimeout(closeTimerRef.current)
      closeTimerRef.current = null
    }
    const tryClose = () => {
      closeTimerRef.current = null
      if (!hoveredTriggerRef.current && !hoveredContentRef.current && !focusedRef.current) {
        setOpenState(false)
      }
    }
    if (closeDelayMs <= 0) {
      tryClose()
    } else {
      closeTimerRef.current = setTimeout(tryClose, closeDelayMs)
    }
  }, [closeDelayMs])

  const scheduleOpen = useCallback(
    (immediate: boolean) => {
      clearTimers()
      if (disabled || !isOverflowing) return
      if (immediate || openDelayMs <= 0) {
        setOpenState(true)
      } else {
        openTimerRef.current = setTimeout(() => {
          openTimerRef.current = null
          if (!disabled && isOverflowing && (hoveredTriggerRef.current || focusedRef.current)) {
            setOpenState(true)
          }
        }, openDelayMs)
      }
    },
    [clearTimers, disabled, isOverflowing, openDelayMs],
  )

  const onPointerEnter = useCallback(
    (event: PointerEvent<HTMLElement>) => {
      if (event.pointerType === 'touch' || event.buttons !== 0) return
      hoveredTriggerRef.current = true
      if (closeTimerRef.current !== null) {
        clearTimeout(closeTimerRef.current)
        closeTimerRef.current = null
      }
      scheduleOpen(false)
    },
    [scheduleOpen],
  )

  const onPointerLeave = useCallback(() => {
    hoveredTriggerRef.current = false
    if (openTimerRef.current !== null) {
      clearTimeout(openTimerRef.current)
      openTimerRef.current = null
    }
    scheduleClose()
  }, [scheduleClose])

  const onPointerDown = useCallback(() => {
    pointerFocusRef.current = true
    dismiss()
  }, [dismiss])

  const onFocus = useCallback(
    (_event: FocusEvent<HTMLElement>) => {
      if (pointerFocusRef.current) {
        pointerFocusRef.current = false
        return
      }
      focusedRef.current = true
      scheduleOpen(true)
    },
    [scheduleOpen],
  )

  const onBlur = useCallback(() => {
    pointerFocusRef.current = false
    focusedRef.current = false
    scheduleClose()
  }, [scheduleClose])

  const onKeyDown = useCallback(
    (event: KeyboardEvent<HTMLElement>) => {
      if (event.key === 'Escape') {
        dismiss()
      }
    },
    [dismiss],
  )

  const onContentPointerEnter = useCallback((event: PointerEvent<HTMLElement>) => {
    if (event.pointerType === 'touch') return
    hoveredContentRef.current = true
    if (closeTimerRef.current !== null) {
      clearTimeout(closeTimerRef.current)
      closeTimerRef.current = null
    }
  }, [])

  const onContentPointerLeave = useCallback(() => {
    hoveredContentRef.current = false
    scheduleClose()
  }, [scheduleClose])

  return {
    containerRef,
    innerRef,
    isOverflowing,
    overflowPx,
    open: open && !disabled && isOverflowing,
    setOpen,
    dismiss,
    measure,
    triggerProps: {
      tabIndex: isOverflowing && focusable && !disabled ? 0 : undefined,
      'data-overflowing': isOverflowing ? 'true' : 'false',
      onPointerEnter,
      onPointerLeave,
      onPointerDown,
      onFocus,
      onBlur,
      onKeyDown,
    },
    contentProps: {
      onPointerEnter: onContentPointerEnter,
      onPointerLeave: onContentPointerLeave,
    },
  }
}
