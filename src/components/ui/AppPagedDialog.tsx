import type { ReactNode } from 'react'
import { cn } from '../../lib/cn.js'
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  type DialogSize,
} from './Dialog.js'

export interface AppPagedDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: ReactNode
  description?: ReactNode
  busy?: boolean
  size?: Extract<DialogSize, 'lg' | 'xl' | '2xl' | '5xl'>
  /** Render inline without modal chrome so the same paginated view can be embedded directly in a page. */
  embedded?: boolean
  children: ReactNode
  /** Pagination controls pinned inside the sticky dialog footer (or below body in embedded mode). */
  pagination?: ReactNode
  /** Optional trailing footer actions alongside or below pagination. */
  footer?: ReactNode
  className?: string
  bodyClassName?: string
  testId?: string
}

/**
 * Standardized wide dialog for server-paged tables, pickers, and history lists
 * with pinned header/pagination footer and an optional `embedded` inline mode.
 */
export function AppPagedDialog({
  open,
  onOpenChange,
  title,
  description,
  busy = false,
  size = '2xl',
  embedded = false,
  children,
  pagination,
  footer,
  className,
  bodyClassName,
  testId,
}: AppPagedDialogProps) {
  if (embedded) {
    return (
      <div data-testid={testId} className={cn('min-w-0 space-y-3', className)}>
        <div className={cn('min-w-0', bodyClassName)}>{children}</div>
        {pagination ? <div className="min-w-0">{pagination}</div> : null}
        {footer ? <div className="flex flex-wrap items-center justify-end gap-2">{footer}</div> : null}
      </div>
    )
  }

  return (
    <Dialog open={open} onOpenChange={(next) => !busy && onOpenChange(next)}>
      <DialogContent size={size} stickyLayout dismissible={!busy} data-testid={testId} className={cn(className)}>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          {description ? <DialogDescription>{description}</DialogDescription> : null}
        </DialogHeader>
        <DialogBody className={cn('min-w-0', bodyClassName)}>{children}</DialogBody>
        {pagination || footer ? (
          <DialogFooter className="flex-col items-stretch gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0 flex-1">{pagination}</div>
            {footer ? <div className="flex flex-wrap items-center justify-end gap-2">{footer}</div> : null}
          </DialogFooter>
        ) : null}
      </DialogContent>
    </Dialog>
  )
}
