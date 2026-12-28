import { useEffect, useRef, useState, type RefObject } from 'react'
import { useMediaQuery } from './useMediaQuery.js'

export const CONTAINER_BREAKPOINTS = {
  s: 640,
  m: 1024,
  l: 1280,
  xl: 1536,
} as const

export type ContainerDensity = 'compact' | 'comfortable' | 'spacious'

export function resolveContainerDensity(width: number): ContainerDensity {
  if (width < CONTAINER_BREAKPOINTS.s) return 'compact'
  if (width < CONTAINER_BREAKPOINTS.l) return 'comfortable'
  return 'spacious'
}

function readObservedWidth(entry: ResizeObserverEntry | undefined, element: Element): number {
  const borderWidth = entry?.borderBoxSize?.[0]?.inlineSize
  if (typeof borderWidth === 'number' && borderWidth > 0) return borderWidth
  const contentWidth = entry?.contentBoxSize?.[0]?.inlineSize
  if (typeof contentWidth === 'number' && contentWidth > 0) return contentWidth
  const rectWidth = entry?.contentRect?.width
  if (typeof rectWidth === 'number' && rectWidth > 0) return rectWidth
  const clientWidth = element instanceof HTMLElement ? element.clientWidth : 0
  if (clientWidth > 0) return clientWidth
  const domRectWidth = typeof element.getBoundingClientRect === 'function' ? element.getBoundingClientRect().width : 0
  return domRectWidth > 0 ? domRectWidth : 0
}

/**
 * Observes a container element's inline width via `ResizeObserver` and classifies it into
 * `'compact' | 'comfortable' | 'spacious'`. Gracefully retains `fallback` when `ResizeObserver`
 * is unavailable or when layout measurements are 0 (e.g. jsdom/happy-dom or detached trees).
 */
export function useContainerDensity(
  ref: RefObject<Element | null>,
  fallback: ContainerDensity = 'comfortable',
): ContainerDensity {
  const [density, setDensity] = useState<ContainerDensity>(fallback)
  const hasMeasuredRef = useRef(false)

  useEffect(() => {
    if (!hasMeasuredRef.current) {
      setDensity(fallback)
    }
  }, [fallback])

  useEffect(() => {
    const el = ref.current
    if (!el) return

    const initialWidth = readObservedWidth(undefined, el)
    if (initialWidth > 0) {
      hasMeasuredRef.current = true
      setDensity(resolveContainerDensity(initialWidth))
    }

    if (typeof ResizeObserver === 'undefined') return

    const observer = new ResizeObserver((entries) => {
      const width = readObservedWidth(entries[0], el)
      if (width > 0) {
        hasMeasuredRef.current = true
        setDensity(resolveContainerDensity(width))
      }
    })
    observer.observe(el)

    return () => observer.disconnect()
  }, [ref])

  return density
}

/**
 * Returns `'bottom'` on viewports narrower than `768px` and `'right'` on `>= 768px`.
 */
export function useResponsiveSheetPlacement(): 'bottom' | 'right' {
  const isWide = useMediaQuery('(min-width: 768px)', true)
  return isWide ? 'right' : 'bottom'
}
