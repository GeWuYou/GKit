export { installPressFeedback, type PressFeedbackOptions } from './pressFeedback.js'
export {
  createRouteScrollStore,
  useRouteScrollCoordinator,
  type RouteScrollCoordinatorHandle,
  type RouteScrollCoordinatorOptions,
  type RouteScrollStorage,
  type ScrollPosition,
} from './routeScroll.js'
export {
  UnsavedChangesProvider,
  useRegisterUnsavedChanges,
  useUnsavedChanges,
  type UnsavedChangesContextValue,
  type UnsavedChangesEntry,
  type UnsavedChangesGuard,
  type UnsavedChangesProviderProps,
} from './unsavedChanges.js'
export * from './shortcuts/index.js'
export {
  copyText,
  downloadBlob,
  downloadObjectUrl,
  downloadText,
  withBrowserSessionLock,
  type BrowserLockTarget,
  type ExclusiveLockDriver,
} from './browser.js'
export {
  diagnosticId,
  diagnosticOrigin,
  isDiagnosticId,
  isResponseRequestId,
  newDiagnosticId,
  reportFailure,
  scrubStack,
  type DiagnosticFailurePayload,
  type DiagnosticOrigin,
  type ReportFailureOptions,
} from './diagnostics.js'
