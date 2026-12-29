import {
  useCallback,
  useId,
  useRef,
  type ComponentPropsWithoutRef,
  type FocusEvent,
  type HTMLAttributes,
  type ReactNode,
} from 'react'
import * as DialogPrimitive from '@radix-ui/react-dialog'
import { X } from 'lucide-react'
import { useResponsiveDrawerPlacement } from '../../hooks/useContainerDensity.js'
import { cn } from '../../lib/cn.js'
import { useShortcutBoundary } from '../../platform/shortcuts/react.js'
import { useWorkbenchUi } from '../../provider/WorkbenchUiProvider.js'
import { AppScrollArea, type AppScrollAreaProps } from './AppScrollArea.js'

export {
  ConfirmDialog,
  ConfirmDialogProvider,
  useConfirm,
  useConfirmWithReason,
  useOptionalConfirm,
  type ConfirmDialogProps,
  type ConfirmDialogProviderProps,
  type ConfirmFn,
  type ConfirmOptions,
  type ConfirmReasonField,
  type ConfirmResult,
  type ConfirmWithReasonFn,
} from './ConfirmDialog.js'

export const Dialog = DialogPrimitive.Root
export const DialogTrigger = DialogPrimitive.Trigger
export const DialogClose = DialogPrimitive.Close

export type DialogSize = 'compact' | 'sm' | 'md' | 'lg' | 'xl' | '2xl' | '5xl'
export type DialogMotion = 'dialog' | 'drawer-left' | 'drawer-right' | 'sheet-bottom'

const DIALOG_SIZE_CLASS: Record<DialogSize, string> = {
  compact: 'sm:max-w-md',
  sm: 'sm:max-w-lg',
  md: 'sm:max-w-[34rem]',
  lg: 'sm:max-w-xl',
  xl: 'sm:max-w-2xl',
  '2xl': 'sm:max-w-3xl',
  '5xl': 'sm:max-w-5xl',
}

const DIALOG_SIZE_CLASS_MD: Record<DialogSize, string> = {
  compact: 'md:max-w-md',
  sm: 'md:max-w-lg',
  md: 'md:max-w-[34rem]',
  lg: 'md:max-w-xl',
  xl: 'md:max-w-2xl',
  '2xl': 'md:max-w-3xl',
  '5xl': 'md:max-w-5xl',
}

const DRAWER_SIZE_CLASS: Record<'sm' | 'md' | 'lg' | 'xl', string> = {
  sm: 'w-[min(92vw,20rem)]',
  md: 'w-[min(92vw,26rem)]',
  lg: 'w-[min(92vw,34rem)]',
  xl: 'w-[min(94vw,44rem)]',
}

export interface DialogContentProps extends ComponentPropsWithoutRef<typeof DialogPrimitive.Content> {
  showClose?: boolean
  closeLabel?: string
  motion?: DialogMotion
  mobileSheet?: boolean
  sheetBreakpoint?: 'sm' | 'md'
  scrollable?: boolean
  stickyLayout?: boolean
  showSheetHandle?: boolean
  size?: DialogSize
  /** When `false`, blocks Escape key and outside pointer dismissal and hides the close button unless explicitly shown. Defaults to `true`. */
  dismissible?: boolean
}

function DialogShortcutBoundary({ id }: { id: string }) {
  useShortcutBoundary({ id, active: true, blocking: true })
  return null
}

