import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FocusEvent,
  type KeyboardEvent,
  type PointerEvent,
  type ReactElement,
  type ReactNode,
} from 'react'
import * as TooltipPrimitive from '@radix-ui/react-tooltip'
import { cn } from '../../lib/cn.js'

export const DEFAULT_ACTION_TOOLTIP_DELAY_MS = 200

export interface AppActionTooltipProps {
  content: ReactNode
  children: ReactElement
  side?: 'top' | 'right' | 'bottom' | 'left'
  delayMs?: number
  disabled?: boolean
  /**
   * When `true` (e.g. pinned help tooltips), pressing Escape while open consumes the event
   * instead of bubbling to enclosing overlays/drawers. Defaults to `false` for descriptive action tooltips.
   */
  consumeEscape?: boolean
  className?: string
}

function isExpandedTrigger(el: Element | null): boolean {
  return Boolean(el?.closest('[aria-expanded="true"], [data-state="open"]'))
}

function matchesFocusVisible(el: Element): boolean {
  try {
    return el.matches(':focus-visible')
  } catch {
    return false
  }
}

/**
 * Pointer-aware accessible tooltip built on Radix Tooltip (relies on the single root
 * `<TooltipProvider>` mounted by `<WorkbenchUiProvider>`).
 * Opens only on mouse hover (ignoring touch compatibility hover) or keyboard `:focus-visible`,
 * and dismisses immediately on pointerdown, click, Escape, scroll, or expanded trigger state.
 */
export function AppActionTooltip({
  content,
  children,
  side = 'top',
  delayMs = DEFAULT_ACTION_TOOLTIP_DELAY_MS,
  disabled = false,
  consumeEscape = false,
  className,
}: AppActionTooltipProps) {
  const [open, setOpen] = useState(false)
  const [pending, setPending] = useState(false)

  const hoveredRef = useRef(false)
  const focusedRef = useRef(false)
  const pointerFocusRef = useRef(false)
  const showTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const triggerRef = useRef<Element | null>(null)

  const hasContent = content !== null && content !== undefined && content !== false

  const clearShowTimer = useCallback(() => {
    if (showTimerRef.current !== null) {
      clearTimeout(showTimerRef.current)
      showTimerRef.current = null
    }
    setPending(false)
  }, [])

  const dismiss = useCallback(() => {
    clearShowTimer()
    hoveredRef.current = false
    focusedRef.current = false
    setOpen(false)
  }, [clearShowTimer])

  useEffect(() => {
    if (disabled || !hasContent) {
      dismiss()
    }
  }, [disabled, hasContent, dismiss])

  useEffect(() => {
    if (!open && !pending) return

    const handleGlobalPointerDown = () => dismiss()
    const handleGlobalScroll = () => dismiss()
    const handleGlobalKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') {
        if (open && consumeEscape) {
          event.preventDefault()
          event.stopPropagation()
        }
        dismiss()
      }
    }
    const handleWindowBlur = () => dismiss()

    document.addEventListener('pointerdown', handleGlobalPointerDown, true)
    document.addEventListener('scroll', handleGlobalScroll, true)
    document.addEventListener('keydown', handleGlobalKeyDown, true)
    window.addEventListener('blur', handleWindowBlur)

    return () => {
      document.removeEventListener('pointerdown', handleGlobalPointerDown, true)
      document.removeEventListener('scroll', handleGlobalScroll, true)
      document.removeEventListener('keydown', handleGlobalKeyDown, true)
      window.removeEventListener('blur', handleWindowBlur)
    }
  }, [open, pending, consumeEscape, dismiss])

  useEffect(() => clearShowTimer, [clearShowTimer])

  const scheduleOpen = useCallback(
    (target: Element, immediate: boolean) => {
      clearShowTimer()
      if (disabled || !hasContent || isExpandedTrigger(target)) return
      triggerRef.current = target

      const openNow = () => {
        showTimerRef.current = null
        setPending(false)
        const currentTarget = triggerRef.current
        if (disabled || !hasContent || !currentTarget?.isConnected || isExpandedTrigger(currentTarget)) {
          return
        }
        setOpen(true)
      }

      if (immediate || delayMs <= 0) {
        openNow()
      } else {
        setPending(true)
        showTimerRef.current = setTimeout(openNow, delayMs)
      }
    },
    [clearShowTimer, delayMs, disabled, hasContent],
  )

  const handlePointerEnter = useCallback(
    (event: PointerEvent<HTMLElement>) => {
      if (event.pointerType !== 'mouse' || event.buttons !== 0) return
      hoveredRef.current = true
      scheduleOpen(event.currentTarget, false)
    },
    [scheduleOpen],
  )

  const handlePointerLeave = useCallback(() => {
    hoveredRef.current = false
    clearShowTimer()
    if (!focusedRef.current) {
      setOpen(false)
    }
  }, [clearShowTimer])

  const handlePointerDown = useCallback(() => {
    pointerFocusRef.current = true
    dismiss()
  }, [dismiss])

  const handleClick = useCallback(() => {
    dismiss()
  }, [dismiss])

  const handleFocus = useCallback(
    (event: FocusEvent<HTMLElement>) => {
      if (pointerFocusRef.current) return
      if (!matchesFocusVisible(event.currentTarget)) return
      focusedRef.current = true
      scheduleOpen(event.currentTarget, true)
    },
    [scheduleOpen],
  )

  const handleBlur = useCallback(() => {
    pointerFocusRef.current = false
    focusedRef.current = false
    clearShowTimer()
    if (!hoveredRef.current) {
      setOpen(false)
    }
  }, [clearShowTimer])

  const handleKeyDown = useCallback(
    (event: KeyboardEvent<HTMLElement>) => {
      if (event.key === 'Escape' || event.key === 'Enter' || event.key === ' ') {
        dismiss()
      }
    },
    [dismiss],
  )

  const handleOpenChange = useCallback(
    (next: boolean) => {
      if (!next) dismiss()
    },
    [dismiss],
  )

  const handleContentPointerEnter = useCallback((event: PointerEvent<HTMLDivElement>) => {
    if (event.pointerType !== 'mouse') return
    hoveredRef.current = true
  }, [])

  const handleContentPointerLeave = useCallback(() => {
    hoveredRef.current = false
    if (!focusedRef.current) {
      setOpen(false)
    }
  }, [])

  const isVisible = open && !disabled && hasContent

  return (
    <TooltipPrimitive.Root open={isVisible} onOpenChange={handleOpenChange} delayDuration={delayMs}>
      <TooltipPrimitive.Trigger
        asChild
        onPointerEnter={handlePointerEnter}
        onPointerLeave={handlePointerLeave}
        onPointerDown={handlePointerDown}
        onClick={handleClick}
        onFocus={handleFocus}
        onBlur={handleBlur}
        onKeyDown={handleKeyDown}
      >
        {children}
      </TooltipPrimitive.Trigger>
      <TooltipPrimitive.Portal>
        <TooltipPrimitive.Content
          side={side}
          sideOffset={8}
          onPointerEnter={handleContentPointerEnter}
          onPointerLeave={handleContentPointerLeave}
          className={cn(
            'z-[var(--app-z-tooltip)] max-w-xs rounded-lg border border-[var(--app-border)] bg-[var(--app-surface-raised)] px-2.5 py-1.5 text-xs font-medium text-[var(--app-fg)] shadow-[var(--app-shadow-floating)] app-popover-motion',
            className,
          )}
        >
          {content}
        </TooltipPrimitive.Content>
      </TooltipPrimitive.Portal>
    </TooltipPrimitive.Root>
  )
}
