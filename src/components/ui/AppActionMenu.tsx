import { Fragment, type ReactNode } from 'react'
import * as DropdownMenuPrimitive from '@radix-ui/react-dropdown-menu'
import { ChevronRight, Loader2 } from 'lucide-react'
import { cn } from '../../lib/cn.js'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from './DropdownMenu.js'
import { menuSections, type MenuAction } from './menuActions.js'

export interface AppActionMenuProps {
  actions: readonly MenuAction[]
  label: string
  onSelect?: (key: string, action: MenuAction) => void
  open?: boolean
  onOpenChange?: (open: boolean) => void
  align?: 'start' | 'center' | 'end'
  side?: 'top' | 'right' | 'bottom' | 'left'
  sideOffset?: number
  className?: string
  children: ReactNode
}

function renderActionIcon(action: MenuAction) {
  if (action.busy) {
    return <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-[var(--app-fg-muted)]" aria-hidden="true" />
  }
  if (!action.icon) return null
  return (
    <span className="inline-flex h-4 w-4 shrink-0 items-center justify-center" aria-hidden="true">
      {action.icon}
    </span>
  )
}

function renderMenuSections(
  actions: readonly MenuAction[],
  onSelect?: (key: string, action: MenuAction) => void,
  parentKey = '',
): ReactNode {
  const sections = menuSections(actions)
  return sections.map((section, sectionIndex) => (
    <Fragment key={`${parentKey}:${section.group.key}`}>
      {sectionIndex > 0 && <DropdownMenuSeparator />}
      {section.actions.map((action) => {
        const isDisabled = Boolean(action.disabled || action.busy)
        if (action.children && action.children.length > 0) {
          return (
            <DropdownMenuPrimitive.Sub key={action.key}>
              <DropdownMenuPrimitive.SubTrigger
                disabled={isDisabled}
                data-action-key={action.key}
                aria-busy={action.busy || undefined}
                className={cn(
                  'relative flex cursor-pointer select-none items-center gap-2 rounded-lg px-2.5 py-2 text-xs sm:text-sm outline-none transition-colors data-[disabled]:pointer-events-none data-[disabled]:opacity-50',
                  action.destructive
                    ? 'text-[var(--app-danger)] focus:bg-[var(--app-danger-soft)] data-[state=open]:bg-[var(--app-danger-soft)]'
                    : 'text-[var(--app-fg)] focus:bg-[var(--app-primary-soft)] focus:text-[var(--app-primary-text)] data-[state=open]:bg-[var(--app-primary-soft)] data-[state=open]:text-[var(--app-primary-text)]',
                )}
              >
                {renderActionIcon(action)}
                <span className="min-w-0 flex-1 truncate">{action.label}</span>
                {action.hint && <span className="ml-auto text-xs text-[var(--app-fg-muted)]">{action.hint}</span>}
                <ChevronRight className="ml-auto h-3.5 w-3.5 shrink-0 text-[var(--app-fg-muted)]" aria-hidden="true" />
              </DropdownMenuPrimitive.SubTrigger>
              <DropdownMenuPrimitive.Portal>
                <DropdownMenuPrimitive.SubContent
                  sideOffset={4}
                  alignOffset={-4}
                  className="z-[var(--app-z-popover)] min-w-[11rem] overflow-hidden rounded-xl border border-[var(--app-border)] bg-[var(--app-surface-raised)] p-1 text-[var(--app-fg)] shadow-[var(--app-shadow-floating)] focus:outline-none app-popover-motion"
                >
                  {renderMenuSections(action.children, onSelect, action.key)}
                </DropdownMenuPrimitive.SubContent>
              </DropdownMenuPrimitive.Portal>
            </DropdownMenuPrimitive.Sub>
          )
        }

        return (
          <DropdownMenuItem
            key={action.key}
            destructive={action.destructive}
            disabled={isDisabled}
            data-action-key={action.key}
            aria-busy={action.busy || undefined}
            onSelect={() => {
              if (isDisabled) return
              action.onSelect?.()
              onSelect?.(action.key, action)
            }}
          >
            {renderActionIcon(action)}
            <span className="min-w-0 flex-1 truncate">{action.label}</span>
            {action.hint && <span className="ml-auto pl-3 text-xs text-[var(--app-fg-muted)]">{action.hint}</span>}
          </DropdownMenuItem>
        )
      })}
    </Fragment>
  ))
}

/**
 * Semantic grouped action menu backed by Radix DropdownMenu with deterministic section dividers,
 * nested submenus, icons, shortcut hints, and busy/disabled/destructive states.
 */
export function AppActionMenu({
  actions,
  label,
  onSelect,
  open,
  onOpenChange,
  align = 'end',
  side = 'bottom',
  sideOffset = 6,
  className,
  children,
}: AppActionMenuProps) {
  const sections = menuSections(actions)
  if (sections.length === 0) return <>{children}</>

  return (
    <DropdownMenu open={open} onOpenChange={onOpenChange}>
      <DropdownMenuTrigger asChild>{children}</DropdownMenuTrigger>
      <DropdownMenuContent
        align={align}
        side={side}
        sideOffset={sideOffset}
        aria-label={label}
        aria-labelledby={undefined}
        className={cn('min-w-[12rem] max-w-[calc(100vw-1rem)]', className)}
      >
        {renderMenuSections(actions, onSelect)}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
