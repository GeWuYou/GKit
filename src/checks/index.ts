import {
  checkA11yFile,
  checkA11yGovernance,
  type A11yGovernanceOptions,
  type A11yRuleId,
  type A11yViolation,
} from './a11y.js'
import {
  checkBoundariesGovernance,
  findCircularDependencies,
  type BoundariesGovernanceOptions,
  type BoundariesRuleId,
  type BoundariesViolation,
  type BoundaryLayerRule,
} from './boundaries.js'
import {
  checkButtonLayoutFile,
  checkButtonLayoutGovernance,
  type ButtonLayoutGovernanceOptions,
  type ButtonLayoutRuleId,
  type ButtonLayoutViolation,
} from './buttonLayout.js'
import {
  checkDesignTokensFile,
  checkDesignTokensGovernance,
  type DesignTokenRuntimeContract,
  type DesignTokensGovernanceOptions,
  type DesignTokensRuleId,
  type DesignTokensViolation,
} from './designTokens.js'
import {
  checkDialogFeedbackFile,
  checkDialogFeedbackGovernance,
  type DialogFeedbackGovernanceOptions,
  type DialogFeedbackRuleId,
  type DialogFeedbackViolation,
} from './dialogFeedback.js'
import {
  checkFileSizeFile,
  checkFileSizeGovernance,
  countPhysicalLines,
  type FileSizeGovernanceOptions,
  type FileSizeRuleId,
  type FileSizeViolation,
} from './fileSize.js'
import {
  checkI18nGovernance,
  checkI18nSourceFile,
  parseStaticLocaleCatalog,
  type I18nGovernanceOptions,
  type I18nRuleId,
  type I18nViolation,
  type LocaleCatalogSpec,
} from './i18n.js'
import { checkUnusedI18nKeys, collectReferencedI18nKeys, type CollectedI18nReferences } from './i18nUnused.js'
import {
  checkInteractionFile,
  checkInteractionGovernance,
  type InteractionGovernanceOptions,
  type InteractionRuleId,
  type InteractionViolation,
} from './interaction.js'
import {
  checkMockExclusionFile,
  checkMockExclusionGovernance,
  type MockExclusionOptions,
  type MockExclusionRuleId,
  type MockExclusionViolation,
} from './mockExclusion.js'
import {
  checkPerformanceBudgetGovernance,
  type PerformanceBudgetOptions,
  type PerformanceBudgetRuleId,
  type PerformanceBudgetViolation,
} from './performanceBudget.js'
import {
  auditIndexCssRootLock,
  auditScrollbarSource,
  runScrollbarGovernance,
  type ScrollbarGovernanceOptions,
  type ScrollbarViolation,
} from './scrollbar.js'
import {
  auditSelectLayoutSource,
  runSelectLayoutGovernance,
  type SelectLayoutGovernanceOptions,
  type SelectLayoutViolation,
} from './selectLayout.js'
import { mergeScopedOptions, type GovernanceCheckViolation, type ScopedCheckOptions } from './shared.js'
import {
  checkSkeletonFile,
  checkSkeletonGovernance,
  type SkeletonGovernanceOptions,
  type SkeletonRuleId,
  type SkeletonViolation,
} from './skeleton.js'
import {
  NON_DEFAULT_ACCENTS,
  REQUIRED_ACCENT_OVERRIDE_TOKENS,
  REQUIRED_GKIT_LIGHT_AND_DARK_TOKENS,
  checkThemeTokenGovernance,
  resolveGKitBaseTokensPath,
  type ThemeTokenGovernanceOptions,
  type ThemeTokenRuleId,
  type ThemeTokenViolation,
} from './themeTokens.js'
import {
  checkI18nParity,
  checkSourceFile,
  runUiGovernance,
  type GovernanceRuleId,
  type GovernanceViolation,
  type UiGovernanceOptions,
} from './uiGovernance.js'

