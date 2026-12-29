import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { cn } from '../../lib/cn.js'
import { AppActionTooltip } from './AppActionTooltip.js'

export interface AppOverflowTextProps {
  children: ReactNode
  /** Optional custom tooltip content; defaults to `children` when truncated. */
  tooltip?: ReactNode
  /** Root element tag. Defaults to `'span'`. */
  as?: 'span' | 'div' | 'p'
  /** Visible line count before truncation. Defaults to `1`. */
  lines?: number
  /** Enable reduced-motion-safe horizontal marquee scrolling for single-line overflowing text. */
  marquee?: boolean
  /** Marquee scroll speed in px/s. Defaults to `32`. */
  marqueeSpeedPxPerSec?: number
  side?: 'top' | 'right' | 'bottom' | 'left'
  delayMs?: number
  className?: string
}

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

/**
 * Truncating text primitive that reveals a Radix `<AppActionTooltip>` only when its content
 * actually overflows its container (`scrollWidth > clientWidth || scrollHeight > clientHeight`),
 * monitored via `ResizeObserver`. Optionally animates overflowing single-line text via marquee.
 */
export function AppOverflowText({
  children,
  tooltip,
  as = 'span',
  lines = 1,
  marquee = false,
  marqueeSpeedPxPerSec = 32,
  side = 'top',
  delayMs,
  className,
}: AppOverflowTextProps) {
  const containerRef = useRef<HTMLElement | null>(null)
  const innerRef = useRef<HTMLSpanElement | null>(null)
  const [isOverflowing, setIsOverflowing] = useState(false)
  const [overflowPx, setOverflowPx] = useState(0)
  const [reducedMotion, setReducedMotion] = useState(prefersReducedMotion)

  const isMultiLine = lines > 1

  const measure = useCallback(() => {
    const el = containerRef.current
    if (!el) return
    const inner = innerRef.current
    const scrollW = inner ? Math.max(el.scrollWidth, inner.scrollWidth) : el.scrollWidth
    const overflowX = scrollW - el.clientWidth
    const overflowY = el.scrollHeight - el.clientHeight
    const overflowing = overflowX > 0 || overflowY > 0
    setIsOverflowing(overflowing)
    setOverflowPx(Math.max(0, Math.ceil(overflowX)))
  }, [])

  useLayoutEffect(() => {
    measure()
  }, [measure, children, lines, marquee])

  useEffect(() => {
    const el = containerRef.current
    if (!el || typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(() => measure())
    observer.observe(el)
    if (innerRef.current) observer.observe(innerRef.current)
    return () => observer.disconnect()
  }, [measure])

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return
    const media = window.matchMedia('(prefers-reduced-motion: reduce)')
    const onChange = () => setReducedMotion(media.matches)
    onChange()
    media.addEventListener?.('change', onChange)
    return () => media.removeEventListener?.('change', onChange)
  }, [])

  const marqueeActive = marquee && !isMultiLine && isOverflowing && overflowPx > 0 && !reducedMotion
  const marqueeDurationSec = Math.max(2, overflowPx / Math.max(8, marqueeSpeedPxPerSec) + 2)
  const marqueeStyle: CSSProperties | undefined = marqueeActive
    ? ({
        '--app-marquee-distance': `-${overflowPx}px`,
        '--app-marquee-duration': `${marqueeDurationSec.toFixed(2)}s`,
      } as CSSProperties)
    : undefined

  const multiLineStyle: CSSProperties | undefined = isMultiLine
    ? {
        display: '-webkit-box',
        WebkitLineClamp: lines,
        WebkitBoxOrient: 'vertical',
        overflow: 'hidden',
      }
    : undefined

  const setRef = (node: HTMLElement | null) => {
    containerRef.current = node
  }

  const sharedClass = cn(
    'min-w-0 max-w-full overflow-hidden',
    !isMultiLine && (marquee ? 'block whitespace-nowrap' : 'block truncate'),
    className,
  )

  const content =
    marquee && !isMultiLine ? (
      <span
        ref={innerRef}
        style={marqueeStyle}
        className={cn(marqueeActive ? 'app-overflow-marquee-active' : 'inline-block max-w-full truncate align-bottom')}
      >
        {children}
      </span>
    ) : (
      children
    )

  const element =
    as === 'div' ? (
      <div
        ref={setRef}
        data-overflowing={isOverflowing ? 'true' : 'false'}
        style={multiLineStyle}
        className={sharedClass}
      >
        {content}
      </div>
    ) : as === 'p' ? (
      <p
        ref={setRef}
        data-overflowing={isOverflowing ? 'true' : 'false'}
        style={multiLineStyle}
        className={sharedClass}
      >
        {content}
      </p>
    ) : (
      <span
        ref={setRef}
        data-overflowing={isOverflowing ? 'true' : 'false'}
        style={multiLineStyle}
        className={sharedClass}
      >
        {content}
      </span>
    )

  return (
    <AppActionTooltip content={tooltip ?? children} side={side} delayMs={delayMs} disabled={!isOverflowing}>
      {element}
    </AppActionTooltip>
  )
}
