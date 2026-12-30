import * as TooltipPrimitive from '@radix-ui/react-tooltip'
import { useOverflowTooltip } from '../../hooks/useOverflowTooltip.js'
import { cn } from '../../lib/cn.js'

export type MarqueeMotionMode = 'standard' | 'reduced'

export interface AppMarqueeTextProps {
  text: string
  /** Show accessible full-text tooltip on hover/focus when overflowing. Defaults to `true`. */
  tooltip?: boolean
  /** Make overflowing text keyboard-focusable (`tabIndex={0}`) for WCAG 1.4.13. Defaults to `true`. */
  focusable?: boolean
  /** Explicit motion override (`'reduced'` disables scrolling marquee while preserving tooltip). Defaults to `'standard'`. */
  motion?: MarqueeMotionMode
  className?: string
  testId?: string
}

function resolveSpeedTier(length: number): 'short' | 'medium' | 'long' {
  if (length <= 24) return 'short'
  if (length > 44) return 'long'
  return 'medium'
}

/**
 * Single-line text display that smoothly loops overflowing copy with edge fades,
 * pauses on `:focus-within`, respects `prefers-reduced-motion`, and pairs with
 * a WCAG 1.4.13 hover/focus overflow tooltip.
 */
export function AppMarqueeText({
  text,
  tooltip = true,
  focusable = true,
  motion = 'standard',
  className,
  testId,
}: AppMarqueeTextProps) {
  const overflow = useOverflowTooltip({
    disabled: !tooltip,
    focusable,
    deps: [text],
  })

  const marqueeActive = overflow.isOverflowing && motion === 'standard'
  const speedTier = resolveSpeedTier(text.length)

  const node = (
    <span
      ref={overflow.containerRef}
      data-testid={testId}
      className={cn('app-marquee-text', className)}
      data-marquee={marqueeActive ? 'true' : undefined}
      data-marquee-speed={marqueeActive ? speedTier : undefined}
      {...overflow.triggerProps}
    >
      <span
        ref={overflow.innerRef}
        className="app-marquee-text-track inline-block align-top"
        data-marquee-text={marqueeActive ? text : undefined}
      >
        <span className="app-marquee-text-copy inline-block">{text}</span>
      </span>
    </span>
  )

  if (!tooltip) return node

  return (
    <TooltipPrimitive.Root open={overflow.open} onOpenChange={overflow.setOpen}>
      <TooltipPrimitive.Trigger asChild>{node}</TooltipPrimitive.Trigger>
      <TooltipPrimitive.Portal>
        <TooltipPrimitive.Content
          side="top"
          sideOffset={6}
          className="z-[var(--app-z-tooltip)] max-w-xs break-words whitespace-normal rounded-lg border border-[var(--app-border)] bg-[var(--app-surface-raised)] px-2.5 py-1.5 text-xs text-[var(--app-fg)] shadow-md app-popover-motion"
          {...overflow.contentProps}
        >
          {text}
        </TooltipPrimitive.Content>
      </TooltipPrimitive.Portal>
    </TooltipPrimitive.Root>
  )
}
