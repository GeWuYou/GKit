import fs from 'node:fs'
import path from 'node:path'
import ts from 'typescript'
import { createTsSourceFile, lineOfNode } from './astUtils.js'
import {
  collectScopedFiles,
  isExemptPath,
  isTestOrGeneratedFile,
  lineNumberAtOffset,
  normalizeRelPath,
  stripJsComments,
  type ScopedCheckOptions,
} from './shared.js'

export type NativeOverlayRuleId = 'native-popover-attribute' | 'native-popover-method'

export interface NativeOverlayViolation {
  rule: NativeOverlayRuleId
  file: string
  line: number
  message: string
}

export interface NativeOverlayGovernanceOptions extends ScopedCheckOptions {
  /** Optional rule IDs to disable. */
  disabledRules?: readonly NativeOverlayRuleId[]
}

const POPOVER_ATTR_NAMES = new Set(['popover', 'popovertarget', 'popovertargetaction'])
const POPOVER_METHOD_NAMES = new Set(['showPopover', 'hidePopover', 'togglePopover'])
const HTML_POPOVER_ATTR_RE = /<[a-z][^>]*(?:[\s:])(?:popover|popovertarget|popovertargetaction)\b/giu
const POPOVER_METHOD_RE = /\b(?:showPopover|hidePopover|togglePopover)\s*\(/gu

function stripHtmlComments(source: string): string {
  return source.replace(/<!--[\s\S]*?-->/g, (match) => match.replace(/[^\n]/g, ' '))
}

export function checkNativeOverlayFile(
  relPath: string,
  content: string,
  options: NativeOverlayGovernanceOptions = {},
): NativeOverlayViolation[] {
  const normalized = normalizeRelPath(relPath)
  if (!/\.(?:[cm]?[jt]sx?|html|vue)$/.test(normalized)) return []
  if (isTestOrGeneratedFile(normalized) || isExemptPath(normalized, options.exemptFiles ?? [])) return []

  const disabled = new Set<NativeOverlayRuleId>(options.disabledRules ?? [])
  const violations: NativeOverlayViolation[] = []

  if (/\.(?:[cm]?[jt]sx?)$/.test(normalized)) {
    const sf = createTsSourceFile(normalized, content)

    function visit(node: ts.Node) {
      if (!disabled.has('native-popover-attribute') && ts.isJsxAttribute(node) && ts.isIdentifier(node.name)) {
        if (POPOVER_ATTR_NAMES.has(node.name.text.toLowerCase())) {
          violations.push({
            rule: 'native-popover-attribute',
            file: normalized,
            line: lineOfNode(sf, node),
            message: `Native popover attribute "${node.name.text}" is forbidden; use design-system Dialog, Popover, or Dropdown overlays`,
          })
        }
      }

      if (!disabled.has('native-popover-method') && ts.isCallExpression(node)) {
        const expr = node.expression
        const methodName = ts.isPropertyAccessExpression(expr)
          ? expr.name.text
          : ts.isIdentifier(expr)
            ? expr.text
            : null
        if (methodName && POPOVER_METHOD_NAMES.has(methodName)) {
          violations.push({
            rule: 'native-popover-method',
            file: normalized,
            line: lineOfNode(sf, node),
            message: `Native popover method ${methodName}() is forbidden; use design-system Dialog, Popover, or Dropdown overlays`,
          })
        }
      }

      ts.forEachChild(node, visit)
    }

    visit(sf)
    return violations
  }

  const stripped = stripJsComments(stripHtmlComments(content))
  if (!disabled.has('native-popover-attribute')) {
    HTML_POPOVER_ATTR_RE.lastIndex = 0
    for (const match of stripped.matchAll(HTML_POPOVER_ATTR_RE)) {
      violations.push({
        rule: 'native-popover-attribute',
        file: normalized,
        line: lineNumberAtOffset(stripped, match.index ?? 0),
        message:
          'Native popover attributes (popover/popovertarget/popovertargetaction) are forbidden; use design-system overlays',
      })
    }
  }

  if (!disabled.has('native-popover-method')) {
    POPOVER_METHOD_RE.lastIndex = 0
    for (const match of stripped.matchAll(POPOVER_METHOD_RE)) {
      violations.push({
        rule: 'native-popover-method',
        file: normalized,
        line: lineNumberAtOffset(stripped, match.index ?? 0),
        message:
          'Native popover methods (showPopover/hidePopover/togglePopover) are forbidden; use design-system overlays',
      })
    }
  }

  return violations.sort((a, b) => a.line - b.line || a.rule.localeCompare(b.rule))
}

export function checkNativeOverlayGovernance(
  frontendRoot: string,
  options: NativeOverlayGovernanceOptions = {},
): NativeOverlayViolation[] {
  const files = collectScopedFiles(frontendRoot, 'src', {
    extensions: ['.ts', '.tsx', '.js', '.jsx', '.vue', '.html'],
    files: options.files,
  })
  const violations: NativeOverlayViolation[] = []
  for (const abs of files) {
    const rel = normalizeRelPath(path.relative(frontendRoot, abs))
    violations.push(...checkNativeOverlayFile(rel, fs.readFileSync(abs, 'utf8'), options))
  }
  return violations
}