export function DialogContent({
  className,
  children,
  showClose,
  closeLabel,
  motion = 'dialog',
  mobileSheet = true,
  sheetBreakpoint = 'sm',
  scrollable = true,
  stickyLayout = false,
  showSheetHandle = false,
  size = 'md',
  dismissible = true,
  onEscapeKeyDown,
  onPointerDownOutside,
  onInteractOutside,
  onOpenAutoFocus,
  onCloseAutoFocus,
  ...props
}: DialogContentProps) {
  const { messages } = useWorkbenchUi()
  const boundaryId = useId()
  const resolvedCloseLabel = closeLabel ?? messages.common.close
  const resolvedShowClose = showClose ?? dismissible
  const previousFocusRef = useRef<HTMLElement | null>(null)

  const isSideDrawer = motion === 'drawer-left' || motion === 'drawer-right'
  const isBottomSheet = motion === 'sheet-bottom'
  const wrapScroll = scrollable && !stickyLayout && !isSideDrawer

  const positioningClass =
    motion === 'drawer-left'
      ? 'left-0 top-0 bottom-0 max-h-none rounded-none rounded-r-2xl border-l-0 border-y-0 app-drawer-motion-left'
      : motion === 'drawer-right'
        ? 'right-0 top-0 bottom-0 max-h-none rounded-none rounded-l-2xl border-r-0 border-y-0 app-drawer-motion-right'
        : isBottomSheet
          ? 'inset-x-0 bottom-0 top-auto translate-x-0 translate-y-0 w-full max-w-none rounded-t-2xl rounded-b-none border-x-0 border-b-0 max-h-[90dvh] pb-[env(safe-area-inset-bottom)] app-sheet-motion-bottom'
          : mobileSheet
            ? sheetBreakpoint === 'md'
              ? cn(
                  'inset-x-0 bottom-0 top-auto translate-x-0 translate-y-0 w-full max-w-none rounded-t-2xl rounded-b-none border-x-0 border-b-0 max-h-[90dvh] pb-[env(safe-area-inset-bottom)] md:inset-x-auto md:bottom-auto md:left-1/2 md:top-1/2 md:-translate-x-1/2 md:-translate-y-1/2 md:w-[92vw] md:max-h-[88dvh] md:rounded-2xl md:border md:pb-0 app-sheet-motion-md',
                  DIALOG_SIZE_CLASS_MD[size],
                )
              : cn(
                  'inset-x-0 bottom-0 top-auto translate-x-0 translate-y-0 w-full max-w-none rounded-t-2xl rounded-b-none border-x-0 border-b-0 max-h-[90dvh] pb-[env(safe-area-inset-bottom)] sm:inset-x-auto sm:bottom-auto sm:left-1/2 sm:top-1/2 sm:-translate-x-1/2 sm:-translate-y-1/2 sm:w-[92vw] sm:max-h-[88dvh] sm:rounded-2xl sm:border sm:pb-0 app-sheet-motion',
                  DIALOG_SIZE_CLASS[size],
                )
            : cn(
                'left-1/2 top-1/2 w-[92vw] max-h-[88dvh] -translate-x-1/2 -translate-y-1/2 rounded-2xl app-dialog-motion',
                DIALOG_SIZE_CLASS[size],
              )

  return (
    <DialogPrimitive.Portal>
      <DialogPrimitive.Overlay className="fixed inset-0 z-[var(--app-z-modal)] bg-[var(--app-scrim)] backdrop-blur-xs app-overlay-backdrop" />
      <DialogPrimitive.Content
        onOpenAutoFocus={(event) => {
          const active = typeof document !== 'undefined' ? document.activeElement : null
          previousFocusRef.current = active instanceof HTMLElement && active !== document.body ? active : null
          onOpenAutoFocus?.(event)
        }}
        onCloseAutoFocus={(event) => {
          onCloseAutoFocus?.(event)
          const target = previousFocusRef.current
          previousFocusRef.current = null
          if (!event.defaultPrevented && target && target.isConnected) {
            event.preventDefault()
            target.focus()
          }
        }}
        onEscapeKeyDown={(event) => {
          if (!dismissible) event.preventDefault()
          onEscapeKeyDown?.(event)
        }}
        onPointerDownOutside={(event) => {
          if (!dismissible) event.preventDefault()
          onPointerDownOutside?.(event)
        }}
        onInteractOutside={(event) => {
          if (!dismissible) event.preventDefault()
          onInteractOutside?.(event)
        }}
        className={cn(
          'fixed z-[var(--app-z-modal)] flex flex-col overflow-hidden border border-[var(--app-border)] bg-[var(--app-surface-raised)] text-[var(--app-fg)] shadow-[var(--app-shadow-floating)] focus:outline-none',
          positioningClass,
          className,
        )}
        {...props}
      >
        <DialogShortcutBoundary id={`dialog-${motion}-${boundaryId}`} />
        {showSheetHandle && (isBottomSheet || (mobileSheet && !isSideDrawer)) && (
          <div
            aria-hidden="true"
            className={cn(
              'mx-auto mt-2.5 mb-1 h-1 w-9 rounded-full bg-[var(--app-border-strong)] shrink-0',
              !isBottomSheet && (sheetBreakpoint === 'md' ? 'md:hidden' : 'sm:hidden'),
            )}
          />
        )}
        {wrapScroll ? (
          <AppScrollArea className="flex-1 min-h-0" viewportClassName="p-4 sm:p-6">
            {children}
          </AppScrollArea>
        ) : (
          children
        )}
        {resolvedShowClose && (
          <DialogPrimitive.Close
            aria-label={resolvedCloseLabel}
            className="absolute right-3 top-3 z-10 inline-flex h-10 w-10 items-center justify-center rounded-lg text-[var(--app-fg-muted)] hover:bg-[var(--app-surface-muted)] hover:text-[var(--app-fg)] cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--app-ring)]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </DialogPrimitive.Close>
        )}
      </DialogPrimitive.Content>
    </DialogPrimitive.Portal>
  )
}

