import { useEffect, useState, type CSSProperties, type ReactNode } from 'react'
import * as TooltipPrimitive from '@radix-ui/react-tooltip'
import {
  DEFAULT_OVERFLOW_TOOLTIP_CLOSE_DELAY_MS,
  DEFAULT_OVERFLOW_TOOLTIP_OPEN_DELAY_MS,
  useOverflowTooltip,
} from '../../hooks/useOverflowTooltip.js'
import { cn } from '../../lib/cn.js'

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
  /** Hover-bridge grace period before dismissing when moving from text to tooltip (ms). Defaults to `120`. */
  closeDelayMs?: number
  /** Make truncated text keyboard-focusable (`tabIndex={0}`) per WCAG 1.4.13. Defaults to `true`. */
  focusable?: boolean
  className?: string
}

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

/**
 * Truncating text primitive powered by `useOverflowTooltip` (WCAG 1.4.13 focusable,
 * Escape-dismissible, hover-bridge grace period). Reveals a Radix Tooltip only when
 * content actually overflows its container (`scrollWidth > clientWidth || scrollHeight > clientHeight`),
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
  delayMs = DEFAULT_OVERFLOW_TOOLTIP_OPEN_DELAY_MS,
  closeDelayMs = DEFAULT_OVERFLOW_TOOLTIP_CLOSE_DELAY_MS,
  focusable = true,
  className,
}: AppOverflowTextProps) {
  const [reducedMotion, setReducedMotion] = useState(prefersReducedMotion)
  const isMultiLine = lines > 1

  const { containerRef, innerRef, isOverflowing, overflowPx, open, setOpen, triggerProps, contentProps } =
    useOverflowTooltip({
      openDelayMs: delayMs,
      closeDelayMs,
      focusable,
      deps: [children, lines, marquee],
    })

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

  const sharedClass = cn(
    'min-w-0 max-w-full overflow-hidden rounded-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--app-ring)]',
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
      <div ref={containerRef} {...triggerProps} style={multiLineStyle} className={sharedClass}>
        {content}
      </div>
    ) : as === 'p' ? (
      <p ref={containerRef} {...triggerProps} style={multiLineStyle} className={sharedClass}>
        {content}
      </p>
    ) : (
      <span ref={containerRef} {...triggerProps} style={multiLineStyle} className={sharedClass}>
        {content}
      </span>
    )

  const tooltipContent = tooltip ?? children
  const hasContent = tooltipContent !== null && tooltipContent !== undefined && tooltipContent !== false

  return (
    <TooltipPrimitive.Root
      open={open && hasContent}
      onOpenChange={(next) => {
        if (!next) setOpen(false)
      }}
      delayDuration={delayMs}
    >
      <TooltipPrimitive.Trigger asChild>{element}</TooltipPrimitive.Trigger>
      <TooltipPrimitive.Portal>
        <TooltipPrimitive.Content
          side={side}
          sideOffset={8}
          {...contentProps}
          className={cn(
            'z-[var(--app-z-tooltip)] max-w-xs rounded-lg border border-[var(--app-border)] bg-[var(--app-surface-raised)] px-2.5 py-1.5 text-xs font-medium text-[var(--app-fg)] shadow-[var(--app-shadow-floating)] app-popover-motion',
          )}
        >
          {tooltipContent}
        </TooltipPrimitive.Content>
      </TooltipPrimitive.Portal>
    </TooltipPrimitive.Root>
  )
}
