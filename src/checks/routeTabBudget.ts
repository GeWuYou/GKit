import fs from 'node:fs'
import path from 'node:path'
import ts from 'typescript'
import { createTsSourceFile, getStaticStringLiteral, lineOfNode } from './astUtils.js'
import {
  collectScopedFiles,
  isExemptPath,
  isTestOrGeneratedFile,
  normalizeRelPath,
  type ScopedCheckOptions,
} from './shared.js'

export type RouteTabBudgetRuleId = 'route-tab-budget-missing' | 'route-tab-budget-wrong-category'

export interface RouteTabBudgetViolation {
  rule: RouteTabBudgetRuleId
  file: string
  line?: number
  message: string
}

export interface ExtractedRouteTitleKey {
  readonly key: string
  readonly property: string
  readonly line: number
}

export interface RouteTabBudgetOptions extends ScopedCheckOptions {
  /**
   * Relative file paths or glob patterns declaring route records (e.g. `['src/app/routes.ts']`).
   * Strictly opt-in: when omitted or empty, `checkRouteTabBudgetGovernance` returns `[]`.
   */
  routeFiles?: readonly string[]
  /** Object property or JSX attribute names holding route title i18n keys. Defaults to `['titleKey']`. */
  titleKeyProperties?: readonly string[]
  /** Expected budget category name in `keyCategories`. Defaults to `'tab'`. */
  expectedCategory?: string
  /** Map from i18n key to compact budget category (defaults to `i18n.compactBudgets.keyCategories` via CLI). */
  keyCategories?: Readonly<Record<string, string>>
  /** Optional key prefixes limiting which extracted keys are required to carry `expectedCategory`. */
  keyPrefixAllowlist?: readonly string[]
  /** Specific keys exempted from the route tab budget requirement. */
  ignoredKeys?: readonly string[]
}

const DEFAULT_TITLE_KEY_PROPERTIES: readonly string[] = ['titleKey']
const DEFAULT_EXPECTED_CATEGORY = 'tab'

function getPropertyAssignmentName(name: ts.PropertyName): string | null {
  if (ts.isIdentifier(name) || ts.isStringLiteral(name) || ts.isNoSubstitutionTemplateLiteral(name)) {
    return name.text
  }
  return null
}

/**
 * Statically extracts string-literal route `titleKey` declarations from a TS/TSX/JS/JSX source file.
 */
export function extractRouteTitleKeys(
  relPath: string,
  content: string,
  titleKeyProperties: readonly string[] = DEFAULT_TITLE_KEY_PROPERTIES,
): ExtractedRouteTitleKey[] {
  const propNames = new Set(titleKeyProperties)
  if (propNames.size === 0) return []

  const sf = createTsSourceFile(normalizeRelPath(relPath), content)
  const found: ExtractedRouteTitleKey[] = []

  const visit = (node: ts.Node): void => {
    if (ts.isPropertyAssignment(node)) {
      const prop = getPropertyAssignmentName(node.name)
      if (prop && propNames.has(prop)) {
        const value = getStaticStringLiteral(node.initializer)
        if (value && value.trim().length > 0) {
          found.push({ key: value.trim(), property: prop, line: lineOfNode(sf, node) })
        }
      }
    } else if (ts.isJsxAttribute(node) && ts.isIdentifier(node.name) && propNames.has(node.name.text)) {
      const value =
        node.initializer && ts.isStringLiteral(node.initializer)
          ? node.initializer.text
          : node.initializer && ts.isJsxExpression(node.initializer)
            ? getStaticStringLiteral(node.initializer.expression)
            : null
      if (value && value.trim().length > 0) {
        found.push({ key: value.trim(), property: node.name.text, line: lineOfNode(sf, node) })
      }
    }
    ts.forEachChild(node, visit)
  }

  visit(sf)
  return found.sort((a, b) => a.line - b.line || a.key.localeCompare(b.key))
}

