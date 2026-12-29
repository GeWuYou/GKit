import type * as React from 'react'
import { cn } from '../../lib/cn.js'

export function Card({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn('app-surface-card min-w-0 text-[var(--app-fg)]', className)} {...props} />
}

export function CardHeader({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        'flex flex-wrap items-center justify-between gap-[var(--app-density-gap)] p-[var(--app-density-pad)] border-b border-[var(--app-border)]',
        className,
      )}
      {...props}
    />
  )
}

export interface CardTitleProps extends React.HTMLAttributes<HTMLHeadingElement> {
  as?: 'h2' | 'h3' | 'h4'
}

export function CardTitle({ as: Tag = 'h3', className, ...props }: CardTitleProps) {
  return <Tag className={cn('text-base font-semibold tracking-tight text-[var(--app-fg)]', className)} {...props} />
}

export function CardDescription({ className, ...props }: React.HTMLAttributes<HTMLParagraphElement>) {
  return <p className={cn('text-xs text-[var(--app-fg-muted)] leading-relaxed', className)} {...props} />
}

export function CardContent({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn('p-[var(--app-density-pad)]', className)} {...props} />
}

export interface DomainCardProps {
  title: string
  description?: string
  icon?: React.ComponentType<{ className?: string }>
  actions?: React.ReactNode
  children: React.ReactNode
  className?: string
  contentClassName?: string
}

export function DomainCard({
  title,
  description,
  icon: Icon,
  actions,
  children,
  className,
  contentClassName,
}: DomainCardProps) {
  return (
    <Card className={cn('@container/card overflow-hidden', className)}>
      <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-start sm:justify-between gap-[var(--app-density-gap)] p-[var(--app-density-pad)] pb-[calc(var(--app-density-pad)*0.75)]">
        <div className="flex items-start gap-2.5 sm:gap-3 min-w-0 flex-1">
          {Icon && (
            <span
              className="inline-flex h-8 w-8 sm:h-9 sm:w-9 shrink-0 items-center justify-center rounded-lg bg-[var(--app-primary-soft)] text-[var(--app-primary-text)] border border-[var(--app-primary-border)]"
              aria-hidden="true"
            >
              <Icon className="h-4 w-4" />
            </span>
          )}
          <div className="min-w-0">
            <h2 className="text-[15px] sm:text-base font-semibold tracking-tight text-[var(--app-fg)] leading-snug break-words">
              {title}
            </h2>
            {description && <p className="text-xs text-[var(--app-fg-muted)] mt-0.5 leading-relaxed">{description}</p>}
          </div>
        </div>
        {actions && <div className="flex flex-wrap items-center gap-2 min-w-0 max-w-full sm:shrink-0">{actions}</div>}
      </div>
      <div className={cn('px-[var(--app-density-pad)] pb-[var(--app-density-pad)]', contentClassName)}>{children}</div>
    </Card>
  )
}
