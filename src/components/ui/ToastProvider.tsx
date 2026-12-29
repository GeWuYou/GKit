import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { X } from 'lucide-react'
import { cn } from '../../lib/cn.js'
import { useWorkbenchUi } from '../../provider/WorkbenchUiProvider.js'
import { Button } from './Button.js'

export type ToastKind = 'success' | 'error' | 'warning' | 'info'

export interface ToastAction {
  label: string
  onClick: () => void
}

export interface ToastEntry {
  id: number
  kind: ToastKind
  title?: string
  text: string
  durationMs?: number
  action?: ToastAction
}

export interface EnqueueToastOptions {
  kind?: ToastKind
  title?: string
  text: string
  /** Auto-dismiss duration in ms. Set `0` to keep until manually dismissed. Defaults to `4000` (or `6000` for errors). */
  durationMs?: number
  action?: ToastAction
}

export interface ToastQueueContextValue {
  toasts: readonly ToastEntry[]
  push: (options: EnqueueToastOptions) => number
  toast: (kind: ToastKind, text: string, extra?: Omit<EnqueueToastOptions, 'kind' | 'text'>) => number
  success: (text: string, extra?: Omit<EnqueueToastOptions, 'kind' | 'text'>) => number
  error: (text: string, extra?: Omit<EnqueueToastOptions, 'kind' | 'text'>) => number
  warning: (text: string, extra?: Omit<EnqueueToastOptions, 'kind' | 'text'>) => number
  info: (text: string, extra?: Omit<EnqueueToastOptions, 'kind' | 'text'>) => number
  dismiss: (id: number) => void
  dismissAll: () => void
}

const DEFAULT_DURATION_MS = 4000
const DEFAULT_ERROR_DURATION_MS = 6000

const ToastQueueContext = createContext<ToastQueueContextValue | null>(null)

export interface ToastProviderProps {
  /** Maximum toasts kept in queue. Defaults to `5`. */
  maxQueue?: number
  /** Automatically render `<AppToaster />` inside the provider. Defaults to `false`. */
  renderToaster?: boolean
  children: ReactNode
}

export function ToastProvider({ maxQueue = 5, renderToaster = false, children }: ToastProviderProps) {
  const [toasts, setToasts] = useState<ToastEntry[]>([])
  const idRef = useRef(0)

  const dismiss = useCallback((id: number) => {
    setToasts((prev) => prev.filter((item) => item.id !== id))
  }, [])

  const dismissAll = useCallback(() => {
    setToasts([])
  }, [])

  const push = useCallback(
    (options: EnqueueToastOptions): number => {
      idRef.current += 1
      const id = idRef.current
      const kind: ToastKind = options.kind ?? 'info'
      const defaultDuration = kind === 'error' ? DEFAULT_ERROR_DURATION_MS : DEFAULT_DURATION_MS
      const entry: ToastEntry = {
        id,
        kind,
        title: options.title,
        text: options.text,
        durationMs: options.durationMs ?? defaultDuration,
        action: options.action,
      }
      setToasts((prev) => [...prev, entry].slice(-Math.max(1, maxQueue)))
      return id
    },
    [maxQueue],
  )

  const toast = useCallback(
    (kind: ToastKind, text: string, extra?: Omit<EnqueueToastOptions, 'kind' | 'text'>) =>
      push({ ...extra, kind, text }),
    [push],
  )

  const value = useMemo<ToastQueueContextValue>(
    () => ({
      toasts,
      push,
      toast,
      success: (text, extra) => toast('success', text, extra),
      error: (text, extra) => toast('error', text, extra),
      warning: (text, extra) => toast('warning', text, extra),
      info: (text, extra) => toast('info', text, extra),
      dismiss,
      dismissAll,
    }),
    [toasts, push, toast, dismiss, dismissAll],
  )

  return (
    <ToastQueueContext.Provider value={value}>
      {children}
      {renderToaster && <AppToaster />}
    </ToastQueueContext.Provider>
  )
}

export function useToastQueue(): ToastQueueContextValue {
  const ctx = useContext(ToastQueueContext)
  if (!ctx) {
    throw new Error('useToastQueue must be used within a <ToastProvider>')
  }
  return ctx
}

interface ToastItemProps {
  entry: ToastEntry
  onDismiss: (id: number) => void
  dismissLabel: string
}

