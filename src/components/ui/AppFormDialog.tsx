import { useRef, type FormEvent, type ReactNode } from 'react'
import { cn } from '../../lib/cn.js'
import { useSubmitShortcut } from '../../platform/shortcuts/react.js'
import { AppFormValidationFeedback } from './AppFormValidationFeedback.js'
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  type DialogSize,
} from './Dialog.js'

export type AppFormDialogSize = 'compact' | 'form' | 'lg' | 'xl'

const SIZE_MAP: Record<AppFormDialogSize, DialogSize> = {
  compact: 'compact',
  form: 'md',
  lg: 'lg',
  xl: 'xl',
}

export interface AppFormDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: ReactNode
  description?: ReactNode
  /** When true, prevents Escape/outside dismissal while submission is in flight. */
  busy?: boolean
  size?: AppFormDialogSize
  /** Optional inline form-level validation error rendered via `AppFormValidationFeedback`. */
  validationError?: string | null
  /** Optional target element ID focused when clicking `validationError`. */
  validationFieldId?: string
  /** Optional submit callback; wired to `<form onSubmit>` and `Mod+Enter` shortcut when enabled. */
  onSubmit?: () => void | Promise<unknown>
  /** Enable `Mod+Enter` keyboard submission inside the dialog. Defaults to `true` when `onSubmit` is provided. */
  submitShortcut?: boolean
  /** Disable keyboard submission shortcut (e.g. while form is invalid or busy). */
  submitDisabled?: boolean
  children: ReactNode
  footer?: ReactNode
  className?: string
  bodyClassName?: string
  testId?: string
}

/**
 * Standardized workbench form dialog combining sticky header/footer layout,
 * container-query body grid, busy dismissal protection, validation feedback slot,
 * and scoped `Mod+Enter` keyboard submission.
 */
export function AppFormDialog({
  open,
  onOpenChange,
  title,
  description,
  busy = false,
  size = 'form',
  validationError,
  validationFieldId,
  onSubmit,
  submitShortcut = true,
  submitDisabled = false,
  children,
  footer,
  className,
  bodyClassName,
  testId,
}: AppFormDialogProps) {
  const formRef = useRef<HTMLFormElement | null>(null)
  const canSubmit = Boolean(onSubmit) && !busy && !submitDisabled

  useSubmitShortcut({
    enabled: open && submitShortcut && canSubmit,
    ref: formRef,
    onSubmit: () => {
      if (canSubmit && onSubmit) {
        void onSubmit()
      }
    },
  })

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (canSubmit && onSubmit) {
      void onSubmit()
    }
  }

  return (
    <Dialog open={open} onOpenChange={(next) => !busy && onOpenChange(next)}>
      <DialogContent
        size={SIZE_MAP[size]}
        stickyLayout
        dismissible={!busy}
        data-testid={testId}
        className={cn(className)}
      >
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          {description ? <DialogDescription>{description}</DialogDescription> : null}
        </DialogHeader>
        <form ref={formRef} onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col">
          <DialogBody className={cn('@container grid gap-4 sm:gap-5 min-w-0', bodyClassName)}>
            {validationError ? <AppFormValidationFeedback error={validationError} fieldId={validationFieldId} /> : null}
            {children}
          </DialogBody>
          {footer ? <DialogFooter>{footer}</DialogFooter> : null}
        </form>
      </DialogContent>
    </Dialog>
  )
}
