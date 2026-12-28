import { useState, type ReactNode } from 'react'
import { Ellipsis, Loader2 } from 'lucide-react'
import { cn } from '../../lib/cn.js'
import { useWorkbenchUi } from '../../provider/WorkbenchUiProvider.js'
import { AppActionTooltip } from '../ui/AppActionTooltip.js'
import { Button, type ButtonProps } from '../ui/Button.js'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '../ui/DropdownMenu.js'
import { useAppDataTableCompact } from './AppDataTable.js'

export interface RowActionItem {
  key: string
  label: string
  onClick: () => void
  icon?: ReactNode
  variant?: ButtonProps['variant']
  disabled?: boolean
  loading?: boolean
  destructive?: boolean
}

export interface AppRowActionsProps {
  actions: readonly RowActionItem[]
  variant?: 'text' | 'icon'
  maxVisible?: number
  moreAriaLabel?: string
  className?: string
}

/**
 * Tiered single-line table row action cell. Automatically switches `'icon'` mode to `'text'`
 * inside `AppDataTable` mobile cards and overflows excess actions into a Radix DropdownMenu.
 */
export function AppRowActions({
  actions,
  variant = 'text',
  maxVisible = 2,
  moreAriaLabel,
  className,
}: AppRowActionsProps) {
  const { messages } = useWorkbenchUi()
  const compact = useAppDataTableCompact()
  const [menuOpen, setMenuOpen] = useState(false)

  const effectiveVariant = variant === 'icon' && !compact ? 'icon' : 'text'
  const clampedMax = Math.max(0, maxVisible)
  const visibleActions = actions.slice(0, clampedMax)
  const overflowActions = actions.slice(clampedMax)
  const resolvedMoreLabel = moreAriaLabel ?? messages.common.moreActions

  const resolveVariant = (action: RowActionItem): ButtonProps['variant'] => {
    if (action.variant) return action.variant
    if (action.destructive) return 'danger'
    return effectiveVariant === 'icon' ? 'ghost' : 'outline'
  }

  return (
    <div className={cn('inline-flex flex-nowrap items-center gap-1.5 min-w-0', className)}>
      {visibleActions.map((action) => {
        const isDisabled = Boolean(action.disabled || action.loading)
        const buttonVariant = resolveVariant(action)

        if (effectiveVariant === 'icon' && action.icon) {
          return (
            <AppActionTooltip key={action.key} content={action.label}>
              <Button
                type="button"
                size="iconSm"
                variant={buttonVariant}
                disabled={isDisabled}
                aria-label={action.label}
                onClick={(e) => {
                  e.stopPropagation()
                  action.onClick()
                }}
              >
                {action.loading ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : action.icon}
              </Button>
            </AppActionTooltip>
          )
        }

        return (
          <Button
            key={action.key}
            type="button"
            size="sm"
            variant={buttonVariant}
            disabled={isDisabled}
            onClick={(e) => {
              e.stopPropagation()
              action.onClick()
            }}
          >
            {action.loading ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : action.icon}
            <span>{action.label}</span>
          </Button>
        )
      })}

      {overflowActions.length > 0 && (
        <DropdownMenu open={menuOpen} onOpenChange={setMenuOpen}>
          <AppActionTooltip content={resolvedMoreLabel} disabled={menuOpen}>
            <DropdownMenuTrigger asChild>
              <Button
                type="button"
                size="iconSm"
                variant={effectiveVariant === 'icon' ? 'ghost' : 'outline'}
                aria-label={resolvedMoreLabel}
                aria-haspopup="menu"
                onClick={(e) => e.stopPropagation()}
              >
                <Ellipsis className="h-4 w-4" aria-hidden="true" />
              </Button>
            </DropdownMenuTrigger>
          </AppActionTooltip>
          <DropdownMenuContent align="end">
            {overflowActions.map((action) => (
              <DropdownMenuItem
                key={action.key}
                disabled={Boolean(action.disabled || action.loading)}
                destructive={action.destructive}
                onSelect={() => action.onClick()}
              >
                {action.loading ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : action.icon}
                <span>{action.label}</span>
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      )}
    </div>
  )
}
