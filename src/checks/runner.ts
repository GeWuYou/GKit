import { checkA11yGovernance, type A11yGovernanceOptions, type A11yViolation } from './a11y.js'
import { checkAiSyncGovernance, type AiSyncGovernanceOptions, type AiSyncViolation } from './aiSync.js'
import { checkAutoLoadGovernance, type AutoLoadGovernanceOptions, type AutoLoadViolation } from './autoLoad.js'
import { checkBoundariesGovernance, type BoundariesGovernanceOptions, type BoundariesViolation } from './boundaries.js'
import {
  checkBrowserCapabilityGovernance,
  type BrowserCapabilityGovernanceOptions,
  type BrowserCapabilityViolation,
} from './browserCapability.js'
import {
  checkButtonLayoutGovernance,
  type ButtonLayoutGovernanceOptions,
  type ButtonLayoutViolation,
} from './buttonLayout.js'
import {
  checkComponentAdoptionGovernance,
  type ComponentAdoptionOptions,
  type ComponentAdoptionViolation,
} from './componentAdoption.js'
import { checkDatetimeGovernance, type DatetimeGovernanceOptions, type DatetimeViolation } from './datetime.js'
import {
  checkDesignTokensGovernance,
  type DesignTokensGovernanceOptions,
  type DesignTokensViolation,
} from './designTokens.js'
import {
  checkDialogFeedbackGovernance,
  type DialogFeedbackGovernanceOptions,
  type DialogFeedbackViolation,
} from './dialogFeedback.js'
import { checkFileSizeGovernance, type FileSizeGovernanceOptions, type FileSizeViolation } from './fileSize.js'
import {
  checkFormValidationGovernance,
  type FormValidationGovernanceOptions,
  type FormValidationViolation,
} from './formValidation.js'
import { checkI18nGovernance, type I18nGovernanceOptions, type I18nViolation } from './i18n.js'
import {
  checkIdentifiersGovernance,
  type IdentifiersGovernanceOptions,
  type IdentifierViolation,
} from './identifiers.js'
import {
  checkInteractionGovernance,
  type InteractionGovernanceOptions,
  type InteractionViolation,
} from './interaction.js'
import {
  checkMockExclusionGovernance,
  type MockExclusionOptions,
  type MockExclusionViolation,
} from './mockExclusion.js'
import {
  checkNativeOverlayGovernance,
  type NativeOverlayGovernanceOptions,
  type NativeOverlayViolation,
} from './nativeOverlay.js'
import {
  checkPerformanceBudgetGovernance,
  type PerformanceBudgetOptions,
  type PerformanceBudgetViolation,
} from './performanceBudget.js'
import { checkResponsiveGovernance, type ResponsiveGovernanceOptions, type ResponsiveViolation } from './responsive.js'
import {
  checkRouteTabBudgetGovernance,
  type RouteTabBudgetOptions,
  type RouteTabBudgetViolation,
} from './routeTabBudget.js'
import { runScrollbarGovernance, type ScrollbarGovernanceOptions, type ScrollbarViolation } from './scrollbar.js'
import {
  runSelectLayoutGovernance,
  type SelectLayoutGovernanceOptions,
  type SelectLayoutViolation,
} from './selectLayout.js'
import { mergeScopedOptions, type GovernanceCheckViolation } from './shared.js'
import { checkSkeletonGovernance, type SkeletonGovernanceOptions, type SkeletonViolation } from './skeleton.js'
import { checkThemeTokenGovernance, type ThemeTokenGovernanceOptions, type ThemeTokenViolation } from './themeTokens.js'
import { runUiGovernance, type GovernanceViolation, type UiGovernanceOptions } from './uiGovernance.js'
import {
  checkUtilityExtractionGovernance,
  type UtilityExtractionGovernanceOptions,
  type UtilityExtractionViolation,
} from './utilityExtraction.js'

export type CheckName =
  | 'scrollbar'
  | 'select-layout'
  | 'skeleton'
  | 'ui'
  | 'theme-tokens'
  | 'a11y'
  | 'design-tokens'
  | 'boundaries'
  | 'file-size'
  | 'i18n'
  | 'performance-budget'
  | 'mock-exclusion'
  | 'interaction'
  | 'button-layout'
  | 'dialog-feedback'
  | 'identifiers'
  | 'browser-capability'
  | 'native-overlay'
  | 'utility-extraction'
  | 'datetime'
  | 'responsive'
  | 'form-validation'
  | 'auto-load'
  | 'route-tab-budget'
  | 'component-adoption'
  | 'ai-sync'

