import { useEffect, useState } from 'react'
import { cn } from '../../lib/cn.js'

export interface ToastMessage {
  id: number
  kind: 'success' | 'error' | 'info'
  text: string
}

export interface AppToastBannerProps {
  toast: ToastMessage | null
  onDismiss: () => void
  className?: string
}

const EXIT_FALLBACK_MS = 220

/**
 * @deprecated Prefer `<ToastProvider>` + `useToastQueue()` + `<AppToaster />` for stacked multi-toast
 * notifications with persistent `aria-live` regions, `role="alert"` errors, pause-on-hover, and action buttons.
 *
 * Thin compatibility shim kept for single-toast callers.
 */
export function AppToastBanner({ toast, onDismiss, className }: AppToastBannerProps) {
  const [displayed, setDisplayed] = useState<ToastMessage | null>(toast)
  const [exiting, setExiting] = useState(false)

  useEffect(() => {
    if (toast) {
      setDisplayed(toast)
      setExiting(false)
      return
    }
    if (!displayed) return
    setExiting(true)
    const timer = window.setTimeout(() => {
      setDisplayed(null)
      setExiting(false)
    }, EXIT_FALLBACK_MS)
    return () => window.clearTimeout(timer)
  }, [toast, displayed])

  if (!displayed) return null

  const isError = displayed.kind === 'error'

  return (
    <div
      key={displayed.id}
      role={isError ? 'alert' : 'status'}
      aria-live={isError ? 'assertive' : 'polite'}
      tabIndex={0}
      onClick={onDismiss}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ' || e.key === 'Escape') {
          e.preventDefault()
          onDismiss()
        }
      }}
      onAnimationEnd={() => {
        if (exiting) {
          setDisplayed(null)
          setExiting(false)
        }
      }}
      className={cn(
        'fixed bottom-[calc(var(--app-mobile-nav-h)+env(safe-area-inset-bottom)+0.75rem)] md:bottom-5 left-3 right-3 sm:left-auto sm:right-5 z-[var(--app-z-toast)] flex cursor-pointer items-center gap-2.5 rounded-xl border bg-[var(--app-surface-raised)] px-4 py-3 text-sm font-medium shadow-[var(--app-shadow-floating)]',
        exiting ? 'app-toast-exit pointer-events-none' : 'app-toast-enter',
        displayed.kind === 'success' && 'border-[var(--app-success-border)] text-[var(--app-success)]',
        displayed.kind === 'error' && 'border-[var(--app-danger-border)] text-[var(--app-danger)]',
        displayed.kind === 'info' && 'border-[var(--app-primary-border)] text-[var(--app-primary-text)]',
        className,
      )}
    >
      <span className="h-2 w-2 shrink-0 rounded-full bg-current" aria-hidden="true" />
      <span>{displayed.text}</span>
    </div>
  )
}
