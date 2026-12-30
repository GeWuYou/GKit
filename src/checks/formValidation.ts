import fs from 'node:fs'
import path from 'node:path'
import ts from 'typescript'
import { createTsSourceFile, getJsxTagName, lineOfNode } from './astUtils.js'
import {
  collectScopedFiles,
  isExemptPath,
  isTestOrGeneratedFile,
  normalizeRelPath,
  type ScopedCheckOptions,
} from './shared.js'

export type FormValidationRuleId = 'form-silent-disabled-submit'

export interface FormValidationViolation {
  rule: FormValidationRuleId
  file: string
  line: number
  message: string
}

export interface FormValidationGovernanceOptions extends ScopedCheckOptions {
  /** Component tags treated as form containers in addition to `<form>`. Defaults to `['form', 'AppFormDialog']`. */
  formTags?: readonly string[]
  /** Component tags recognized as validation feedback renderers. Defaults to `['AppFormValidationFeedback', 'AppErrorFeedback']`. */
  feedbackTags?: readonly string[]
  /** Button component tags inspected for disabled submit expressions. Defaults to `['button', 'Button']`. */
  buttonTags?: readonly string[]
}

const DEFAULT_FORM_TAGS = ['form', 'AppFormDialog'] as const
const DEFAULT_FEEDBACK_TAGS = ['AppFormValidationFeedback', 'AppErrorFeedback'] as const
const DEFAULT_BUTTON_TAGS = ['button', 'Button'] as const
const VALIDATION_IDENTIFIER_RE =
  /(?:valid|invalid|incomplete|can(?:submit|save|confirm)|error|errors|missing|required|mismatch)/i
const PENDING_ONLY_RE = /^(?:is)?(?:pending|loading|saving|submitting|busy)$/i

function getJsxAttribute(attrs: ts.JsxAttributes, name: string): ts.JsxAttribute | undefined {
  for (const prop of attrs.properties) {
    if (ts.isJsxAttribute(prop) && ts.isIdentifier(prop.name) && prop.name.text === name) {
      return prop
    }
  }
  return undefined
}

function getStringAttrValue(attr: ts.JsxAttribute | undefined): string | undefined {
  if (!attr?.initializer) return undefined
  if (ts.isStringLiteral(attr.initializer)) return attr.initializer.text
  if (
    ts.isJsxExpression(attr.initializer) &&
    attr.initializer.expression &&
    ts.isStringLiteral(attr.initializer.expression)
  ) {
    return attr.initializer.expression.text
  }
  return undefined
}

function hasValidationPredicate(expr: ts.Expression): boolean {
  let hasValidation = false
  let hasNonPendingIdent = false
  const visit = (node: ts.Node): void => {
    if (ts.isIdentifier(node)) {
      if (VALIDATION_IDENTIFIER_RE.test(node.text)) {
        hasValidation = true
      } else if (!PENDING_ONLY_RE.test(node.text)) {
        hasNonPendingIdent = true
      }
    }
    if (ts.isPropertyAccessExpression(node)) {
      const propName = node.name.text
      if (VALIDATION_IDENTIFIER_RE.test(propName)) {
        hasValidation = true
      }
      if (propName === 'trim' || propName === 'length') {
        hasValidation = true
      }
    }
    ts.forEachChild(node, visit)
  }
  visit(expr)
  return hasValidation && (hasNonPendingIdent || hasValidation)
}

function containerHasVisibleFeedback(container: ts.Node, feedbackTags: ReadonlySet<string>): boolean {
  let found = false
  const visit = (node: ts.Node): void => {
    if (found) return
    if (ts.isJsxSelfClosingElement(node) || ts.isJsxOpeningElement(node)) {
      const tag = getJsxTagName(node.tagName)
      if (feedbackTags.has(tag)) {
        found = true
        return
      }
      if (tag === 'FormField' && getJsxAttribute(node.attributes, 'error')) {
        found = true
        return
      }
      if (tag === 'AppFormDialog' && getJsxAttribute(node.attributes, 'validationError')) {
        found = true
        return
      }
      const roleVal = getStringAttrValue(getJsxAttribute(node.attributes, 'role'))
      if (roleVal === 'alert' || getJsxAttribute(node.attributes, 'aria-live')) {
        found = true
        return
      }
      if (getJsxAttribute(node.attributes, 'aria-invalid')) {
        found = true
        return
      }
    }
    ts.forEachChild(node, visit)
  }
  visit(container)
  return found
}

function isSubmitButton(el: ts.JsxOpeningElement | ts.JsxSelfClosingElement, buttonTags: ReadonlySet<string>): boolean {
  const tag = getJsxTagName(el.tagName)
  if (!buttonTags.has(tag)) return false
  const typeVal = getStringAttrValue(getJsxAttribute(el.attributes, 'type'))
  return typeVal === 'submit'
}

export function checkFormValidationFile(
  relPath: string,
  content: string,
  options: FormValidationGovernanceOptions = {},
): FormValidationViolation[] {
  const normalized = normalizeRelPath(relPath)
  if (!/\.(?:tsx|jsx)$/.test(normalized)) return []
  if (isTestOrGeneratedFile(normalized) || isExemptPath(normalized, options.exemptFiles ?? [])) return []

  const formTags = new Set<string>(options.formTags ?? DEFAULT_FORM_TAGS)
  const feedbackTags = new Set<string>(options.feedbackTags ?? DEFAULT_FEEDBACK_TAGS)
  const buttonTags = new Set<string>(options.buttonTags ?? DEFAULT_BUTTON_TAGS)

  const sf = createTsSourceFile(normalized, content)
  const violations: FormValidationViolation[] = []

  const inspectContainer = (container: ts.JsxElement): void => {
    if (containerHasVisibleFeedback(container, feedbackTags)) return
    const visitBtns = (node: ts.Node): void => {
      if (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) {
        if (isSubmitButton(node, buttonTags)) {
          const disabledAttr = getJsxAttribute(node.attributes, 'disabled')
          if (
            disabledAttr?.initializer &&
            ts.isJsxExpression(disabledAttr.initializer) &&
            disabledAttr.initializer.expression &&
            hasValidationPredicate(disabledAttr.initializer.expression)
          ) {
            violations.push({
              rule: 'form-silent-disabled-submit',
              file: normalized,
              line: lineOfNode(sf, node),
              message:
                'Submit button is disabled by a validation predicate without visible validation feedback (AppFormValidationFeedback, FormField error, or role="alert") in the same form',
            })
          }
        }
      }
      ts.forEachChild(node, visitBtns)
    }
    for (const child of container.children) visitBtns(child)
  }

  const walk = (node: ts.Node): void => {
    if (ts.isJsxElement(node)) {
      const tag = getJsxTagName(node.openingElement.tagName)
      if (formTags.has(tag)) {
        inspectContainer(node)
      }
    }
    ts.forEachChild(node, walk)
  }
  walk(sf)

  return violations.sort((a, b) => a.line - b.line)
}

export function checkFormValidationGovernance(
  frontendRoot: string,
  options: FormValidationGovernanceOptions = {},
): FormValidationViolation[] {
  const files = collectScopedFiles(frontendRoot, 'src', {
    extensions: ['.tsx', '.jsx'],
    files: options.files,
  })
  const violations: FormValidationViolation[] = []
  for (const abs of files) {
    const rel = normalizeRelPath(path.relative(frontendRoot, abs))
    violations.push(...checkFormValidationFile(rel, fs.readFileSync(abs, 'utf8'), options))
  }
  return violations
}
