import {
  cloneElement,
  isValidElement,
  type ButtonHTMLAttributes,
  type MouseEvent,
  type MouseEventHandler,
  type ReactElement,
  type Ref,
} from 'react'
import { Slot } from '@radix-ui/react-slot'
import { cva, type VariantProps } from 'class-variance-authority'
import { Loader2 } from 'lucide-react'
import { cn } from '../../lib/cn.js'

export const buttonVariants = cva(
  'inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-lg font-medium transition-all duration-[var(--app-motion-fast)] ease-[var(--app-motion-easing)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--app-ring)] disabled:pointer-events-none disabled:opacity-50 cursor-pointer select-none',
  {
    variants: {
      variant: {
        default: 'bg-[var(--app-primary)] text-[var(--app-on-primary)] hover:bg-[var(--app-primary-hover)] shadow-xs',
        soft: 'border border-[var(--app-primary-border)] bg-[var(--app-primary-soft)] text-[var(--app-primary-text)] hover:bg-[var(--app-primary-soft-strong)]',
        secondary:
          'bg-[var(--app-surface-muted)] text-[var(--app-fg)] border border-[var(--app-border)] hover:bg-[var(--app-surface-hover)] hover:border-[var(--app-border-strong)]',
        outline:
          'border border-[var(--app-border)] bg-[var(--app-surface)] text-[var(--app-fg)] hover:bg-[var(--app-surface-hover)] hover:border-[var(--app-border-strong)] shadow-2xs',
        ghost: 'text-[var(--app-fg-muted)] hover:text-[var(--app-fg)] hover:bg-[var(--app-surface-muted)]',
        danger:
          'bg-[var(--app-danger-soft)] text-[var(--app-danger)] border border-[var(--app-danger-border)] hover:bg-[var(--app-danger-soft-hover)]',
        dangerSolid: 'bg-[var(--app-danger)] text-[var(--app-on-danger)] hover:opacity-90 shadow-xs',
      },
      size: {
        default: 'h-9 px-3.5 text-sm',
        sm: 'h-8 px-3 text-xs',
        lg: 'h-10 px-5 text-sm',
        icon: 'h-9 w-9',
        iconSm: 'h-8 w-8',
      },
      block: {
        true: 'w-full',
      },
    },
    defaultVariants: {
      variant: 'default',
      size: 'default',
    },
  },
)

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement>, VariantProps<typeof buttonVariants> {
  asChild?: boolean
  loading?: boolean
  /** Explicitly opt in to full-width block button layout (recognized by `button-layout` governance check). */
  block?: boolean
  ref?: Ref<HTMLButtonElement>
}

export function Button({
  className,
  variant,
  size,
  block,
  asChild = false,
  loading = false,
  disabled,
  type,
  onClick,
  children,
  ref,
  ...props
}: ButtonProps) {
  const Comp = asChild ? Slot : 'button'
  const isDisabled = Boolean(disabled || loading)
  const blockClick: MouseEventHandler<HTMLElement> = (event: MouseEvent<HTMLElement>) => {
    event.preventDefault()
    event.stopPropagation()
  }
  const slotChild =
    asChild && isDisabled && isValidElement(children)
      ? cloneElement(children as ReactElement<{ onClick?: MouseEventHandler<HTMLElement> }>, { onClick: blockClick })
      : children
  return (
    <Comp
      ref={ref}
      type={asChild ? type : (type ?? 'button')}
      disabled={asChild ? disabled : isDisabled}
      aria-disabled={asChild && isDisabled ? true : undefined}
      aria-busy={loading || undefined}
      data-loading={loading ? 'true' : undefined}
      onClick={asChild && isDisabled ? undefined : onClick}
      className={cn(
        buttonVariants({ variant, size, block, className }),
        asChild && isDisabled && 'pointer-events-none opacity-50',
      )}
      {...props}
    >
      {asChild ? (
        slotChild
      ) : (
        <>
          {loading && <Loader2 className="h-4 w-4 shrink-0 animate-spin" aria-hidden="true" />}
          {children}
        </>
      )}
    </Comp>
  )
}
