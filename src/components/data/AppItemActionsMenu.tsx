import { useState, type ReactNode } from 'react'
import { Ellipsis } from 'lucide-react'
import { cn } from '../../lib/cn.js'
import { useWorkbenchUi } from '../../provider/WorkbenchUiProvider.js'
import { AppActionTooltip } from '../ui/AppActionTooltip.js'
import { Button } from '../ui/Button.js'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '../ui/DropdownMenu.js'

export interface ItemActionMenuItem {
  key: string
  label: string
  onSelect: () => void
  icon?: ReactNode
  disabled?: boolean
  destructive?: boolean
}

export interface AppItemActionsMenuProps {
  items: readonly ItemActionMenuItem[]
  menuAriaLabel?: string
  disabled?: boolean
  align?: 'start' | 'center' | 'end'
  className?: string
}

/**
 * Card/tile kebab overflow menu trigger with a 44px touch target on narrow/touch viewports
 * and destructive action styling support.
 */
export function AppItemActionsMenu({
  items,
  menuAriaLabel,
  disabled = false,
  align = 'end',
  className,
}: AppItemActionsMenuProps) {
  const { messages } = useWorkbenchUi()
  const [open, setOpen] = useState(false)
  const resolvedLabel = menuAriaLabel ?? messages.common.moreActions

  return (
    <DropdownMenu open={open} onOpenChange={setOpen}>
      <AppActionTooltip content={resolvedLabel} disabled={open || disabled}>
        <DropdownMenuTrigger asChild>
          <Button
            type="button"
            variant="ghost"
            size="iconSm"
            disabled={disabled}
            aria-label={resolvedLabel}
            aria-haspopup="menu"
            onClick={(e) => e.stopPropagation()}
            className={cn('min-h-11 min-w-11 sm:min-h-8 sm:min-w-8 rounded-full', className)}
          >
            <Ellipsis className="h-4 w-4" aria-hidden="true" />
          </Button>
        </DropdownMenuTrigger>
      </AppActionTooltip>
      <DropdownMenuContent align={align}>
        {items.map((item) => (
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
  )
}
