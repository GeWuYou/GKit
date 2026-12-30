import { useCallback, useEffect, useState, type KeyboardEvent, type ReactNode } from 'react'
import { Eye, EyeOff } from 'lucide-react'
import { cn } from '../../lib/cn.js'
import { Button } from './Button.js'

export interface AppContentMaskProps {
  /** Concealed content; strictly unmounted from DOM and accessibility tree until revealed. */
  children: ReactNode
  /** Controlled reveal state. */
  revealed?: boolean
  /** Initial uncontrolled reveal state. Defaults to `false`. */
  defaultRevealed?: boolean
  /** Callback fired when reveal state toggles. */
  onRevealedChange?: (revealed: boolean) => void
  /** Context identity key; changing it resets uncontrolled reveal state back to `defaultRevealed`. */
  resetKey?: string | number
  /** Notice shown on the frosted cover while content is concealed. */
  notice?: ReactNode
  /** Button label for revealing concealed content. Defaults to `'Reveal content'`. */
  revealLabel?: string
  /** Optional button label for concealing content again when `allowHide` is true. */
  hideLabel?: string
  /** Render a hide button above revealed content. Defaults to `false`. */
  allowHide?: boolean
  className?: string
  testId?: string
}

/**
 * Block-level content mask for spoilers, sensitive diagnostics, or redacted values.
 * Concealed children remain unmounted from the DOM and accessibility tree until explicitly revealed.
 */
export function AppContentMask({
  children,
  revealed: controlledRevealed,
  defaultRevealed = false,
  onRevealedChange,
  resetKey,
  notice = 'Hidden content',
  revealLabel = 'Reveal content',
  hideLabel = 'Hide content',
  allowHide = false,
  className,
  testId,
}: AppContentMaskProps) {
  const isControlled = controlledRevealed !== undefined
  const [internalRevealed, setInternalRevealed] = useState(defaultRevealed)

  useEffect(() => {
    if (!isControlled) {
      setInternalRevealed(defaultRevealed)
    }
  }, [resetKey, defaultRevealed, isControlled])

  const revealed = isControlled ? controlledRevealed : internalRevealed

  const setRevealed = useCallback(
    (next: boolean) => {
      if (!isControlled) setInternalRevealed(next)
      onRevealedChange?.(next)
    },
    [isControlled, onRevealedChange],
  )

  if (!revealed) {
    return (
      <div
        data-testid={testId}
        data-content-masked="true"
        className={cn(
          'flex flex-col items-center justify-center gap-2 rounded-[var(--app-radius-surface)] border border-[var(--app-border)] bg-[var(--app-surface-muted)] px-4 py-5 text-center text-sm text-[var(--app-fg-muted)]',
          className,
        )}
      >
        <div>{notice}</div>
        <Button type="button" size="sm" variant="outline" aria-expanded={false} onClick={() => setRevealed(true)}>
          <Eye className="h-3.5 w-3.5" aria-hidden="true" />
          <span>{revealLabel}</span>
        </Button>
      </div>
    )
  }

  return (
    <div data-testid={testId} data-content-masked="false" className={cn('space-y-2', className)}>
      {allowHide && (
        <div className="flex justify-end">
          <Button type="button" size="sm" variant="ghost" aria-expanded={true} onClick={() => setRevealed(false)}>
            <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{hideLabel}</span>
          </Button>
        </div>
      )}
      {children}
    </div>
  )
}

export interface AppSpoilerTextProps {
  /** Inline text or nodes concealed behind a click/keyboard-reveal mask. */
  children: ReactNode
  revealed?: boolean
  defaultRevealed?: boolean
  onRevealedChange?: (revealed: boolean) => void
  /** Context identity key; changing it resets uncontrolled reveal state. */
  resetKey?: string | number
  /** Accessible label announced while concealed. Defaults to `'Hidden text, activate to reveal'`. */
  hiddenLabel?: string
  className?: string
}

/**
 * Inline spoiler / redaction run with click and keyboard (Enter / Space) reveal.
 */
export function AppSpoilerText({
  children,
  revealed: controlledRevealed,
  defaultRevealed = false,
  onRevealedChange,
  resetKey,
  hiddenLabel = 'Hidden text, activate to reveal',
  className,
}: AppSpoilerTextProps) {
  const isControlled = controlledRevealed !== undefined
  const [internalRevealed, setInternalRevealed] = useState(defaultRevealed)

  useEffect(() => {
    if (!isControlled) setInternalRevealed(defaultRevealed)
  }, [resetKey, defaultRevealed, isControlled])

  const revealed = isControlled ? controlledRevealed : internalRevealed

  const reveal = useCallback(() => {
    if (revealed) return
    if (!isControlled) setInternalRevealed(true)
    onRevealedChange?.(true)
  }, [isControlled, onRevealedChange, revealed])

  const handleKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault()
      reveal()
    }
  }

  if (revealed) {
    return (
      <span
        data-spoiler-revealed="true"
        className={cn(
          'rounded-[var(--app-radius-xs)] bg-[var(--app-surface-muted)] px-1 text-[var(--app-fg)]',
          className,
        )}
      >
        {children}
      </span>
    )
  }

  return (
    <button
      type="button"
      data-spoiler-revealed="false"
      aria-label={hiddenLabel}
      aria-expanded={false}
      onClick={reveal}
      onKeyDown={handleKeyDown}
      className={cn(
        'inline-flex cursor-pointer items-center rounded-[var(--app-radius-xs)] border border-[var(--app-border)] bg-[var(--app-surface-muted)] px-1.5 text-transparent select-none transition-colors hover:border-[var(--app-border-strong)] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--app-primary)]',
        className,
      )}
    >
      <span aria-hidden="true" className="blur-xs">
        {children}
      </span>
    </button>
  )
}
