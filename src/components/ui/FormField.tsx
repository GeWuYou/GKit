import { useId, type ReactNode } from 'react'
import { cn } from '../../lib/cn.js'
import { AppFormValidationFeedback } from './AppFormValidationFeedback.js'
import { Label } from './Controls.js'

export interface FormFieldAriaProps {
  id: string
  'aria-describedby'?: string
  'aria-invalid'?: true
  'aria-required'?: true
}

export interface FormFieldAriaOptions {
  hasHint?: boolean
  hasError?: boolean
  required?: boolean
}

export function getFormFieldHintId(fieldId: string): string {
  return `${fieldId}-hint`
}

export function getFormFieldErrorId(fieldId: string): string {
  return `${fieldId}-error`
}

/**
 * Computes consistent accessible control attributes (`id`, `aria-describedby`,
 * `aria-invalid`, `aria-required`) matching `<FormField />`'s hint and error elements.
 */
export function getFormFieldAriaProps(fieldId: string, options: FormFieldAriaOptions = {}): FormFieldAriaProps {
  const describedBy: string[] = []
  if (options.hasHint) describedBy.push(getFormFieldHintId(fieldId))
  if (options.hasError) describedBy.push(getFormFieldErrorId(fieldId))

  return {
    id: fieldId,
    ...(describedBy.length > 0 ? { 'aria-describedby': describedBy.join(' ') } : {}),
    ...(options.hasError ? { 'aria-invalid': true } : {}),
    ...(options.required ? { 'aria-required': true } : {}),
  }
}

export interface FormFieldProps {
  id?: string
  label?: ReactNode
  hint?: ReactNode
  error?: string | null
  required?: boolean
  className?: string
  children: ReactNode | ((ariaProps: FormFieldAriaProps) => ReactNode)
}

/**
 * Accessible form field wrapper connecting `<Label htmlFor>`, optional hint text,
 * inline `<AppFormValidationFeedback role="alert">`, and control ARIA attributes.
 */
export function FormField({ id, label, hint, error, required = false, className, children }: FormFieldProps) {
  const generatedId = useId()
  const resolvedId = id ?? `field-${generatedId}`
  const hasHint = Boolean(hint)
  const hasError = Boolean(error)
  const hintId = getFormFieldHintId(resolvedId)
  const errorId = getFormFieldErrorId(resolvedId)
  const ariaProps = getFormFieldAriaProps(resolvedId, { hasHint, hasError, required })

  return (
    <div data-slot="form-field" className={cn('space-y-1.5 min-w-0', className)}>
      {label && (
        <Label htmlFor={resolvedId} className="inline-flex items-center gap-1 text-xs font-medium text-[var(--app-fg)]">
          <span>{label}</span>
          {required && (
            <span className="text-[var(--app-danger)]" aria-hidden="true">
              *
            </span>
          )}
        </Label>
      )}

      <div className="min-w-0">{typeof children === 'function' ? children(ariaProps) : children}</div>

      {hint && (
        <p id={hintId} className="m-0 text-xs leading-relaxed text-[var(--app-fg-muted)]">
          {hint}
        </p>
      )}

      {error && <AppFormValidationFeedback id={errorId} error={error} fieldId={resolvedId} />}
    </div>
  )
}
