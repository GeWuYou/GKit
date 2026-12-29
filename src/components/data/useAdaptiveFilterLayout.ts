import { useEffect, useMemo, useRef, useState, type RefObject } from 'react'
import {
  computeAdaptiveFilterLayout,
  type AdaptiveFilterFieldLike,
  type AdaptiveFilterLayoutResult,
} from './adaptiveFilterModel.js'

export interface UseAdaptiveFilterLayoutOptions {
  /** Freeze re-layout while popovers, drawers, IME composition, or search debounce are active. */
  frozen?: boolean
  /** Explicit max inline filter cap (defaults to 3; 4 on spacious/wide >= 1280px). */
  maxInline?: number
  /** Fallback reserved width in px when sibling controls are not measurable (e.g. happy-dom). */
  estimatedReservedWidth?: number
  /** Fallback width used before ResizeObserver emits (defaults to 1024). */
  defaultWidth?: number
  /** Optional measured width per field key in px. */
  fieldWidths?: Readonly<Record<string, number>>
  /** Gap between inline controls in px (defaults to 12). */
  gap?: number
  /** Width of the overflow trigger button in px (defaults to 44). */
  overflowTriggerWidth?: number
  /** Compact container width threshold in px (defaults to 640). */
  compactThreshold?: number
}

export interface UseAdaptiveFilterLayoutReturn<T extends AdaptiveFilterFieldLike> {
  containerWidth: number
  reservedWidth: number
  layout: AdaptiveFilterLayoutResult<T>
}

interface PendingMeasurement {
  width: number
  reserved: number
}

function isElementRef(target: RefObject<Element | null> | Element | null): target is RefObject<Element | null> {
  return target !== null && typeof target === 'object' && 'current' in target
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

function measureReservedWidth(element: Element, fallback: number): number {
  if (!(element instanceof HTMLElement)) return fallback
  const selectors = [
    '[data-filter-reserved="search"]',
    '[data-filter-reserved="sorting"]',
    '[data-filter-reserved="trailing"]',
  ]
  let measured = 0
  for (const selector of selectors) {
    const node = element.querySelector<HTMLElement>(selector)
    if (!node) continue
    const width = Math.ceil(node.getBoundingClientRect().width)
    if (width > 0) measured += width + 12
  }
  return measured > 0 ? measured : fallback
}

/**
 * Observes a filter toolbar container via `ResizeObserver` and solves its 4-tier adaptive layout.
 * When `frozen` is true (e.g. open popover/drawer, IME composition, or pending debounce), incoming
 * measurements are buffered and flushed cleanly once unfrozen.
 */
export function useAdaptiveFilterLayout<T extends AdaptiveFilterFieldLike>(
  target: RefObject<Element | null> | Element | null,
  fields: readonly T[],
  options: UseAdaptiveFilterLayoutOptions = {},
): UseAdaptiveFilterLayoutReturn<T> {
  const {
    frozen = false,
    maxInline,
    estimatedReservedWidth = 0,
    defaultWidth,
    fieldWidths,
    gap,
    overflowTriggerWidth,
    compactThreshold,
  } = options

  const [containerWidth, setContainerWidth] = useState(0)
  const [reservedWidth, setReservedWidth] = useState(estimatedReservedWidth)

  const frozenRef = useRef(frozen)
  frozenRef.current = frozen

  const estimatedReservedRef = useRef(estimatedReservedWidth)
  estimatedReservedRef.current = estimatedReservedWidth

  const pendingRef = useRef<PendingMeasurement | null>(null)
  const observedEl = isElementRef(target) ? target.current : target

  useEffect(() => {
    if (!frozen && pendingRef.current !== null) {
      const pending = pendingRef.current
      pendingRef.current = null
      setContainerWidth(pending.width)
      setReservedWidth(pending.reserved)
    }
  }, [frozen])

  useEffect(() => {
    if (!frozen && containerWidth === 0) {
      setReservedWidth(estimatedReservedWidth)
    }
  }, [estimatedReservedWidth, frozen, containerWidth])

  useEffect(() => {
    const el = isElementRef(target) ? target.current : target
    if (!el) return

    const applyMeasurement = (width: number, reserved: number) => {
      if (frozenRef.current) {
        pendingRef.current = { width, reserved }
        return
      }
      pendingRef.current = null
      setContainerWidth(width)
      setReservedWidth(reserved)
    }

    const initialWidth = readObservedWidth(undefined, el)
    if (initialWidth > 0) {
      applyMeasurement(initialWidth, measureReservedWidth(el, estimatedReservedRef.current))
    }

    if (typeof ResizeObserver === 'undefined') return

    const observer = new ResizeObserver((entries) => {
      const width = readObservedWidth(entries[0], el)
      if (width > 0) {
        applyMeasurement(width, measureReservedWidth(el, estimatedReservedRef.current))
      }
    })
    observer.observe(el)

    return () => observer.disconnect()
  }, [target, observedEl])

  const layout = useMemo<AdaptiveFilterLayoutResult<T>>(
    () =>
      computeAdaptiveFilterLayout({
        fields,
        containerWidth,
        reservedWidth,
        ...(defaultWidth !== undefined ? { defaultWidth } : {}),
        ...(fieldWidths !== undefined ? { fieldWidths } : {}),
        ...(gap !== undefined ? { gap } : {}),
        ...(overflowTriggerWidth !== undefined ? { overflowTriggerWidth } : {}),
        ...(maxInline !== undefined ? { maxInline } : {}),
        ...(compactThreshold !== undefined ? { compactThreshold } : {}),
      }),
    [
      fields,
      containerWidth,
      reservedWidth,
      defaultWidth,
      fieldWidths,
      gap,
      overflowTriggerWidth,
      maxInline,
      compactThreshold,
    ],
  )

  return { containerWidth, reservedWidth, layout }
}
