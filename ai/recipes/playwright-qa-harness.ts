/**
 * @recipe-title Playwright Runtime Invariants & Axe QA Harness
 * @recipe-summary Verifies accessibility, zero raw i18n leaks, zero horizontal spill, touch targets, CSS tokens, and skeleton geometry with @gewuyou/gkit-ui/testing.
 */
import type { Page } from '@playwright/test'
import {
  auditCssTokens,
  auditTouchTargets,
  collectRawI18nKeys,
  expectNoHorizontalSpill,
  expectNoSeriousAxeViolations,
  overlayInsetAudit,
} from '@gewuyou/gkit-ui/testing'

export async function runStandardWorkbenchQaAudit(page: Page): Promise<void> {
  await expectNoSeriousAxeViolations(page)
  await expectNoHorizontalSpill(page)

  const i18nLeaks = await collectRawI18nKeys(page)
  if (i18nLeaks.length > 0) {
    throw new Error(`Found raw i18n leaks: ${i18nLeaks.map((l) => l.value).join(', ')}`)
  }

  const tokens = await auditCssTokens(page, ['--app-bg', '--app-surface', '--app-fg', '--app-primary'])
  if (tokens.findings.length > 0) {
    throw new Error(tokens.findings.join('\n'))
  }

  const touch = await auditTouchTargets(page, { minSizePx: 44 })
  if (touch.violations.length > 0) {
    throw new Error(touch.findings.join('\n'))
  }
}

export async function assertDialogInset(page: Page, selector: string): Promise<void> {
  const result = await overlayInsetAudit(page, { containerSelector: selector, minInsetToken: '--app-page-pad-x' })
  if (result.findings.length > 0) {
    throw new Error(result.findings.join('\n'))
  }
}
