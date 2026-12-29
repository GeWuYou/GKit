import fs from 'node:fs'
import path from 'node:path'
import ts from 'typescript'
import { createTsSourceFile, extractAttributeStringFragments, lineOfNode } from './astUtils.js'
import {
  collectScopedFiles,
  isExemptPath,
  isTestOrGeneratedFile,
  normalizeRelPath,
  type ScopedCheckOptions,
} from './shared.js'

export type UtilityExtractionRuleId = 'dynamic-utility-concat' | 'dead-breakpoint-prefix'

export interface UtilityExtractionViolation {
  rule: UtilityExtractionRuleId
  file: string
  line: number
  message: string
}

export interface UtilityExtractionGovernanceOptions extends ScopedCheckOptions {
  /**
   * Optional list of forbidden/dead breakpoint prefixes (e.g. `['sm', 'md', 'lg', '2xl']`
   * for projects using custom breakpoints like `s:`, `m:`, `l:`, `xl:`). Defaults to `[]`.
   */
  forbiddenBreakpoints?: readonly string[]
  /** Enable detection of dynamically concatenated/interpolated utility prefixes. Defaults to `true`. */
  checkDynamicConcat?: boolean
}

const CLASS_CONTEXT_UTILITY_TAIL_RE =
  /(?:^|\s)(?:[a-z0-9-]+:)*(?:p[trblxyse]?|m[trblxyse]?|gap(?:-[xy])?|space-[xy]|text|bg|border(?:-[trblxyse])?|rounded(?:-[trblxyse])?|w|h|size|min-w|max-w|min-h|max-h|leading|tracking|shadow|font|opacity|z|duration|delay|ease|animate|transition|filter|blur|backdrop|outline|ring|grid-cols|grid-rows|col-span|row-span|fill|stroke|from|via|to|top|right|bottom|left|inset(?:-[xy])?)-$/u

const UNAMBIGUOUS_UTILITY_TAIL_RE =
  /(?:(?:\s|[a-z0-9-]+:)(?:p[trblxyse]?|m[trblxyse]?|w|h|z)|(?:^|\s)(?:[a-z0-9-]+:)*(?:gap(?:-[xy])?|space-[xy]|text|bg|border(?:-[trblxyse])?|rounded(?:-[trblxyse])?|min-w|max-w|min-h|max-h|leading|tracking|shadow|opacity|duration|delay|animate|transition|backdrop|outline|ring|grid-cols|grid-rows|col-span|row-span))-$/u

const UTILITY_TOKEN_SHAPE_RE = /^[!a-zA-Z0-9_:[\]()/.<-]+$/u

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function buildDeadBreakpointRe(breakpoints: readonly string[]): RegExp | null {
  const cleaned = breakpoints.map((b) => b.trim().replace(/:$/, '')).filter(Boolean)
  if (cleaned.length === 0) return null
  const joined = cleaned.map(escapeRegExp).join('|')
  return new RegExp(`(?:^|:)(?:max-|<)?(${joined}):[\\w![(-]`, 'u')
}

function isModuleSpecifierNode(node: ts.Node): boolean {
  const parent = node.parent
  if (!parent) return false
  return (
    (ts.isImportDeclaration(parent) && parent.moduleSpecifier === node) ||
    (ts.isExportDeclaration(parent) && parent.moduleSpecifier === node) ||
    (ts.isExternalModuleReference(parent) && parent.expression === node)
  )
}

function isInsideClassContext(node: ts.Node): boolean {
  let cur: ts.Node | undefined = node.parent
  while (cur) {
    if (ts.isJsxAttribute(cur) && ts.isIdentifier(cur.name)) {
      const attrName = cur.name.text
      if (
        attrName === 'className' ||
        attrName === 'class' ||
        attrName.endsWith('ClassName') ||
        attrName.endsWith('Class')
      ) {
        return true
      }
    }
    if (ts.isCallExpression(cur) && ts.isIdentifier(cur.expression)) {
      const fnName = cur.expression.text
      if (
        fnName === 'cn' ||
        fnName === 'clsx' ||
        fnName === 'twMerge' ||
        fnName === 'cva' ||
        fnName === 'cx' ||
        fnName === 'classNames'
      ) {
        return true
      }
    }
    if (ts.isVariableDeclaration(cur) && ts.isIdentifier(cur.name) && /(?:class|cls|classes)$/i.test(cur.name.text)) {
      return true
    }
    if (ts.isPropertyAssignment(cur) && ts.isIdentifier(cur.name) && /(?:class|cls|classes)$/i.test(cur.name.text)) {
      return true
    }
    cur = cur.parent
  }
  return false
}

