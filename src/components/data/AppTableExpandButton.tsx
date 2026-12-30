import type { ButtonHTMLAttributes } from 'react'
import { ChevronRight } from 'lucide-react'
import { cn } from '../../lib/cn.js'
import { useWorkbenchUi } from '../../provider/WorkbenchUiProvider.js'
import { AppActionTooltip } from '../ui/AppActionTooltip.js'
import { Button } from '../ui/Button.js'

export interface AppTableExpandButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children' | 'type'> {
  expanded: boolean
  /** Accessible name and tooltip label; falls back to localized expand/collapse label. */
  label?: string
  testId?: string
}

/**
 * Accessible circular icon trigger for expanding/collapsing `AppDataTable` detail rows
 * (e.g. inline `AppHistoryList` panels) with `aria-expanded`, tooltip, and chevron rotation.
 */
export function AppTableExpandButton({ expanded, label, className, testId, ...props }: AppTableExpandButtonProps) {
  const { messages } = useWorkbenchUi()
  const resolvedLabel = label ?? (expanded ? messages.common.collapse : messages.common.expand)

  return (
    <AppActionTooltip content={resolvedLabel}>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        data-testid={testId}
        aria-label={resolvedLabel}
        aria-expanded={expanded}
        className={cn('h-8 w-8 rounded-full', className)}
        {...props}
      >
        <ChevronRight
          className={cn('h-4 w-4 transition-transform duration-150', expanded && 'rotate-90')}
          aria-hidden="true"
        />
      </Button>
    </AppActionTooltip>
  )
}
