import fs from 'node:fs'
import path from 'node:path'
import ts from 'typescript'
import { getJsxAttribute, getJsxTagName, getStaticStringLiteral, lineOfNode } from './astUtils.js'

export type GovernanceRuleId =
  | 'i18n-key-parity'
  | 'datetime-locale-helper'
  | 'no-static-logo-img'
  | 'no-native-select'
  | 'no-native-controls'
  | 'no-native-dialogs'
  | 'no-hardcoded-a11y-or-toast'
  | 'table-mobile-fallback'
  | 'no-raw-table-in-modules'
  | 'shared-pagination-only'
  | 'no-raw-hex-in-modules'
  | 'document-lang-sync'
  | 'no-explicit-any'
  | 'a11y-button-img-guard'
  | 'no-direct-fetch-in-modules'
  | 'no-badge-raw-truncate'
  | 'no-unclipped-table-cell-max-width'
  | 'no-dangling-tailwind-variant'

export interface GovernanceViolation {
  rule: GovernanceRuleId
  file: string
  line?: number
  message: string
}

function isPlainObject(val: unknown): val is Record<string, unknown> {
  return typeof val === 'object' && val !== null && !Array.isArray(val)
}

function extractPlaceholders(str: string): string[] {
  const found = new Set<string>()
  const re = /\{([A-Za-z0-9_]+)\}/g
  let match: RegExpExecArray | null
  while ((match = re.exec(str)) !== null) found.add(match[1])
  return [...found].sort()
}

export function checkI18nParity(
  zhObj: Record<string, unknown>,
  enObj: Record<string, unknown>,
  fileLabel = 'src/locales/{zh-CN,en}.ts',
): GovernanceViolation[] {
  const violations: GovernanceViolation[] = []

  function walk(a: Record<string, unknown>, b: Record<string, unknown>, prefix: string) {
    const keys = new Set([...Object.keys(a), ...Object.keys(b)])
    for (const key of [...keys].sort()) {
      const fullKey = prefix ? `${prefix}.${key}` : key
      const hasA = Object.prototype.hasOwnProperty.call(a, key)
      const hasB = Object.prototype.hasOwnProperty.call(b, key)
      if (!hasA) {
        violations.push({
          rule: 'i18n-key-parity',
          file: fileLabel,
          message: `Missing key "${fullKey}" in zh-CN.ts (present in en.ts)`,
        })
        continue
      }
      if (!hasB) {
        violations.push({
          rule: 'i18n-key-parity',
          file: fileLabel,
          message: `Missing key "${fullKey}" in en.ts (present in zh-CN.ts)`,
        })
        continue
      }
      const valA = a[key]
      const valB = b[key]
      if (isPlainObject(valA) && isPlainObject(valB)) {
        walk(valA, valB, fullKey)
      } else if (typeof valA === 'string' && typeof valB === 'string') {
        const phA = extractPlaceholders(valA)
        const phB = extractPlaceholders(valB)
        if (phA.join(',') !== phB.join(',')) {
          violations.push({
            rule: 'i18n-key-parity',
            file: fileLabel,
            message: `Placeholder mismatch at "${fullKey}": zh-CN has [${phA.join(', ')}], en has [${phB.join(', ')}]`,
          })
        }
      } else if (typeof valA !== typeof valB || isPlainObject(valA) !== isPlainObject(valB)) {
        violations.push({
          rule: 'i18n-key-parity',
          file: fileLabel,
          message: `Type mismatch at "${fullKey}" between zh-CN.ts and en.ts`,
        })
      }
    }
  }

  walk(zhObj, enObj, '')
  return violations
}

export function lineNumberAt(content: string, index: number): number {
  let line = 1
  for (let i = 0; i < index && i < content.length; i += 1) {
    if (content.charCodeAt(i) === 10) line += 1
  }
  return line
}

export function findSingleArgFormatRelativeTimeCalls(content: string): number[] {
  const lines: number[] = []
  const re = /\bformatRelativeTime\s*\(/g
  let match: RegExpExecArray | null
  while ((match = re.exec(content)) !== null) {
    const startIdx = match.index
    const before = content.slice(Math.max(0, startIdx - 20), startIdx)
    if (/\bfunction\s+$/.test(before)) continue

    let idx = re.lastIndex
    let depth = 1
    let topLevelCommas = 0
    let hasContent = false
    let quote: string | null = null

    while (idx < content.length && depth > 0) {
      const ch = content[idx]
      if (quote) {
        if (ch === '\\') {
          idx += 2
          continue
        }
        if (ch === quote) quote = null
      } else if (ch === "'" || ch === '"' || ch === '`') {
        quote = ch
        hasContent = true
      } else if (ch === '(' || ch === '[' || ch === '{') {
        depth += 1
        hasContent = true
      } else if (ch === ')' || ch === ']' || ch === '}') {
        depth -= 1
      } else if (ch === ',' && depth === 1) {
        topLevelCommas += 1
      } else if (!/\s/.test(ch)) {
        hasContent = true
      }
      idx += 1
    }

    if (depth === 0 && hasContent && topLevelCommas === 0) {
      lines.push(lineNumberAt(content, startIdx))
    }
  }
  return lines
}

export function collectTsSourceFiles(dir: string): string[] {
  const results: string[] = []
  if (!fs.existsSync(dir)) return results
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name)
    if (entry.isDirectory()) results.push(...collectTsSourceFiles(fullPath))
    else if (entry.isFile() && /\.(ts|tsx)$/.test(entry.name)) results.push(fullPath)
  }
  return results.sort()
}

