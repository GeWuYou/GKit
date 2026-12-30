import { useEffect, useRef, type CSSProperties, type ReactNode } from 'react'
import { cn } from '../../lib/cn.js'

export interface AppSidePanelTransitionProps {
  /** Whether the docked side panel is currently expanded. */
  open: boolean
  /** Edge the panel docks to (controls slide direction). Defaults to `'left'`. */
  side?: 'left' | 'right'
  /** Explicit expanded CSS width (e.g. `'18rem'` or `'var(--app-sidebar-w)'`). Defaults to `'18rem'`. */
  width?: string
  /** Unmount children completely while closed instead of keeping them inert. Defaults to `false`. */
  unmountWhenClosed?: boolean
  /** Accessible label for the `<aside>` landmark. */
  ariaLabel?: string
  className?: string
  style?: CSSProperties
  children: ReactNode
}

/**
 * Shared dock-motion wrapper for collapsible fixed/docked side panels (distinct from overlay `<AppDrawer>`).
 * Drives expand/collapse transitions with `--app-motion-panel` / `--app-motion-easing`, marks closed
 * subtrees `inert`, and respects `prefers-reduced-motion`.
 */
export function AppSidePanelTransition({
  open,
  side = 'left',
  width = '18rem',
  unmountWhenClosed = false,
  ariaLabel,
  className,
  style,
  children,
}: AppSidePanelTransitionProps) {
  const asideRef = useRef<HTMLElement | null>(null)

  useEffect(() => {
    const el = asideRef.current as (HTMLElement & { inert: boolean }) | null
    if (!el) return
    el.inert = !open
  }, [open])

  const closedTransform = side === 'left' ? '-translate-x-2' : 'translate-x-2'

  return (
    <aside
      ref={asideRef}
      aria-label={ariaLabel}
      aria-hidden={!open}
      data-side-panel-open={open ? 'true' : 'false'}
      data-side-panel-edge={side}
      style={{
        width: open ? width : '0px',
        transitionDuration: 'var(--app-motion-panel)',
        transitionTimingFunction: 'var(--app-motion-easing)',
        ...style,
      }}
      className={cn(
        'shrink-0 overflow-hidden transition-[width,opacity,transform] motion-reduce:transition-none',
        open ? 'opacity-100 translate-x-0' : cn('pointer-events-none opacity-0', closedTransform),
        className,
      )}
    >
      {(!unmountWhenClosed || open) && (
        <div style={{ width }} className="h-full min-h-0">
          {children}
        </div>
      )}
    </aside>
  )
}