function ToastItem({ entry, onDismiss, dismissLabel }: ToastItemProps) {
  const duration = entry.durationMs ?? DEFAULT_DURATION_MS
  const remainingRef = useRef<number>(duration)
  const startedAtRef = useRef<number | null>(null)
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const [paused, setPaused] = useState(false)

  useEffect(() => {
    if (duration <= 0) return
    if (paused) {
      if (timerRef.current !== null) {
        clearTimeout(timerRef.current)
        timerRef.current = null
      }
      if (startedAtRef.current !== null) {
        remainingRef.current = Math.max(0, remainingRef.current - (Date.now() - startedAtRef.current))
        startedAtRef.current = null
      }
      return
    }

    if (remainingRef.current <= 0) {
      onDismiss(entry.id)
      return
    }

    startedAtRef.current = Date.now()
    timerRef.current = setTimeout(() => {
      timerRef.current = null
      onDismiss(entry.id)
    }, remainingRef.current)

    return () => {
      if (timerRef.current !== null) {
        clearTimeout(timerRef.current)
        timerRef.current = null
      }
    }
  }, [duration, paused, entry.id, onDismiss])

  const isError = entry.kind === 'error'

  return (
    <div
      role={isError ? 'alert' : 'status'}
      aria-live={isError ? 'assertive' : 'polite'}
      aria-atomic="true"
      data-toast-kind={entry.kind}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.preventDefault()
          onDismiss(entry.id)
        }
      }}
      className={cn(
        'pointer-events-auto flex items-start gap-2.5 rounded-xl border bg-[var(--app-surface-raised)] px-3.5 py-3 text-sm shadow-[var(--app-shadow-floating)] app-toast-enter',
        entry.kind === 'success' && 'border-[var(--app-success-border)] text-[var(--app-success)]',
        entry.kind === 'error' && 'border-[var(--app-danger-border)] text-[var(--app-danger)]',
        entry.kind === 'warning' && 'border-[var(--app-warning-border)] text-[var(--app-warning)]',
        entry.kind === 'info' && 'border-[var(--app-primary-border)] text-[var(--app-primary-text)]',
      )}
    >
      <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-current" aria-hidden="true" />
      <div className="min-w-0 flex-1 space-y-0.5">
        {entry.title && <div className="font-semibold leading-snug text-[var(--app-fg)]">{entry.title}</div>}
        <div className="font-medium leading-snug break-words">{entry.text}</div>
        {entry.action && (
          <div className="pt-1.5">
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => {
                entry.action?.onClick()
                onDismiss(entry.id)
              }}
            >
              {entry.action.label}
            </Button>
          </div>
        )}
      </div>
      <button
        type="button"
        aria-label={dismissLabel}
        onClick={() => onDismiss(entry.id)}
        className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-[var(--app-fg-muted)] hover:bg-[var(--app-surface-muted)] hover:text-[var(--app-fg)] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--app-ring)]"
      >
        <X className="h-3.5 w-3.5" aria-hidden="true" />
      </button>
    </div>
  )
}

export interface AppToasterProps {
  /** Maximum visible stacked toasts. Defaults to `4`. */
  maxVisible?: number
  className?: string
  'data-testid'?: string
}

/**
 * Stacked multi-toast host with persistent `aria-live` container, `role="alert"` for errors,
 * pause-on-hover/focus auto-dismiss, action buttons, and mobile safe-area clearance.
 */
export function AppToaster({ maxVisible = 4, className, 'data-testid': testId }: AppToasterProps) {
  const { messages } = useWorkbenchUi()
  const ctx = useContext(ToastQueueContext)
  const visible = ctx ? ctx.toasts.slice(-Math.max(1, maxVisible)) : []

  return (
    <div
      role="region"
      aria-label={messages.toast.regionLabel}
      aria-live="polite"
      aria-relevant="additions text"
      data-testid={testId ?? 'app-toaster'}
      className={cn(
        'pointer-events-none fixed bottom-[calc(var(--app-mobile-nav-h)+env(safe-area-inset-bottom)+0.75rem)] md:bottom-5 left-3 right-3 sm:left-auto sm:right-5 sm:w-[22rem] z-[var(--app-z-toast)] flex flex-col gap-2',
        className,
      )}
    >
      {visible.map((entry) => (
        <ToastItem key={entry.id} entry={entry} onDismiss={ctx!.dismiss} dismissLabel={messages.toast.dismiss} />
      ))}
    </div>
  )
}
