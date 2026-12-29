import fs from 'node:fs'
import path from 'node:path'
import ts from 'typescript'
import { createTsSourceFile, getJsxAttribute, getJsxTagName, getStaticStringLiteral, lineOfNode } from './astUtils.js'
import {
  collectScopedFiles,
  isExemptPath,
  isTestOrGeneratedFile,
  normalizeRelPath,
  type ScopedCheckOptions,
} from './shared.js'

export type A11yRuleId =
  | 'icon-only-button-label'
  | 'no-nested-interactive'
  | 'no-clickable-non-interactive'
  | 'no-native-title'
  | 'no-nested-tooltip-provider'

export interface A11yViolation {
  rule: A11yRuleId
  file: string
  line: number
  message: string
}

export interface A11yGovernanceOptions extends ScopedCheckOptions {
  /** Tag names checked for icon-only button accessible labels. Defaults to `['button', 'Button', 'AppButton']`. */
  buttonTags?: readonly string[]
  /** Tag names considered interactive for nested-interactive detection. Defaults to `['button', 'Button', 'AppButton', 'a', 'Link', 'NavLink']`. */
  interactiveTags?: readonly string[]
  /** Require keyboard-focusable `tabIndex` alongside `role` and keyboard handler on clickable non-interactive elements. Defaults to `true`. */
  requireTabIndexOnClickable?: boolean
  /** Forbid native HTML `title=` attributes (except on `<iframe>`) and imperative `.setAttribute('title', ...)`. Defaults to `false`. */
  forbidNativeTitle?: boolean
  /** Capitalized interactive/UI primitive component tags whose `title=` prop is also checked when `forbidNativeTitle` is enabled. */
  titleCheckedComponents?: readonly string[]
  /** Forbid nested `<TooltipProvider>` outside root shell files. Defaults to `false`. */
  forbidNestedTooltipProvider?: boolean
  /** Relative file paths permitted to mount the root `<TooltipProvider>`. */
  tooltipProviderRootFiles?: readonly string[]
}

const DEFAULT_BUTTON_TAGS = ['button', 'Button', 'AppButton'] as const
const DEFAULT_INTERACTIVE_TAGS = ['button', 'Button', 'AppButton', 'a', 'Link', 'NavLink'] as const
const DEFAULT_TITLE_CHECKED_COMPONENTS = ['Button', 'AppButton', 'Badge', 'IconButton', 'Link', 'NavLink', 'a'] as const
const CLICKABLE_NON_INTERACTIVE_TAGS = new Set(['div', 'span', 'tr', 'li', 'p', 'section', 'article', 'td', 'header'])

function hasSpreadAttribute(attributes: ts.JsxAttributes): boolean {
  return attributes.properties.some((prop) => ts.isJsxSpreadAttribute(prop))
}

function hasNonEmptyAttribute(attributes: ts.JsxAttributes, name: string): boolean {
  const attr = getJsxAttribute(attributes, name)
  if (!attr?.initializer) return false
  if (ts.isStringLiteral(attr.initializer)) {
    return attr.initializer.text.trim().length > 0
  }
  if (ts.isJsxExpression(attr.initializer)) {
    return Boolean(attr.initializer.expression)
  }
  return false
}

function isStopPropagationOnlyHandler(attr: ts.JsxAttribute): boolean {
  if (!attr.initializer || !ts.isJsxExpression(attr.initializer) || !attr.initializer.expression) {
    return false
  }
  let expr = attr.initializer.expression
  while (ts.isParenthesizedExpression(expr)) expr = expr.expression
  if (!ts.isArrowFunction(expr) && !ts.isFunctionExpression(expr)) return false

  const isPropagationCall = (node: ts.Expression): boolean =>
    ts.isCallExpression(node) &&
    ts.isPropertyAccessExpression(node.expression) &&
    (node.expression.name.text === 'stopPropagation' || node.expression.name.text === 'preventDefault')

  if (!ts.isBlock(expr.body)) {
    return isPropagationCall(expr.body)
  }
  if (expr.body.statements.length === 0) return false
  return expr.body.statements.every((stmt) => ts.isExpressionStatement(stmt) && isPropagationCall(stmt.expression))
}