function matchUtilityPrefixTail(text: string, inClassCtx: boolean): string | null {
  const re = inClassCtx ? CLASS_CONTEXT_UTILITY_TAIL_RE : UNAMBIGUOUS_UTILITY_TAIL_RE
  const match = text.match(re)
  return match ? match[0].trim() : null
}

export function checkUtilityExtractionFile(
  relPath: string,
  content: string,
  options: UtilityExtractionGovernanceOptions = {},
): UtilityExtractionViolation[] {
  const normalized = normalizeRelPath(relPath)
  if (!/\.(?:[cm]?[jt]sx?)$/.test(normalized)) return []
  if (isTestOrGeneratedFile(normalized) || isExemptPath(normalized, options.exemptFiles ?? [])) return []

  const checkDynamic = options.checkDynamicConcat ?? true
  const deadBpRe = buildDeadBreakpointRe(options.forbiddenBreakpoints ?? [])
  if (!checkDynamic && !deadBpRe) return []

  const sf = createTsSourceFile(normalized, content)
  const violations: UtilityExtractionViolation[] = []
  const seenDeadBp = new Set<string>()

  function scanTokensForDeadBreakpoint(text: string, line: number) {
    if (!deadBpRe) return
    for (const token of text.split(/\s+/u)) {
      if (!token || !UTILITY_TOKEN_SHAPE_RE.test(token)) continue
      const match = deadBpRe.exec(token)
      if (match) {
        const key = `${line}:${token}`
        if (seenDeadBp.has(key)) continue
        seenDeadBp.add(key)
        violations.push({
          rule: 'dead-breakpoint-prefix',
          file: normalized,
          line,
          message: `Forbidden/dead breakpoint prefix "${match[1]}:" in utility "${token}"; use configured project breakpoints`,
        })
      }
    }
  }

  function visit(node: ts.Node) {
    if (checkDynamic) {
      if (ts.isTemplateExpression(node)) {
        const inClassCtx = isInsideClassContext(node)
        const parts = [node.head.text, ...node.templateSpans.slice(0, -1).map((s) => s.literal.text)]
        let matchedPrefix: string | null = null
        for (const part of parts) {
          matchedPrefix = matchUtilityPrefixTail(part, inClassCtx)
          if (matchedPrefix) break
        }
        if (matchedPrefix) {
          violations.push({
            rule: 'dynamic-utility-concat',
            file: normalized,
            line: lineOfNode(sf, node),
            message: `Dynamic utility interpolation starting with "${matchedPrefix}" cannot be statically extracted; use complete literal class alternatives`,
          })
        }
      }

      if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.PlusToken) {
        const left = node.left
        if (
          (ts.isStringLiteral(left) || ts.isNoSubstitutionTemplateLiteral(left)) &&
          !ts.isStringLiteral(node.right) &&
          !ts.isNoSubstitutionTemplateLiteral(node.right)
        ) {
          const matchedPrefix = matchUtilityPrefixTail(left.text, isInsideClassContext(node))
          if (matchedPrefix) {
            violations.push({
              rule: 'dynamic-utility-concat',
              file: normalized,
              line: lineOfNode(sf, node),
              message: `Dynamic utility concatenation with "${matchedPrefix}" cannot be statically extracted; use complete literal class alternatives`,
            })
          }
        }
      }
    }

    if (deadBpRe) {
      if (
        ts.isJsxAttribute(node) &&
        ts.isIdentifier(node.name) &&
        (node.name.text === 'className' || node.name.text === 'class' || node.name.text.endsWith('ClassName'))
      ) {
        const line = lineOfNode(sf, node)
        for (const fragment of extractAttributeStringFragments(node)) {
          scanTokensForDeadBreakpoint(fragment, line)
        }
      } else if (
        (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) &&
        !isModuleSpecifierNode(node) &&
        isInsideClassContext(node)
      ) {
        scanTokensForDeadBreakpoint(node.text, lineOfNode(sf, node))
      }
    }

    ts.forEachChild(node, visit)
  }

  visit(sf)
  return violations
}

export function checkUtilityExtractionGovernance(
  frontendRoot: string,
  options: UtilityExtractionGovernanceOptions = {},
): UtilityExtractionViolation[] {
  const files = collectScopedFiles(frontendRoot, 'src', {
    extensions: ['.ts', '.tsx', '.js', '.jsx'],
    files: options.files,
  })
  const violations: UtilityExtractionViolation[] = []
  for (const abs of files) {
    const rel = normalizeRelPath(path.relative(frontendRoot, abs))
    violations.push(...checkUtilityExtractionFile(rel, fs.readFileSync(abs, 'utf8'), options))
  }
  return violations
}