export const ALL_CHECK_NAMES: readonly CheckName[] = [
  'scrollbar',
  'select-layout',
  'skeleton',
  'ui',
  'theme-tokens',
  'a11y',
  'design-tokens',
  'boundaries',
  'file-size',
  'i18n',
  'performance-budget',
  'mock-exclusion',
  'interaction',
  'button-layout',
  'dialog-feedback',
  'identifiers',
  'browser-capability',
  'native-overlay',
  'utility-extraction',
  'datetime',
  'responsive',
  'form-validation',
  'auto-load',
  'route-tab-budget',
  'component-adoption',
  'ai-sync',
] as const

export type GovernancePresetName = 'pre-build' | 'post-build' | 'all'

export const GOVERNANCE_PRESETS: Readonly<Record<GovernancePresetName, readonly CheckName[]>> = {
  'pre-build': [
    'scrollbar',
    'select-layout',
    'skeleton',
    'ui',
    'theme-tokens',
    'a11y',
    'design-tokens',
    'boundaries',
    'file-size',
    'i18n',
    'mock-exclusion',
    'interaction',
    'button-layout',
    'dialog-feedback',
    'identifiers',
    'browser-capability',
    'native-overlay',
    'utility-extraction',
    'datetime',
    'responsive',
    'form-validation',
    'auto-load',
    'route-tab-budget',
    'component-adoption',
    'ai-sync',
  ],
  'post-build': ['performance-budget', 'mock-exclusion'],
  all: ALL_CHECK_NAMES,
}

export interface GKitChecksConfig {
  /** Optional relative file allow-list applied across checks (e.g. from `--files-json`). */
  files?: readonly string[]
  exemptFiles?: readonly string[]
  allowInputTypes?: readonly string[]
  exemptColorDirs?: readonly string[]
  includeGKitBaseTokens?: boolean
  requireLocalSkeletonFile?: boolean
  scrollbar?: ScrollbarGovernanceOptions
  selectLayout?: SelectLayoutGovernanceOptions
  skeleton?: SkeletonGovernanceOptions
  ui?: UiGovernanceOptions
  themeTokens?: ThemeTokenGovernanceOptions
  a11y?: A11yGovernanceOptions
  designTokens?: DesignTokensGovernanceOptions
  boundaries?: BoundariesGovernanceOptions
  fileSize?: FileSizeGovernanceOptions
  i18n?: I18nGovernanceOptions
  performanceBudget?: PerformanceBudgetOptions
  mockExclusion?: MockExclusionOptions
  interaction?: InteractionGovernanceOptions
  buttonLayout?: ButtonLayoutGovernanceOptions
  dialogFeedback?: DialogFeedbackGovernanceOptions
  identifiers?: IdentifiersGovernanceOptions
  browserCapability?: BrowserCapabilityGovernanceOptions
  nativeOverlay?: NativeOverlayGovernanceOptions
  utilityExtraction?: UtilityExtractionGovernanceOptions
  datetime?: DatetimeGovernanceOptions
  responsive?: ResponsiveGovernanceOptions
  formValidation?: FormValidationGovernanceOptions
  autoLoad?: AutoLoadGovernanceOptions
  routeTabBudget?: RouteTabBudgetOptions
  componentAdoption?: ComponentAdoptionOptions
  aiSync?: AiSyncGovernanceOptions
}

export interface GKitChecksReport {
  scrollbar: ScrollbarViolation[]
  selectLayout: SelectLayoutViolation[]
  skeleton: SkeletonViolation[]
  ui: GovernanceViolation[]
  themeTokens: ThemeTokenViolation[]
  a11y: A11yViolation[]
  designTokens: DesignTokensViolation[]
  boundaries: BoundariesViolation[]
  fileSize: FileSizeViolation[]
  i18n: I18nViolation[]
  performanceBudget: PerformanceBudgetViolation[]
  mockExclusion: MockExclusionViolation[]
  interaction: InteractionViolation[]
  buttonLayout: ButtonLayoutViolation[]
  dialogFeedback: DialogFeedbackViolation[]
  identifiers: IdentifierViolation[]
  browserCapability: BrowserCapabilityViolation[]
  nativeOverlay: NativeOverlayViolation[]
  utilityExtraction: UtilityExtractionViolation[]
  datetime: DatetimeViolation[]
  responsive: ResponsiveViolation[]
  formValidation: FormValidationViolation[]
  autoLoad: AutoLoadViolation[]
  routeTabBudget: RouteTabBudgetViolation[]
  componentAdoption: ComponentAdoptionViolation[]
  aiSync: AiSyncViolation[]
  results: Record<CheckName, GovernanceCheckViolation[]>
  totalViolations: number
}

