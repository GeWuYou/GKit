import { useMemo, useState, type ReactNode } from 'react'
import { cn } from '../../lib/cn.js'
import { Card } from '../ui/Card.js'
import { AppListPanelModeContext, type ListPanelDisplayMode } from './listPanelModeContext.js'

export interface AppListPanelProps {
  toolbar?: ReactNode
  children: ReactNode
  footer?: ReactNode
  className?: string
}

export function AppListPanel({ toolbar, children, footer, className }: AppListPanelProps) {
  const [mode, setMode] = useState<ListPanelDisplayMode | null>(null)
  const modeContext = useMemo(() => ({ mode, setMode }), [mode])

  return (
    <AppListPanelModeContext.Provider value={modeContext}>
      <Card
        data-slot="list-panel"
        data-display-mode={mode ?? undefined}
        className={cn(
          'overflow-hidden [&>[data-slot=list-panel-footer]]:px-[var(--app-density-pad)] [&>[data-slot=list-panel-footer]]:py-[var(--app-density-gap)]',
          className,
        )}
      >
        {toolbar}
        {children}
        {footer}
      </Card>
    </AppListPanelModeContext.Provider>
  )
}
