import { useCallback, useEffect, useState, type RefObject } from 'react'

export const DEFAULT_COLLAPSIBLE_MAX_HEIGHT_PX = 240

export interface UseCollapsibleHeightOptions {
  /** Collapsed height threshold in pixels. Defaults to `240`. */
  maxHeight?: number
  /** Optional inner content element observed alongside the container. */
  contentRef?: RefObject<HTMLElement | null>
  /** Initial uncontrolled expanded state. Defaults to `false`. */
  defaultExpanded?: boolean
  /** Controlled expanded state. */
  expanded?: boolean
  /** Controlled expanded change handler. */
  onExpandedChange?: (expanded: boolean) => void
}

export interface UseCollapsibleHeightResult {
  overflowing: boolean
  expanded: boolean
  setExpanded: (expanded: boolean) => void
  expand: () => void
  collapse: () => void
  toggle: () => void
  measure: () => void
}

/**
 * `ResizeObserver`-driven hook measuring whether a container's natural content
 * exceeds `maxHeight` and managing expand/collapse state cleanly.
 */
export function useCollapsibleHeight(
  containerRef: RefObject<HTMLElement | null>,
  optionsOrMaxHeight: number | UseCollapsibleHeightOptions = {},
): UseCollapsibleHeightResult {
  const options = typeof optionsOrMaxHeight === 'number' ? { maxHeight: optionsOrMaxHeight } : optionsOrMaxHeight
  const maxHeight = options.maxHeight ?? DEFAULT_COLLAPSIBLE_MAX_HEIGHT_PX
  const contentRef = options.contentRef
  const controlledExpanded = options.expanded
  const onExpandedChange = options.onExpandedChange

  const [uncontrolledExpanded, setUncontrolledExpanded] = useState(options.defaultExpanded ?? false)
  const [overflowing, setOverflowing] = useState(false)

  const expanded = controlledExpanded ?? uncontrolledExpanded

  const setExpanded = useCallback(
    (next: boolean) => {
      if (controlledExpanded === undefined) {
        setUncontrolledExpanded(next)
      }
      onExpandedChange?.(next)
    },
    [controlledExpanded, onExpandedChange],
  )

  const measure = useCallback(() => {
    const container = containerRef.current
    if (!container) {
      setOverflowing(false)
      return
    }
    const contentHeight = Math.max(container.scrollHeight, contentRef?.current?.scrollHeight ?? 0)
    const nextOverflowing = contentHeight > Math.ceil(maxHeight)
    setOverflowing(nextOverflowing)
    if (!nextOverflowing && controlledExpanded === undefined) {
      setUncontrolledExpanded(false)
    }
  }, [containerRef, contentRef, maxHeight, controlledExpanded])

  useEffect(() => {
    measure()
    const container = containerRef.current
    if (!container) return

    const handleLoad = () => measure()
    container.addEventListener('load', handleLoad, true)

    let observer: ResizeObserver | undefined
    if (typeof ResizeObserver === 'function') {
      observer = new ResizeObserver(() => measure())
      observer.observe(container)
      const content = contentRef?.current
      if (content && content !== container) {
        observer.observe(content)
      }
    }

    return () => {
      container.removeEventListener('load', handleLoad, true)
      observer?.disconnect()
    }
  }, [containerRef, contentRef, measure])

  const expand = useCallback(() => {
    if (!overflowing) return
    setExpanded(true)
  }, [overflowing, setExpanded])

  const collapse = useCallback(() => {
    setExpanded(false)
  }, [setExpanded])

  const toggle = useCallback(() => {
    if (!overflowing && !expanded) return
    setExpanded(!expanded)
  }, [overflowing, expanded, setExpanded])

  return {
    overflowing,
    expanded,
    setExpanded,
    expand,
    collapse,
    toggle,
    measure,
  }
}
