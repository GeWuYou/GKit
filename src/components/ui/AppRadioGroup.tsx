import { useId, useRef, type KeyboardEvent, type ReactNode } from 'react'
import { cn } from '../../lib/cn.js'
import { AppFormValidationFeedback } from './AppFormValidationFeedback.js'

export interface RadioGroupOption<T extends string = string> {
  value: T
  label: ReactNode
  description?: ReactNode
  disabled?: boolean
}

export interface AppRadioGroupProps<T extends string = string> {
  value: T
  onValueChange: (value: T) => void
  options: readonly RadioGroupOption<T>[]
  name?: string
  label?: ReactNode
  ariaLabel?: string
  orientation?: 'vertical' | 'horizontal'
  disabled?: boolean
  error?: string | null
  id?: string
  className?: string
}

/**
 * Accessible WAI-ARIA `radiogroup` control with roving focus, keyboard arrow navigation,
 * semantic token styling, optional descriptions, and inline validation feedback.
 */
export function AppRadioGroup<T extends string = string>({
  value,
  onValueChange,
  options,
  name,
  label,
  ariaLabel,
  orientation = 'vertical',
  disabled = false,
  error,
  id,
  className,
}: AppRadioGroupProps<T>) {
  const autoId = useId()
  const groupId = id ?? `radio-group-${autoId}`
  const labelId = label ? `${groupId}-label` : undefined
  const errorId = error ? `${groupId}-error` : undefined
  const buttonRefs = useRef<Array<HTMLButtonElement | null>>([])

  const enabledIndices = options.map((opt, idx) => (!disabled && !opt.disabled ? idx : -1)).filter((idx) => idx >= 0)

  const selectedIndex = options.findIndex((opt) => opt.value === value && !disabled && !opt.disabled)
  const activeTabIndex = selectedIndex >= 0 ? selectedIndex : (enabledIndices[0] ?? -1)

  const selectByIndex = (nextIndex: number) => {
    const targetOption = options[nextIndex]
    if (!targetOption || disabled || targetOption.disabled) return
    onValueChange(targetOption.value)
    buttonRefs.current[nextIndex]?.focus()
  }

  const handleKeyDown = (event: KeyboardEvent<HTMLButtonElement>, currentIndex: number) => {
    if (disabled || enabledIndices.length === 0) return
    const pos = enabledIndices.indexOf(currentIndex)
    if (pos === -1) return

    let nextPos: number | null = null
    if (event.key === 'ArrowDown' || event.key === 'ArrowRight') {
      nextPos = (pos + 1) % enabledIndices.length
    } else if (event.key === 'ArrowUp' || event.key === 'ArrowLeft') {
      nextPos = (pos - 1 + enabledIndices.length) % enabledIndices.length
    } else if (event.key === 'Home') {
      nextPos = 0
    } else if (event.key === 'End') {
      nextPos = enabledIndices.length - 1
    }

    if (nextPos !== null) {
      event.preventDefault()
      selectByIndex(enabledIndices[nextPos]!)
    }
  }

  return (
    <div id={groupId} className={cn('space-y-2 min-w-0', className)}>
      {label && (
        <div id={labelId} className="text-xs font-medium text-[var(--app-fg)]">
          {label}
        </div>
      )}

      {name && <input type="hidden" name={name} value={value} />}

      <div
        role="radiogroup"
        aria-labelledby={labelId}
        aria-label={labelId ? undefined : ariaLabel}
        aria-orientation={orientation}
        aria-invalid={error ? true : undefined}
        aria-describedby={errorId}
        className={cn('flex gap-2 min-w-0', orientation === 'horizontal' ? 'flex-row flex-wrap' : 'flex-col')}
      >
        {options.map((option, index) => {
          const isChecked = option.value === value
          const isItemDisabled = disabled || Boolean(option.disabled)
          return (
            <button
              key={option.value}
              ref={(el) => {
                buttonRefs.current[index] = el
              }}
              type="button"
              role="radio"
              aria-checked={isChecked}
              disabled={isItemDisabled}
              tabIndex={isItemDisabled ? -1 : index === activeTabIndex ? 0 : -1}
              data-state={isChecked ? 'checked' : 'unchecked'}
              data-action-layout="tile"
              onClick={() => {
                if (!isItemDisabled) onValueChange(option.value)
              }}
              onKeyDown={(event) => handleKeyDown(event, index)}
              className={cn(
                'flex items-start gap-2.5 rounded-xl border px-3 py-2.5 text-left transition-colors cursor-pointer select-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--app-ring)] disabled:pointer-events-none disabled:opacity-50',
                orientation === 'vertical' ? 'w-full' : 'min-w-[8rem]',
                isChecked
                  ? 'border-[var(--app-primary)] bg-[var(--app-primary-soft)] text-[var(--app-fg)]'
                  : error
                    ? 'border-[var(--app-danger)] bg-[var(--app-surface)] text-[var(--app-fg)] hover:bg-[var(--app-surface-hover)]'
                    : 'border-[var(--app-border-control)] bg-[var(--app-surface)] text-[var(--app-fg)] hover:bg-[var(--app-surface-hover)] hover:border-[var(--app-border-strong)]',
              )}
            >
              <span
                aria-hidden="true"
                className={cn(
                  'mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full border transition-colors',
                  isChecked
                    ? 'border-[var(--app-primary)] bg-[var(--app-surface)]'
                    : 'border-[var(--app-border-control)] bg-[var(--app-surface)]',
                )}
              >
                {isChecked && <span className="h-2 w-2 rounded-full bg-[var(--app-primary)]" />}
              </span>
              <span className="min-w-0 flex-1 space-y-0.5">
                <span className="block text-sm font-medium leading-tight text-[var(--app-fg)]">{option.label}</span>
                {option.description && (
                  <span className="block text-xs leading-relaxed text-[var(--app-fg-muted)]">{option.description}</span>
                )}
              </span>
            </button>
          )
        })}
      </div>

      {error && <AppFormValidationFeedback id={errorId} error={error} />}
    </div>
  )
}