/**
 * Verifies every declared route `titleKey` in a single file is registered in `keyCategories`
 * under `expectedCategory` (default `'tab'`).
 */
export function checkRouteTabBudgetFile(
  relPath: string,
  content: string,
  options: RouteTabBudgetOptions = {},
): RouteTabBudgetViolation[] {
  const normalized = normalizeRelPath(relPath)
  if (!/\.(?:[cm]?[jt]sx?)$/.test(normalized)) return []
  if (isTestOrGeneratedFile(normalized) || isExemptPath(normalized, options.exemptFiles ?? [])) return []

  const titleKeyProperties = options.titleKeyProperties ?? DEFAULT_TITLE_KEY_PROPERTIES
  const expectedCategory = options.expectedCategory ?? DEFAULT_EXPECTED_CATEGORY
  const keyCategories = options.keyCategories ?? {}
  const ignoredKeys = new Set(options.ignoredKeys ?? [])
  const prefixes = options.keyPrefixAllowlist ?? []

  const extracted = extractRouteTitleKeys(normalized, content, titleKeyProperties)
  const violations: RouteTabBudgetViolation[] = []

  for (const entry of extracted) {
    if (ignoredKeys.has(entry.key)) continue
    if (prefixes.length > 0 && !prefixes.some((prefix) => entry.key.startsWith(prefix))) continue

    if (!Object.prototype.hasOwnProperty.call(keyCategories, entry.key)) {
      violations.push({
        rule: 'route-tab-budget-missing',
        file: normalized,
        line: entry.line,
        message: `Route ${entry.property} "${entry.key}" is not registered in i18n.compactBudgets.keyCategories as "${expectedCategory}"`,
      })
    } else if (keyCategories[entry.key] !== expectedCategory) {
      violations.push({
        rule: 'route-tab-budget-wrong-category',
        file: normalized,
        line: entry.line,
        message: `Route ${entry.property} "${entry.key}" is registered under compact budget category "${keyCategories[entry.key]}" instead of "${expectedCategory}"`,
      })
    }
  }

  return violations
}

/**
 * Opt-in governance check verifying every declared route `titleKey` in configured `routeFiles`
 * is registered in `i18n.compactBudgets` under `'tab'` (or `expectedCategory`).
 */
export function checkRouteTabBudgetGovernance(
  frontendRoot: string,
  options: RouteTabBudgetOptions = {},
): RouteTabBudgetViolation[] {
  const routeFiles = options.routeFiles ?? []
  if (routeFiles.length === 0) return []

  const exactFiles: string[] = []
  const globPatterns: string[] = []
  for (const entry of routeFiles) {
    const clean = normalizeRelPath(entry)
    if (!clean) continue
    if (clean.includes('*') || clean.includes('?') || clean.endsWith('/')) {
      globPatterns.push(clean)
    } else {
      exactFiles.push(clean)
    }
  }

  const scopeSet = options.files ? new Set(options.files.map(normalizeRelPath)) : null
  const targets = new Set<string>()

  for (const rel of exactFiles) {
    if (scopeSet && !scopeSet.has(rel)) continue
    const abs = path.join(frontendRoot, rel)
    if (fs.existsSync(abs) && fs.statSync(abs).isFile()) {
      targets.add(abs)
    }
  }

  if (globPatterns.length > 0) {
    const candidates = collectScopedFiles(frontendRoot, '', {
      extensions: ['.ts', '.tsx', '.js', '.jsx', '.mts', '.cts'],
      files: options.files,
    })
    for (const abs of candidates) {
      const rel = normalizeRelPath(path.relative(frontendRoot, abs))
      if (isExemptPath(rel, globPatterns)) {
        targets.add(abs)
      }
    }
  }

  const violations: RouteTabBudgetViolation[] = []
  for (const abs of [...targets].sort()) {
    const rel = normalizeRelPath(path.relative(frontendRoot, abs))
    violations.push(...checkRouteTabBudgetFile(rel, fs.readFileSync(abs, 'utf8'), options))
  }

  return violations
}
