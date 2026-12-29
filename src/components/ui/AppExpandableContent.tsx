import { useId, useRef, type ReactNode } from 'react'
import { ChevronDown, ChevronUp } from 'lucide-react'
import { DEFAULT_COLLAPSIBLE_MAX_HEIGHT_PX, useCollapsibleHeight } from '../../hooks/useCollapsibleHeight.js'
import { cn } from '../../lib/cn.js'
import { useWorkbenchUi } from '../../provider/WorkbenchUiProvider.js'
import { Button } from './Button.js'

export interface AppExpandableContentProps {
  /** Collapsed height threshold in pixels. Defaults to `240`. */
  maxHeight?: number
  defaultExpanded?: boolean
  expanded?: boolean
  onExpandedChange?: (expanded: boolean) => void
  showMoreLabel?: string
  showLessLabel?: string
  className?: string
  children: ReactNode
}

/**
 * `ResizeObserver`-driven height-clamped content container with a smooth
 * "Show more" / "Show less" disclosure toggle when content overflows `maxHeight`.
 */
export function AppExpandableContent({
  maxHeight = DEFAULT_COLLAPSIBLE_MAX_HEIGHT_PX,
  defaultExpanded = false,
  expanded: controlledExpanded,
  onExpandedChange,
  showMoreLabel,
  showLessLabel,
  className,
  children,
}: AppExpandableContentProps) {
  const { messages } = useWorkbenchUi()
  const contentId = useId()
  const containerRef = useRef<HTMLDivElement | null>(null)
  const innerRef = useRef<HTMLDivElement | null>(null)

  const { overflowing, expanded, toggle } = useCollapsibleHeight(containerRef, {
    maxHeight,
    contentRef: innerRef,
    defaultExpanded,
    expanded: controlledExpanded,
    onExpandedChange,
  })

  const isClamped = overflowing && !expanded

  return (
    <div
      data-slot="expandable-content"
      data-expanded={expanded ? 'true' : 'false'}
      className={cn('min-w-0', className)}
    >
      <div
        id={contentId}
        ref={containerRef}
        style={isClamped ? { maxHeight: `${maxHeight}px` } : undefined}
        className={cn(
          'relative min-w-0 transition-[max-height] duration-[var(--app-motion-panel)] ease-[var(--app-motion-easing)]',
          isClamped && 'overflow-hidden',
        )}
      >
        <div ref={innerRef} className="min-w-0">
          {children}
        </div>
        {isClamped && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 bottom-0 h-12 bg-gradient-to-t from-[var(--app-surface)] to-transparent"
          />
        )}
      </div>

      {overflowing && (
        <div className="mt-2 flex justify-start">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            aria-expanded={expanded}
            aria-controls={contentId}
            onClick={toggle}
            className="h-7 px-2 text-xs text-[var(--app-primary-text)]"
          >
            <span>
              {expanded
                ? (showLessLabel ?? messages.expandable.showLess)
                : (showMoreLabel ?? messages.expandable.showMore)}
            </span>
            {expanded ? (
              <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
            )}
          </Button>
        </div>
      )}
    </div>
  )
}
