import * as React from 'react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { cn } from '../../lib/cn.js'
import { AppScrollArea } from './AppScrollArea.js'

const ACTIVE_ATTRIBUTES = ['aria-selected', 'aria-current', 'aria-pressed']
const DEFAULT_ACTIVE_SELECTOR =
  '[aria-selected="true"],[aria-current]:not([aria-current="false"]):not([aria-current=""]),[aria-pressed="true"]'

export interface AppHorizontalScrollProps extends React.HTMLAttributes<HTMLDivElement> {
  /** Switch to unconstrained layout inside `@container (min-width: 64rem)`. */
  verticalAtWide?: boolean
  /** CSS selector used to automatically reveal active items when they change. */
  activeSelector?: string
  /** Optional class applied to the inner track wrapping children. */
  trackClassName?: string
  /** Optional class applied to the underlying ScrollArea viewport. */
  viewportClassName?: string
  /** Optional ref forwarded to the scrollable viewport element. */
  viewportRef?: React.Ref<HTMLDivElement>
  testId?: string
}

function assignRef<T>(ref: React.Ref<T> | undefined, value: T | null): void {
  if (!ref) return
  if (typeof ref === 'function') {
    ref(value)
  } else {
    ;(ref as React.MutableRefObject<T | null>).current = value
  }
}

function scrollRange(element: HTMLElement): { minimum: number; maximum: number; multiplier: number } {
  const style = window.getComputedStyle(element)
  const size =
    style.overflowX !== 'visible' && element.clientWidth > 0
      ? Math.max(0, element.scrollWidth - element.clientWidth)
      : 0
  return style.direction === 'rtl'
    ? { minimum: -size, maximum: 0, multiplier: -1 }
    : { minimum: 0, maximum: size, multiplier: 1 }
}

/**
 * Overflow-aware horizontal scroll container ported from Aruhaia's AppHorizontalScroll.
 * Converts vertical wheel events into horizontal scroll, keeps active or focused items revealed,
 * and exposes `data-overflow-left` / `data-overflow-right` for bidirectional edge fades.
 */
