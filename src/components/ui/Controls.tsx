import * as React from 'react'
import * as LabelPrimitive from '@radix-ui/react-label'
import * as PopoverPrimitive from '@radix-ui/react-popover'
import * as SwitchPrimitive from '@radix-ui/react-switch'
import * as TabsPrimitive from '@radix-ui/react-tabs'
import * as TooltipPrimitive from '@radix-ui/react-tooltip'
import { cn } from '../../lib/cn.js'
import { AppHorizontalScroll } from './AppHorizontalScroll.js'

/* ── Label ──────────────────────────────────────────────────────────────── */
export const Label = React.forwardRef<
  React.ComponentRef<typeof LabelPrimitive.Root>,
  React.ComponentPropsWithoutRef<typeof LabelPrimitive.Root>
>(({ className, ...props }, ref) => (
  <LabelPrimitive.Root
    ref={ref}
    className={cn('text-xs font-medium text-[var(--app-fg-muted)] leading-none', className)}
    {...props}
  />
))
Label.displayName = 'Label'

/* ── Input ──────────────────────────────────────────────────────────────── */
export const Input = React.forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(
  ({ className, ...props }, ref) => (
    <input
      ref={ref}
      className={cn(
        'flex h-9 w-full rounded-lg border border-[var(--app-border-control)] bg-[var(--app-surface)] px-3 py-1.5 text-sm text-[var(--app-fg)] placeholder:text-[var(--app-fg-faint)] shadow-2xs transition-colors focus-visible:outline-none focus-visible:border-[var(--app-primary)] focus-visible:ring-2 focus-visible:ring-[var(--app-ring)] disabled:opacity-50',
        className,
      )}
      {...props}
    />
  ),
)
Input.displayName = 'Input'

/* ── Textarea ───────────────────────────────────────────────────────────── */
export const Textarea = React.forwardRef<HTMLTextAreaElement, React.TextareaHTMLAttributes<HTMLTextAreaElement>>(
  ({ className, ...props }, ref) => (
    <textarea
      ref={ref}
      className={cn(
        'flex min-h-[4.5rem] w-full rounded-lg border border-[var(--app-border-control)] bg-[var(--app-surface)] px-3 py-2 text-sm text-[var(--app-fg)] placeholder:text-[var(--app-fg-faint)] shadow-2xs transition-colors focus-visible:outline-none focus-visible:border-[var(--app-primary)] focus-visible:ring-2 focus-visible:ring-[var(--app-ring)] disabled:opacity-50',
        className,
      )}
      {...props}
    />
  ),
)
Textarea.displayName = 'Textarea'

/* ── Switch ─────────────────────────────────────────────────────────────── */
export const Switch = React.forwardRef<
  React.ComponentRef<typeof SwitchPrimitive.Root>,
  React.ComponentPropsWithoutRef<typeof SwitchPrimitive.Root>
>(({ className, ...props }, ref) => (
  <SwitchPrimitive.Root
    ref={ref}
    className={cn(
      'peer inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border border-transparent bg-[var(--app-border-strong)] transition-colors duration-[var(--app-motion-ui)] ease-[var(--app-motion-easing)] data-[state=checked]:bg-[var(--app-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--app-ring)] disabled:opacity-50',
      className,
    )}
    {...props}
  >
    <SwitchPrimitive.Thumb className="pointer-events-none block h-5 w-5 rounded-full bg-[var(--app-switch-thumb)] shadow-sm transition-transform duration-[var(--app-motion-ui)] ease-[var(--app-motion-easing)] data-[state=checked]:translate-x-5 data-[state=unchecked]:translate-x-0.5" />
  </SwitchPrimitive.Root>
))
Switch.displayName = 'Switch'

/* ── Tabs ───────────────────────────────────────────────────────────────── */
export const Tabs = TabsPrimitive.Root