function hasFocusableTabIndex(attributes: ts.JsxAttributes): boolean {
  const attr = getJsxAttribute(attributes, 'tabIndex')
  if (!attr?.initializer) return false
  if (ts.isStringLiteral(attr.initializer)) {
    const num = Number(attr.initializer.text)
    return !Number.isNaN(num) && num >= 0
  }
  if (ts.isJsxExpression(attr.initializer) && attr.initializer.expression) {
    const expr = attr.initializer.expression
    if (ts.isNumericLiteral(expr)) {
      return Number(expr.text) >= 0
    }
    if (
      ts.isPrefixUnaryExpression(expr) &&
      expr.operator === ts.SyntaxKind.MinusToken &&
      ts.isNumericLiteral(expr.operand)
    ) {
      return false
    }
    return true
  }
  return false
}

function hasSrOnlyClass(attributes: ts.JsxAttributes): boolean {
  const classAttr = getJsxAttribute(attributes, 'className')
  if (!classAttr?.initializer) return false
  if (ts.isStringLiteral(classAttr.initializer)) {
    return /\bsr-only\b/.test(classAttr.initializer.text)
  }
  if (ts.isJsxExpression(classAttr.initializer) && classAttr.initializer.expression) {
    return /\bsr-only\b/.test(classAttr.initializer.expression.getText())
  }
  return false
}

function isTruthyBooleanProp(attributes: ts.JsxAttributes, name: string): boolean {
  const attr = getJsxAttribute(attributes, name)
  if (!attr) return false
  if (!attr.initializer) return true
  if (ts.isJsxExpression(attr.initializer) && attr.initializer.expression) {
    return attr.initializer.expression.kind !== ts.SyntaxKind.FalseKeyword
  }
  return true
}

function expressionHasAccessibleText(expr: ts.Expression): boolean {
  if (ts.isParenthesizedExpression(expr)) {
    return expressionHasAccessibleText(expr.expression)
  }
  if (
    expr.kind === ts.SyntaxKind.NullKeyword ||
    expr.kind === ts.SyntaxKind.UndefinedKeyword ||
    expr.kind === ts.SyntaxKind.FalseKeyword ||
    expr.kind === ts.SyntaxKind.TrueKeyword
  ) {
    return false
  }
  if (ts.isStringLiteral(expr) || ts.isNoSubstitutionTemplateLiteral(expr)) {
    return expr.text.trim().length > 0
  }
  if (ts.isNumericLiteral(expr) || ts.isTemplateExpression(expr)) {
    return true
  }
  if (ts.isConditionalExpression(expr)) {
    return expressionHasAccessibleText(expr.whenTrue) || expressionHasAccessibleText(expr.whenFalse)
  }
  if (ts.isBinaryExpression(expr)) {
    if (expr.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken) {
      return expressionHasAccessibleText(expr.right)
    }
    if (
      expr.operatorToken.kind === ts.SyntaxKind.BarBarToken ||
      expr.operatorToken.kind === ts.SyntaxKind.QuestionQuestionToken
    ) {
      return expressionHasAccessibleText(expr.left) || expressionHasAccessibleText(expr.right)
    }
  }
  if (ts.isJsxElement(expr)) {
    return jsxElementHasAccessibleText(expr)
  }
  if (ts.isJsxSelfClosingElement(expr)) {
    return jsxSelfClosingHasAccessibleText(expr)
  }
  if (ts.isJsxFragment(expr)) {
    return jsxChildrenHaveAccessibleText(expr.children)
  }
  return true
}

function jsxSelfClosingHasAccessibleText(node: ts.JsxSelfClosingElement): boolean {
  const tag = getJsxTagName(node.tagName)
  if (tag === 'img') {
    return hasNonEmptyAttribute(node.attributes, 'alt')
  }
  if (hasNonEmptyAttribute(node.attributes, 'aria-label')) {
    return true
  }
  if (hasNonEmptyAttribute(node.attributes, 'label') || hasNonEmptyAttribute(node.attributes, 'text')) {
    return true
  }
  return false
}