export function AppHorizontalScroll({
  verticalAtWide = false,
  activeSelector = DEFAULT_ACTIVE_SELECTOR,
  className,
  trackClassName,
  viewportClassName,
  viewportRef: externalViewportRef,
  testId,
  onFocus,
  children,
  ...props
}: AppHorizontalScrollProps) {
  const viewportElRef = useRef<HTMLDivElement | null>(null)
  const trackElRef = useRef<HTMLDivElement | null>(null)
  const activeItemRef = useRef<HTMLElement | null>(null)
  const pendingActiveRef = useRef(false)
  const lastSizeRef = useRef<{ root: number; inner: number }>({ root: 0, inner: 0 })
  const [overflowLeft, setOverflowLeft] = useState(false)
  const [overflowRight, setOverflowRight] = useState(false)

  const handleViewportRef = useCallback(
    (node: HTMLDivElement | null) => {
      viewportElRef.current = node
      assignRef(externalViewportRef, node)
    },
    [externalViewportRef],
  )

  const measure = useCallback(() => {
    const root = viewportElRef.current
    if (!root) return
    const { minimum, maximum } = scrollRange(root)
    const scrolled = root.scrollLeft
    setOverflowLeft(maximum > minimum && scrolled - minimum > 1)
    setOverflowRight(maximum > minimum && maximum - scrolled > 1)
  }, [])

  const reveal = useCallback((target: HTMLElement) => {
    const root = viewportElRef.current
    const track = trackElRef.current
    if (!root || !track?.contains(target)) return
    const { minimum, maximum } = scrollRange(root)
    if (minimum === maximum) return

    const view = root.getBoundingClientRect()
    const style = window.getComputedStyle(root)
    const leftMargin = Math.min(Number.parseFloat(style.scrollPaddingLeft) || 0, view.width / 5)
    const rightMargin = Math.min(Number.parseFloat(style.scrollPaddingRight) || 0, view.width / 5)
    const preferred = target.closest<HTMLElement>('[data-horizontal-scroll-item]') ?? target
    const item = preferred.getBoundingClientRect()
    const inside = view.width - leftMargin - rightMargin
    const bounds = item.width > inside ? target.getBoundingClientRect() : item
    const left = bounds.left - view.left - leftMargin
    const right = bounds.right - view.right + rightMargin
    const delta = left < 0 ? left : Math.max(right, 0)
    if (delta) {
      root.scrollLeft = Math.min(maximum, Math.max(minimum, root.scrollLeft + delta))
    }
  }, [])

  const reconcile = useCallback(() => {
    const root = viewportElRef.current
    const inner = trackElRef.current
    if (!root || !inner) return

    const nextActive = inner.querySelector<HTMLElement>(activeSelector)
    if (nextActive !== activeItemRef.current) {
      activeItemRef.current = nextActive
      pendingActiveRef.current = true
    }

    if (root.clientWidth > 0) {
      const focusEl = root.ownerDocument.activeElement
      if (activeItemRef.current && pendingActiveRef.current) {
        reveal(activeItemRef.current)
      } else if (focusEl instanceof HTMLElement && inner.contains(focusEl)) {
        reveal(focusEl)
      }
      pendingActiveRef.current = false
    }

    measure()
  }, [activeSelector, measure, reveal])

  useEffect(() => {
    const root = viewportElRef.current
    const inner = trackElRef.current
    if (!root || !inner) return

    const handleWheel = (event: WheelEvent) => {
      if (
        !event.cancelable ||
        event.defaultPrevented ||
        event.ctrlKey ||
        event.metaKey ||
        event.shiftKey ||
        event.deltaX ||
        !event.deltaY
      ) {
        return
      }
      const { minimum, maximum, multiplier } = scrollRange(root)
      if (minimum === maximum) return

      const lineHeight = Number.parseFloat(window.getComputedStyle(root).lineHeight)
      const unit = event.deltaMode === 2 ? root.clientWidth : event.deltaMode === 1 ? lineHeight || 16 : 1
      const offset = root.scrollLeft + event.deltaY * unit * multiplier
      const next = Math.min(maximum, Math.max(minimum, offset))
      if (next === root.scrollLeft) return

      event.preventDefault()
      root.scrollLeft = next
      measure()
    }

    root.addEventListener('scroll', measure, { passive: true })
    root.addEventListener('wheel', handleWheel, { passive: false })

    let resizeObserver: ResizeObserver | undefined
    if (typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(() => {
        const nextRoot = root.clientWidth
        const nextInner = inner.scrollWidth
        if (nextRoot !== lastSizeRef.current.root || nextInner !== lastSizeRef.current.inner) {
          lastSizeRef.current = { root: nextRoot, inner: nextInner }
          pendingActiveRef.current = true
        }
        reconcile()
      })
      resizeObserver.observe(root)
      resizeObserver.observe(inner)
    }

    let mutationObserver: MutationObserver | undefined
    if (typeof MutationObserver !== 'undefined') {
      mutationObserver = new MutationObserver(reconcile)
      mutationObserver.observe(inner, {
        attributes: true,
        attributeFilter: ACTIVE_ATTRIBUTES,
        childList: true,
        subtree: true,
      })
    }

    reconcile()

    return () => {
      root.removeEventListener('scroll', measure)
      root.removeEventListener('wheel', handleWheel)
      resizeObserver?.disconnect()
      mutationObserver?.disconnect()
    }
  }, [measure, reconcile])

  const handleFocus = useCallback(
    (event: React.FocusEvent<HTMLDivElement>) => {
      if (event.target instanceof HTMLElement) {
        reveal(event.target)
      }
      measure()
      onFocus?.(event)
    },
    [measure, onFocus, reveal],
  )

  return (
    <div
      data-testid={testId}
      data-horizontal-scroll=""
      data-wide-vertical={verticalAtWide ? '' : undefined}
      data-overflow-left={overflowLeft ? '' : undefined}
      data-overflow-right={overflowRight ? '' : undefined}
      onFocus={handleFocus}
      className={cn('app-horizontal-scroll min-w-0', className)}
      {...props}
    >
      <AppScrollArea
        orientation="horizontal"
        hideScrollbar
        viewportRef={handleViewportRef}
        viewportClassName={viewportClassName}
        className="app-horizontal-scroll__surface w-full"
      >
        <div ref={trackElRef} className={cn('app-horizontal-scroll__track', trackClassName)}>
          {children}
        </div>
      </AppScrollArea>
    </div>
  )
}
