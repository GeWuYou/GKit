import { AxeBuilder } from '@axe-core/playwright'
import type { Page } from '@playwright/test'

export type AxeImpactLevel = 'minor' | 'moderate' | 'serious' | 'critical'

export interface ExpectNoSeriousAxeViolationsOptions {
  /** Wait for finite running CSS/Web Animations to finish before running Axe. Defaults to `false`. */
  waitForAnimations?: boolean
  /** WCAG tags passed to AxeBuilder. Defaults to WCAG 2.0/2.1/2.2 A/AA. */
  tags?: readonly string[]
  /** Optional CSS selectors to scope Axe analysis to. */
  include?: readonly string[]
  /** Optional CSS selectors to exclude from Axe analysis. */
  exclude?: readonly string[]
  /** Optional Axe rule IDs to disable. */
  disableRules?: readonly string[]
  /** Violation impacts considered blocking. Defaults to `['serious', 'critical']`. */
  impacts?: readonly AxeImpactLevel[]
}

const DEFAULT_WCAG_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] as const
const DEFAULT_BLOCKING_IMPACTS: readonly AxeImpactLevel[] = ['serious', 'critical']

/**
 * Runs an `@axe-core/playwright` WCAG 2.0/2.1/2.2 A/AA audit on the page and throws
 * a detailed error if any `serious` or `critical` accessibility violations are found.
 */
export async function expectNoSeriousAxeViolations(
  page: Page,
  options: ExpectNoSeriousAxeViolationsOptions = {},
): Promise<void> {
  if (options.waitForAnimations) {
    await page.evaluate(async () => {
      if (typeof document.getAnimations !== 'function') return
      await Promise.all(
        document
          .getAnimations()
          .filter(
            (animation) =>
              animation.playState === 'running' && Number.isFinite(animation.effect?.getComputedTiming().endTime),
          )
          .map((animation) => animation.finished.catch(() => undefined)),
      )
    })
  }

  const tags = options.tags ?? DEFAULT_WCAG_TAGS
  const impacts = new Set<string>(options.impacts ?? DEFAULT_BLOCKING_IMPACTS)

  let builder = new AxeBuilder({ page }).withTags([...tags])
  if (options.include) {
    for (const selector of options.include) {
      builder = builder.include(selector)
    }
  }
  if (options.exclude) {
    for (const selector of options.exclude) {
      builder = builder.exclude(selector)
    }
  }
  if (options.disableRules && options.disableRules.length > 0) {
    builder = builder.disableRules([...options.disableRules])
  }

  const results = await builder.analyze()
  const blocking = results.violations.filter((violation) => impacts.has(violation.impact ?? ''))

  if (blocking.length > 0) {
    const summary = blocking
      .map(
        (v) =>
          `[${v.impact ?? 'unknown'}] ${v.id}: ${v.help} (${v.nodes.length} node${v.nodes.length === 1 ? '' : 's'})`,
      )
      .join('\n')
    throw new Error(`Expected zero serious/critical axe violations, found ${blocking.length}:\n${summary}`)
  }
}
