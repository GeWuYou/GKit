import type { AnchorHTMLAttributes } from 'react'
import { cn } from '../../lib/cn.js'
import { useWorkbenchUi } from '../../provider/WorkbenchUiProvider.js'

export interface SkipLinkProps extends AnchorHTMLAttributes<HTMLAnchorElement> {
  /** Target landmark element ID (without `#`). Defaults to `'workbench-main-content'`. */
  targetId?: string
  /** Visible link label when focused. Defaults to `messages.shell.skipToContent`. */
  label?: string
}

/**
 * Accessible keyboard skip link positioned on the `--app-z-skip-link` elevation layer.
 * Remains visually hidden until focused, then jumps focus directly to the target landmark.
 */
export function SkipLink({
  targetId = 'workbench-main-content',
  label,
  href,
  onClick,
  className,
  children,
  ...props
}: SkipLinkProps) {
  const { messages } = useWorkbenchUi()
  const resolvedHref = href ?? `#${targetId}`
  const content = children ?? label ?? messages.shell.skipToContent

  return (
    <a
      href={resolvedHref}
      data-slot="skip-link"
      onClick={(event) => {
        onClick?.(event)
        if (event.defaultPrevented || typeof document === 'undefined') return
        const id = resolvedHref.startsWith('#') ? resolvedHref.slice(1) : targetId
        const target = id ? document.getElementById(id) : null
        if (target) {
          event.preventDefault()
          if (!target.hasAttribute('tabindex')) {
            target.setAttribute('tabindex', '-1')
          }
          target.focus()
        }
      }}
      className={cn(
        'sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[var(--app-z-skip-link)] focus:inline-flex focus:items-center focus:rounded-lg focus:border focus:border-[var(--app-primary)] focus:bg-[var(--app-surface-raised)] focus:px-3.5 focus:py-2 focus:text-xs focus:font-semibold focus:text-[var(--app-fg)] focus:shadow-[var(--app-shadow-floating)] focus:outline-none focus:ring-2 focus:ring-[var(--app-ring)]',
        className,
      )}
      {...props}
    >
      {content}
    </a>
  )
}
