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

export type DialogFeedbackRuleId = 'dialog-unsurfaced-error-state' | 'form-unsurfaced-validation-feedback'

export interface DialogFeedbackViolation {
  rule: DialogFeedbackRuleId
  file: string
  line: number
  message: string
}

export interface DialogFeedbackGovernanceOptions extends ScopedCheckOptions {
  /** Dialog/drawer JSX tags audited for surfaced error/feedback state. */
  dialogTags?: readonly string[]
  /** Dialog footer JSX tags whose `onClick` confirm buttons are checked for validation feedback. */
  dialogFooterTags?: readonly string[]
  /** Recognized visible feedback components for dialog & form validation checks. */
  feedbackComponents?: readonly string[]
  /** Enable dialog error/feedback surfacing check. Defaults to `true`. */
  checkDialogFeedback?: boolean
  /** Enable form validation feedback check. Defaults to `true`. */
  checkFormValidation?: boolean
}

const DEFAULT_DIALOG_TAGS = ['Dialog', 'DialogContent', 'AppDrawer', 'ConfirmDialog'] as const
const DEFAULT_DIALOG_FOOTER_TAGS = ['DialogFooter', 'AlertDialogFooter'] as const
const DEFAULT_FEEDBACK_COMPONENTS = [
  'AppFormValidationFeedback',
  'FormMessage',
  'FieldError',
  'Alert',
  'ErrorBanner',
] as const

const ERROR_STATE_RE = /(?:error|feedback|alert|failure)/i
const VALIDATION_STATE_RE =
  /(?:isValid|valid|invalid|isInvalid|hasError|hasErrors|validationError|formError|fieldErrors|errors|canSubmit)/i
const SUBMIT_HANDLER_RE = /(?:submit|confirm|save|create|update|delete|mutate|onError)/i

interface StateBinding {
  stateName: string
  setterName: string
  line: number
}

function collectUseStateBindings(fnBody: ts.Node, sf: ts.SourceFile): StateBinding[] {
  const out: StateBinding[] = []
  function visit(node: ts.Node) {
    if (
      ts.isVariableDeclaration(node) &&
      ts.isArrayBindingPattern(node.name) &&
      node.name.elements.length >= 2 &&
      node.initializer &&
      ts.isCallExpression(node.initializer)
    ) {
      const callee = node.initializer.expression
      const isUseState =
        (ts.isIdentifier(callee) && callee.text === 'useState') ||
        (ts.isPropertyAccessExpression(callee) && callee.name.text === 'useState')
      if (isUseState) {
        const first = node.name.elements[0]
        const second = node.name.elements[1]
        if (
          ts.isBindingElement(first) &&
          ts.isIdentifier(first.name) &&
          ts.isBindingElement(second) &&
          ts.isIdentifier(second.name)
        ) {
          out.push({
            stateName: first.name.text,
            setterName: second.name.text,
            line: lineOfNode(sf, node),
          })
        }
      }
    }
    ts.forEachChild(node, visit)
  }
  visit(fnBody)
  return out
}

function isInsideErrorOrSubmitPath(callNode: ts.Node, stopAt: ts.Node): boolean {
  let cur: ts.Node | undefined = callNode.parent
  while (cur && cur !== stopAt) {
    if (ts.isCatchClause(cur)) return true
    if (ts.isPropertyAssignment(cur) && ts.isIdentifier(cur.name) && SUBMIT_HANDLER_RE.test(cur.name.text)) {
      return true
    }
    if (ts.isJsxAttribute(cur) && ts.isIdentifier(cur.name) && SUBMIT_HANDLER_RE.test(cur.name.text)) {
      return true
    }
    if (ts.isFunctionDeclaration(cur) && cur.name && SUBMIT_HANDLER_RE.test(cur.name.text)) {
      return true
    }
    if (ts.isVariableDeclaration(cur) && ts.isIdentifier(cur.name) && SUBMIT_HANDLER_RE.test(cur.name.text)) {
      return true
    }
    cur = cur.parent
  }
  return false
}

