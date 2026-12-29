import { useCallback, useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react'

export interface UseStickToBottomOptions {
  /** Pixel distance from the bottom edge still treated as pinned to the bottom. Defaults to `48`. */
  threshold?: number
  /** Reset stickiness and unread indicator when switching streams or logs. */
  resetKey?: unknown
  /** Dependency values representing appended/prepended content updates. */
  contentDeps?: readonly unknown[]
  /** Default scroll behavior used by `scrollToBottom`. Defaults to `'auto'`. */
  behavior?: ScrollBehavior
}

export interface UseStickToBottomResult {
  /** Whether the scroll viewport is currently within `threshold` pixels of the bottom edge. */
  isNearBottom: boolean
  /** Whether content changed while the user was scrolled away from the bottom. */
  hasNew: boolean
  /** Scrolls the viewport to the bottom and clears `hasNew`. */
  scrollToBottom: (behavior?: ScrollBehavior) => void
  /**
   * Preserves the visual scroll anchor across prepend mutations (both synchronous DOM
   * updates and React state updates committed in the next render).
   */
  preserveAnchor: (beforeMutation: () => void) => void
}

function computeIsNearBottom(el: HTMLElement, threshold: number): boolean {
  const distance = el.scrollHeight - el.scrollTop - el.clientHeight
  return distance <= Math.max(0, threshold)
}

/**
 * Tracks scroll proximity to the bottom of a scrollable viewport (such as `<AppScrollArea>`'s
 * `viewportRef`), auto-following newly appended content without yanking the viewport when a
 * user scrolls upward to inspect earlier lines.
 */
export function useStickToBottom(
  viewportRef: RefObject<HTMLElement | null>,
  options: UseStickToBottomOptions = {},
): UseStickToBottomResult {
  const { threshold = 48, resetKey, contentDeps = [], behavior: defaultBehavior = 'auto' } = options

  const [isNearBottom, setIsNearBottom] = useState(true)
  const [hasNew, setHasNew] = useState(false)

  const isNearBottomRef = useRef(true)
  const initializedRef = useRef(false)
  const pendingAnchorRef = useRef<{ prevHeight: number; prevTop: number } | null>(null)

  const applyScrollBottom = useCallback(
    (scrollBehavior: ScrollBehavior = defaultBehavior) => {
      const el = viewportRef.current
      if (!el) return
      if (scrollBehavior === 'smooth' && typeof el.scrollTo === 'function') {
        el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' })
      } else {
        el.scrollTop = el.scrollHeight
      }
      isNearBottomRef.current = true
      setIsNearBottom(true)
      setHasNew(false)
    },
    [viewportRef, defaultBehavior],
  )

  const preserveAnchor = useCallback(
    (beforeMutation: () => void) => {
      const el = viewportRef.current
      if (!el) {
        beforeMutation()
        return
      }
      const prevHeight = el.scrollHeight
      const prevTop = el.scrollTop
      pendingAnchorRef.current = { prevHeight, prevTop }
      beforeMutation()
      const delta = el.scrollHeight - prevHeight
      if (delta !== 0) {
        el.scrollTop = prevTop + delta
        pendingAnchorRef.current = null
        const near = computeIsNearBottom(el, threshold)
        isNearBottomRef.current = near
        setIsNearBottom(near)
      }
    },
    [viewportRef, threshold],
  )

  useEffect(() => {
    const el = viewportRef.current
    if (!el) return

    const handleScroll = () => {
      const near = computeIsNearBottom(el, threshold)
      isNearBottomRef.current = near
      setIsNearBottom(near)
      if (near) {
        setHasNew(false)
      }
    }

    el.addEventListener('scroll', handleScroll, { passive: true })
    return () => {
      el.removeEventListener('scroll', handleScroll)
    }
  }, [viewportRef, threshold, resetKey])

  useLayoutEffect(() => {
    initializedRef.current = false
    pendingAnchorRef.current = null
    isNearBottomRef.current = true
    setIsNearBottom(true)
    setHasNew(false)
    const el = viewportRef.current
    if (el) {
      el.scrollTop = el.scrollHeight
    }
  }, [viewportRef, resetKey])

  useLayoutEffect(() => {
    const el = viewportRef.current
    if (!el) return

    if (pendingAnchorRef.current) {
      const { prevHeight, prevTop } = pendingAnchorRef.current
      pendingAnchorRef.current = null
      const delta = el.scrollHeight - prevHeight
      if (delta !== 0) {
        el.scrollTop = prevTop + delta
      }
      const near = computeIsNearBottom(el, threshold)
      isNearBottomRef.current = near
      setIsNearBottom(near)
      return
    }

    if (!initializedRef.current) {
      initializedRef.current = true
      el.scrollTop = el.scrollHeight
      isNearBottomRef.current = true
      setIsNearBottom(true)
      setHasNew(false)
      return
    }

    if (isNearBottomRef.current) {
      el.scrollTop = el.scrollHeight
      setHasNew(false)
    } else {
      setHasNew(true)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [viewportRef, threshold, ...contentDeps])

  return {
    isNearBottom,
    hasNew,
    scrollToBottom: applyScrollBottom,
    preserveAnchor,
  }
}