async function runSingleCheck(
  check: CheckName,
  frontendRoot: string,
  config: GKitChecksConfig,
): Promise<GovernanceCheckViolation[]> {
  const sharedExempt = config.exemptFiles ?? []
  const sharedFiles = config.files

  switch (check) {
    case 'scrollbar':
      return runScrollbarGovernance(frontendRoot, mergeScopedOptions(sharedExempt, sharedFiles, config.scrollbar))
    case 'select-layout':
      return runSelectLayoutGovernance(frontendRoot, mergeScopedOptions(sharedExempt, sharedFiles, config.selectLayout))
    case 'skeleton':
      return checkSkeletonGovernance(
        frontendRoot,
        mergeScopedOptions(sharedExempt, sharedFiles, config.skeleton, {
          requireLocalSkeletonFile: config.requireLocalSkeletonFile,
        }),
      )
    case 'ui':
      return runUiGovernance(
        frontendRoot,
        mergeScopedOptions(sharedExempt, sharedFiles, config.ui, {
          allowInputTypes: config.allowInputTypes,
          exemptColorDirs: config.exemptColorDirs,
        }),
      )
    case 'theme-tokens':
      return checkThemeTokenGovernance(
        frontendRoot,
        mergeScopedOptions(sharedExempt, sharedFiles, config.themeTokens, {
          includeGKitBaseTokens: config.includeGKitBaseTokens,
        }),
      )
    case 'a11y':
      return checkA11yGovernance(frontendRoot, mergeScopedOptions(sharedExempt, sharedFiles, config.a11y))
    case 'design-tokens':
      return checkDesignTokensGovernance(
        frontendRoot,
        mergeScopedOptions(sharedExempt, sharedFiles, config.designTokens),
      )
    case 'boundaries':
      return checkBoundariesGovernance(frontendRoot, mergeScopedOptions(sharedExempt, sharedFiles, config.boundaries))
    case 'file-size':
      return checkFileSizeGovernance(frontendRoot, mergeScopedOptions(sharedExempt, sharedFiles, config.fileSize))
    case 'i18n':
      return checkI18nGovernance(frontendRoot, mergeScopedOptions(sharedExempt, sharedFiles, config.i18n))
    case 'performance-budget':
      return checkPerformanceBudgetGovernance(frontendRoot, config.performanceBudget)
    case 'mock-exclusion':
      return checkMockExclusionGovernance(
        frontendRoot,
        mergeScopedOptions(sharedExempt, sharedFiles, config.mockExclusion),
      )
    case 'interaction':
      return checkInteractionGovernance(frontendRoot, mergeScopedOptions(sharedExempt, sharedFiles, config.interaction))
    case 'button-layout':
      return checkButtonLayoutGovernance(
        frontendRoot,
        mergeScopedOptions(sharedExempt, sharedFiles, config.buttonLayout),
      )
    case 'dialog-feedback':
      return checkDialogFeedbackGovernance(
        frontendRoot,
        mergeScopedOptions(sharedExempt, sharedFiles, config.dialogFeedback),
      )
    case 'identifiers':
      return checkIdentifiersGovernance(frontendRoot, mergeScopedOptions(sharedExempt, sharedFiles, config.identifiers))
    case 'browser-capability':
      return checkBrowserCapabilityGovernance(
        frontendRoot,
        mergeScopedOptions(sharedExempt, sharedFiles, config.browserCapability),
      )
    case 'native-overlay':
      return checkNativeOverlayGovernance(
        frontendRoot,
        mergeScopedOptions(sharedExempt, sharedFiles, config.nativeOverlay),
      )
    case 'utility-extraction':
      return checkUtilityExtractionGovernance(
        frontendRoot,
        mergeScopedOptions(sharedExempt, sharedFiles, config.utilityExtraction),
      )
    case 'datetime':
      return checkDatetimeGovernance(frontendRoot, mergeScopedOptions(sharedExempt, sharedFiles, config.datetime))
    case 'responsive':
      return checkResponsiveGovernance(frontendRoot, mergeScopedOptions(sharedExempt, sharedFiles, config.responsive))
    case 'form-validation':
      return checkFormValidationGovernance(
        frontendRoot,
        mergeScopedOptions(sharedExempt, sharedFiles, config.formValidation),
      )
    case 'auto-load':
      return checkAutoLoadGovernance(frontendRoot, mergeScopedOptions(sharedExempt, sharedFiles, config.autoLoad))
    case 'route-tab-budget':
      return checkRouteTabBudgetGovernance(
        frontendRoot,
        mergeScopedOptions(sharedExempt, sharedFiles, config.routeTabBudget, {
          keyCategories: config.routeTabBudget?.keyCategories ?? config.i18n?.compactBudgets?.keyCategories,
        }),
      )
    case 'component-adoption':
      return checkComponentAdoptionGovernance(
        frontendRoot,
        mergeScopedOptions(sharedExempt, sharedFiles, config.componentAdoption),
      )
    case 'ai-sync':
      return checkAiSyncGovernance(frontendRoot, config.aiSync)
  }
}