function isNonClearingSetterCall(call: ts.CallExpression): boolean {
  if (call.arguments.length === 0) return false
  const arg = call.arguments[0]
  if (
    arg.kind === ts.SyntaxKind.NullKeyword ||
    arg.kind === ts.SyntaxKind.UndefinedKeyword ||
    arg.kind === ts.SyntaxKind.FalseKeyword
  ) {
    return false
  }
  if ((ts.isStringLiteral(arg) || ts.isNoSubstitutionTemplateLiteral(arg)) && arg.text.trim() === '') {
    return false
  }
  return true
}

function subtreeReferencesIdentifier(node: ts.Node, ident: string): boolean {
  let found = false
  function walk(cur: ts.Node) {
    if (found) return
    if (ts.isIdentifier(cur) && cur.text === ident) {
      found = true
      return
    }
    ts.forEachChild(cur, walk)
  }
  walk(node)
  return found
}

function subtreeHasVisibleFeedback(
  node: ts.Node,
  feedbackComponents: ReadonlySet<string>,
  renderedErrorVars: ReadonlySet<string>,
): boolean {
  let found = false

  function walk(cur: ts.Node, inDisabledAttr: boolean) {
    if (found) return

    if (ts.isJsxOpeningElement(cur) || ts.isJsxSelfClosingElement(cur)) {
      const tag = getJsxTagName(cur.tagName)
      if (feedbackComponents.has(tag)) {
        found = true
        return
      }
      const roleVal = (() => {
        const attr = getJsxAttribute(cur.attributes, 'role')
        if (!attr?.initializer) return null
        return ts.isStringLiteral(attr.initializer)
          ? attr.initializer.text
          : ts.isJsxExpression(attr.initializer)
            ? getStaticStringLiteral(attr.initializer.expression)
            : null
      })()
      if (roleVal === 'alert' || roleVal === 'status') {
        found = true
        return
      }
      if (getJsxAttribute(cur.attributes, 'aria-live') || getJsxAttribute(cur.attributes, 'aria-invalid')) {
        found = true
        return
      }
    }

    if (ts.isJsxAttribute(cur) && ts.isIdentifier(cur.name) && cur.name.text === 'disabled') {
      ts.forEachChild(cur, (child) => walk(child, true))
      return
    }

    if (!inDisabledAttr && ts.isJsxExpression(cur) && cur.expression) {
      for (const errVar of renderedErrorVars) {
        if (subtreeReferencesIdentifier(cur.expression, errVar)) {
          found = true
          return
        }
      }
    }

    ts.forEachChild(cur, (child) => walk(child, inDisabledAttr))
  }

  walk(node, false)
  return found
}

function collectFeedbackIdentifiers(
  fnNode: ts.FunctionDeclaration | ts.ArrowFunction | ts.FunctionExpression,
  stateBindings: readonly StateBinding[],
): Set<string> {
  const names = new Set<string>(
    stateBindings.filter((b) => /(?:error|errors|invalid|feedback)/i.test(b.stateName)).map((b) => b.stateName),
  )
  const addBinding = (name: ts.BindingName) => {
    if (ts.isIdentifier(name) && /(?:error|errors|invalid|feedback)/i.test(name.text)) {
      names.add(name.text)
    } else if (ts.isObjectBindingPattern(name) || ts.isArrayBindingPattern(name)) {
      for (const el of name.elements) {
        if (ts.isBindingElement(el)) addBinding(el.name)
      }
    }
  }
  for (const param of fnNode.parameters) addBinding(param.name)
  if (fnNode.body) {
    const visit = (node: ts.Node) => {
      if (ts.isVariableDeclaration(node)) addBinding(node.name)
      ts.forEachChild(node, visit)
    }
    visit(fnNode.body)
  }
  return names
}

