import fs from 'node:fs'
import path from 'node:path'
import ts from 'typescript'
import {
  createTsSourceFile,
  extractAttributeStringFragments,
  getJsxAttribute,
  getJsxTagName,
  getStaticStringLiteral,
  lineOfNode,
} from './astUtils.js'
import {
  collectScopedFiles,
  isExemptPath,
  isTestOrGeneratedFile,
  normalizeRelPath,
  type ScopedCheckOptions,
} from './shared.js'

export type ButtonLayoutRuleId = 'unintended-button-stretch' | 'refresh-actions-child-hygiene'

export interface ButtonLayoutViolation {
  rule: ButtonLayoutRuleId
  file: string
  line: number
  message: string
}

export interface ButtonLayoutGovernanceOptions extends ScopedCheckOptions {
  /** Button JSX tag names inspected for accidental full-width stretch. Defaults to `['button', 'Button', 'AppButton']`. */
  buttonTags?: readonly string[]
  /** Refresh-actions toolbar tag names checked for direct child hygiene. Defaults to `['AppRefreshActions']`. */
  refreshActionsTags?: readonly string[]
  /** Explicit `data-action-layout` values permitting stretched buttons. Defaults to `['block', 'tile']`. */
  allowedActionLayouts?: readonly string[]
}

const DEFAULT_BUTTON_TAGS = ['button', 'Button', 'AppButton'] as const
const DEFAULT_REFRESH_ACTIONS_TAGS = ['AppRefreshActions'] as const
const DEFAULT_ALLOWED_LAYOUTS = ['block', 'tile'] as const

const STRETCH_CLASS_RE = /(?:^|\s)(?:[a-z0-9-]+:)*(w-full|flex-1|grow|basis-full)(?=\s|$)/
const DISALLOWED_REFRESH_WRAPPER_TAGS = new Set(['div', 'p', 'section', 'article', 'span'])

function hasTruthyBlockProp(attributes: ts.JsxAttributes): boolean {
  const attr = getJsxAttribute(attributes, 'block')
  if (!attr) return false
  if (!attr.initializer) return true
  if (ts.isJsxExpression(attr.initializer) && attr.initializer.expression) {
    return attr.initializer.expression.kind !== ts.SyntaxKind.FalseKeyword
  }
  return true
}

function getActionLayoutValue(attributes: ts.JsxAttributes): string | null {
  const attr = getJsxAttribute(attributes, 'data-action-layout')
  if (!attr?.initializer) return null
  return ts.isStringLiteral(attr.initializer)
    ? attr.initializer.text
    : ts.isJsxExpression(attr.initializer)
      ? getStaticStringLiteral(attr.initializer.expression)
      : null
}

function hasAllowedActionLayout(attributes: ts.JsxAttributes, allowed: ReadonlySet<string>): boolean {
  const val = getActionLayoutValue(attributes)
  return val !== null && allowed.has(val)
}

function findStretchingClass(attributes: ts.JsxAttributes): string | null {
  const classAttr = getJsxAttribute(attributes, 'className')
  if (!classAttr) return null
  for (const fragment of extractAttributeStringFragments(classAttr)) {
    const match = fragment.match(STRETCH_CLASS_RE)
    if (match) return match[1]
  }
  return null
}

function findStretchingInlineStyle(attributes: ts.JsxAttributes): string | null {
  const styleAttr = getJsxAttribute(attributes, 'style')
  if (!styleAttr?.initializer || !ts.isJsxExpression(styleAttr.initializer) || !styleAttr.initializer.expression) {
    return null
  }
  let expr = styleAttr.initializer.expression
  while (ts.isParenthesizedExpression(expr) || ts.isAsExpression(expr) || ts.isSatisfiesExpression(expr)) {
    expr = expr.expression
  }
  if (!ts.isObjectLiteralExpression(expr)) return null

  for (const prop of expr.properties) {
    if (!ts.isPropertyAssignment(prop)) continue
    const key = ts.isIdentifier(prop.name) || ts.isStringLiteral(prop.name) ? prop.name.text : null
    if (!key) continue
    if (key === 'width' || key === 'minWidth') {
      const val = getStaticStringLiteral(prop.initializer)
      if (val && /^(100%|100vw)$/.test(val.trim())) {
        return `${key}: '${val.trim()}'`
      }
    } else if (key === 'flex' || key === 'flexGrow') {
      if (ts.isNumericLiteral(prop.initializer) && Number(prop.initializer.text) > 0) {
        return `${key}: ${prop.initializer.text}`
      }
      const val = getStaticStringLiteral(prop.initializer)
      if (val && /^1(?:\s|$)/.test(val.trim())) {
        return `${key}: '${val.trim()}'`
      }
    }
  }
  return null
}

