export { expectNoSeriousAxeViolations, type AxeImpactLevel, type ExpectNoSeriousAxeViolationsOptions } from './axe.js'
export {
  DEFAULT_GEOMETRY_TOLERANCE_PX,
  emptyStateGeometryFindings,
  overlayInsetAudit,
  skeletonGeometryAudit,
  type GeometryRect,
  type OverlayInsetAuditOptions,
  type OverlayInsetAuditResult,
  type SkeletonFootprint,
  type SkeletonGeometryAuditOptions,
  type SkeletonGeometryAuditResult,
} from './geometry.js'
export {
  RealApiFaults,
  holdApiRequests,
  type AttachedFaultMonitor,
  type HeldApiRequest,
  type HeldApiRequestsHandle,
  type HoldApiRequestsOptions,
  type RealApiFaultsOptions,
} from './faults.js'
export {
  BrowserEvidenceReporter,
  type BrowserEvidenceEntry,
  type BrowserEvidenceKind,
  type CaptureScreenshotOptions,
  type EvidenceTestInfo,
} from './evidence.js'
export {
  AcceptanceEvidenceReporter,
  summarizeAcceptanceResults,
  type AcceptanceAttemptRecord,
  type AcceptanceEvidenceReport,
  type AcceptanceEvidenceReporterOptions,
  type AcceptanceReportCounts,
  type AcceptanceTestLike,
  type AcceptanceTestRecord,
} from './acceptanceReporter.js'
export {
  browserSelection,
  resolveBrowserMatrixTier,
  selectedBrowserEngines,
  type BrowserEngine,
  type BrowserMatrixTier,
  type BrowserSelectionOptions,
} from './browserMatrix.js'
