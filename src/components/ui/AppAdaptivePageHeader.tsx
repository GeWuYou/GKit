import type { ReactNode } from 'react'
import { useMediaQuery } from '../../hooks/useMediaQuery.js'
import { cn } from '../../lib/cn.js'
import { AppItemActionsMenu, type ItemActionMenuItem } from '../data/AppItemActionsMenu.js'
import { Button } from './Button.js'
import { PageHeader, type PageHeaderProps } from './Controls.js'

export interface AppAdaptivePageHeaderProps extends Omit<PageHeaderProps, 'actions'> {
  /** Primary action controls kept visible at every viewport width. */
  primaryActions?: ReactNode
  /** Secondary actions rendered inline on `sm+` (`>= 640px`) and auto-spilled into `<AppItemActionsMenu>` below `sm`. */
  secondaryActions?: readonly ItemActionMenuItem[]
  /** Accessible label for the overflow menu trigger on narrow viewports. */
  overflowAriaLabel?: string
  className?: string
}

/**
 * Adaptive page header extending `<PageHeader>` with responsive secondary action overflow:
 * renders `secondaryActions` inline at `sm+` (`>= 640px`) and collapses them into `<AppItemActionsMenu>` below `sm`.
 */
export function AppAdaptivePageHeader({
  title,
  description,
  primaryActions,
  secondaryActions = [],
  overflowAriaLabel,
  className,
}: AppAdaptivePageHeaderProps) {
  const isSmUp = useMediaQuery('(min-width: 640px)', true)
  const hasSecondary = secondaryActions.length > 0
  const hasAnyActions = Boolean(primaryActions) || hasSecondary

  const actions = hasAnyActions ? (
    <div className={cn('flex flex-wrap items-center gap-2', className)}>
      {hasSecondary &&
        (isSmUp ? (
          <div data-slot="adaptive-secondary-inline" className="flex flex-wrap items-center gap-2">
            {secondaryActions.map((item) => (
              <Button
                key={item.key}
                type="button"
                size="sm"
                variant={item.destructive ? 'danger' : 'outline'}
                disabled={item.disabled}
                onClick={item.onSelect}
              >
                {item.icon}
                <span>{item.label}</span>
              </Button>
            ))}
          </div>
        ) : (
          <div data-slot="adaptive-secondary-overflow">
            <AppItemActionsMenu items={secondaryActions} menuAriaLabel={overflowAriaLabel} />
          </div>
        ))}
      {primaryActions}
    </div>
  ) : undefined

  return <PageHeader title={title} description={description} actions={actions} />
}
