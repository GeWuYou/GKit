import type { ComponentType, ReactNode } from 'react'
import { cn } from '../../lib/cn.js'
import { useWorkbenchUi } from '../../provider/WorkbenchUiProvider.js'
import { AppScrollArea } from '../ui/AppScrollArea.js'
import { Tooltip } from '../ui/Controls.js'

export interface ShellNavItem {
  id: string
  to: string
  label: string
  icon?: ComponentType<{ className?: string }>
  exact?: boolean
  badgeCount?: number
  mobilePrimary?: boolean
}

export interface ShellNavGroup {
  id?: string
  title?: string
  items: readonly ShellNavItem[]
}

export type ShellSidebarSlot = ReactNode | ((state: { collapsed: boolean }) => ReactNode)

export interface ShellLinkRenderProps {
  to: string
  active: boolean
  collapsed?: boolean
  className: string
  ariaCurrent?: 'page'
  onClick?: () => void
  children: ReactNode
}

export function isShellRouteActive(pathname: string, item: Pick<ShellNavItem, 'to' | 'exact'>): boolean {
  if (item.exact || item.to === '/') return pathname === item.to
  return pathname === item.to || pathname.startsWith(`${item.to}/`)
}

export interface AppShellSidebarProps {
  navGroups: readonly ShellNavGroup[]
  pathname: string
  collapsed?: boolean
  brand?: ShellSidebarSlot
  footer?: ShellSidebarSlot
  ariaLabel?: string
  renderLink?: (props: ShellLinkRenderProps) => ReactNode
  onNavigate?: (to: string, item: ShellNavItem) => void
  className?: string
}

/**
 * Router-agnostic desktop/tablet collapsible sidebar rail with grouped navigation,
 * `.app-rail-indicator` active highlight, badge counts, and collapsed-rail tooltips.
 */
export function AppShellSidebar({
  navGroups,
  pathname,
  collapsed = false,
  brand,
  footer,
  ariaLabel,
  renderLink,
  onNavigate,
  className,
}: AppShellSidebarProps) {
  const { messages } = useWorkbenchUi()
  const resolvedBrand = typeof brand === 'function' ? brand({ collapsed }) : brand
  const resolvedFooter = typeof footer === 'function' ? footer({ collapsed }) : footer

  return (
    <aside
      data-collapsed={collapsed ? 'true' : 'false'}
      className={cn(
        'hidden md:flex flex-col shrink-0 border-r border-[var(--app-border)] bg-[var(--app-surface)] transition-[width] duration-[var(--app-motion-panel)] ease-[var(--app-motion-easing)] z-[var(--app-z-sticky)]',
        collapsed ? 'w-[var(--app-sidebar-collapsed-w)]' : 'w-[var(--app-sidebar-w)]',
        className,
      )}
    >
      {resolvedBrand && (
        <div className="flex h-[var(--app-header-h)] shrink-0 items-center border-b border-[var(--app-border)] px-3">
          {resolvedBrand}
        </div>
      )}

      <AppScrollArea className="flex-1 min-h-0" viewportClassName="py-3 px-2">
        <nav aria-label={ariaLabel ?? messages.shell.navigation} className="space-y-4">
          {navGroups.map((group, groupIdx) => {
            if (group.items.length === 0) return null
            return (
              <div key={group.id ?? group.title ?? groupIdx} className="space-y-1">
                {group.title && !collapsed && (
                  <div className="px-2.5 pb-1 text-[11px] font-semibold tracking-wider text-[var(--app-fg-faint)] uppercase">
                    {group.title}
                  </div>
                )}
                {group.items.map((item) => {
                  const active = isShellRouteActive(pathname, item)
                  const Icon = item.icon
                  const linkClass = cn(
                    'app-rail-indicator flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--app-ring)]',
                    collapsed ? 'justify-center px-0' : 'justify-between',
                    active
                      ? 'text-[var(--app-primary-text)]'
                      : 'text-[var(--app-fg-muted)] hover:bg-[var(--app-surface-muted)] hover:text-[var(--app-fg)]',
                  )

                  const inner = (
                    <>
                      <span className={cn('flex min-w-0 items-center gap-2.5', collapsed && 'justify-center')}>
                        {Icon && <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />}
                        {!collapsed && <span className="truncate">{item.label}</span>}
                      </span>
                      {!collapsed && typeof item.badgeCount === 'number' && item.badgeCount > 0 && (
                        <span className="inline-flex min-w-5 h-5 px-1.5 items-center justify-center rounded-full bg-[var(--app-primary-soft-strong)] text-[var(--app-primary-text)] border border-[var(--app-primary-border)] text-[11px] font-semibold tabular-nums">
                          {item.badgeCount}
                        </span>
                      )}
                    </>
                  )

                  const handleClick = () => onNavigate?.(item.to, item)

                  const linkNode = renderLink ? (
                    renderLink({
                      to: item.to,
                      active,
                      collapsed,
                      className: linkClass,
                      ariaCurrent: active ? 'page' : undefined,
                      onClick: handleClick,
                      children: inner,
                    })
                  ) : (
                    <a
                      href={item.to}
                      data-active={active ? 'true' : 'false'}
                      aria-current={active ? 'page' : undefined}
                      aria-label={collapsed ? item.label : undefined}
                      onClick={(e) => {
                        if (onNavigate) {
                          e.preventDefault()
                          onNavigate(item.to, item)
                        }
                      }}
                      className={linkClass}
                    >
                      {inner}
                    </a>
                  )

                  return collapsed ? (
                    <Tooltip key={item.id} content={item.label} side="right">
                      {linkNode}
                    </Tooltip>
                  ) : (
                    <div key={item.id} data-active={active ? 'true' : 'false'}>
                      {linkNode}
                    </div>
                  )
                })}
              </div>
            )
          })}
        </nav>
      </AppScrollArea>

      {resolvedFooter && <div className="shrink-0 border-t border-[var(--app-border)] p-3">{resolvedFooter}</div>}
    </aside>
  )
}
