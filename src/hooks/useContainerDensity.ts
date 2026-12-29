import { useCallback, useEffect, useRef, useState, type RefObject } from 'react'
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

function isElementRef(target: RefObject<Element | null> | Element | null): target is RefObject<Element | null> {
  return target !== null && typeof target === 'object' && 'current' in target
}

/**
 * Observes a container element's inline width via `ResizeObserver` and classifies it into
 * `'compact' | 'comfortable' | 'spacious'`. Accepts either a `RefObject<Element | null>` or
 * a direct `Element | null` (e.g. captured via callback ref so conditional mounts always attach).
 */
export function useContainerDensity(
  target: RefObject<Element | null> | Element | null,
  fallback: ContainerDensity = 'comfortable',
): ContainerDensity {
  const [density, setDensity] = useState<ContainerDensity>(fallback)
  const hasMeasuredRef = useRef(false)
  const observedEl = isElementRef(target) ? target.current : target

  useEffect(() => {
    if (!hasMeasuredRef.current) {
      setDensity(fallback)
    }
  }, [fallback])

  useEffect(() => {
    const el = isElementRef(target) ? target.current : target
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
  }, [target, observedEl])

  return density
}

export interface UseContainerDensityRefResult<T extends Element = HTMLElement> {
  ref: (node: T | null) => void
  density: ContainerDensity
}

/**
 * Callback-ref variant of `useContainerDensity` that reliably attaches `ResizeObserver`
 * even when the target container mounts conditionally after loading states.
 */
export function useContainerDensityRef<T extends Element = HTMLElement>(
  fallback: ContainerDensity = 'comfortable',
): UseContainerDensityRefResult<T> {
  const [node, setNode] = useState<T | null>(null)
  const ref = useCallback((el: T | null) => {
    setNode(el)
  }, [])
  const density = useContainerDensity(node, fallback)
  return { ref, density }
}

/**
 * Returns `'bottom'` on viewports narrower than `768px` and `'right'` on `>= 768px`.
 */
export function useResponsiveSheetPlacement(): 'bottom' | 'right' {
  const isWide = useMediaQuery('(min-width: 768px)', true)
  return isWide ? 'right' : 'bottom'
}

export interface ResponsiveDrawerPlacementOptions {
  /** Drawer side used when viewport meets or exceeds `breakpointPx`. Defaults to `'right'`. */
  desktopSide?: 'left' | 'right'
  /** Viewport width breakpoint in pixels below which the drawer switches to `'bottom'`. Defaults to `768`. */
  breakpointPx?: number
}

/**
 * Returns `'bottom'` on narrow viewports (`< breakpointPx`, default `768px`) and `desktopSide`
 * (`'left' | 'right'`, default `'right'`) on wider viewports.
 */
export function useResponsiveDrawerPlacement(
  options: ResponsiveDrawerPlacementOptions = {},
): 'left' | 'right' | 'bottom' {
  const desktopSide = options.desktopSide ?? 'right'
  const breakpointPx = Math.max(1, options.breakpointPx ?? 768)
  const isWide = useMediaQuery(`(min-width: ${breakpointPx}px)`, true)
  return isWide ? desktopSide : 'bottom'
}
