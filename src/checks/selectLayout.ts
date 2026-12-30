import fs from 'node:fs'
import path from 'node:path'
import ts from 'typescript'
import { createTsSourceFile, extractAttributeStringFragments, getStaticStringLiteral, lineOfNode } from './astUtils.js'
import { collectScopedFiles, isExemptPath, normalizeRelPath, type ScopedCheckOptions } from './shared.js'

export interface SelectLayoutViolation {
  rule: 'missing-or-invalid-layout' | 'unbounded-width-class' | 'unbounded-inline-style'
  file: string
  line: number
  message: string
}

export interface SelectLayoutGovernanceOptions extends ScopedCheckOptions {
  /** Directory names to skip during scanning. */
  skipDirs?: readonly string[]
  /** Select component JSX tag names to audit. Defaults to `['AppSelect']`. */
  componentNames?: readonly string[]
}

const VALID_LAYOUTS = new Set(['compact', 'field', 'inline'])
const UNBOUNDED_CLASS_RE =
  /(?:^|\s)(?:[a-z0-9-]+:)*(w-full|max-w-none|max-w-full|flex-1|grow|basis-full|(?:w|inline-size)-\[min\(100%,[^\]]+\)\])(?=\s|$)/

function isValidLayoutAttribute(attr: ts.JsxAttribute): boolean {
  if (!attr.initializer) return false
  if (ts.isStringLiteral(attr.initializer)) {
    return VALID_LAYOUTS.has(attr.initializer.text)
  }
  if (ts.isJsxExpression(attr.initializer)) {
    const expr = attr.initializer.expression
    if (!expr) return false
    if (
      expr.kind === ts.SyntaxKind.UndefinedKeyword ||
      expr.kind === ts.SyntaxKind.NullKeyword ||
      (ts.isIdentifier(expr) && expr.text === 'undefined')
    ) {
      return false
    }
    const staticVal = getStaticStringLiteral(expr)
    if (staticVal !== null) {
      return VALID_LAYOUTS.has(staticVal)
    }
    if (ts.isConditionalExpression(expr)) {
      const left = getStaticStringLiteral(expr.whenTrue)
      const right = getStaticStringLiteral(expr.whenFalse)
      if (left !== null && !VALID_LAYOUTS.has(left)) return false
      if (right !== null && !VALID_LAYOUTS.has(right)) return false
    }
    // Dynamic expression (e.g. layout={layout} or layout={props.layout}): accept unless statically invalid.
    return true
  }
  return false
}

const UNBOUNDED_INLINE_STYLE_VALUE_RE = /^(?:100%|100vw|min\(\s*100%\s*,)/i

function hasUnboundedInlineStyle(expr: ts.Expression, sf: ts.SourceFile): boolean {
  if (ts.isParenthesizedExpression(expr) || ts.isAsExpression(expr) || ts.isSatisfiesExpression(expr)) {
    return hasUnboundedInlineStyle(expr.expression, sf)
  }
  if (ts.isObjectLiteralExpression(expr)) {
    for (const prop of expr.properties) {
      if (!ts.isPropertyAssignment(prop)) continue
      const key = ts.isIdentifier(prop.name) || ts.isStringLiteral(prop.name) ? prop.name.text : null
      if (key !== 'width' && key !== 'minWidth' && key !== 'inlineSize' && key !== 'minInlineSize') continue
      const val = getStaticStringLiteral(prop.initializer)
      if (val && UNBOUNDED_INLINE_STYLE_VALUE_RE.test(val.trim())) return true
    }
    return false
  }
  return /\b(width|minWidth|inlineSize|minInlineSize)\s*:\s*['"](?:100%|100vw|min\(\s*100%\s*,)/i.test(expr.getText(sf))
}

function auditSelectElement(
  node: ts.JsxOpeningLikeElement,
  sf: ts.SourceFile,
  relPath: string,
  tagName: string,
  violations: SelectLayoutViolation[],
): void {
  const line = lineOfNode(sf, node)
  let layoutAttr: ts.JsxAttribute | undefined

  for (const prop of node.attributes.properties) {
    if (!ts.isJsxAttribute(prop) || !ts.isIdentifier(prop.name)) continue
    const attrName = prop.name.text
    if (attrName === 'layout') {
      layoutAttr = prop
      continue
    }
    if (attrName === 'className' || attrName === 'triggerClassName') {
      const fragments = extractAttributeStringFragments(prop)
      for (const fragment of fragments) {
        const match = fragment.match(UNBOUNDED_CLASS_RE)
        if (match) {
          violations.push({
            rule: 'unbounded-width-class',
            file: relPath,
            line,
            message: `<${tagName}> ${attrName} must not use unbounded width class "${match[1]}". Use layout="compact" | "field" | "inline".`,
          })
          break
        }
      }
      continue
    }
    if (
      attrName === 'style' &&
      prop.initializer &&
      ts.isJsxExpression(prop.initializer) &&
      prop.initializer.expression &&
      hasUnboundedInlineStyle(prop.initializer.expression, sf)
    ) {
      violations.push({
        rule: 'unbounded-inline-style',
        file: relPath,
        line,
        message: `<${tagName}> style must not set unbounded width/inlineSize (100% or min(100%, ...)); use explicit inline-size with max-inline-size: 100% or layout prop.`,
      })
    }
  }

  if (!layoutAttr || !isValidLayoutAttribute(layoutAttr)) {
    violations.push({
      rule: 'missing-or-invalid-layout',
      file: relPath,
      line,
      message: `<${tagName}> requires an explicit layout prop ("compact" | "field" | "inline").`,
    })
  }
}

export function auditSelectLayoutSource(
  source: string,
  relPath: string,
  options: Pick<SelectLayoutGovernanceOptions, 'exemptFiles' | 'componentNames'> = {},
): SelectLayoutViolation[] {
  const normalized = normalizeRelPath(relPath)
  if (isExemptPath(normalized, options.exemptFiles ?? [])) return []

  const names = new Set(options.componentNames ?? ['AppSelect'])
  const sf = createTsSourceFile(normalized, source)
  const violations: SelectLayoutViolation[] = []

  function visit(node: ts.Node) {
    if (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) {
      const tagName = node.tagName.getText(sf)
      if (names.has(tagName)) {
        auditSelectElement(node, sf, normalized, tagName, violations)
      }
    }
    ts.forEachChild(node, visit)
  }

  visit(sf)
  return violations
}

export function runSelectLayoutGovernance(
  frontendRoot: string,
  options: SelectLayoutGovernanceOptions = {},
): SelectLayoutViolation[] {
  const files = collectScopedFiles(frontendRoot, 'src', {
    extensions: ['.tsx'],
    skipDirs: options.skipDirs,
    files: options.files,
  })
  const violations: SelectLayoutViolation[] = []
  for (const file of files) {
    const rel = normalizeRelPath(path.relative(frontendRoot, file))
    violations.push(...auditSelectLayoutSource(fs.readFileSync(file, 'utf8'), rel, options))
  }
  return violations
}
