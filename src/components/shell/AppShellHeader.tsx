import type { ReactNode } from 'react'
import { PanelLeftClose, PanelLeftOpen, Search } from 'lucide-react'
import { cn } from '../../lib/cn.js'
import { useWorkbenchUi } from '../../provider/WorkbenchUiProvider.js'
import { Button } from '../ui/Button.js'
import { Tooltip } from '../ui/Controls.js'

export interface AppShellHeaderProps {
  title: ReactNode
  sidebarCollapsed?: boolean
  onToggleSidebar?: () => void
  onOpenCommandPalette?: () => void
  commandPaletteShortcut?: string
  leading?: ReactNode
  trailing?: ReactNode
  className?: string
}

/**
 * Sticky frosted workbench header bar with sidebar collapse trigger, page title,
 * optional command palette launcher, and trailing utility slots.
 */
export function AppShellHeader({
  title,
  sidebarCollapsed = false,
  onToggleSidebar,
  onOpenCommandPalette,
  commandPaletteShortcut = '⌘K',
  leading,
  trailing,
  className,
}: AppShellHeaderProps) {
  const { messages } = useWorkbenchUi()
  const toggleLabel = sidebarCollapsed ? messages.shell.expandSidebar : messages.shell.collapseSidebar

  return (
    <header
      className={cn(
        'app-glass-header sticky top-0 z-[var(--app-z-sticky)] flex h-[var(--app-header-h)] shrink-0 items-center justify-between gap-3 border-b border-[var(--app-border)] px-3 sm:px-5',
        className,
      )}
    >
      <div className="flex min-w-0 items-center gap-2.5">
        {onToggleSidebar && (
          <Tooltip content={toggleLabel} side="bottom">
            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={onToggleSidebar}
              aria-label={toggleLabel}
              className="hidden md:inline-flex shrink-0"
            >
              {sidebarCollapsed ? (
                <PanelLeftOpen className="h-4 w-4" aria-hidden="true" />
              ) : (
                <PanelLeftClose className="h-4 w-4" aria-hidden="true" />
              )}
            </Button>
          </Tooltip>
        )}
        {leading}
        <div className="min-w-0 truncate text-sm sm:text-base font-semibold tracking-tight text-[var(--app-fg)]">
          {title}
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
        {onOpenCommandPalette && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onOpenCommandPalette}
            aria-label={messages.shell.commandSearch}
            className="gap-2 text-[var(--app-fg-muted)]"
          >
            <Search className="h-3.5 w-3.5" aria-hidden="true" />
            <span className="hidden sm:inline">{messages.commandPalette.title}</span>
            <kbd className="hidden md:inline-flex rounded border border-[var(--app-border)] bg-[var(--app-surface-muted)] px-1.5 py-0.5 font-mono text-[10px]">
              {commandPaletteShortcut}
            </kbd>
          </Button>
        )}
        {trailing}
      </div>
    </header>
  )
}
