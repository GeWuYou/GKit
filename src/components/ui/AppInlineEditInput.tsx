import { memo, useCallback, useEffect, useId, useRef, useState, type KeyboardEvent } from 'react'
import { cn } from '../../lib/cn.js'

export interface AppInlineEditInputProps {
  value: string
  onCommit: (nextValue: string) => void
  onCancel?: () => void
  /** Trim leading and trailing whitespace before validating/committing. Defaults to `true`. */
  trim?: boolean
  /** Allow committing an empty string; when `false`, empty input restores the previous value. Defaults to `true`. */
  allowEmpty?: boolean
  /** Optional validator returning an error message string when invalid, or `null`/`undefined` when valid. */
  validate?: (candidate: string) => string | null | undefined
  placeholder?: string
  ariaLabel?: string
  disabled?: boolean
  className?: string
  inputClassName?: string
}

/**
 * Inline editable text control that commits on blur or `Enter`, cancels and restores
 * the prior value on `Escape`, and supports optional trimming, empty checks, and validation.
 */
export const AppInlineEditInput = memo(function AppInlineEditInput({
  value,
  onCommit,
  onCancel,
  trim = true,
  allowEmpty = true,
  validate,
  placeholder,
  ariaLabel,
  disabled = false,
  className,
  inputClassName,
}: AppInlineEditInputProps) {
  const errorId = useId()
  const [draft, setDraft] = useState(value)
  const [error, setError] = useState<string | null>(null)
  const cancellingRef = useRef(false)

  useEffect(() => {
    setDraft(value)
    setError(null)
  }, [value])

  const commit = useCallback(
    (sourceText: string): boolean => {
      const normalized = trim ? sourceText.trim() : sourceText
      const baseline = trim ? value.trim() : value

      if (!allowEmpty && normalized.length === 0) {
        setDraft(value)
        setError(null)
        return false
      }

      if (validate) {
        const validationError = validate(normalized)
        if (validationError) {
          setError(validationError)
          return false
        }
      }

      setError(null)
      setDraft(normalized)
      if (normalized !== baseline) {
        onCommit(normalized)
      }
      return true
    },
    [allowEmpty, onCommit, trim, validate, value],
  )

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter') {
      event.preventDefault()
      const ok = commit(draft)
      if (ok) {
        cancellingRef.current = true
        event.currentTarget.blur()
      }
    } else if (event.key === 'Escape') {
      event.preventDefault()
      cancellingRef.current = true
      setDraft(value)
      setError(null)
      onCancel?.()
      event.currentTarget.blur()
    }
  }

  const handleBlur = () => {
    if (cancellingRef.current) {
      cancellingRef.current = false
      return
    }
    commit(draft)
  }

  return (
    <div className={cn('min-w-0 space-y-1', className)}>
      <input
        type="text"
        value={draft}
        disabled={disabled}
        placeholder={placeholder}
        aria-label={ariaLabel}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? errorId : undefined}
        onChange={(event) => {
          setDraft(event.target.value)
          if (error) setError(null)
        }}
        onKeyDown={handleKeyDown}
        onBlur={handleBlur}
        className={cn(
          'h-8 w-full min-w-[7rem] rounded-[var(--app-radius-control)] border bg-[var(--app-surface)] px-2.5 text-xs text-[var(--app-fg)] placeholder:text-[var(--app-fg-faint)] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--app-ring)] disabled:opacity-50',
          error
            ? 'border-[var(--app-danger)] focus-visible:border-[var(--app-danger)]'
            : 'border-[var(--app-border-control)] focus-visible:border-[var(--app-primary)]',
          inputClassName,
        )}
      />
      {error && (
        <p id={errorId} role="alert" className="text-[11px] text-[var(--app-danger)]">
          {error}
        </p>
      )}
    </div>
  )
})
