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
  type RegisterUnsavedChangesOptions,
  type UnsavedChangesContextValue,
  type UnsavedChangesEntry,
  type UnsavedChangesGuard,
  type UnsavedChangesProviderProps,
} from './unsavedChanges.js'
export * from './shortcuts/index.js'
export { BUSINESS_ID_SOURCE, extractRequestId, isBusinessId, newIdempotencyKey } from './identifiers.js'
export {
  ApiError,
  NetworkError,
  TimeoutError,
  buildQuery,
  createApiError,
  parseResponseContext,
  requestJson,
  resolveApiErrorMessage,
  type ApiErrorDetail,
  type ApiErrorMessageCatalog,
  type ApiErrorOptions,
  type ApiFailureKind,
  type ApiLocalizedMessage,
  type ApiQueryParams,
  type ApiQueryPrimitive,
  type ApiRequestContext,
  type ApiValidationIssue,
  type RequestJsonOptions,
  type ResolveApiErrorMessageOptions,
} from './apiClient.js'
export {
  createLocaleRegistry,
  useLocaleRegistry,
  type LocaleRegistry,
  type LocaleRegistryOptions,
  type LocaleRegistrySnapshot,
  type LocaleStorage,
} from './localeRegistry.js'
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
export {
  authorizeSessionForOwner,
  createAuthorizedAssetCache,
  useAuthorizedAssetUrl,
  type AcquiredAssetHandle,
  type AuthorizedAssetCache,
  type AuthorizedAssetCacheOptions,
  type AuthorizedBlobRequestOptions,
  type AuthorizedSession,
  type SessionOwnerSource,
  type UseAuthorizedAssetUrlResult,
} from './authorizedAssets.js'
export { responseValues, type ResponseValueReaders } from './responseValues.js'