export {
  checkA11yFile,
  checkA11yGovernance,
  type A11yGovernanceOptions,
  type A11yRuleId,
  type A11yViolation,
  checkBoundariesGovernance,
  findCircularDependencies,
  type BoundariesGovernanceOptions,
  type BoundariesRuleId,
  type BoundariesViolation,
  type BoundaryLayerRule,
  checkButtonLayoutFile,
  checkButtonLayoutGovernance,
  type ButtonLayoutGovernanceOptions,
  type ButtonLayoutRuleId,
  type ButtonLayoutViolation,
  checkDesignTokensFile,
  checkDesignTokensGovernance,
  type DesignTokenRuntimeContract,
  type DesignTokensGovernanceOptions,
  type DesignTokensRuleId,
  type DesignTokensViolation,
  checkDialogFeedbackFile,
  checkDialogFeedbackGovernance,
  type DialogFeedbackGovernanceOptions,
  type DialogFeedbackRuleId,
  type DialogFeedbackViolation,
  checkFileSizeFile,
  checkFileSizeGovernance,
  countPhysicalLines,
  type FileSizeGovernanceOptions,
  type FileSizeRuleId,
  type FileSizeViolation,
  checkI18nGovernance,
  checkI18nSourceFile,
  checkUnusedI18nKeys,
  collectReferencedI18nKeys,
  parseStaticLocaleCatalog,
  type CollectedI18nReferences,
  type I18nGovernanceOptions,
  type I18nRuleId,
  type I18nViolation,
  type LocaleCatalogSpec,
  checkInteractionFile,
  checkInteractionGovernance,
  type InteractionGovernanceOptions,
  type InteractionRuleId,
  type InteractionViolation,
  checkMockExclusionFile,
  checkMockExclusionGovernance,
  type MockExclusionOptions,
  type MockExclusionRuleId,
  type MockExclusionViolation,
  checkPerformanceBudgetGovernance,
  type PerformanceBudgetOptions,
  type PerformanceBudgetRuleId,
  type PerformanceBudgetViolation,
  auditIndexCssRootLock,
  auditScrollbarSource,
  runScrollbarGovernance,
  type ScrollbarGovernanceOptions,
  type ScrollbarViolation,
  auditSelectLayoutSource,
  runSelectLayoutGovernance,
  type SelectLayoutGovernanceOptions,
  type SelectLayoutViolation,
  type GovernanceCheckViolation,
  type ScopedCheckOptions,
  checkSkeletonFile,
  checkSkeletonGovernance,
  type SkeletonGovernanceOptions,
  type SkeletonRuleId,
  type SkeletonViolation,
  checkI18nParity,
  checkSourceFile,
  runUiGovernance,
  type GovernanceRuleId,
  type GovernanceViolation,
  type UiGovernanceOptions,
  NON_DEFAULT_ACCENTS,
  REQUIRED_ACCENT_OVERRIDE_TOKENS,
  REQUIRED_GKIT_LIGHT_AND_DARK_TOKENS,
  checkThemeTokenGovernance,
  resolveGKitBaseTokensPath,
  type ThemeTokenGovernanceOptions,
  type ThemeTokenRuleId,
  type ThemeTokenViolation,
}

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

  const scrollbar = results.scrollbar as ScrollbarViolation[]
  const selectLayout = results['select-layout'] as SelectLayoutViolation[]
  const skeleton = results.skeleton as SkeletonViolation[]
  const ui = results.ui as GovernanceViolation[]
  const themeTokens = results['theme-tokens'] as ThemeTokenViolation[]
  const a11y = results.a11y as A11yViolation[]
  const designTokens = results['design-tokens'] as DesignTokensViolation[]
  const boundaries = results.boundaries as BoundariesViolation[]
  const fileSize = results['file-size'] as FileSizeViolation[]
  const i18n = results.i18n as I18nViolation[]
  const performanceBudget = results['performance-budget'] as PerformanceBudgetViolation[]
  const mockExclusion = results['mock-exclusion'] as MockExclusionViolation[]
  const interaction = results.interaction as InteractionViolation[]
  const buttonLayout = results['button-layout'] as ButtonLayoutViolation[]
  const dialogFeedback = results['dialog-feedback'] as DialogFeedbackViolation[]

  const totalViolations = ALL_CHECK_NAMES.reduce((sum, name) => sum + results[name].length, 0)

  return {
    scrollbar,
    selectLayout,
    skeleton,
    ui,
    themeTokens,
    a11y,
    designTokens,
    boundaries,
    fileSize,
    i18n,
    performanceBudget,
    mockExclusion,
    interaction,
    buttonLayout,
    dialogFeedback,
    results,
    totalViolations,
  }
}
