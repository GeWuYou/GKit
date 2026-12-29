import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import * as AlertDialogPrimitive from '@radix-ui/react-alert-dialog'
import { X } from 'lucide-react'
import { cn } from '../../lib/cn.js'
import { useShortcutBoundary } from '../../platform/shortcuts/react.js'
import { useWorkbenchUi } from '../../provider/WorkbenchUiProvider.js'
import { AppCheckbox } from './AppCheckbox.js'
import { AppScrollArea } from './AppScrollArea.js'
import { Button } from './Button.js'
import { Label, Textarea } from './Controls.js'

export interface ConfirmReasonField {
  label: string
  placeholder?: string
  required?: boolean
  minLength?: number
}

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
  /** Optional structured reason textarea rendered inside the confirmation body. */
  reasonField?: ConfirmReasonField
  /** Optional checkbox acknowledgement required before confirming. */
  acknowledgeLabel?: string
  /** Optional extra body content rendered inside the scrollable dialog region. */
  children?: ReactNode
  onConfirm: (reason?: string) => void
  onCancel?: () => void
  className?: string
}

/**
 * Accessible confirmation dialog built on `@radix-ui/react-alert-dialog`.
 * Automatically suppresses Escape dismissal and hides/disables close actions while `loading={true}`,
 * wraps long body content in `<AppScrollArea>`, renders block-safe descriptions, and optionally
 * gates confirmation on a reason field or acknowledgement checkbox.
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
  reasonField,
  acknowledgeLabel,
  children,
  onConfirm,
  onCancel,
  className,
}: ConfirmDialogProps) {
  const { messages } = useWorkbenchUi()
  const canDismiss = dismissible && !loading
  const reasonInputId = useId()
  const acknowledgeId = useId()

  const [reason, setReason] = useState('')
  const [acknowledged, setAcknowledged] = useState(false)

  useEffect(() => {
    if (!open) {
      setReason('')
      setAcknowledged(false)
    }
  }, [open])

  useShortcutBoundary({ id: 'confirm-dialog', active: open, blocking: true })

  const handleOpenChange = (next: boolean) => {
    if (!next && !canDismiss) return
    if (!next) onCancel?.()
    onOpenChange(next)
  }

  const trimmedReason = reason.trim()
  const requiredMinLength = reasonField ? Math.max(reasonField.required ? 1 : 0, reasonField.minLength ?? 0) : 0
  const reasonValid = !reasonField || requiredMinLength === 0 || trimmedReason.length >= requiredMinLength
  const ackValid = !acknowledgeLabel || acknowledged
  const confirmDisabled = loading || !reasonValid || !ackValid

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
                className="absolute right-3 top-3 z-10 inline-flex h-9 w-9 items-center justify-center rounded-lg text-[var(--app-fg-muted)] hover:bg-[var(--app-surface-muted)] hover:text-[var(--app-fg)] cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--app-ring)]"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </AlertDialogPrimitive.Cancel>
          )}
          <div className={cn('shrink-0', showClose && canDismiss && 'pr-8')}>
            <AlertDialogPrimitive.Title className="text-lg font-semibold tracking-tight text-[var(--app-fg)]">
              {title}
            </AlertDialogPrimitive.Title>
          </div>
          <AppScrollArea className="mt-2 min-h-0 flex-1" viewportClassName="pr-1">
            <div className="space-y-3">
              <AlertDialogPrimitive.Description asChild>
                <div className="text-sm text-[var(--app-fg-muted)] leading-relaxed">{description}</div>
              </AlertDialogPrimitive.Description>

              {children}

              {reasonField && (
                <div className="space-y-1.5 pt-1">
                  <Label htmlFor={reasonInputId}>{reasonField.label}</Label>
                  <Textarea
                    id={reasonInputId}
                    value={reason}
                    onChange={(event) => setReason(event.target.value)}
                    placeholder={reasonField.placeholder}
                    disabled={loading}
                    rows={3}
                  />
                </div>
              )}

              {acknowledgeLabel && (
                <label
                  htmlFor={acknowledgeId}
                  className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-[var(--app-border)] bg-[var(--app-surface-muted)]/60 px-3 py-2.5 text-xs text-[var(--app-fg)]"
                >
                  <AppCheckbox
                    id={acknowledgeId}
                    checked={acknowledged}
                    onCheckedChange={setAcknowledged}
                    disabled={loading}
                    className="mt-0.5"
                  />
                  <span className="leading-snug">{acknowledgeLabel}</span>
                </label>
              )}
            </div>
          </AppScrollArea>
          <div className="mt-5 flex shrink-0 flex-wrap items-center justify-end gap-2.5">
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
            <Button
              type="button"
              variant={danger ? 'dangerSolid' : 'default'}
              disabled={confirmDisabled}
              onClick={() => onConfirm(reasonField ? trimmedReason : undefined)}
            >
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
  showClose?: boolean
  reasonField?: ConfirmReasonField
  acknowledgeLabel?: string
  children?: ReactNode
  /** Optional callback receiving the entered reason (if `reasonField` was provided) upon confirmation. */
  onConfirm?: (reason?: string) => void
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
 * Settles promises outside React state updaters (StrictMode-safe) and resolves pending prompts as `false` on unmount.
 */
export function ConfirmDialogProvider({ children }: ConfirmDialogProviderProps) {
  const [queue, setQueue] = useState<QueuedConfirm[]>([])
  const queueRef = useRef<QueuedConfirm[]>([])
  const idCounterRef = useRef(0)

  const confirm = useCallback<ConfirmFn>((options) => {
    return new Promise<boolean>((resolve) => {
      idCounterRef.current += 1
      const entry: QueuedConfirm = { id: idCounterRef.current, options, resolve }
      queueRef.current = [...queueRef.current, entry]
      setQueue(queueRef.current)
    })
  }, [])

  const settleEntry = useCallback((id: number, accepted: boolean, reason?: string) => {
    const idx = queueRef.current.findIndex((item) => item.id === id)
    if (idx === -1) return
    const [entry] = queueRef.current.splice(idx, 1)
    queueRef.current = [...queueRef.current]
    setQueue(queueRef.current)
    if (accepted) {
      entry!.options.onConfirm?.(reason)
    }
    entry!.resolve(accepted)
  }, [])

  useEffect(() => {
    return () => {
      const pending = queueRef.current
      queueRef.current = []
      for (const item of pending) {
        item.resolve(false)
      }
    }
  }, [])

  const current = queue[0] ?? null
  const contextValue = useMemo(() => confirm, [confirm])

  return (
    <ConfirmDialogContext.Provider value={contextValue}>
      {children}
      {current && (
        <ConfirmDialog
          key={current.id}
          open
          onOpenChange={(next) => {
            if (!next) settleEntry(current.id, false)
          }}
          title={current.options.title}
          description={current.options.description}
          confirmLabel={current.options.confirmLabel}
          cancelLabel={current.options.cancelLabel}
          danger={current.options.danger}
          dismissible={current.options.dismissible}
          showClose={current.options.showClose}
          reasonField={current.options.reasonField}
          acknowledgeLabel={current.options.acknowledgeLabel}
          onConfirm={(reason) => settleEntry(current.id, true, reason)}
        >
          {current.options.children}
        </ConfirmDialog>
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