function jsxElementHasAccessibleText(node: ts.JsxElement): boolean {
  const tag = getJsxTagName(node.openingElement.tagName)
  if (tag === 'svg') return false
  if (hasSrOnlyClass(node.openingElement.attributes)) {
    return jsxChildrenHaveAccessibleText(node.children)
  }
  if (isTruthyBooleanProp(node.openingElement.attributes, 'aria-hidden')) {
    return false
  }
  return jsxChildrenHaveAccessibleText(node.children)
}

function jsxChildrenHaveAccessibleText(children: ts.NodeArray<ts.JsxChild>): boolean {
  for (const child of children) {
    if (ts.isJsxText(child)) {
      if (child.text.trim().length > 0) return true
    } else if (ts.isJsxElement(child)) {
      if (jsxElementHasAccessibleText(child)) return true
    } else if (ts.isJsxSelfClosingElement(child)) {
      if (jsxSelfClosingHasAccessibleText(child)) return true
    } else if (ts.isJsxFragment(child)) {
      if (jsxChildrenHaveAccessibleText(child.children)) return true
    } else if (ts.isJsxExpression(child) && child.expression) {
      if (expressionHasAccessibleText(child.expression)) return true
    }
  }
  return false
}

export function checkA11yFile(relPath: string, content: string, options: A11yGovernanceOptions = {}): A11yViolation[] {
  const normalized = normalizeRelPath(relPath)
  if (!normalized.endsWith('.tsx') && !normalized.endsWith('.ts')) return []
  if (isTestOrGeneratedFile(normalized)) return []
  if (isExemptPath(normalized, options.exemptFiles ?? [])) return []

  const buttonTags = new Set(options.buttonTags ?? DEFAULT_BUTTON_TAGS)
  const interactiveTags = new Set(options.interactiveTags ?? DEFAULT_INTERACTIVE_TAGS)
  const titleCheckedComponents = new Set(options.titleCheckedComponents ?? DEFAULT_TITLE_CHECKED_COMPONENTS)
  const requireTabIndex = options.requireTabIndexOnClickable ?? true
  const forbidNativeTitle = options.forbidNativeTitle ?? false
  const forbidNestedTooltipProvider = options.forbidNestedTooltipProvider ?? false
  const isTooltipProviderRoot = isExemptPath(normalized, options.tooltipProviderRootFiles ?? [])

  const sf = createTsSourceFile(normalized, content)
  const violations: A11yViolation[] = []

  function checkElement(
    node: ts.JsxElement | ts.JsxSelfClosingElement,
    tag: string,
    attributes: ts.JsxAttributes,
    interactiveAncestors: string[],
  ) {
    if (buttonTags.has(tag)) {
      const hasLabel =
        hasNonEmptyAttribute(attributes, 'aria-label') ||
        hasNonEmptyAttribute(attributes, 'aria-labelledby') ||
        hasSpreadAttribute(attributes)
      if (!hasLabel) {
        const hasText = ts.isJsxElement(node) && jsxChildrenHaveAccessibleText(node.children)
        if (!hasText) {
          violations.push({
            rule: 'icon-only-button-label',
            file: normalized,
            line: lineOfNode(sf, node),
            message: `Icon-only <${tag}> must provide aria-label, aria-labelledby, or sr-only text`,
          })
        }
      }
    }

    if (interactiveTags.has(tag) && interactiveAncestors.length > 0) {
      const parentTag = interactiveAncestors[interactiveAncestors.length - 1]
      violations.push({
        rule: 'no-nested-interactive',
        file: normalized,
        line: lineOfNode(sf, node),
        message: `Nested interactive element <${tag}> inside <${parentTag}> is forbidden`,
      })
    }

    const onClickAttr = getJsxAttribute(attributes, 'onClick')
    if (CLICKABLE_NON_INTERACTIVE_TAGS.has(tag) && onClickAttr && !isStopPropagationOnlyHandler(onClickAttr)) {
      const hasRole = hasNonEmptyAttribute(attributes, 'role')
      const hasKeyboard = Boolean(getJsxAttribute(attributes, 'onKeyDown') || getJsxAttribute(attributes, 'onKeyUp'))
      const hasTabIndex = !requireTabIndex || hasFocusableTabIndex(attributes)
      if (!hasRole || !hasKeyboard || !hasTabIndex) {
        const missing: string[] = []
        if (!hasRole) missing.push('role')
        if (!hasKeyboard) missing.push('onKeyDown/onKeyUp')
        if (!hasTabIndex) missing.push('focusable tabIndex (e.g. tabIndex={0})')
        violations.push({
          rule: 'no-clickable-non-interactive',
          file: normalized,
          line: lineOfNode(sf, node),
          message: `Clickable <${tag}> must declare ${missing.join(', ')}, or use <button>`,
        })
      }
    }

    const checkTitleOnTag = (/^[a-z]/.test(tag) && tag !== 'iframe') || titleCheckedComponents.has(tag)
    if (forbidNativeTitle && checkTitleOnTag && getJsxAttribute(attributes, 'title')) {
      violations.push({
        rule: 'no-native-title',
        file: normalized,
        line: lineOfNode(sf, node),
        message: `Native title= attribute on <${tag}> is forbidden; use <AppActionTooltip /> or <Tooltip /> instead`,
      })
    }

    if (
      forbidNestedTooltipProvider &&
      !isTooltipProviderRoot &&
      (tag === 'TooltipProvider' || tag === 'Tooltip.Provider' || tag === 'TooltipPrimitive.Provider')
    ) {
      violations.push({
        rule: 'no-nested-tooltip-provider',
        file: normalized,
        line: lineOfNode(sf, node),
        message: `Redundant <${tag}> outside root shell; mount a single TooltipProvider at the application root`,
      })
    }
  }

  function visit(node: ts.Node, interactiveAncestors: string[]) {
    if (
      forbidNativeTitle &&
      ts.isCallExpression(node) &&
      ts.isPropertyAccessExpression(node.expression) &&
      node.expression.name.text === 'setAttribute' &&
      node.arguments.length >= 1
    ) {
      const firstArg = getStaticStringLiteral(node.arguments[0])
      if (firstArg?.toLowerCase() === 'title') {
        violations.push({
          rule: 'no-native-title',
          file: normalized,
          line: lineOfNode(sf, node),
          message:
            "Imperative .setAttribute('title', ...) is forbidden; use <AppActionTooltip /> or <Tooltip /> instead",
        })
      }
    }

    if (ts.isJsxElement(node)) {
      const tag = getJsxTagName(node.openingElement.tagName)
      const attrs = node.openingElement.attributes
      checkElement(node, tag, attrs, interactiveAncestors)

      const pushesInteractive =
        interactiveTags.has(tag) && !(tag !== 'button' && buttonTags.has(tag) && isTruthyBooleanProp(attrs, 'asChild'))
      const nextAncestors = pushesInteractive ? [...interactiveAncestors, tag] : interactiveAncestors

      ts.forEachChild(node.openingElement, (child) => visit(child, interactiveAncestors))
      for (const child of node.children) {
        visit(child, nextAncestors)
      }
      return
    }

    if (ts.isJsxSelfClosingElement(node)) {
      const tag = getJsxTagName(node.tagName)
      checkElement(node, tag, node.attributes, interactiveAncestors)
      ts.forEachChild(node, (child) => visit(child, interactiveAncestors))
      return
    }

    ts.forEachChild(node, (child) => visit(child, interactiveAncestors))
  }

  visit(sf, [])
  return violations
}

export function checkA11yGovernance(frontendRoot: string, options: A11yGovernanceOptions = {}): A11yViolation[] {
  const files = collectScopedFiles(frontendRoot, 'src', {
    extensions: ['.tsx', '.ts'],
    files: options.files,
  })
  const violations: A11yViolation[] = []
  for (const abs of files) {
    const rel = normalizeRelPath(path.relative(frontendRoot, abs))
    const content = fs.readFileSync(abs, 'utf8')
    violations.push(...checkA11yFile(rel, content, options))
  }
  return violations
}