function inspectComponentFunction(
  fnNode: ts.FunctionDeclaration | ts.ArrowFunction | ts.FunctionExpression,
  sf: ts.SourceFile,
  relPath: string,
  dialogTags: ReadonlySet<string>,
  dialogFooterTags: ReadonlySet<string>,
  feedbackComponents: ReadonlySet<string>,
  checkDialog: boolean,
  checkForm: boolean,
  exemptDialog: boolean,
  exemptForm: boolean,
  violations: DialogFeedbackViolation[],
): void {
  const body = fnNode.body
  if (!body) return
  const fnBody: ts.ConciseBody = body

  const dialogNodes: Array<ts.JsxElement | ts.JsxSelfClosingElement> = []
  const formSubmitButtons: Array<{
    node: ts.JsxOpeningElement | ts.JsxSelfClosingElement
    guardText: string
    isDialogConfirm: boolean
  }> = []
  let hasFormElement = false
  const jsxRoots: ts.Node[] = []

  function collectJsx(node: ts.Node, insideDialog: boolean) {
    if (node !== body && ts.isFunctionDeclaration(node)) return

    if (ts.isJsxElement(node)) {
      const tag = getJsxTagName(node.openingElement.tagName)
      const isDlg = dialogTags.has(tag)
      const nextInsideDialog = insideDialog || isDlg || dialogFooterTags.has(tag)
      if (isDlg) dialogNodes.push(node)
      if (tag === 'form') {
        hasFormElement = true
        jsxRoots.push(node)
      }
      inspectSubmitButton(node.openingElement, tag, nextInsideDialog)
      ts.forEachChild(node.openingElement, (child) => collectJsx(child, nextInsideDialog))
      for (const child of node.children) collectJsx(child, nextInsideDialog)
      return
    }
    if (ts.isJsxSelfClosingElement(node)) {
      const tag = getJsxTagName(node.tagName)
      const nextInsideDialog = insideDialog || dialogTags.has(tag) || dialogFooterTags.has(tag)
      if (dialogTags.has(tag)) dialogNodes.push(node)
      inspectSubmitButton(node, tag, nextInsideDialog)
    }

    ts.forEachChild(node, (child) => collectJsx(child, insideDialog))
  }

  function inspectSubmitButton(
    el: ts.JsxOpeningElement | ts.JsxSelfClosingElement,
    tag: string,
    insideDialog: boolean,
  ) {
    if (tag !== 'button' && tag !== 'Button' && tag !== 'AppButton') return
    const typeAttr = getJsxAttribute(el.attributes, 'type')
    const typeVal = typeAttr?.initializer
      ? ts.isStringLiteral(typeAttr.initializer)
        ? typeAttr.initializer.text
        : ts.isJsxExpression(typeAttr.initializer)
          ? getStaticStringLiteral(typeAttr.initializer.expression)
          : null
      : null
    const isSubmit = typeVal === 'submit'
    const isDialogOnClickConfirm = !isSubmit && insideDialog && Boolean(getJsxAttribute(el.attributes, 'onClick'))
    if (!isSubmit && !isDialogOnClickConfirm) return

    const disabledAttr = getJsxAttribute(el.attributes, 'disabled')
    if (
      disabledAttr?.initializer &&
      ts.isJsxExpression(disabledAttr.initializer) &&
      disabledAttr.initializer.expression
    ) {
      const guardText = disabledAttr.initializer.expression.getText(sf)
      if (VALIDATION_STATE_RE.test(guardText)) {
        formSubmitButtons.push({ node: el, guardText, isDialogConfirm: isDialogOnClickConfirm })
      }
    }
  }

  collectJsx(body, false)

  const stateBindings = collectUseStateBindings(body, sf)

  // 1. Dialog feedback surfacing check
  if (checkDialog && !exemptDialog && dialogNodes.length > 0) {
    const errorBindings = stateBindings.filter(
      (b) => ERROR_STATE_RE.test(b.stateName) || ERROR_STATE_RE.test(b.setterName),
    )

    const assignedSetters = new Set<string>()
    function findSetterCalls(node: ts.Node) {
      if (ts.isCallExpression(node) && ts.isIdentifier(node.expression)) {
        const name = node.expression.text
        if (errorBindings.some((b) => b.setterName === name)) {
          if (isNonClearingSetterCall(node) && isInsideErrorOrSubmitPath(node, fnBody)) {
            assignedSetters.add(name)
          }
        }
      }
      ts.forEachChild(node, findSetterCalls)
    }
    findSetterCalls(body)

    for (const binding of errorBindings) {
      if (!assignedSetters.has(binding.setterName)) continue
      const surfacedInDialog = dialogNodes.some((dlg) => subtreeReferencesIdentifier(dlg, binding.stateName))
      if (!surfacedInDialog) {
        violations.push({
          rule: 'dialog-unsurfaced-error-state',
          file: relPath,
          line: binding.line,
          message: `Dialog error/feedback state "${binding.stateName}" is set in submit/catch/onError path but never surfaced inside the dialog JSX`,
        })
      }
    }
  }

  // 2. Form & dialog confirm validation feedback surfacing check
  if (checkForm && !exemptForm && (hasFormElement || formSubmitButtons.length > 0)) {
    const validationErrorVars = collectFeedbackIdentifiers(fnNode, stateBindings)

    if (formSubmitButtons.length > 0) {
      const rootsToCheck = jsxRoots.length > 0 ? jsxRoots : dialogNodes.length > 0 ? dialogNodes : [body]
      const hasVisible = rootsToCheck.some((root) =>
        subtreeHasVisibleFeedback(root, feedbackComponents, validationErrorVars),
      )
      if (!hasVisible) {
        const firstBtn = formSubmitButtons[0]
        const actionLabel = firstBtn.isDialogConfirm ? 'Dialog confirm button' : 'Submit button'
        violations.push({
          rule: 'form-unsurfaced-validation-feedback',
          file: relPath,
          line: lineOfNode(sf, firstBtn.node),
          message: `${actionLabel} disabled by validation guard (${firstBtn.guardText}) without rendering visible validation feedback (e.g. <AppFormValidationFeedback>, role="alert", role="status", aria-live, or aria-invalid)`,
        })
      }
    }
  }
}

