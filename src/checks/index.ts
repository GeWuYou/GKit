import {
  checkA11yFile,
  checkA11yGovernance,
  type A11yGovernanceOptions,
  type A11yRuleId,
  type A11yViolation,
} from './a11y.js'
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
import {
  checkSkeletonFile,
  checkSkeletonGovernance,
  type SkeletonGovernanceOptions,
  type SkeletonRuleId,
  type SkeletonViolation,
} from './skeleton.js'
import {
  checkI18nParity,
  checkSourceFile,
  runUiGovernance,
  type GovernanceRuleId,
  type GovernanceViolation,
  type UiGovernanceOptions,
} from './uiGovernance.js'
import {
  NON_DEFAULT_ACCENTS,
  REQUIRED_ACCENT_OVERRIDE_TOKENS,
  REQUIRED_GKIT_LIGHT_AND_DARK_TOKENS,
  checkThemeTokenGovernance,
  resolveGKitBaseTokensPath,
  type ThemeTokenGovernanceOptions,
  type ThemeTokenViolation,
} from './themeTokens.js'

export {
  checkA11yFile,
  checkA11yGovernance,
  type A11yGovernanceOptions,
  type A11yRuleId,
  type A11yViolation,
  auditIndexCssRootLock,
  auditScrollbarSource,
  runScrollbarGovernance,
  type ScrollbarGovernanceOptions,
  type ScrollbarViolation,
  auditSelectLayoutSource,
  runSelectLayoutGovernance,
  type SelectLayoutGovernanceOptions,
  type SelectLayoutViolation,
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
  type ThemeTokenViolation,
}

export interface GKitChecksConfig {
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
}

export interface GKitChecksReport {
  scrollbar: ScrollbarViolation[]
  selectLayout: SelectLayoutViolation[]
  skeleton: SkeletonViolation[]
  ui: GovernanceViolation[]
  themeTokens: ThemeTokenViolation[]
  a11y: A11yViolation[]
  totalViolations: number
}

export async function runAllGovernanceChecks(
  frontendRoot: string,
  config: GKitChecksConfig = {},
): Promise<GKitChecksReport> {
  const sharedExempt = config.exemptFiles ?? []

  const scrollbar = runScrollbarGovernance(frontendRoot, {
    exemptFiles: [...sharedExempt, ...(config.scrollbar?.exemptFiles ?? [])],
    ...config.scrollbar,
  })

  const selectLayout = runSelectLayoutGovernance(frontendRoot, {
    exemptFiles: [...sharedExempt, ...(config.selectLayout?.exemptFiles ?? [])],
    ...config.selectLayout,
  })

  const skeleton = checkSkeletonGovernance(frontendRoot, {
    requireLocalSkeletonFile: config.requireLocalSkeletonFile,
    exemptFiles: [...sharedExempt, ...(config.skeleton?.exemptFiles ?? [])],
    ...config.skeleton,
  })

  const ui = await runUiGovernance(frontendRoot, {
    allowInputTypes: config.allowInputTypes,
    exemptColorDirs: config.exemptColorDirs,
    exemptFiles: [...sharedExempt, ...(config.ui?.exemptFiles ?? [])],
    ...config.ui,
  })

  const themeTokens = checkThemeTokenGovernance(frontendRoot, {
    includeGKitBaseTokens: config.includeGKitBaseTokens,
    exemptFiles: [...sharedExempt, ...(config.themeTokens?.exemptFiles ?? [])],
    ...config.themeTokens,
  })

  const a11y = checkA11yGovernance(frontendRoot, {
    exemptFiles: [...sharedExempt, ...(config.a11y?.exemptFiles ?? [])],
    ...config.a11y,
  })

  const totalViolations =
    scrollbar.length + selectLayout.length + skeleton.length + ui.length + themeTokens.length + a11y.length

  return {
    scrollbar,
    selectLayout,
    skeleton,
    ui,
    themeTokens,
    a11y,
    totalViolations,
  }
}