export function TabsList({ className, ...props }: React.ComponentPropsWithoutRef<typeof TabsPrimitive.List>) {
  return (
    <AppHorizontalScroll className="max-w-full w-full sm:w-auto sm:inline-block rounded-xl" trackClassName="p-0">
      <TabsPrimitive.List
        className={cn(
          'inline-flex flex-nowrap items-center gap-1 min-w-full sm:min-w-0 rounded-xl border border-[var(--app-border)] bg-[var(--app-surface-muted)] p-1',
          className,
        )}
        {...props}
      />
    </AppHorizontalScroll>
  )
}

export function TabsTrigger({ className, ...props }: React.ComponentPropsWithoutRef<typeof TabsPrimitive.Trigger>) {
  return (
    <TabsPrimitive.Trigger
      className={cn(
        'flex-1 sm:flex-none shrink-0 whitespace-nowrap inline-flex items-center justify-center gap-1.5 sm:gap-2 rounded-lg px-2.5 sm:px-3.5 py-2 text-xs sm:text-sm font-medium text-[var(--app-fg-muted)] transition-all duration-[var(--app-motion-ui)] ease-[var(--app-motion-easing)] cursor-pointer hover:text-[var(--app-fg)] data-[state=active]:bg-[var(--app-surface)] data-[state=active]:text-[var(--app-primary-text)] data-[state=active]:shadow-xs',
        className,
      )}
      {...props}
    />
  )
}

export const TabsContent = React.forwardRef<
  React.ComponentRef<typeof TabsPrimitive.Content>,
  React.ComponentPropsWithoutRef<typeof TabsPrimitive.Content>
>(({ className, ...props }, ref) => (
  <TabsPrimitive.Content ref={ref} className={cn('app-tab-panel', className)} {...props} />
))
TabsContent.displayName = 'TabsContent'

/* ── Popover ────────────────────────────────────────────────────────────── */
export const Popover = PopoverPrimitive.Root
export const PopoverTrigger = PopoverPrimitive.Trigger

export function PopoverContent({
  className,
  align = 'end',
  sideOffset = 8,
  ...props
}: React.ComponentPropsWithoutRef<typeof PopoverPrimitive.Content>) {
  return (
    <PopoverPrimitive.Portal>
      <PopoverPrimitive.Content
        align={align}
        sideOffset={sideOffset}
        className={cn(
          'z-50 w-72 rounded-xl border border-[var(--app-border)] bg-[var(--app-surface-raised)] p-4 text-[var(--app-fg)] shadow-[var(--app-shadow-floating)] focus:outline-none app-popover-motion',
          className,
        )}
        {...props}
      />
    </PopoverPrimitive.Portal>
  )
}

/* ── Tooltip ────────────────────────────────────────────────────────────── */
export const TooltipProvider = TooltipPrimitive.Provider

export interface TooltipProps {
  content: React.ReactNode
  children: React.ReactNode
  side?: 'top' | 'right' | 'bottom' | 'left'
  disabled?: boolean
}

export function Tooltip({ content, children, side = 'right', disabled = false }: TooltipProps) {
  const [open, setOpen] = React.useState(false)

  React.useEffect(() => {
    if (disabled) setOpen(false)
  }, [disabled])

  return (
    <TooltipPrimitive.Root
      delayDuration={200}
      open={disabled ? false : open}
      onOpenChange={(next) => setOpen(disabled ? false : next)}
    >
      <TooltipPrimitive.Trigger asChild>{children}</TooltipPrimitive.Trigger>
      {!disabled && (
        <TooltipPrimitive.Portal>
          <TooltipPrimitive.Content
            side={side}
            sideOffset={8}
            className="z-50 rounded-lg border border-[var(--app-border)] bg-[var(--app-surface-raised)] px-2.5 py-1.5 text-xs font-medium text-[var(--app-fg)] shadow-[var(--app-shadow-floating)] app-popover-motion"
          >
            {content}
          </TooltipPrimitive.Content>
        </TooltipPrimitive.Portal>
      )}
    </TooltipPrimitive.Root>
  )
}

/* ── PageHeader, EmptyState, Skeleton ───────────────────────────────────── */
export interface PageHeaderProps {
  title: string
  description?: string
  actions?: React.ReactNode
}

