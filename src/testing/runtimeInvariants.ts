import type { Page } from '@playwright/test'

export const DEFAULT_RAW_I18N_KEY_PATTERN = /^[a-z][a-zA-Z0-9_]*(?:\.[a-zA-Z][a-zA-Z0-9_]*)+$/
export const DEFAULT_UNINTERPOLATED_PLACEHOLDER_PATTERN = /\{\{?\s*[a-zA-Z_][a-zA-Z0-9_.-]*\s*\}?\}/g
export const DEFAULT_MIN_TOUCH_TARGET_PX = 44
export const DEFAULT_HORIZONTAL_SPILL_TOLERANCE_PX = 1

export type RawI18nLeakKind = 'raw-key' | 'uninterpolated-placeholder'
export type RawI18nLeakSource = 'text' | 'placeholder' | 'aria-label'

export interface RawI18nLeak {
  readonly kind: RawI18nLeakKind
  readonly value: string
  readonly source: RawI18nLeakSource
  readonly excerpt: string
}

export interface RawI18nCandidate {
  readonly text: string
  readonly source: RawI18nLeakSource
}

export interface CollectRawI18nKeysOptions {
  /** Root CSS selector to scan. Defaults to `'body'`. */
  readonly rootSelector?: string
  /** Pattern identifying leaked dotted locale keys. Defaults to `DEFAULT_RAW_I18N_KEY_PATTERN`. */
  readonly keyPattern?: RegExp
  /** Pattern identifying uninterpolated `{param}` / `{{param}}` templates. Defaults to `DEFAULT_UNINTERPOLATED_PLACEHOLDER_PATTERN`. */
  readonly placeholderPattern?: RegExp
  /** Check for uninterpolated `{placeholder}` templates in addition to dotted keys. Defaults to `true`. */
  readonly checkPlaceholders?: boolean
  /** Regexes or exact strings explicitly allowed (matched against either full text or matched token). */
  readonly allowlist?: readonly (RegExp | string)[]
  /** CSS selectors whose text content is ignored (e.g. code blocks). Defaults to `['script', 'style', 'noscript', 'template', 'code', 'pre', 'kbd']`. */
  readonly ignoreSelectors?: readonly string[]
}

export interface HorizontalSpillEntry {
  readonly selector: string
  readonly scrollWidth: number
  readonly clientWidth: number
  readonly overflowPx: number
}

export interface HorizontalSpillAuditOptions {
  /** Allowed overflow tolerance in CSS pixels. Defaults to `1`. */
  readonly tolerancePx?: number
  /** Optional additional container selectors whose `scrollWidth` must not exceed `clientWidth + tolerancePx`. */
  readonly containerSelectors?: readonly string[]
}

export interface HorizontalSpillAuditResult {
  readonly viewportWidth: number
  readonly documentScrollWidth: number
  readonly documentOverflowPx: number
  readonly spills: readonly HorizontalSpillEntry[]
  readonly findings: readonly string[]
}

export interface TouchTargetAuditOptions {
  /** Minimum width and height in CSS pixels. Defaults to `44`. */
  readonly minSizePx?: number
  /** Subpixel rounding tolerance in CSS pixels. Defaults to `0.5`. */
  readonly tolerancePx?: number
  /** Optional container selector scoping audited controls. */
  readonly rootSelector?: string
  /** Interactive element selector to audit. */
  readonly selector?: string
  /** Optional CSS selectors excluded from the audit. */
  readonly ignoreSelectors?: readonly string[]
}

export interface TouchTargetViolation {
  readonly tag: string
  readonly role: string | null
  readonly label: string
  readonly width: number
  readonly height: number
}

export interface TouchTargetAuditResult {
  readonly minSizePx: number
  readonly checkedCount: number
  readonly violations: readonly TouchTargetViolation[]
  readonly findings: readonly string[]
}

export interface CssTokenAuditOptions {
  /** Selector whose computed styles are inspected. Defaults to `:root` (`document.documentElement`). */
  readonly selector?: string
}

export interface CssTokenAuditResult {
  readonly values: Readonly<Record<string, string>>
  readonly missing: readonly string[]
  readonly findings: readonly string[]
}

const DEFAULT_IGNORE_TEXT_SELECTORS: readonly string[] = [
  'script',
  'style',
  'noscript',
  'template',
  'code',
  'pre',
  'kbd',
]