export async function runSelectedGovernanceChecks(
  frontendRoot: string,
  checks: readonly CheckName[],
  config: GKitChecksConfig = {},
): Promise<Record<string, GovernanceCheckViolation[]>> {
  const entries = await Promise.all(
    checks.map(async (check) => [check, await runSingleCheck(check, frontendRoot, config)] as const),
  )
  const results: Record<string, GovernanceCheckViolation[]> = {}
  for (const [check, violations] of entries) {
    results[check] = violations
  }
  return results
}

export async function runAllGovernanceChecks(
  frontendRoot: string,
  config: GKitChecksConfig = {},
): Promise<GKitChecksReport> {
  const raw = await runSelectedGovernanceChecks(frontendRoot, ALL_CHECK_NAMES, config)
  const results = raw as Record<CheckName, GovernanceCheckViolation[]>

  const totalViolations = ALL_CHECK_NAMES.reduce((sum, name) => sum + results[name].length, 0)

  return {
    scrollbar: results.scrollbar as ScrollbarViolation[],
    selectLayout: results['select-layout'] as SelectLayoutViolation[],
    skeleton: results.skeleton as SkeletonViolation[],
    ui: results.ui as GovernanceViolation[],
    themeTokens: results['theme-tokens'] as ThemeTokenViolation[],
    a11y: results.a11y as A11yViolation[],
    designTokens: results['design-tokens'] as DesignTokensViolation[],
    boundaries: results.boundaries as BoundariesViolation[],
    fileSize: results['file-size'] as FileSizeViolation[],
    i18n: results.i18n as I18nViolation[],
    performanceBudget: results['performance-budget'] as PerformanceBudgetViolation[],
    mockExclusion: results['mock-exclusion'] as MockExclusionViolation[],
    interaction: results.interaction as InteractionViolation[],
    buttonLayout: results['button-layout'] as ButtonLayoutViolation[],
    dialogFeedback: results['dialog-feedback'] as DialogFeedbackViolation[],
    identifiers: results.identifiers as IdentifierViolation[],
    browserCapability: results['browser-capability'] as BrowserCapabilityViolation[],
    nativeOverlay: results['native-overlay'] as NativeOverlayViolation[],
    utilityExtraction: results['utility-extraction'] as UtilityExtractionViolation[],
    datetime: results.datetime as DatetimeViolation[],
    responsive: results.responsive as ResponsiveViolation[],
    formValidation: results['form-validation'] as FormValidationViolation[],
    autoLoad: results['auto-load'] as AutoLoadViolation[],
    routeTabBudget: results['route-tab-budget'] as RouteTabBudgetViolation[],
    componentAdoption: results['component-adoption'] as ComponentAdoptionViolation[],
    aiSync: results['ai-sync'] as AiSyncViolation[],
    results,
    totalViolations,
  }
}
