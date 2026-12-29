import { useCallback, useEffect, useRef, useState, type FocusEvent, type PointerEvent, type ReactNode } from 'react'
import * as PopoverPrimitive from '@radix-ui/react-popover'
import { cn } from '../../lib/cn.js'

export interface AppHoverPopoverProps {
  /** Semantic trigger element (must be a button or focusable interactive element). */
  trigger: ReactNode
  /** Rich detail content rendered inside the floating popover card. */
  content: ReactNode
  /** Optional container wrapping the trigger/anchor; hovering or focusing inside opens the popover. */
  children?: (ctx: {
    onMouseEnter: () => void
    onMouseLeave: () => void
    onPointerEnter: (event: PointerEvent<HTMLElement>) => void
    onPointerLeave: (event: PointerEvent<HTMLElement>) => void
    onFocus: (event: FocusEvent<HTMLElement>) => void
    onBlur: (event: FocusEvent<HTMLElement>) => void
    open: boolean
    triggerNode: ReactNode
  }) => ReactNode
  side?: 'top' | 'right' | 'bottom' | 'left'
  align?: 'start' | 'center' | 'end'
  sideOffset?: number
  openDelayMs?: number
  closeDelayMs?: number
  contentClassName?: string
  testId?: string
}

function matchesFocusVisible(el: Element): boolean {
  try {
    return el.matches(':focus-visible')
  } catch {
    return true
  }
}

/**
 * WCAG 1.4.13 hover-or-focus popover built on Radix Popover.
 * Supports mouse-only delayed hover open (ignoring touch compatibility hover), keyboard focus open/blur close,
 * hoverable content grace period, Esc dismissal, and touch click toggle.
 */
export function AppHoverPopover({
  trigger,
  content,
  children,
  side = 'top',
  align = 'center',
  sideOffset = 8,
  openDelayMs = 150,
  closeDelayMs = 120,
  contentClassName,
  testId,
}: AppHoverPopoverProps) {
  const [open, setOpen] = useState(false)
  const openTimerRef = useRef<number | null>(null)
  const closeTimerRef = useRef<number | null>(null)
  const contentRef = useRef<HTMLDivElement | null>(null)
  const anchorRef = useRef<HTMLElement | null>(null)

  const clearTimers = useCallback(() => {
    if (openTimerRef.current !== null) {
      window.clearTimeout(openTimerRef.current)
      openTimerRef.current = null
    }
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current)
      closeTimerRef.current = null
    }
  }, [])

  useEffect(() => clearTimers, [clearTimers])

  const scheduleOpen = useCallback(() => {
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current)
      closeTimerRef.current = null
    }
    if (open || openTimerRef.current !== null) return
    openTimerRef.current = window.setTimeout(() => {
      openTimerRef.current = null
      setOpen(true)
    }, openDelayMs)
  }, [open, openDelayMs])

  const scheduleClose = useCallback(() => {
    if (openTimerRef.current !== null) {
      window.clearTimeout(openTimerRef.current)
      openTimerRef.current = null
    }
    if (!open) return
    closeTimerRef.current = window.setTimeout(() => {
      closeTimerRef.current = null
      setOpen(false)
    }, closeDelayMs)
  }, [open, closeDelayMs])

  const handlePointerEnter = useCallback(
    (event: PointerEvent<HTMLElement>) => {
      if (event.pointerType && event.pointerType !== 'mouse') return
      anchorRef.current = event.currentTarget
      scheduleOpen()
    },
    [scheduleOpen],
  )

  const handlePointerLeave = useCallback(
    (event: PointerEvent<HTMLElement>) => {
      if (event.pointerType && event.pointerType !== 'mouse') return
      scheduleClose()
    },
    [scheduleClose],
  )

  const handleFocus = useCallback(
    (event: FocusEvent<HTMLElement>) => {
      anchorRef.current = event.currentTarget
      if (!matchesFocusVisible(event.currentTarget)) return
      clearTimers()
      setOpen(true)
    },
    [clearTimers],
  )

  const handleBlur = useCallback(
    (event: FocusEvent<HTMLElement>) => {
      const next = event.relatedTarget
      if (next instanceof Node && (contentRef.current?.contains(next) || anchorRef.current?.contains(next))) {
        return
      }
      scheduleClose()
    },
    [scheduleClose],
  )

  const handleOpenChange = useCallback(
    (next: boolean) => {
      clearTimers()
      setOpen(next)
    },
    [clearTimers],
  )

  return (
    <PopoverPrimitive.Root open={open} onOpenChange={handleOpenChange}>
      {children ? (
        <PopoverPrimitive.Anchor asChild>
          {children({
            onMouseEnter: scheduleOpen,
            onMouseLeave: scheduleClose,
            onPointerEnter: handlePointerEnter,
            onPointerLeave: handlePointerLeave,
            onFocus: handleFocus,
            onBlur: handleBlur,
            open,
            triggerNode: <PopoverPrimitive.Trigger asChild>{trigger}</PopoverPrimitive.Trigger>,
          })}
        </PopoverPrimitive.Anchor>
      ) : (
        <PopoverPrimitive.Trigger
          asChild
          onPointerEnter={handlePointerEnter}
          onPointerLeave={handlePointerLeave}
          onFocus={handleFocus}
          onBlur={handleBlur}
        >
          {trigger}
        </PopoverPrimitive.Trigger>
      )}
      <PopoverPrimitive.Portal>
        <PopoverPrimitive.Content
          ref={contentRef}
          data-testid={testId}
          side={side}
          align={align}
          sideOffset={sideOffset}
          onOpenAutoFocus={(e) => e.preventDefault()}
          onPointerEnter={handlePointerEnter}
          onPointerLeave={handlePointerLeave}
          onBlur={handleBlur}
          className={cn(
            'z-[var(--app-z-popover)] w-72 max-w-[min(22rem,calc(100vw-2rem))] rounded-xl border border-[var(--app-border)] bg-[var(--app-surface-raised)] p-3.5 text-xs text-[var(--app-fg)] shadow-[var(--app-shadow-floating)] focus:outline-none app-popover-motion',
            contentClassName,
          )}
        >
          {content}
        </PopoverPrimitive.Content>
      </PopoverPrimitive.Portal>
    </PopoverPrimitive.Root>
  )
}