export function matchesAnyPath(relPath: string, patterns: readonly string[]): boolean {
  return patterns.some((entry) => {
    const clean = entry.replace(/\\/g, '/')
    if (clean.endsWith('/')) {
      return relPath.startsWith(clean) || relPath.includes(`/${clean}`)
    }
    return relPath === clean || relPath.endsWith(`/${clean}`) || relPath.endsWith(clean)
  })
}

const DANGLING_VARIANT_RE =
  /(?:^|\s)(?:(?:sm|md|lg|xl|2xl|dark|hover|focus|focus-visible|focus-within|active|disabled|visited|checked|first|last|odd|even|open|motion-safe|motion-reduce|print|rtl|ltr|placeholder|before|after|selection|file|marker|backdrop)|(?:group|peer)(?:-[a-z0-9-]+)?|(?:aria|data)-\[[^\]]+\]|(?:max|min)-(?:sm|md|lg|xl|2xl)):\s/
const BADGE_TRUNCATE_RE = /(?:^|\s)(?:[a-z0-9[\]_-]+:)*truncate(?:\s|$)/

function collectStaticStringsFromExpression(expr: ts.Expression | undefined): string[] {
  if (!expr) return []
  const direct = getStaticStringLiteral(expr)
  if (direct !== null) return [direct]
  if (ts.isCallExpression(expr)) {
    const out: string[] = []
    for (const arg of expr.arguments) {
      out.push(...collectStaticStringsFromExpression(arg))
    }
    return out
  }
  if (ts.isConditionalExpression(expr)) {
    return [...collectStaticStringsFromExpression(expr.whenTrue), ...collectStaticStringsFromExpression(expr.whenFalse)]
  }
  if (ts.isBinaryExpression(expr)) {
    return [...collectStaticStringsFromExpression(expr.left), ...collectStaticStringsFromExpression(expr.right)]
  }
  return []
}

function getAttrStaticStrings(attributes: ts.JsxAttributes, name: string): string[] {
  const attr = getJsxAttribute(attributes, name)
  if (!attr?.initializer) return []
  if (ts.isStringLiteral(attr.initializer)) return [attr.initializer.text]
  if (ts.isJsxExpression(attr.initializer)) {
    return collectStaticStringsFromExpression(attr.initializer.expression)
  }
  return []
}

function getPropertyNameText(name: ts.PropertyName): string | null {
  if (ts.isIdentifier(name) || ts.isStringLiteral(name) || ts.isNumericLiteral(name)) {
    return name.text
  }
  return null
}

/**
 * AST layout hygiene checks guarding against broken inline-flex Badge truncation,
 * unclipped table cell `max-w-*` column bleed, and dangling Tailwind responsive prefixes.
 */
export function inspectLayoutHygieneAst(
  sf: ts.SourceFile,
  normalized: string,
  push: (violation: GovernanceViolation) => void,
): void {
  function visit(node: ts.Node): void {
    if (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) {
      const tag = getJsxTagName(node.tagName)
      const line = lineOfNode(sf, node)
      const classStrings = getAttrStaticStrings(node.attributes, 'className')

      if (tag === 'Badge') {
        const hasRawTruncate = classStrings.some((cls) => BADGE_TRUNCATE_RE.test(cls))
        if (hasRawTruncate) {
          push({
            rule: 'no-badge-raw-truncate',
            file: normalized,
            line,
            message:
              'Avoid raw "truncate" (or variant-prefixed truncate) in <Badge className="..."> (ellipsis fails on inline-flex); use <Badge truncate /> instead',
          })
        }
      }

      if (classStrings.some((cls) => DANGLING_VARIANT_RE.test(cls))) {
        push({
          rule: 'no-dangling-tailwind-variant',
          file: normalized,
          line,
          message:
            'Dangling Tailwind variant prefix (e.g. "sm: ", "hover: ", "dark: ") found in className; remove or complete it',
        })
      }
    }

    if (ts.isPropertyAssignment(node) && getPropertyNameText(node.name) === 'cellClassName') {
      const values = collectStaticStringsFromExpression(node.initializer)
      const combined = values.join(' ')
      if (/\bmax-w-/.test(combined) && !/\boverflow-(?:hidden|clip|x-clip|x-hidden)\b/.test(combined)) {
        push({
          rule: 'no-unclipped-table-cell-max-width',
          file: normalized,
          line: lineOfNode(sf, node),
          message:
            'Table cellClassName with max-w-* must pair with overflow-x-clip/overflow-hidden or constrain an inner min-w-0 wrapper to prevent cross-column bleed',
        })
      }
    }

    ts.forEachChild(node, visit)
  }

  visit(sf)
}
