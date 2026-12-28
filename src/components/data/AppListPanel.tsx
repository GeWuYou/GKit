import type { ReactNode } from 'react'
import { cn } from '../../lib/cn.js'
import { Card } from '../ui/Card.js'

export interface AppListPanelProps {
  toolbar?: ReactNode
  children: ReactNode
  footer?: ReactNode
  className?: string
}

export function AppListPanel({ toolbar, children, footer, className }: AppListPanelProps) {
  return (
    <Card className={cn('overflow-hidden', className)}>
      {toolbar}
      {children}
      {footer}
    </Card>
  )
}
