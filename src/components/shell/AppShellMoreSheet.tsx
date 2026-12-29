import type { ReactNode } from 'react'
import { cn } from '../../lib/cn.js'
import { useWorkbenchUi } from '../../provider/WorkbenchUiProvider.js'
import { AppDrawer } from '../ui/Dialog.js'
import {
  isShellRouteActive,
  type ShellLinkRenderProps,
  type ShellNavGroup,
  type ShellNavItem,
} from './AppShellSidebar.js'

export interface AppShellMoreSheetProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  navGroups: readonly ShellNavGroup[]
  pathname: string
  title?: ReactNode
  footer?: ReactNode
  renderLink?: (props: ShellLinkRenderProps) => ReactNode
  onNavigate?: (to: string, item: ShellNavItem) => void
}

/**
 * Mobile bottom sheet displaying full grouped navigation and secondary workbench controls.
 */
export function AppShellMoreSheet({
  open,
  onOpenChange,
  navGroups,
  pathname,
  title,
  footer,
  renderLink,
  onNavigate,
}: AppShellMoreSheetProps) {
  const { messages } = useWorkbenchUi()

  return (
    <AppDrawer
      open={open}
      onOpenChange={onOpenChange}
      side="bottom"
      title={title ?? messages.shell.navigation}
      footer={footer}
    >
      <div className="space-y-4">
        {navGroups.map((group, idx) => {
          if (group.items.length === 0) return null
          return (
            <div key={group.id ?? group.title ?? idx} className="space-y-1.5">
              {group.title && (
                <div className="px-2 text-[11px] font-semibold tracking-wider text-[var(--app-fg-faint)] uppercase">
                  {group.title}
                </div>
              )}
              <div className="grid grid-cols-1 gap-1">
                {group.items.map((item) => {
                  const active = isShellRouteActive(pathname, item)
                  const Icon = item.icon
                  const linkClass = cn(
                    'flex items-center justify-between gap-2.5 rounded-xl border px-3 py-2.5 text-sm font-medium transition-colors',
                    active
                      ? 'border-[var(--app-primary-border)] bg-[var(--app-primary-soft)] text-[var(--app-primary-text)]'
                      : 'border-transparent text-[var(--app-fg)] hover:bg-[var(--app-surface-muted)]',
                  )

                  const inner = (
                    <>
                      <span className="flex min-w-0 items-center gap-2.5">
                        {Icon && <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />}
                        <span className="truncate">{item.label}</span>
                      </span>
                      {typeof item.badgeCount === 'number' && item.badgeCount > 0 && (
                        <span className="inline-flex min-w-5 h-5 px-1.5 items-center justify-center rounded-full bg-[var(--app-primary-soft-strong)] text-[var(--app-primary-text)] text-xs font-semibold tabular-nums">
                          {item.badgeCount}
                        </span>
                      )}
                    </>
                  )

                  const handleSelect = () => {
                    onNavigate?.(item.to, item)
                    onOpenChange(false)
                  }

                  if (renderLink) {
                    return (
                      <div key={item.id}>
                        {renderLink({
                          to: item.to,
                          active,
                          collapsed: false,
                          className: linkClass,
                          ariaCurrent: active ? 'page' : undefined,
                          onClick: handleSelect,
                          children: inner,
                        })}
                      </div>
                    )
                  }

                  return (
                    <a
                      key={item.id}
                      href={item.to}
                      aria-current={active ? 'page' : undefined}
                      onClick={(e) => {
                        if (onNavigate) e.preventDefault()
                        handleSelect()
                      }}
                      className={linkClass}
                    >
                      {inner}
                    </a>
                  )
                })}
              </div>
            </div>
          )
        })}
      </div>
    </AppDrawer>
  )
}
