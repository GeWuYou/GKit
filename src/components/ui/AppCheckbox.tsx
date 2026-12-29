import type * as React from 'react'
import * as CheckboxPrimitive from '@radix-ui/react-checkbox'
import { Check, Minus } from 'lucide-react'
import { cn } from '../../lib/cn.js'

export interface AppCheckboxProps {
  id?: string
  name?: string
  value?: string
  required?: boolean
  checked: boolean
  indeterminate?: boolean
  onCheckedChange: (checked: boolean) => void
  onClick?: React.MouseEventHandler<HTMLButtonElement>
  disabled?: boolean
  ariaLabel?: string
  ariaLabelledBy?: string
  className?: string
  'data-testid'?: string
  ref?: React.Ref<HTMLButtonElement>
}

export function AppCheckbox({
  id,
  name,
  value,
  required,
  checked,
  indeterminate = false,
  onCheckedChange,
  onClick,
  disabled = false,
  ariaLabel,
  ariaLabelledBy,
  className,
  'data-testid': testId,
  ref,
}: AppCheckboxProps) {
  const checkedState: CheckboxPrimitive.CheckedState = indeterminate ? 'indeterminate' : checked
  const active = checked || indeterminate

  return (
    <CheckboxPrimitive.Root
      ref={ref}
      id={id}
      name={name}
      value={value}
      required={required}
      data-testid={testId}
      checked={checkedState}
      disabled={disabled}
      aria-label={ariaLabel}
      aria-labelledby={ariaLabelledBy}
      onClick={onClick}
      onCheckedChange={(next) => {
        if (disabled) return
        onCheckedChange(next === true || next === 'indeterminate')
      }}
      className={cn(
        'inline-flex h-4 w-4 shrink-0 items-center justify-center rounded border transition-colors duration-[var(--app-motion-fast)] ease-[var(--app-motion-easing)] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--app-ring)] disabled:cursor-not-allowed disabled:opacity-50',
        active
          ? 'border-[var(--app-primary)] bg-[var(--app-primary)] text-[var(--app-on-primary)]'
          : 'border-[var(--app-border-control)] bg-[var(--app-surface)] text-transparent hover:border-[var(--app-primary)]',
        className,
      )}
    >
      <CheckboxPrimitive.Indicator forceMount className="inline-flex items-center justify-center">
        {indeterminate ? (
          <Minus
            className={cn(
              'h-3 w-3 stroke-[2.75] transition-all duration-[var(--app-motion-ui)] ease-[var(--app-motion-easing)]',
              active ? 'scale-100 opacity-100' : 'scale-50 opacity-0',
            )}
            aria-hidden="true"
          />
        ) : (
          <Check
            className={cn(
              'h-3 w-3 stroke-[2.75] transition-all duration-[var(--app-motion-ui)] ease-[var(--app-motion-easing)]',
              active ? 'scale-100 opacity-100' : 'scale-50 opacity-0',
            )}
            aria-hidden="true"
          />
        )}
      </CheckboxPrimitive.Indicator>
    </CheckboxPrimitive.Root>
  )
}
