import type { I18nViolation, LocaleCatalogSpec } from './i18n.js'
import { flattenCatalog } from './i18nUnused.js'

export interface CompactMessageBudgetsOptions {
  /**
   * Maximum display length per category and locale, e.g.
   * `{ button: { 'zh-CN': 6, en: 20 }, navigation: { 'zh-CN': 4, en: 14 }, tab: { 'zh-CN': 6, en: 18 } }`.
   */
  limits: Readonly<Record<string, Readonly<Record<string, number>>>>
  /** Map from flattened i18n key (e.g. `'nav.queues'`) to category name (e.g. `'navigation'`). */
  keyCategories: Readonly<Record<string, string>>
  /** Optional keys that must be registered in `keyCategories` (e.g. route/tab title keys). */
  requiredKeys?: readonly string[]
  /** When `true`, strip `{param}` placeholders before measuring length. Defaults to `true`. */
  stripPlaceholders?: boolean
}

const PLACEHOLDER_RE = /\{\{?\s*[A-Za-z0-9_.-]+\s*\}?\}/g

/** Counts visible Unicode grapheme clusters (falling back to code points) for compact UI copy budgets. */
export function countDisplayLength(value: string, stripPlaceholders = true): number {
  const candidate = (stripPlaceholders ? value.replace(PLACEHOLDER_RE, '') : value).trim()
  if (candidate.length === 0) return 0
  if (typeof Intl !== 'undefined' && typeof Intl.Segmenter === 'function') {
    const segmenter = new Intl.Segmenter(undefined, { granularity: 'grapheme' })
    let count = 0
    for (const _ of segmenter.segment(candidate)) {
      count += 1
    }
    return count
  }
  return [...candidate].length
}

function resolveLocaleLimit(categoryLimits: Readonly<Record<string, number>>, locale: string): number | undefined {
  if (Object.prototype.hasOwnProperty.call(categoryLimits, locale)) {
    return categoryLimits[locale]
  }
  const base = locale.split('-')[0]
  if (base && Object.prototype.hasOwnProperty.call(categoryLimits, base)) {
    return categoryLimits[base]
  }
  return undefined
}

export function checkCompactMessageBudgets(
  loaded: ReadonlyArray<{ spec: LocaleCatalogSpec; obj: Record<string, unknown> }>,
  options: CompactMessageBudgetsOptions,
): I18nViolation[] {
  const violations: I18nViolation[] = []
  const stripPlaceholders = options.stripPlaceholders ?? true

  for (const reqKey of options.requiredKeys ?? []) {
    if (!Object.prototype.hasOwnProperty.call(options.keyCategories, reqKey)) {
      violations.push({
        rule: 'i18n-compact-budget',
        file: loaded[0]?.spec.path ?? 'src/locales',
        message: `Compact message key "${reqKey}" is not registered in compactBudgets.keyCategories`,
      })
    }
  }

  for (const { spec, obj } of loaded) {
    const flat = flattenCatalog(obj)
    for (const [key, category] of Object.entries(options.keyCategories)) {
      const categoryLimits = options.limits[category]
      if (!categoryLimits) {
        violations.push({
          rule: 'i18n-compact-budget',
          file: spec.path,
          message: `Unknown compact message budget category "${category}" for key "${key}"`,
        })
        continue
      }
      const limit = resolveLocaleLimit(categoryLimits, spec.locale)
      if (limit === undefined) continue
      const raw = flat[key]
      if (typeof raw !== 'string') continue
      const actual = countDisplayLength(raw, stripPlaceholders)
      if (actual > limit) {
        violations.push({
          rule: 'i18n-compact-budget',
          file: spec.path,
          message: `Compact "${category}" message "${key}" in ${spec.locale} has length ${actual} > budget ${limit} ("${raw}")`,
        })
      }
    }
  }

  return violations
}
