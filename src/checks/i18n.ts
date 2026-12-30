import fs from 'node:fs'
import path from 'node:path'
import ts from 'typescript'
import { createTsSourceFile, extractStaticObjectLiteral, getJsxTagName, lineOfNode } from './astUtils.js'
import { checkI18nSnapshotParity, checkUnusedI18nKeys, flattenCatalog } from './i18nUnused.js'
import { checkCompactMessageBudgets, type CompactMessageBudgetsOptions } from './i18nBudgets.js'
import {
  DEFAULT_ZH_LATIN_ALLOWLIST,
  checkPresentationParity,
  comparePresentationSets,
  extractPresentationEntries,
  type PresentationParityOptions,
  type PresentationParitySurface,
} from './i18nPresentation.js'
import {
  collectScopedFiles,
  isExemptPath,
  isTestOrGeneratedFile,
  normalizeRelPath,
  type ScopedCheckOptions,
} from './shared.js'

export { checkCompactMessageBudgets, countDisplayLength, type CompactMessageBudgetsOptions } from './i18nBudgets.js'
export {
  comparePresentationSets,
  extractPresentationEntries,
  type PresentationParityOptions,
  type PresentationParitySurface,
}

export type I18nRuleId =
  | 'i18n-key-parity'
  | 'i18n-placeholder-parity'
  | 'i18n-value-locale-parity'
  | 'i18n-snapshot-parity'
  | 'i18n-presentation-parity'
  | 'i18n-compact-budget'
  | 'i18n-unused-key'
  | 'no-inline-locale-map'
  | 'no-raw-api-error-toast'
  | 'no-hardcoded-jsx-copy'

export interface I18nViolation {
  rule: I18nRuleId
  file: string
  line?: number
  message: string
}

export interface LocaleCatalogSpec {
  locale: string
  path: string
  exportName?: string
}

export interface AdditionalLocaleCatalog {
  /** Human-readable catalog group label included in parity diagnostics (e.g. `'runtimeMessages'`). */
  label: string
  /** Locale files compared pairwise within this catalog group. */
  localeFiles: readonly LocaleCatalogSpec[]
  /** Fail if any file in this catalog group does not exist. Defaults to `options.requireLocaleFiles ?? false`. */
  requireLocaleFiles?: boolean
}

export interface I18nGovernanceOptions extends ScopedCheckOptions {
  /** Locale catalog files to parse statically via TS AST. Defaults to `zh-CN` & `en` under `src/locales/` if present. */
  localeFiles?: readonly LocaleCatalogSpec[]
  /** Additional locale catalog groups audited for full key, placeholder, and value-locale parity. */
  additionalCatalogs?: readonly AdditionalLocaleCatalog[]
  /** Fail if configured/default locale files do not exist. Defaults to `false`. */
  requireLocaleFiles?: boolean
  /** Check `{param}` placeholder parity across locale catalogs. Defaults to `true`. */
  checkPlaceholderParity?: boolean
  /** Check value-level locale hygiene (empty values, CJK leaks in `en*` catalogs). Defaults to `true`. */
  checkValueLocaleParity?: boolean
  /** Flag untranslated multi-word Latin prose in `zh*` catalogs. Defaults to `false`. */
  checkZhUntranslatedLatin?: boolean
  /** Extra technical/brand Latin phrases explicitly permitted in `zh*` catalogs when `checkZhUntranslatedLatin` is enabled. */
  latinAllowlist?: readonly string[]
  /** Optional declarative backend-to-frontend presentation parity audit (`i18n-presentation-parity`). */
  presentationParity?: PresentationParityOptions
  /** Optional per-locale character length budgets for compact UI copy (`button`, `navigation`, `tab`). */
  compactBudgets?: CompactMessageBudgetsOptions
  /** Flag static locale catalog keys never referenced in non-locale `src/` files. Defaults to `false`. */
  checkUnusedKeys?: boolean
  /** Dynamic key prefixes (e.g. `'status.'`, `'errors.'`) exempted from `i18n-unused-key`. Defaults to `[]`. */
  dynamicKeyPrefixes?: readonly string[]
  /** Optional relative path to a JSON key snapshot file for snapshot parity verification. */
  snapshotPath?: string
  /** Optional mapping from locale code (or catalog key) to snapshot section key. */
  catalogMappings?: Readonly<Record<string, string>>
  /** Forbid inline locale switch maps (`locale === 'zh-CN' ? ... : ...` or `{ 'zh-CN': ..., en: ... }`). Defaults to `true`. */
  forbidInlineLocaleMap?: boolean
  /** Locale codes recognized when detecting inline locale maps. Defaults to `['zh-CN', 'zh', 'en', 'en-US', 'ja', 'ko']`. */
  localeIdentifiers?: readonly string[]
  /** Forbid passing raw API/caught error `.message` directly into toast calls. Defaults to `true`. */
  forbidRawApiErrorToast?: boolean
  /** Toast function/object names inspected for raw error messages. Defaults to `['showToast', 'toast', 'notify']`. */
  toastFunctions?: readonly string[]
  /** Forbid hardcoded human-readable JSX text copy outside locale catalogs. Defaults to `false`. */
  forbidHardcodedJsxCopy?: boolean
  /** JSX tags exempt from `no-hardcoded-jsx-copy`. Defaults to `['code', 'pre', 'kbd', 'svg', 'style', 'script']`. */
  ignoredJsxCopyTags?: readonly string[]
  /** Directory prefixes containing locale definitions (exempt from inline-map and hardcoded-copy checks). */
  localeDirs?: readonly string[]
}

