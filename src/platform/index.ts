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
  enterFullscreen,
  exitFullscreen,
  isFullscreen,
  withBrowserSessionLock,
  type BrowserLockTarget,
  type ExclusiveLockDriver,
} from './browser.js'
export {
  diagnosticId,
  diagnosticOrigin,
  isCancellation,
  isDiagnosticId,
  isResponseRequestId,
  newDiagnosticId,
  reportFailure,
  resolvePageFailure,
  scrubStack,
  type DiagnosticFailurePayload,
  type DiagnosticOrigin,
  type PageFailure,
  type PageFailureStatus,
  type ReportFailureOptions,
} from './diagnostics.js'
export { sanitizeRichHtml, type SanitizeRichHtmlOptions } from './sanitizeHtml.js'
export {
  DEFAULT_CHUNK_RELOAD_COOLDOWN_MS,
  DEFAULT_CHUNK_RELOAD_STORAGE_KEY,
  attemptChunkReload,
  installChunkErrorRecovery,
  isChunkLoadError,
  isChunkReloadInFlight,
  lazyWithChunkRecovery,
  resetChunkRecoveryState,
  type ChunkRecoveryOptions,
  type LazyChunkComponent,
} from './chunkRecovery.js'
