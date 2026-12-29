import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from 'react'
import * as AlertDialogPrimitive from '@radix-ui/react-alert-dialog'
import { X } from 'lucide-react'
import { cn } from '../../lib/cn.js'
import { useShortcutBoundary } from '../../platform/shortcuts/react.js'
import { useWorkbenchUi } from '../../provider/WorkbenchUiProvider.js'
import { Button } from './Button.js'

export interface ConfirmDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: string
  description: ReactNode
  confirmLabel?: string
  cancelLabel?: string
  danger?: boolean
  loading?: boolean
  /** Allow closing via Escape key or close button when not loading. Defaults to `true`. */
  dismissible?: boolean
  /** Show top-right close button when not loading. Defaults to `false`. */
  showClose?: boolean
  onConfirm: () => void
  onCancel?: () => void
  className?: string
}

/**
 * Accessible confirmation dialog built on `@radix-ui/react-alert-dialog`.
 * Automatically suppresses Escape dismissal and hides/disables close actions while `loading={true}`.
 */
export function ConfirmDialog({
  open,
  onOpenChange,
  title,
  description,
  confirmLabel,
  cancelLabel,
  danger = false,
  loading = false,
  dismissible = true,
  showClose = false,
  onConfirm,
  onCancel,
  className,
}: ConfirmDialogProps) {
  const { messages } = useWorkbenchUi()
  const canDismiss = dismissible && !loading

  useShortcutBoundary({ id: 'confirm-dialog', active: open, blocking: true })

  const handleOpenChange = (next: boolean) => {
    if (!next && !canDismiss) return
    if (!next) onCancel?.()
    onOpenChange(next)
  }

  return (
    <AlertDialogPrimitive.Root open={open} onOpenChange={handleOpenChange}>
      <AlertDialogPrimitive.Portal>
        <AlertDialogPrimitive.Overlay className="fixed inset-0 z-[var(--app-z-modal)] bg-[var(--app-scrim)] backdrop-blur-xs app-overlay-backdrop" />
        <AlertDialogPrimitive.Content
          onEscapeKeyDown={(event) => {
            if (!canDismiss) event.preventDefault()
          }}
          className={cn(
            'fixed left-1/2 top-1/2 z-[var(--app-z-modal)] flex w-[min(92vw,28rem)] max-h-[88dvh] -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-2xl border border-[var(--app-border)] bg-[var(--app-surface-raised)] p-5 sm:p-6 text-[var(--app-fg)] shadow-[var(--app-shadow-floating)] focus:outline-none app-dialog-motion',
            className,
          )}
        >
          {showClose && canDismiss && (
            <AlertDialogPrimitive.Cancel asChild>
              <button
                type="button"
                aria-label={messages.common.close}
                onClick={() => onCancel?.()}
                className="absolute right-3 top-3 z-10 inline-flex h-9 w-9 items-center justify-center rounded-lg text-[var(--app-fg-muted)] hover:bg-[var(--app-surface-muted)] hover:text-[var(--app-fg)] cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--app-ring)]"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </AlertDialogPrimitive.Cancel>
          )}
          <div className={cn('space-y-1.5', showClose && canDismiss && 'pr-8')}>
            <AlertDialogPrimitive.Title className="text-lg font-semibold tracking-tight text-[var(--app-fg)]">
              {title}
            </AlertDialogPrimitive.Title>
            <AlertDialogPrimitive.Description className="text-sm text-[var(--app-fg-muted)] leading-relaxed">
              {description}
            </AlertDialogPrimitive.Description>
          </div>
          <div className="mt-5 flex flex-wrap items-center justify-end gap-2.5">
            <Button
              type="button"
              variant="outline"
              disabled={loading}
              onClick={() => {
                if (loading) return
                onCancel?.()
                onOpenChange(false)
              }}
            >
              {cancelLabel ?? messages.common.cancel}
            </Button>
            <Button type="button" variant={danger ? 'dangerSolid' : 'default'} disabled={loading} onClick={onConfirm}>
              {confirmLabel ?? messages.common.confirm}
            </Button>
          </div>
        </AlertDialogPrimitive.Content>
      </AlertDialogPrimitive.Portal>
    </AlertDialogPrimitive.Root>
  )
}

export interface ConfirmOptions {
  title: string
  description: ReactNode
  confirmLabel?: string
  cancelLabel?: string
  danger?: boolean
  dismissible?: boolean
}

interface QueuedConfirm {
  id: number
  options: ConfirmOptions
  resolve: (confirmed: boolean) => void
}

export type ConfirmFn = (options: ConfirmOptions) => Promise<boolean>

const ConfirmDialogContext = createContext<ConfirmFn | null>(null)

export interface ConfirmDialogProviderProps {
  children: ReactNode
}

/**
 * FIFO imperative confirmation host. Mount once near the app root and invoke `useConfirm()`.
 */
export function ConfirmDialogProvider({ children }: ConfirmDialogProviderProps) {
  const [queue, setQueue] = useState<QueuedConfirm[]>([])
  const idCounterRef = useRef(0)

  const confirm = useCallback<ConfirmFn>((options) => {
    return new Promise<boolean>((resolve) => {
      idCounterRef.current += 1
      const entry: QueuedConfirm = { id: idCounterRef.current, options, resolve }
      setQueue((prev) => [...prev, entry])
    })
  }, [])

  const current = queue[0] ?? null

  const settleCurrent = useCallback((accepted: boolean) => {
    setQueue((prev) => {
      const [head, ...rest] = prev
      if (head) head.resolve(accepted)
      return rest
    })
  }, [])

  const contextValue = useMemo(() => confirm, [confirm])

  return (
    <ConfirmDialogContext.Provider value={contextValue}>
      {children}
      {current && (
        <ConfirmDialog
          open
          onOpenChange={(next) => {
            if (!next) settleCurrent(false)
          }}
          title={current.options.title}
          description={current.options.description}
          confirmLabel={current.options.confirmLabel}
          cancelLabel={current.options.cancelLabel}
          danger={current.options.danger}
          dismissible={current.options.dismissible}
          onConfirm={() => settleCurrent(true)}
        />
      )}
    </ConfirmDialogContext.Provider>
  )
}

export function useConfirm(): ConfirmFn {
  const fn = useContext(ConfirmDialogContext)
  if (!fn) {
    throw new Error('useConfirm must be used within a <ConfirmDialogProvider>')
  }
  return fn
}