const DEFAULT_LOCALE_SPECS: readonly LocaleCatalogSpec[] = [
  { locale: 'zh-CN', path: 'src/locales/zh-CN.ts', exportName: 'zhCN' },
  { locale: 'en', path: 'src/locales/en.ts', exportName: 'en' },
]
const DEFAULT_LOCALE_IDENTIFIERS = ['zh-CN', 'zh', 'en', 'en-US', 'ja', 'ko'] as const
const DEFAULT_TOAST_FUNCTIONS = ['showToast', 'toast', 'notify'] as const
const DEFAULT_IGNORED_JSX_TAGS = ['code', 'pre', 'kbd', 'svg', 'style', 'script'] as const
const DEFAULT_LOCALE_DIRS = ['src/locales/'] as const
const CJK_RE = /[\u3400-\u9fff]/
const SENTENCE_LATIN_RE = /[A-Za-z]{2,}(?:\s+[A-Za-z]{2,})+/
const ERROR_OBJECT_RE = /^(?:err|error|e|apiError|axiosError|res|response)$/i
const RAW_ERROR_PROP_RE = /^(?:message|detail|error|statusText)$/

function extractPlaceholders(str: string): string[] {
  const found = new Set<string>()
  const re = /\{\{?\s*([A-Za-z0-9_.-]+)\s*\}?\}/g
  let m: RegExpExecArray | null
  while ((m = re.exec(str)) !== null) found.add(m[1]!)
  return [...found].sort()
}

/** Statically parses a TypeScript locale catalog file into a plain object using TS AST (with optional cross-file resolution). */
export function parseStaticLocaleCatalog(
  content: string,
  relPath: string,
  exportName?: string,
  absFilePath?: string,
): Record<string, unknown> | null {
  const sf = createTsSourceFile(relPath, content)
  const resolvedPath = absFilePath ?? (path.isAbsolute(relPath) && fs.existsSync(relPath) ? relPath : undefined)
  return extractStaticObjectLiteral(sf, exportName, resolvedPath ? { filePath: resolvedPath } : undefined)
}

interface CatalogCompareConfig {
  checkPlaceholderParity: boolean
  checkValueLocale: boolean
  checkZhLatin: boolean
  latinAllowlist: ReadonlySet<string>
  catalogLabel?: string
}