const DEFAULT_TOUCH_TARGET_SELECTOR =
  'button, a[href], input:not([type="hidden"]), select, textarea, [role="button"], [role="tab"], [role="checkbox"], [role="switch"], [role="radio"], [role="menuitem"]'

function ensureGlobalRegex(pattern: RegExp): RegExp {
  const flags = pattern.flags.includes('g') ? pattern.flags : `${pattern.flags}g`
  return new RegExp(pattern.source, flags)
}

/** Returns `true` when `value` matches any string or `RegExp` entry in `allowlist`. */
export function isAllowlistedI18nValue(value: string, allowlist: readonly (RegExp | string)[] = []): boolean {
  for (const entry of allowlist) {
    if (typeof entry === 'string') {
      if (value === entry) return true
    } else {
      entry.lastIndex = 0
      if (entry.test(value)) return true
    }
  }
  return false
}

/**
 * Pure detector for leaked dotted i18n keys (e.g. `audit.summary.title`) and
 * uninterpolated `{placeholder}` templates (e.g. `{version}`) across text candidates.
 */
export function detectRawI18nLeaks(
  candidates: readonly RawI18nCandidate[],
  options: Pick<
    CollectRawI18nKeysOptions,
    'keyPattern' | 'placeholderPattern' | 'checkPlaceholders' | 'allowlist'
  > = {},
): RawI18nLeak[] {
  const keyPattern = options.keyPattern ?? DEFAULT_RAW_I18N_KEY_PATTERN
  const placeholderPattern = ensureGlobalRegex(options.placeholderPattern ?? DEFAULT_UNINTERPOLATED_PLACEHOLDER_PATTERN)
  const checkPlaceholders = options.checkPlaceholders ?? true
  const allowlist = options.allowlist ?? []

  const leaks: RawI18nLeak[] = []
  const seen = new Set<string>()

  for (const candidate of candidates) {
    const trimmed = candidate.text.trim()
    if (!trimmed) continue
    if (isAllowlistedI18nValue(trimmed, allowlist)) continue

    keyPattern.lastIndex = 0
    if (keyPattern.test(trimmed)) {
      const dedupeKey = `raw-key:${candidate.source}:${trimmed}`
      if (!seen.has(dedupeKey)) {
        seen.add(dedupeKey)
        leaks.push({
          kind: 'raw-key',
          value: trimmed,
          source: candidate.source,
          excerpt: trimmed,
        })
      }
    }

    if (checkPlaceholders) {
      placeholderPattern.lastIndex = 0
      let match: RegExpExecArray | null
      while ((match = placeholderPattern.exec(trimmed)) !== null) {
        const token = match[0]
        if (!token || isAllowlistedI18nValue(token, allowlist)) continue
        const dedupeKey = `placeholder:${candidate.source}:${token}:${trimmed}`
        if (!seen.has(dedupeKey)) {
          seen.add(dedupeKey)
          leaks.push({
            kind: 'uninterpolated-placeholder',
            value: token,
            source: candidate.source,
            excerpt: trimmed.length > 80 ? `${trimmed.slice(0, 77)}...` : trimmed,
          })
        }
      }
    }
  }

  return leaks
}

/**
 * Inspects visible text nodes, `placeholder`, and `aria-label` attributes on the page
 * for leaked dotted locale keys (e.g. `foo.bar.baz`) and uninterpolated `{placeholder}` templates.
 */
