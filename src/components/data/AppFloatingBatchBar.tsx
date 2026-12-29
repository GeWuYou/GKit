import { useState, type ReactNode } from 'react'
import { Ellipsis, Loader2, X } from 'lucide-react'
import { cn } from '../../lib/cn.js'
import { useWorkbenchUi } from '../../provider/WorkbenchUiProvider.js'
import { AppActionTooltip } from '../ui/AppActionTooltip.js'
import { Button, type ButtonProps } from '../ui/Button.js'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '../ui/DropdownMenu.js'

export interface BatchBarPrimaryAction {
  label: string
  onClick: () => void
  disabled?: boolean
  loading?: boolean
  variant?: ButtonProps['variant']
  icon?: ReactNode
}

export interface BatchBarAction {
  key: string
  label: string
  onClick: () => void
  disabled?: boolean
  loading?: boolean
  variant?: ButtonProps['variant']
  icon?: ReactNode
}

export interface BatchBarMenuAction {
  key: string
  label: string
  onSelect: () => void
  disabled?: boolean
  destructive?: boolean
  icon?: ReactNode
}

export interface AppFloatingBatchBarProps {
  visible?: boolean
  selectionLabel: string
  scopeNote?: string
  primaryAction?: BatchBarPrimaryAction
  secondaryActions?: readonly BatchBarAction[]
  alternateActions?: readonly BatchBarMenuAction[]
  onClear: () => void
  clearLabel?: string
  className?: string
  'data-testid'?: string
}

/**
 * Centered bottom sticky batch action bar with safe-area padding, polite selection status,
 * primary/secondary actions, overflow dropdown menu, and clear-selection control.
 */
export function AppFloatingBatchBar({
  visible = true,
  selectionLabel,
  scopeNote,
  primaryAction,
  secondaryActions,
  alternateActions,
  onClear,
  clearLabel,
  className,
  'data-testid': dataTestId,
}: AppFloatingBatchBarProps) {
  const { messages } = useWorkbenchUi()
  const [menuOpen, setMenuOpen] = useState(false)

  if (!visible) return null

  const resolvedClearLabel = clearLabel ?? messages.batchBar.clear
  const moreActionsLabel = messages.batchBar.moreActions
  const hasSecondary = Boolean(secondaryActions && secondaryActions.length > 0)
  const hasAlternates = Boolean(alternateActions && alternateActions.length > 0)

  return (
    <div
      data-testid={dataTestId}
      className={cn(
        'sticky bottom-3 z-[var(--app-z-dock)] mx-auto mt-3 w-fit max-w-full pb-[env(safe-area-inset-bottom,0px)]',
        className,
      )}
    >
      <div
        role="group"
        aria-label={selectionLabel}
        className="flex flex-wrap items-center gap-2 rounded-2xl border border-[var(--app-border)] bg-[var(--app-surface-raised)] py-1.5 pl-3.5 pr-1.5 text-sm text-[var(--app-fg)] shadow-[var(--app-shadow-floating)]"
      >
        <div className="min-w-0 pr-1">
          <span role="status" aria-live="polite" className="block text-xs sm:text-sm font-semibold break-words">
            {selectionLabel}
          </span>
          {scopeNote && <span className="block text-xs text-[var(--app-fg-muted)] break-words">{scopeNote}</span>}
        </div>

        <div className="flex flex-wrap items-center gap-1.5 border-l border-[var(--app-border)] pl-2 min-w-0">
          {primaryAction && (
            <Button
              type="button"
              size="sm"
              variant={primaryAction.variant ?? 'default'}
              disabled={primaryAction.disabled || primaryAction.loading}
              onClick={primaryAction.onClick}
            >
              {primaryAction.loading ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : (
                primaryAction.icon
              )}
              <span>{primaryAction.label}</span>
            </Button>
          )}

          {hasSecondary &&
            secondaryActions!.map((action) => (
              <Button
                key={action.key}
                type="button"
                size="sm"
                variant={action.variant ?? 'outline'}
                disabled={action.disabled || action.loading}
                onClick={action.onClick}
              >
                {action.loading ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : action.icon}
                <span>{action.label}</span>
              </Button>
            ))}

          {hasAlternates && (
            <DropdownMenu open={menuOpen} onOpenChange={setMenuOpen}>
              <AppActionTooltip content={moreActionsLabel} disabled={menuOpen}>
                <DropdownMenuTrigger asChild>
                  <Button
                    type="button"
                    size="iconSm"
                    variant="ghost"
                    aria-label={moreActionsLabel}
                    aria-haspopup="menu"
                  >
                    <Ellipsis className="h-4 w-4" aria-hidden="true" />
                  </Button>
                </DropdownMenuTrigger>
              </AppActionTooltip>
              <DropdownMenuContent side="top" align="end">
                {alternateActions!.map((item) => (
                  <DropdownMenuItem
                    key={item.key}
                    disabled={item.disabled}
                    destructive={item.destructive}
                    onSelect={() => item.onSelect()}
                  >
                    {item.icon}
                    <span>{item.label}</span>
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
          )}

          <AppActionTooltip content={resolvedClearLabel}>
            <Button type="button" size="iconSm" variant="ghost" aria-label={resolvedClearLabel} onClick={onClear}>
              <X className="h-4 w-4" aria-hidden="true" />
            </Button>
          </AppActionTooltip>
        </div>
      </div>
    </div>
  )
}
