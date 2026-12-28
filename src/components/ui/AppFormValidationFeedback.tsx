import type { MouseEvent } from 'react'
import { cn } from '../../lib/cn.js'

export interface AppFormValidationFeedbackProps {
  error?: string | null
  /** Optional target element ID; clicking the error message moves focus to that control. */
  fieldId?: string
  className?: string
}

/**
 * Accessible inline form validation feedback ported from Aruhaia's AppFormValidationFeedback.
 */
export function AppFormValidationFeedback({ error, fieldId, className }: AppFormValidationFeedbackProps) {
  if (!error) return null

  const focusField = (event: MouseEvent<HTMLAnchorElement>) => {
    event.preventDefault()
    if (!fieldId) return
    const target = document.getElementById(fieldId)
    if (!target) return
    if (target.matches('input:not([type="hidden"]), textarea, [role="combobox"], button')) {
      target.focus()
      return
    }
    target.querySelector<HTMLElement>('input:not([type="hidden"]), textarea, [role="combobox"], button')?.focus()
  }

  return (
    <div
      role="alert"
      aria-live="polite"
      className={cn(
        'min-w-0 rounded-lg border border-[var(--app-danger-border)] bg-[var(--app-danger-soft)] px-3 py-2 text-xs text-[var(--app-danger)]',
        className,
      )}
    >
      {fieldId ? (
        <a href={`#${fieldId}`} onClick={focusField} className="underline underline-offset-2 hover:opacity-85">
          {error}
        </a>
      ) : (
        <span>{error}</span>
      )}
    </div>
  )
}