export function checkDialogFeedbackFile(
  relPath: string,
  content: string,
  options: DialogFeedbackGovernanceOptions = {},
): DialogFeedbackViolation[] {
  const normalized = normalizeRelPath(relPath)
  if (!normalized.endsWith('.tsx')) return []
  if (isTestOrGeneratedFile(normalized) || isExemptPath(normalized, options.exemptFiles ?? [])) return []

  const exemptDialog = /dialog-feedback:exempt/.test(content)
  const exemptForm = /form-validation:exempt|dialog-feedback:exempt/.test(content)
  const checkDialog = options.checkDialogFeedback ?? true
  const checkForm = options.checkFormValidation ?? true
  if ((!checkDialog || exemptDialog) && (!checkForm || exemptForm)) return []

  const dialogTags = new Set(options.dialogTags ?? DEFAULT_DIALOG_TAGS)
  const dialogFooterTags = new Set(options.dialogFooterTags ?? DEFAULT_DIALOG_FOOTER_TAGS)
  const feedbackComponents = new Set(options.feedbackComponents ?? DEFAULT_FEEDBACK_COMPONENTS)

  const sf = createTsSourceFile(normalized, content)
  const violations: DialogFeedbackViolation[] = []

  const runOn = (fn: ts.FunctionDeclaration | ts.ArrowFunction | ts.FunctionExpression) =>
    inspectComponentFunction(
      fn,
      sf,
      normalized,
      dialogTags,
      dialogFooterTags,
      feedbackComponents,
      checkDialog,
      checkForm,
      exemptDialog,
      exemptForm,
      violations,
    )

  for (const stmt of sf.statements) {
    if (ts.isFunctionDeclaration(stmt) && stmt.body) {
      runOn(stmt)
    } else if (ts.isVariableStatement(stmt)) {
      for (const decl of stmt.declarationList.declarations) {
        if (decl.initializer && (ts.isArrowFunction(decl.initializer) || ts.isFunctionExpression(decl.initializer))) {
          runOn(decl.initializer)
        }
      }
    } else if (ts.isExportAssignment(stmt)) {
      if (ts.isArrowFunction(stmt.expression) || ts.isFunctionExpression(stmt.expression)) {
        runOn(stmt.expression)
      }
    }
  }

  return violations
}

export function checkDialogFeedbackGovernance(
  frontendRoot: string,
  options: DialogFeedbackGovernanceOptions = {},
): DialogFeedbackViolation[] {
  const files = collectScopedFiles(frontendRoot, 'src', {
    extensions: ['.tsx'],
    files: options.files,
  })
  const violations: DialogFeedbackViolation[] = []
  for (const abs of files) {
    const rel = normalizeRelPath(path.relative(frontendRoot, abs))
    violations.push(...checkDialogFeedbackFile(rel, fs.readFileSync(abs, 'utf8'), options))
  }
  return violations
}