function compareCatalogPair(
  baseSpec: LocaleCatalogSpec,
  baseObj: Record<string, unknown>,
  targetSpec: LocaleCatalogSpec,
  targetObj: Record<string, unknown>,
  cfg: CatalogCompareConfig,
  violations: I18nViolation[],
): void {
  const baseFlat = flattenCatalog(baseObj)
  const targetFlat = flattenCatalog(targetObj)
  const allKeys = [...new Set([...Object.keys(baseFlat), ...Object.keys(targetFlat)])].sort()
  const label = `${baseSpec.path} <-> ${targetSpec.path}`
  const prefix = cfg.catalogLabel ? `[${cfg.catalogLabel}] ` : ''

  for (const key of allKeys) {
    const hasBase = Object.prototype.hasOwnProperty.call(baseFlat, key)
    const hasTarget = Object.prototype.hasOwnProperty.call(targetFlat, key)
    if (!hasBase || !hasTarget) {
      const missingSpec = hasBase ? targetSpec : baseSpec
      const presentSpec = hasBase ? baseSpec : targetSpec
      violations.push({
        rule: 'i18n-key-parity',
        file: missingSpec.path,
        message: `${prefix}Missing key "${key}" in ${missingSpec.locale} (present in ${presentSpec.locale})`,
      })
      continue
    }

    const vBase = baseFlat[key]
    const vTarget = targetFlat[key]
    if (typeof vBase !== typeof vTarget) {
      violations.push({
        rule: 'i18n-key-parity',
        file: label,
        message: `${prefix}Value type mismatch at "${key}" between ${baseSpec.locale} and ${targetSpec.locale}`,
      })
      continue
    }

    if (typeof vBase === 'string' && typeof vTarget === 'string') {
      if (cfg.checkPlaceholderParity) {
        const phBase = extractPlaceholders(vBase)
        const phTarget = extractPlaceholders(vTarget)
        if (phBase.join(',') !== phTarget.join(',')) {
          violations.push({
            rule: 'i18n-placeholder-parity',
            file: label,
            message: `${prefix}Placeholder mismatch at "${key}": ${baseSpec.locale} has [${phBase.join(', ')}], ${targetSpec.locale} has [${phTarget.join(', ')}]`,
          })
        }
      }

      if (cfg.checkValueLocale) {
        for (const [spec, value] of [
          [baseSpec, vBase],
          [targetSpec, vTarget],
        ] as const) {
          if (value.trim().length === 0) {
            violations.push({
              rule: 'i18n-value-locale-parity',
              file: spec.path,
              message: `${prefix}Empty locale string at "${key}" in ${spec.locale}`,
            })
          }
          if (/^en\b/i.test(spec.locale) && CJK_RE.test(value)) {
            violations.push({
              rule: 'i18n-value-locale-parity',
              file: spec.path,
              message: `${prefix}Untranslated CJK text found in "${spec.locale}" at key "${key}"`,
            })
          }
          if (cfg.checkZhLatin && /^zh\b/i.test(spec.locale)) {
            const stripped = value
              .replace(/\{\{?[^}]+\}?\}/g, '')
              .replace(/`[^`]+`/g, '')
              .trim()
            if (
              stripped.length > 0 &&
              !CJK_RE.test(stripped) &&
              !cfg.latinAllowlist.has(stripped) &&
              SENTENCE_LATIN_RE.test(stripped)
            ) {
              violations.push({
                rule: 'i18n-value-locale-parity',
                file: spec.path,
                message: `${prefix}Untranslated Latin prose found in "${spec.locale}" at key "${key}": "${value}"`,
              })
            }
          }
        }
      }
    }
  }
}

function expressionLooksLikeRawErrorMessage(expr: ts.Expression): boolean {
  if (ts.isPropertyAccessExpression(expr)) {
    const prop = expr.name.text
    if (RAW_ERROR_PROP_RE.test(prop)) {
      const rootText = expr.expression.getText()
      if (ERROR_OBJECT_RE.test(rootText) || /\b(?:error|err|response|data)\b/i.test(rootText)) {
        return true
      }
    }
  }
  if (ts.isBinaryExpression(expr)) {
    return expressionLooksLikeRawErrorMessage(expr.left) || expressionLooksLikeRawErrorMessage(expr.right)
  }
  if (ts.isConditionalExpression(expr)) {
    return expressionLooksLikeRawErrorMessage(expr.whenTrue) || expressionLooksLikeRawErrorMessage(expr.whenFalse)
  }
  if (ts.isCallExpression(expr) && ts.isIdentifier(expr.expression) && expr.expression.text === 'String') {
    const arg = expr.arguments[0]
    if (arg && ts.isIdentifier(arg) && ERROR_OBJECT_RE.test(arg.text)) return true
  }
  return false
}

function isToastCall(node: ts.CallExpression, toastFns: ReadonlySet<string>): boolean {
  if (ts.isIdentifier(node.expression)) {
    return toastFns.has(node.expression.text)
  }
  if (ts.isPropertyAccessExpression(node.expression) && ts.isIdentifier(node.expression.expression)) {
    return toastFns.has(node.expression.expression.text)
  }
  return false
}

export function checkI18nSourceFile(
  relPath: string,
  content: string,
  options: I18nGovernanceOptions = {},
): I18nViolation[] {
  const normalized = normalizeRelPath(relPath)
  if (!normalized.endsWith('.ts') && !normalized.endsWith('.tsx')) return []
  if (isTestOrGeneratedFile(normalized) || isExemptPath(normalized, options.exemptFiles ?? [])) return []

  const localeDirs = (options.localeDirs ?? DEFAULT_LOCALE_DIRS).map((d) => normalizeRelPath(d))
  const inLocaleDir = localeDirs.some((d) => normalized.startsWith(d))
  const localeIds = new Set(options.localeIdentifiers ?? DEFAULT_LOCALE_IDENTIFIERS)
  const toastFns = new Set(options.toastFunctions ?? DEFAULT_TOAST_FUNCTIONS)
  const ignoredJsxTags = new Set(options.ignoredJsxCopyTags ?? DEFAULT_IGNORED_JSX_TAGS)

  const forbidInlineMap = options.forbidInlineLocaleMap ?? true
  const forbidRawErrorToast = options.forbidRawApiErrorToast ?? true
  const forbidHardcodedCopy = options.forbidHardcodedJsxCopy ?? false

  const sf = createTsSourceFile(normalized, content)
  const violations: I18nViolation[] = []

  function visit(node: ts.Node, currentJsxTag: string) {
    if (forbidInlineMap && !inLocaleDir) {
      if (ts.isObjectLiteralExpression(node)) {
        const matchedLocales = new Set<string>()
        for (const prop of node.properties) {
          if (ts.isPropertyAssignment(prop)) {
            const key =
              ts.isIdentifier(prop.name) ||
              ts.isStringLiteral(prop.name) ||
              ts.isNoSubstitutionTemplateLiteral(prop.name)
                ? prop.name.text
                : null
            if (key && localeIds.has(key)) matchedLocales.add(key)
          }
        }
        if (matchedLocales.size >= 2) {
          violations.push({
            rule: 'no-inline-locale-map',
            file: normalized,
            line: lineOfNode(sf, node),
            message: `Inline locale map ({ ${[...matchedLocales].join(', ')} }) is forbidden outside locale catalogs`,
          })
        }
      }

      if (ts.isConditionalExpression(node) && ts.isBinaryExpression(node.condition)) {
        const op = node.condition.operatorToken.kind
        const isEq =
          op === ts.SyntaxKind.EqualsEqualsEqualsToken ||
          op === ts.SyntaxKind.ExclamationEqualsEqualsToken ||
          op === ts.SyntaxKind.EqualsEqualsToken ||
          op === ts.SyntaxKind.ExclamationEqualsToken
        if (isEq) {
          const leftText = node.condition.left.getText(sf)
          const rightText = node.condition.right.getText(sf)
          const hasLocaleVar =
            /\b(?:locale|lang|language)\b/i.test(leftText) || /\b(?:locale|lang|language)\b/i.test(rightText)
          const lit = ts.isStringLiteral(node.condition.right)
            ? node.condition.right.text
            : ts.isStringLiteral(node.condition.left)
              ? node.condition.left.text
              : null
          if (hasLocaleVar && lit && localeIds.has(lit)) {
            const branchHasString =
              ts.isStringLiteral(node.whenTrue) ||
              ts.isStringLiteral(node.whenFalse) ||
              ts.isNoSubstitutionTemplateLiteral(node.whenTrue) ||
              ts.isNoSubstitutionTemplateLiteral(node.whenFalse)
            if (branchHasString) {
              violations.push({
                rule: 'no-inline-locale-map',
                file: normalized,
                line: lineOfNode(sf, node),
                message: `Inline locale branch comparing against "${lit}" is forbidden; move copy to locale catalogs`,
              })
            }
          }
        }
      }
    }

    if (forbidRawErrorToast && ts.isCallExpression(node) && isToastCall(node, toastFns)) {
      for (const arg of node.arguments) {
        if (expressionLooksLikeRawErrorMessage(arg)) {
          violations.push({
            rule: 'no-raw-api-error-toast',
            file: normalized,
            line: lineOfNode(sf, node),
            message:
              'Passing raw API/exception error message directly to toast is forbidden; map errors to localized copy',
          })
          break
        }
      }
    }

    if (forbidHardcodedCopy && !inLocaleDir && ts.isJsxText(node) && !ignoredJsxTags.has(currentJsxTag)) {
      const text = node.text.trim()
      if (text.length >= 2 && /[A-Za-z\u3400-\u9fff]{2,}/.test(text)) {
        violations.push({
          rule: 'no-hardcoded-jsx-copy',
          file: normalized,
          line: lineOfNode(sf, node),
          message: `Hardcoded JSX text "${text.slice(0, 40)}" is forbidden; localize via i18n catalog`,
        })
      }
    }

    if (ts.isJsxElement(node)) {
      const tag = getJsxTagName(node.openingElement.tagName)
      ts.forEachChild(node.openingElement, (child) => visit(child, currentJsxTag))
      for (const child of node.children) visit(child, tag)
      return
    }

    ts.forEachChild(node, (child) => visit(child, currentJsxTag))
  }

  visit(sf, '')
  return violations
}

function loadAndAuditCatalogGroup(
  frontendRoot: string,
  specs: readonly LocaleCatalogSpec[],
  requireLocaleFiles: boolean,
  options: I18nGovernanceOptions,
  latinAllowlist: ReadonlySet<string>,
  violations: I18nViolation[],
  catalogLabel?: string,
): Array<{ spec: LocaleCatalogSpec; obj: Record<string, unknown> }> {
  const loaded: Array<{ spec: LocaleCatalogSpec; obj: Record<string, unknown> }> = []
  const prefix = catalogLabel ? `[${catalogLabel}] ` : ''

  for (const spec of specs) {
    const rel = normalizeRelPath(spec.path)
    const abs = path.join(frontendRoot, rel)
    if (!fs.existsSync(abs)) {
      if (requireLocaleFiles) {
        violations.push({
          rule: 'i18n-key-parity',
          file: rel,
          message: `${prefix}Missing required locale file "${spec.path}" for locale "${spec.locale}"`,
        })
      }
      continue
    }
    const parsed = parseStaticLocaleCatalog(fs.readFileSync(abs, 'utf8'), rel, spec.exportName, abs)
    if (!parsed) {
      violations.push({
        rule: 'i18n-key-parity',
        file: rel,
        message: `${prefix}Unable to statically parse exported locale object${spec.exportName ? ` "${spec.exportName}"` : ''} in ${rel}`,
      })
    } else {
      loaded.push({ spec: { ...spec, path: rel }, obj: parsed })
    }
  }

  if (loaded.length >= 2) {
    const cfg: CatalogCompareConfig = {
      checkPlaceholderParity: options.checkPlaceholderParity ?? true,
      checkValueLocale: options.checkValueLocaleParity ?? true,
      checkZhLatin: options.checkZhUntranslatedLatin ?? false,
      latinAllowlist,
      catalogLabel,
    }
    for (let i = 1; i < loaded.length; i += 1) {
      compareCatalogPair(loaded[0]!.spec, loaded[0]!.obj, loaded[i]!.spec, loaded[i]!.obj, cfg, violations)
    }
  }

  return loaded
}

export function checkI18nGovernance(frontendRoot: string, options: I18nGovernanceOptions = {}): I18nViolation[] {
  const violations: I18nViolation[] = []
  const latinAllowlist = new Set<string>([...DEFAULT_ZH_LATIN_ALLOWLIST, ...(options.latinAllowlist ?? [])])
  const requireFiles = options.requireLocaleFiles ?? false
  const loaded = loadAndAuditCatalogGroup(
    frontendRoot,
    options.localeFiles ?? DEFAULT_LOCALE_SPECS,
    requireFiles,
    options,
    latinAllowlist,
    violations,
  )

  for (const extra of options.additionalCatalogs ?? []) {
    loadAndAuditCatalogGroup(
      frontendRoot,
      extra.localeFiles,
      extra.requireLocaleFiles ?? requireFiles,
      options,
      latinAllowlist,
      violations,
      extra.label,
    )
  }

  if (options.snapshotPath) violations.push(...checkI18nSnapshotParity(frontendRoot, loaded, options))
  if (options.presentationParity)
    violations.push(...checkPresentationParity(frontendRoot, loaded, options.presentationParity))
  if (options.compactBudgets && loaded.length > 0)
    violations.push(...checkCompactMessageBudgets(loaded, options.compactBudgets))
  if (options.checkUnusedKeys && loaded.length > 0)
    violations.push(...checkUnusedI18nKeys(frontendRoot, loaded, options))

  const files = collectScopedFiles(frontendRoot, 'src', { extensions: ['.ts', '.tsx'], files: options.files })
  for (const abs of files) {
    const rel = normalizeRelPath(path.relative(frontendRoot, abs))
    violations.push(...checkI18nSourceFile(rel, fs.readFileSync(abs, 'utf8'), options))
  }

  return violations
}