export async function collectRawI18nKeys(page: Page, options: CollectRawI18nKeysOptions = {}): Promise<RawI18nLeak[]> {
  const rootSelector = options.rootSelector ?? 'body'
  const ignoreSelectors = [...(options.ignoreSelectors ?? DEFAULT_IGNORE_TEXT_SELECTORS)]

  const candidates = await page.evaluate(
    ({ rootSel, ignoreSels }) => {
      const root = document.querySelector(rootSel)
      if (!root) return [] as Array<{ text: string; source: 'text' | 'placeholder' | 'aria-label' }>

      const isVisible = (el: Element | null): boolean => {
        if (!el) return false
        const style = getComputedStyle(el)
        if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') {
          return false
        }
        const rect = el.getBoundingClientRect()
        return rect.width > 0 && rect.height > 0
      }

      const ignoreSelector = ignoreSels.filter(Boolean).join(',')
      const isIgnored = (el: Element | null): boolean => Boolean(el && ignoreSelector && el.closest(ignoreSelector))

      const out: Array<{ text: string; source: 'text' | 'placeholder' | 'aria-label' }> = []
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
      while (walker.nextNode()) {
        const parent = walker.currentNode.parentElement
        if (!parent || isIgnored(parent) || !isVisible(parent)) continue
        const text = (walker.currentNode.textContent ?? '').trim()
        if (text) out.push({ text, source: 'text' })
      }

      for (const el of root.querySelectorAll<HTMLElement>(
        'input, textarea, [contenteditable="true"], [placeholder], [aria-label]',
      )) {
        if (isIgnored(el) || !isVisible(el)) continue
        const placeholder = el.getAttribute('placeholder')?.trim()
        if (placeholder) out.push({ text: placeholder, source: 'placeholder' })
        const ariaLabel = el.getAttribute('aria-label')?.trim()
        if (ariaLabel) out.push({ text: ariaLabel, source: 'aria-label' })
      }

      return out
    },
    { rootSel: rootSelector, ignoreSels: ignoreSelectors },
  )

  return detectRawI18nLeaks(candidates, options)
}

/**
 * Measures horizontal overflow on `document.documentElement` against `window.innerWidth`
 * and optionally across consumer-configured container selectors.
 */
export async function auditHorizontalSpill(
  page: Page,
  options: HorizontalSpillAuditOptions = {},
): Promise<HorizontalSpillAuditResult> {
  const tolerancePx = options.tolerancePx ?? DEFAULT_HORIZONTAL_SPILL_TOLERANCE_PX
  const containerSelectors = [...(options.containerSelectors ?? [])]

  const measured = await page.evaluate(
    ({ selectors, tolerance }) => {
      const viewportWidth = window.innerWidth
      const docEl = document.documentElement
      const documentScrollWidth = docEl.scrollWidth
      const documentOverflowPx = Math.max(0, documentScrollWidth - viewportWidth)
      const spills: Array<{ selector: string; scrollWidth: number; clientWidth: number; overflowPx: number }> = []

      if (documentScrollWidth > viewportWidth + tolerance) {
        spills.push({
          selector: 'documentElement',
          scrollWidth: documentScrollWidth,
          clientWidth: viewportWidth,
          overflowPx: documentOverflowPx,
        })
      }

      for (const selector of selectors) {
        const nodes = document.querySelectorAll(selector)
        nodes.forEach((node, index) => {
          const rect = node.getBoundingClientRect()
          if (rect.width <= 0 || rect.height <= 0) return
          const overflowPx = Math.max(0, node.scrollWidth - node.clientWidth)
          if (node.scrollWidth > node.clientWidth + tolerance) {
            spills.push({
              selector: nodes.length > 1 ? `${selector}[${index}]` : selector,
              scrollWidth: node.scrollWidth,
              clientWidth: node.clientWidth,
              overflowPx,
            })
          }
        })
      }

      return { viewportWidth, documentScrollWidth, documentOverflowPx, spills }
    },
    { selectors: containerSelectors, tolerance: tolerancePx },
  )

  const findings = measured.spills.map(
    (spill) =>
      `Horizontal spill on "${spill.selector}": scrollWidth=${spill.scrollWidth}px exceeds width=${spill.clientWidth}px by ${spill.overflowPx.toFixed(1)}px (tolerance ${tolerancePx}px).`,
  )

  return {
    ...measured,
    findings,
  }
}

/**
 * Asserts that `document.documentElement.scrollWidth <= window.innerWidth + tolerance`
 * and optional main container selectors do not overflow horizontally.
 */
export async function expectNoHorizontalSpill(
  page: Page,
  options: HorizontalSpillAuditOptions = {},
): Promise<HorizontalSpillAuditResult> {
  const result = await auditHorizontalSpill(page, options)
  if (result.findings.length > 0) {
    throw new Error(`Expected no horizontal spill:\n${result.findings.join('\n')}`)
  }
  return result
}

/**
 * Audits visible interactive controls against a minimum touch-target size (default `44px`).
 */
