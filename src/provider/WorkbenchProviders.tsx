import type { ReactNode } from 'react'
import { ConfirmDialogProvider } from '../components/ui/ConfirmDialog.js'
import { ToastProvider, type ToastProviderProps } from '../components/ui/ToastProvider.js'
import { ShortcutProvider, type ShortcutProviderProps } from '../platform/shortcuts/react.js'
import { UnsavedChangesProvider, type UnsavedChangesProviderProps } from '../platform/unsavedChanges.js'
import { WorkbenchUiProvider, type WorkbenchUiProviderProps } from './WorkbenchUiProvider.js'

export interface WorkbenchProvidersProps extends Omit<WorkbenchUiProviderProps, 'children'> {
  /** Props forwarded to `<ShortcutProvider>`. Pass `false` to disable mounting. */
  shortcuts?: Omit<ShortcutProviderProps, 'children'> | false
  /** Props forwarded to `<UnsavedChangesProvider>`. Pass `false` to disable mounting. */
  unsavedChanges?: Omit<UnsavedChangesProviderProps, 'children'> | false
  /** Props forwarded to `<ToastProvider>`. Defaults to `{ renderToaster: true }`. Pass `false` to disable mounting. */
  toast?: Omit<ToastProviderProps, 'children'> | false
  /** Whether to mount `<ConfirmDialogProvider>`. Defaults to `true`. */
  confirmDialog?: boolean
  children: ReactNode
}

/**
 * Composite root provider stack composing:
 * `WorkbenchUiProvider > ShortcutProvider > ToastProvider > ConfirmDialogProvider > UnsavedChangesProvider`.
 * Nesting `UnsavedChangesProvider` inside `ConfirmDialogProvider` enables localized Radix `<ConfirmDialog>`
 * prompts by default instead of native `window.confirm()`.
 * Inherits stabilized `messages` / `localeCatalogs` memoization from `<WorkbenchUiProvider>`.
 */
export function WorkbenchProviders({
  locale,
  messages,
  localeCatalogs,
  storagePrefix,
  enablePressFeedback,
  tooltipDelayDuration,
  disableTooltipProvider,
  shortcuts,
  unsavedChanges,
  toast,
  confirmDialog = true,
  children,
}: WorkbenchProvidersProps) {
  let content = children

  if (unsavedChanges !== false) {
    content = <UnsavedChangesProvider {...unsavedChanges}>{content}</UnsavedChangesProvider>
  }

  if (confirmDialog) {
    content = <ConfirmDialogProvider>{content}</ConfirmDialogProvider>
  }

  if (toast !== false) {
    const toastProps = { renderToaster: true, ...toast }
    content = <ToastProvider {...toastProps}>{content}</ToastProvider>
  }

  if (shortcuts !== false) {
    content = <ShortcutProvider {...shortcuts}>{content}</ShortcutProvider>
  }

  return (
    <WorkbenchUiProvider
      locale={locale}
      messages={messages}
      localeCatalogs={localeCatalogs}
      storagePrefix={storagePrefix}
      enablePressFeedback={enablePressFeedback}
      tooltipDelayDuration={tooltipDelayDuration}
      disableTooltipProvider={disableTooltipProvider}
    >
      {content}
    </WorkbenchUiProvider>
  )
}