export interface DialogHeaderProps extends HTMLAttributes<HTMLDivElement> {
  sticky?: boolean
}

export function DialogHeader({ className, sticky = false, ...props }: DialogHeaderProps) {
  return (
    <div
      data-sticky={sticky ? 'true' : undefined}
      className={cn(
        'space-y-1.5',
        sticky
          ? 'shrink-0 border-b border-[var(--app-border)] bg-[var(--app-surface-raised)] px-4 pt-4 pb-3.5 pr-14 sm:px-6 sm:pt-5'
          : 'pr-10',
        className,
      )}
      {...props}
    />
  )
}

export type DialogBodyProps = AppScrollAreaProps

const FOCUS_REVEAL_MARGIN_PX = 12

export function DialogBody({ className, viewportClassName, children, onFocusCapture, ...props }: DialogBodyProps) {
  const handleFocusCapture = useCallback(
    (event: FocusEvent<HTMLDivElement>) => {
      onFocusCapture?.(event)
      if (!(event.target instanceof HTMLElement)) return
      const bodyRoot = event.currentTarget
      const viewport = bodyRoot.querySelector<HTMLElement>('[data-radix-scroll-area-viewport]') ?? bodyRoot
      const fieldRect = event.target.getBoundingClientRect()
      const viewportRect = viewport.getBoundingClientRect()
      if (viewportRect.height <= 0 || fieldRect.height <= 0) return

      const topEdge = viewportRect.top + FOCUS_REVEAL_MARGIN_PX
      const bottomEdge = viewportRect.bottom - FOCUS_REVEAL_MARGIN_PX
      let delta = 0
      if (fieldRect.top < topEdge) {
        delta = fieldRect.top - topEdge
      } else if (fieldRect.bottom > bottomEdge) {
        delta = fieldRect.bottom - bottomEdge
      }
      if (delta !== 0) {
        if (typeof viewport.scrollBy === 'function') {
          viewport.scrollBy({ top: delta, behavior: 'auto' })
        } else {
          viewport.scrollTop += delta
        }
      }
    },
    [onFocusCapture],
  )

  return (
    <AppScrollArea
      data-slot="dialog-body"
      onFocusCapture={handleFocusCapture}
      className={cn('@container/dialog-body flex-1 min-h-0', className)}
      viewportClassName={cn('px-4 py-4 sm:px-6 scroll-py-10', viewportClassName)}
      {...props}
    >
      {children}
    </AppScrollArea>
  )
}