export function PageHeader({ title, description, actions }: PageHeaderProps) {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-[minmax(0,1fr)_auto] items-end gap-3 sm:gap-4 pb-1 min-w-0">
      <div className="min-w-0 space-y-1">
        <h1 className="text-xl sm:text-2xl font-semibold tracking-tight text-[var(--app-fg)] leading-tight break-words">
          {title}
        </h1>
        {description && (
          <p className="text-xs sm:text-sm text-[var(--app-fg-muted)] max-w-3xl leading-relaxed">{description}</p>
        )}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2 min-w-0 max-w-full sm:justify-end">{actions}</div>}
    </div>
  )
}

export interface EmptyStateProps {
  icon?: React.ComponentType<{ className?: string }>
  title: string
  description?: string
  action?: React.ReactNode
  secondaryAction?: React.ReactNode
  hint?: React.ReactNode
  size?: 'sm' | 'md' | 'lg'
  tone?: 'neutral' | 'primary'
  reserve?: boolean
  fill?: boolean
  minimal?: boolean
  className?: string
}

export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
  secondaryAction,
  hint,
  size = 'md',
  tone = 'neutral',
  reserve = false,
  fill = false,
  minimal = false,
  className,
}: EmptyStateProps) {
  if (minimal) {
    return (
      <div
        className={cn(
          'flex flex-col items-center justify-center text-center px-3 py-4 text-xs text-[var(--app-fg-muted)]',
          reserve && 'min-h-[var(--app-list-status-min-h)]',
          fill && 'flex-1 min-h-0',
          className,
        )}
      >
        <p className="m-0">{title}</p>
        {description && <p className="mt-1 max-w-md text-[11px] text-[var(--app-fg-faint)]">{description}</p>}
        {(action || secondaryAction) && (
          <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
            {action}
            {secondaryAction}
          </div>
        )}
      </div>
    )
  }

  const paddingClass = size === 'sm' ? 'py-6 px-4' : size === 'lg' ? 'py-12 px-6 sm:py-14 sm:px-10' : 'py-10 px-6'
  const iconBoxClass =
    size === 'lg'
      ? 'h-12 w-12 rounded-2xl mb-4'
      : size === 'sm'
        ? 'h-9 w-9 rounded-lg mb-2.5'
        : 'h-11 w-11 rounded-xl mb-3'
  const iconToneClass =
    tone === 'primary'
      ? 'bg-[var(--app-primary-soft)] border-[var(--app-primary-border)] text-[var(--app-primary-text)]'
      : 'bg-[var(--app-surface)] border-[var(--app-border)] text-[var(--app-fg-muted)]'

  return (
    <div
      className={cn(
        'flex flex-col items-center justify-center text-center rounded-xl border border-dashed border-[var(--app-border-strong)] bg-[var(--app-surface-muted)]/45',
        paddingClass,
        reserve && 'min-h-[var(--app-list-status-min-h)]',
        fill && 'flex-1 min-h-0',
        className,
      )}
    >
      {Icon && (
        <span
          className={cn('inline-flex items-center justify-center border shadow-xs', iconBoxClass, iconToneClass)}
          aria-hidden="true"
        >
          <Icon className={size === 'lg' ? 'h-5 w-5' : size === 'sm' ? 'h-4 w-4' : 'h-5 w-5'} />
        </span>
      )}
      <p className={cn('font-semibold text-[var(--app-fg)]', size === 'lg' ? 'text-base' : 'text-sm')}>{title}</p>
      {description && (
        <p
          className={cn(
            'text-[var(--app-fg-muted)] leading-relaxed mt-1.5',
            size === 'lg' ? 'text-sm max-w-lg' : 'text-xs max-w-md',
          )}
        >
          {description}
        </p>
      )}
      {(action || secondaryAction) && (
        <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
          {action}
          {secondaryAction}
        </div>
      )}
      {hint && <div className="mt-4 w-full max-w-xl text-left">{hint}</div>}
    </div>
  )
}

export function Skeleton({ className }: { className?: string }) {
  return (
    <div data-slot="skeleton" className={cn('animate-pulse rounded-lg bg-[var(--app-surface-muted)]', className)} />
  )
}
