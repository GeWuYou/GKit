import { cn } from '../../lib/cn.js'
import { AppFloatingBatchBar, type AppFloatingBatchBarProps } from './AppFloatingBatchBar.js'

export interface AppFloatingBatchDockProps extends AppFloatingBatchBarProps {
  /** Number of selected items; hides automatically when `0` unless `visible` is explicitly set. */
  selectedCount?: number
  /** Positioning mode: `'sticky'` inside scroll region or `'fixed'` docked above mobile bottom nav. Defaults to `'sticky'`. */
  placement?: 'sticky' | 'fixed'
}

/**
 * Viewport- and safe-area-aware floating batch dock wrapping `<AppFloatingBatchBar>` with
 * automatic visibility gating on `selectedCount` and elevation ladder z-index (`--app-z-dock`).
 */
export function AppFloatingBatchDock({
  selectedCount,
  visible,
  placement = 'sticky',
  className,
  ...rest
}: AppFloatingBatchDockProps) {
  const isVisible = visible ?? (typeof selectedCount === 'number' ? selectedCount > 0 : true)
  if (!isVisible) return null

  return (
    <AppFloatingBatchBar
      visible={isVisible}
      className={cn(
        placement === 'fixed'
          ? 'fixed inset-x-3 bottom-[calc(var(--app-mobile-nav-h)+env(safe-area-inset-bottom,0px)+0.75rem)] md:bottom-5 z-[var(--app-z-dock)] mt-0'
          : 'sticky bottom-3 z-[var(--app-z-dock)]',
        className,
      )}
      {...rest}
    />
  )
}