export async function auditTouchTargets(
  page: Page,
  options: TouchTargetAuditOptions = {},
): Promise<TouchTargetAuditResult> {
  const minSizePx = options.minSizePx ?? DEFAULT_MIN_TOUCH_TARGET_PX
  const tolerancePx = options.tolerancePx ?? 0.5
  const selector = options.selector ?? DEFAULT_TOUCH_TARGET_SELECTOR
  const rootSelector = options.rootSelector ?? 'body'
  const ignoreSelectors = [...(options.ignoreSelectors ?? [])]

  const measured = await page.evaluate(
    ({ rootSel, controlSel, ignoreSels, minPx, tolPx }) => {
      const root = document.querySelector(rootSel)
      if (!root) return { checkedCount: 0, violations: [] as TouchTargetViolation[] }

      const ignoreCombined = ignoreSels.filter(Boolean).join(',')
      const threshold = minPx - tolPx
      let checkedCount = 0
      const violations: Array<{ tag: string; role: string | null; label: string; width: number; height: number }> = []

      for (const el of root.querySelectorAll<HTMLElement>(controlSel)) {
        if (ignoreCombined && el.closest(ignoreCombined)) continue
        const style = getComputedStyle(el)
        if (style.display === 'none' || style.visibility === 'hidden' || style.pointerEvents === 'none') {
          continue
        }
        const rect = el.getBoundingClientRect()
        if (rect.width <= 0 || rect.height <= 0) continue

        checkedCount += 1
        if (rect.width < threshold || rect.height < threshold) {
          const label = (el.getAttribute('aria-label') ?? el.textContent ?? el.id ?? '').trim().slice(0, 60)
          violations.push({
            tag: el.tagName.toLowerCase(),
            role: el.getAttribute('role'),
            label,
            width: Math.round(rect.width * 10) / 10,
            height: Math.round(rect.height * 10) / 10,
          })
        }
      }

      return { checkedCount, violations }
    },
    {
      rootSel: rootSelector,
      controlSel: selector,
      ignoreSels: ignoreSelectors,
      minPx: minSizePx,
      tolPx: tolerancePx,
    },
  )

  const findings = measured.violations.map(
    (v) =>
      `Touch target <${v.tag}${v.role ? ` role="${v.role}"` : ''}>${v.label ? ` "${v.label}"` : ''} is ${v.width}x${v.height}px (< ${minSizePx}px minimum).`,
  )

  return {
    minSizePx,
    checkedCount: measured.checkedCount,
    violations: measured.violations,
    findings,
  }
}

/** Normalizes a CSS custom property name to always carry a leading `--`. */
export function normalizeCssTokenName(token: string): string {
  const trimmed = token.trim()
  return trimmed.startsWith('--') ? trimmed : `--${trimmed}`
}

/** Pure evaluator checking a map of computed CSS custom property values against required tokens. */
export function evaluateCssTokenAudit(
  values: Readonly<Record<string, string>>,
  requiredTokens: readonly string[],
): CssTokenAuditResult {
  const normalizedValues: Record<string, string> = {}
  const missing: string[] = []
  const findings: string[] = []

  for (const rawToken of requiredTokens) {
    const token = normalizeCssTokenName(rawToken)
    const resolved = (values[token] ?? values[rawToken] ?? '').trim()
    normalizedValues[token] = resolved
    if (resolved.length === 0) {
      missing.push(token)
      findings.push(`Required CSS custom property "${token}" is missing or empty.`)
    }
  }

  return {
    values: normalizedValues,
    missing,
    findings,
  }
}

/**
 * Checks that every required CSS custom property resolves to a non-empty computed value
 * on `:root` (or the configured `options.selector`).
 */
export async function auditCssTokens(
  page: Page,
  requiredTokens: readonly string[],
  options: CssTokenAuditOptions = {},
): Promise<CssTokenAuditResult> {
  const normalizedTokens = requiredTokens.map(normalizeCssTokenName)
  const selector = options.selector ?? null

  const values = await page.evaluate(
    ({ tokens, sel }) => {
      const target = sel ? document.querySelector(sel) : document.documentElement
      const out: Record<string, string> = {}
      if (!target) {
        for (const token of tokens) out[token] = ''
        return out
      }
      const style = getComputedStyle(target)
      for (const token of tokens) {
        out[token] = style.getPropertyValue(token).trim()
      }
      return out
    },
    { tokens: normalizedTokens, sel: selector },
  )

  return evaluateCssTokenAudit(values, normalizedTokens)
}
