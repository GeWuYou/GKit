import { Menu } from 'lucide-react'
import { cn } from '../../lib/cn.js'
import { useWorkbenchUi } from '../../provider/WorkbenchUiProvider.js'
import { isShellRouteActive, type ShellLinkRenderProps, type ShellNavItem } from './AppShellSidebar.js'

export interface AppShellMobileBottomNavProps {
  items: readonly ShellNavItem[]
  pathname: string
  hasMoreIndicator?: boolean
  moreOpen?: boolean
  onOpenMore?: () => void
  moreLabel?: string
  ariaLabel?: string
  renderLink?: (props: ShellLinkRenderProps) => React.ReactNode
  onNavigate?: (to: string, item: ShellNavItem) => void
  className?: string
}

/**
 * Mobile-only bottom navigation bar with safe-area padding, primary routes, and a "More" sheet trigger.
 */
export function AppShellMobileBottomNav({
  items,
  pathname,
  hasMoreIndicator = false,
  moreOpen = false,
  onOpenMore,
  moreLabel,
  ariaLabel,
  renderLink,
  onNavigate,
  className,
}: AppShellMobileBottomNavProps) {
  const { messages } = useWorkbenchUi()
  const resolvedMore = moreLabel ?? messages.shell.more

  return (
    <nav
      aria-label={ariaLabel ?? messages.shell.navigation}
      className={cn(
        'md:hidden shrink-0 border-t border-[var(--app-border)] bg-[var(--app-surface)] pb-[env(safe-area-inset-bottom,0px)] z-[var(--app-z-sticky)]',
        className,
      )}
    >
      <div className="flex h-[var(--app-mobile-nav-h)] items-stretch justify-around px-1">
        {items.map((item) => {
          const active = isShellRouteActive(pathname, item)
          const Icon = item.icon
          const linkClass = cn(
            'relative flex min-w-0 flex-1 flex-col items-center justify-center gap-0.5 px-1 text-[11px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--app-ring)]',
            active ? 'text-[var(--app-primary-text)]' : 'text-[var(--app-fg-muted)]',
          )

          const content = (
            <>
              <span className="relative inline-flex">
                {Icon && <Icon className="h-4.5 w-4.5" aria-hidden="true" />}
                {typeof item.badgeCount === 'number' && item.badgeCount > 0 && (
                  <span className="absolute -right-2 -top-1 inline-flex min-w-4 h-4 px-1 items-center justify-center rounded-full bg-[var(--app-primary)] text-[var(--app-on-primary)] text-[10px] font-semibold tabular-nums">
                    {item.badgeCount}
                  </span>
                )}
              </span>
              <span className="max-w-full truncate">{item.label}</span>
            </>
          )

          if (renderLink) {
            return (
              <span key={item.id} className="flex min-w-0 flex-1">
                {renderLink({
                  to: item.to,
                  active,
                  collapsed: false,
                  className: linkClass,
                  ariaCurrent: active ? 'page' : undefined,
                  onClick: () => onNavigate?.(item.to, item),
                  children: content,
                })}
              </span>
            )
          }

          return (
            <a
              key={item.id}
              href={item.to}
              aria-current={active ? 'page' : undefined}
              onClick={(e) => {
                if (onNavigate) {
                  e.preventDefault()
                  onNavigate(item.to, item)
                }
              }}
              className={linkClass}
            >
              {content}
            </a>
          )
        })}

        {onOpenMore && (
          <button
            type="button"
            data-action-layout="tile"
            aria-expanded={moreOpen}
            aria-label={resolvedMore}
            onClick={onOpenMore}
            className={cn(
              'relative flex min-w-0 flex-1 cursor-pointer flex-col items-center justify-center gap-0.5 px-1 text-[11px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--app-ring)]',
              moreOpen ? 'text-[var(--app-primary-text)]' : 'text-[var(--app-fg-muted)]',
            )}
          >
            <span className="relative inline-flex">
              <Menu className="h-4.5 w-4.5" aria-hidden="true" />
              {hasMoreIndicator && (
                <span className="absolute -right-1 -top-0.5 h-2 w-2 rounded-full bg-[var(--app-primary)]" />
              )}
            </span>
            <span className="max-w-full truncate">{resolvedMore}</span>
          </button>
        )}
      </div>
    </nav>
  )
}