function inspectRefreshActionsChildren(
  node: ts.JsxElement,
  sf: ts.SourceFile,
  relPath: string,
  parentTag: string,
  violations: ButtonLayoutViolation[],
): void {
  const checkDirectChild = (child: ts.JsxChild) => {
    if (ts.isJsxFragment(child)) {
      for (const grand of child.children) checkDirectChild(grand)
      return
    }
    if (ts.isJsxElement(child) || ts.isJsxSelfClosingElement(child)) {
      const opening = ts.isJsxElement(child) ? child.openingElement : child
      const childTag = getJsxTagName(opening.tagName)
      const attrs = opening.attributes
      if (DISALLOWED_REFRESH_WRAPPER_TAGS.has(childTag) && !getJsxAttribute(attrs, 'data-action-slot')) {
        violations.push({
          rule: 'refresh-actions-child-hygiene',
          file: relPath,
          line: lineOfNode(sf, child),
          message: `Direct <${childTag}> wrapper inside <${parentTag}> breaks toolbar action hygiene; render action controls directly or mark data-action-slot`,
        })
      }
      const stretch = findStretchingClass(attrs)
      if (stretch) {
        violations.push({
          rule: 'refresh-actions-child-hygiene',
          file: relPath,
          line: lineOfNode(sf, child),
          message: `Direct child <${childTag}> inside <${parentTag}> must not use stretching class "${stretch}"`,
        })
      }
    }
  }

  for (const child of node.children) {
    checkDirectChild(child)
  }
}

export function checkButtonLayoutFile(
  relPath: string,
  content: string,
  options: ButtonLayoutGovernanceOptions = {},
): ButtonLayoutViolation[] {
  const normalized = normalizeRelPath(relPath)
  if (!normalized.endsWith('.tsx')) return []
  if (isTestOrGeneratedFile(normalized) || isExemptPath(normalized, options.exemptFiles ?? [])) return []

  const buttonTags = new Set(options.buttonTags ?? DEFAULT_BUTTON_TAGS)
  const refreshTags = new Set(options.refreshActionsTags ?? DEFAULT_REFRESH_ACTIONS_TAGS)
  const allowedLayouts = new Set(options.allowedActionLayouts ?? DEFAULT_ALLOWED_LAYOUTS)

  const sf = createTsSourceFile(normalized, content)
  const violations: ButtonLayoutViolation[] = []

  function inspectButton(node: ts.JsxOpeningElement | ts.JsxSelfClosingElement, tag: string) {
    const attrs = node.attributes
    const explicitLayout = getActionLayoutValue(attrs)
    const isExplicitContent = explicitLayout === 'content'
    if (!isExplicitContent && (hasAllowedActionLayout(attrs, allowedLayouts) || hasTruthyBlockProp(attrs))) return

    const stretchClass = findStretchingClass(attrs)
    if (stretchClass) {
      violations.push({
        rule: 'unintended-button-stretch',
        file: normalized,
        line: lineOfNode(sf, node),
        message: isExplicitContent
          ? `<${tag}> declares data-action-layout="content" but still applies stretching class "${stretchClass}"`
          : `<${tag}> uses stretching class "${stretchClass}" without explicit data-action-layout="block"|"tile" or block prop`,
      })
    }

    const stretchStyle = findStretchingInlineStyle(attrs)
    if (stretchStyle) {
      violations.push({
        rule: 'unintended-button-stretch',
        file: normalized,
        line: lineOfNode(sf, node),
        message: isExplicitContent
          ? `<${tag}> declares data-action-layout="content" but still applies stretching inline style (${stretchStyle})`
          : `<${tag}> uses stretching inline style (${stretchStyle}) without explicit data-action-layout="block"|"tile" or block prop`,
      })
    }
  }

  function visit(node: ts.Node) {
    if (ts.isJsxElement(node)) {
      const tag = getJsxTagName(node.openingElement.tagName)
      if (buttonTags.has(tag)) {
        inspectButton(node.openingElement, tag)
      }
      if (refreshTags.has(tag)) {
        inspectRefreshActionsChildren(node, sf, normalized, tag, violations)
      }
    } else if (ts.isJsxSelfClosingElement(node)) {
      const tag = getJsxTagName(node.tagName)
      if (buttonTags.has(tag)) {
        inspectButton(node, tag)
      }
    }
    ts.forEachChild(node, visit)
  }

  visit(sf)
  return violations
}

export function checkButtonLayoutGovernance(
  frontendRoot: string,
  options: ButtonLayoutGovernanceOptions = {},
): ButtonLayoutViolation[] {
  const files = collectScopedFiles(frontendRoot, 'src', {
    extensions: ['.tsx'],
    files: options.files,
  })
  const violations: ButtonLayoutViolation[] = []
  for (const abs of files) {
    const rel = normalizeRelPath(path.relative(frontendRoot, abs))
    violations.push(...checkButtonLayoutFile(rel, fs.readFileSync(abs, 'utf8'), options))
  }
  return violations
}
