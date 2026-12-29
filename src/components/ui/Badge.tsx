import * as React from 'react'
import { cva, type VariantProps } from 'class-variance-authority'
import { cn } from '../../lib/cn.js'

export const badgeVariants = cva(
  'inline-flex max-w-full min-w-0 items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium leading-tight tabular-nums whitespace-nowrap',
  {
    variants: {
      variant: {
        neutral: 'border-[var(--app-border)] bg-[var(--app-surface-muted)] text-[var(--app-fg-muted)]',
        primary: 'border-[var(--app-primary-border)] bg-[var(--app-primary-soft)] text-[var(--app-primary-text)]',
        info: 'border-[var(--app-info-border)] bg-[var(--app-info-soft)] text-[var(--app-info)]',
        success: 'border-[var(--app-success-border)] bg-[var(--app-success-soft)] text-[var(--app-success)]',
        warning: 'border-[var(--app-warning-border)] bg-[var(--app-warning-soft)] text-[var(--app-warning)]',
        danger: 'border-[var(--app-danger-border)] bg-[var(--app-danger-soft)] text-[var(--app-danger)]',
      },
    },
    defaultVariants: {
      variant: 'neutral',
    },
  },
)

export interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement>, VariantProps<typeof badgeVariants> {
  dot?: boolean
  pulse?: boolean
  /** Safely ellipsize overflowing text inside this inline-flex badge while keeping icons/dots unshrunk. */
  truncate?: boolean
}

function renderTruncatedBadgeChildren(children: React.ReactNode): React.ReactNode {
  if (typeof children === 'string' || typeof children === 'number') {
    return <span className="min-w-0 truncate">{children}</span>
  }
  const nodes = React.Children.toArray(children)
  if (nodes.length === 0) return children
  if (nodes.every((node) => typeof node === 'string' || typeof node === 'number')) {
    return <span className="min-w-0 truncate">{children}</span>
  }
  const grouped: React.ReactNode[] = []
  let textBuffer: Array<string | number> = []
  const flushText = () => {
    if (textBuffer.length === 0) return
    grouped.push(
      <span key={`badge-text-${grouped.length}`} className="min-w-0 truncate">
        {textBuffer}
      </span>,
    )
    textBuffer = []
  }
  for (const node of nodes) {
    if (typeof node === 'string' || typeof node === 'number') {
      textBuffer.push(node)
    } else {
      flushText()
      grouped.push(node)
    }
  }
  flushText()
  return grouped
}

export function Badge({ className, variant, dot, pulse, truncate = false, children, ...props }: BadgeProps) {
  return (
    <span
      data-slot="badge"
      className={cn(badgeVariants({ variant }), truncate && 'overflow-hidden [&>svg]:shrink-0', className)}
      {...props}
    >
      {dot && (
        <span className="relative flex h-2 w-2 shrink-0" aria-hidden="true">
          {pulse && (
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-current opacity-60" />
          )}
          <span className="relative inline-flex rounded-full h-2 w-2 bg-current" />
        </span>
      )}
      {truncate ? renderTruncatedBadgeChildren(children) : children}
    </span>
  )
}