export function DialogTitle({ className, ...props }: ComponentPropsWithoutRef<typeof DialogPrimitive.Title>) {
  return (
    <DialogPrimitive.Title
      className={cn('text-lg font-semibold tracking-tight text-[var(--app-fg)]', className)}
      {...props}
    />
  )
}

export function DialogDescription({
  className,
  ...props
}: ComponentPropsWithoutRef<typeof DialogPrimitive.Description>) {
  return (
    <DialogPrimitive.Description
      className={cn('text-sm text-[var(--app-fg-muted)] leading-relaxed', className)}
      {...props}
    />
  )
}

export interface DialogFooterProps extends HTMLAttributes<HTMLDivElement> {
  sticky?: boolean
}

export function DialogFooter({ className, sticky = false, ...props }: DialogFooterProps) {
  return (
    <div
      data-sticky={sticky ? 'true' : undefined}
      className={cn(
        'flex flex-wrap items-center justify-end gap-2.5',
        sticky
          ? 'shrink-0 mt-0 border-t border-[var(--app-border)] bg-[var(--app-surface-raised)] px-4 py-3.5 sm:px-6'
          : 'mt-5',
        className,
      )}
      {...props}
    />
  )
}

export interface AppDrawerProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Drawer placement. `'auto'` resolves to `'bottom'` on narrow viewports and `desktopSide` on wide viewports. */
  side?: 'left' | 'right' | 'bottom' | 'auto'
  /** Desktop placement when `side="auto"`. Defaults to `'right'`. */
  desktopSide?: 'left' | 'right'
  size?: 'sm' | 'md' | 'lg' | 'xl'
  title: ReactNode
  description?: ReactNode
  footer?: ReactNode
  dismissible?: boolean
  showClose?: boolean
  closeLabel?: string
  scrollable?: boolean
  className?: string
  bodyClassName?: string
  children: ReactNode
}

/**
 * Side or bottom workbench drawer built on Radix Dialog + shortcut boundary + `<AppScrollArea>`.
 */
export function AppDrawer({
  open,
  onOpenChange,
  side = 'right',
  desktopSide = 'right',
  size = 'md',
  title,
  description,
  footer,
  dismissible = true,
  showClose,
  closeLabel,
  scrollable = true,
  className,
  bodyClassName,
  children,
}: AppDrawerProps) {
  const responsiveSide = useResponsiveDrawerPlacement({ desktopSide })
  const resolvedSide = side === 'auto' ? responsiveSide : side
  const motion: DialogMotion =
    resolvedSide === 'left' ? 'drawer-left' : resolvedSide === 'bottom' ? 'sheet-bottom' : 'drawer-right'

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        motion={motion}
        mobileSheet={false}
        scrollable={false}
        stickyLayout
        showSheetHandle={resolvedSide === 'bottom'}
        dismissible={dismissible}
        showClose={showClose}
        closeLabel={closeLabel}
        className={cn(resolvedSide !== 'bottom' && DRAWER_SIZE_CLASS[size], className)}
      >
        <DialogHeader sticky>
          <DialogTitle>{title}</DialogTitle>
          {description && <DialogDescription>{description}</DialogDescription>}
        </DialogHeader>
        {scrollable ? (
          <DialogBody viewportClassName={bodyClassName}>{children}</DialogBody>
        ) : (
          <div
            data-slot="dialog-body"
            className={cn('@container/dialog-body flex-1 min-h-0 px-4 py-4 sm:px-6', bodyClassName)}
          >
            {children}
          </div>
        )}
        {footer && <DialogFooter sticky>{footer}</DialogFooter>}
      </DialogContent>
    </Dialog>
  )
}
