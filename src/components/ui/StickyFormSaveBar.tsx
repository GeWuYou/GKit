import type { ReactElement, ReactNode } from 'react'
import { cn } from '../../lib/cn.js'
import { Badge } from './Badge.js'
import { Button } from './Button.js'

export interface StickyFormSaveBarProps {
  visible: boolean
  ariaLabel?: string
  versionLabel?: string
  statusLabel?: string
  statusTone?: 'warning' | 'info' | 'danger'
  saveLabel: string
  resetLabel?: string
  saving?: boolean
  saveDisabled?: boolean
  resetDisabled?: boolean
  /** Optional HTML form ID linked to the save button (pairs with `submitType="submit"`). */
  form?: string
  /** Button type for the save action (`'button'` by default; use `'submit'` for native `<form onSubmit>`). */
  submitType?: 'button' | 'submit'
  onSave?: () => void
  onReset?: () => void
  extra?: ReactNode
  className?: string
}

export function StickyFormSaveBar({
  visible,
  ariaLabel,
  versionLabel,
  statusLabel,
  statusTone = 'warning',
  saveLabel,
  resetLabel,
  saving = false,
  saveDisabled = false,
  resetDisabled = false,
  form,
  submitType = 'button',
  onSave,
  onReset,
  extra,
  className,
}: StickyFormSaveBarProps): ReactElement | null {
  if (!visible) return null

  return (
    <div
      role="region"
      aria-label={ariaLabel ?? statusLabel ?? saveLabel}
      aria-live="polite"
      className={cn(
        'sticky bottom-0 z-[var(--app-z-sticky)] -mx-3 sm:-mx-6 lg:-mx-8 mt-4 border-t border-[var(--app-border)] bg-[var(--app-header-bg)] backdrop-blur-md px-3 sm:px-6 lg:px-8 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] shadow-[var(--app-shadow-header)]',
        className,
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-2.5 sm:gap-3">
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          {versionLabel && (
            <Badge variant="neutral" className="font-mono">
              {versionLabel}
            </Badge>
          )}
          {statusLabel && (
            <Badge variant={statusTone} dot>
              {statusLabel}
            </Badge>
          )}
          {extra}
        </div>
        <div className="flex items-center gap-2 ml-auto shrink-0">
          {onReset && resetLabel && (
            <Button type="button" variant="outline" size="sm" disabled={saving || resetDisabled} onClick={onReset}>
              {resetLabel}
            </Button>
          )}
          <Button
            type={submitType}
            form={form}
            size="sm"
            loading={saving}
            disabled={saving || saveDisabled}
            onClick={submitType === 'submit' ? undefined : onSave}
          >
            {saveLabel}
          </Button>
        </div>
      </div>
    </div>
  )
}
