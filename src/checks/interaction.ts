import fs from 'node:fs'
import path from 'node:path'
import ts from 'typescript'
import { createTsSourceFile, getStaticStringLiteral, lineOfNode } from './astUtils.js'
import { parseCssRules } from './cssTreeLoader.js'
import {
  collectScopedFiles,
  isExemptPath,
  isTestOrGeneratedFile,
  normalizeRelPath,
  type ScopedCheckOptions,
} from './shared.js'

export type InteractionRuleId = 'no-css-active-pseudo' | 'no-tailwind-active-scale' | 'non-canonical-press-attr'

export interface InteractionViolation {
  rule: InteractionRuleId
  file: string
  line?: number
  message: string
}

export interface InteractionGovernanceOptions extends ScopedCheckOptions {
  /** Forbid `:active` pseudo-class in CSS selectors. Defaults to `true`. */
  forbidCssActivePseudo?: boolean
  /** Forbid Tailwind `active:scale-*` utilities in TS/TSX. Defaults to `true`. */
  forbidTailwindActiveScale?: boolean
  /** Forbid non-canonical `data-*press*` attributes outside `canonicalPressAttribute`. Defaults to `true`. */
  forbidNonCanonicalPressAttr?: boolean
  /** The single canonical pressing state data attribute. Defaults to `'data-app-pressing'`. */
  canonicalPressAttribute?: string
  /** Additional opt-in press marker attributes allowed alongside `canonicalPressAttribute`. Defaults to `['data-app-pressable']`. */
  allowedPressMarkerAttributes?: readonly string[]
}

const ACTIVE_PSEUDO_RE = /(^|[^:]):active(?![a-zA-Z0-9_-])/
const ACTIVE_SCALE_RE = /(?:^|[\s"'`:])(?:[a-z0-9-]+:)*active:scale-[a-z0-9[\].%-]+(?=$|[\s"'`])/g
const DATA_PRESS_ATTR_RE = /\b(data-[a-z0-9-]*press[a-z0-9-]*)\b/gi

function checkPressAttrStrings(
  text: string,
  canonical: string,
  allowed: ReadonlySet<string>,
  relPath: string,
  line: number,
  violations: InteractionViolation[],
): void {
  DATA_PRESS_ATTR_RE.lastIndex = 0
  let m: RegExpExecArray | null
  while ((m = DATA_PRESS_ATTR_RE.exec(text)) !== null) {
    const attr = m[1].toLowerCase()
    if (!allowed.has(attr)) {
      violations.push({
        rule: 'non-canonical-press-attr',
        file: relPath,
        line,
        message: `Non-canonical press attribute "${m[1]}" is forbidden; use "${canonical}"`,
      })
    }
  }
}

export function checkInteractionFile(
  relPath: string,
  content: string,
  options: InteractionGovernanceOptions = {},
): InteractionViolation[] {
  const normalized = normalizeRelPath(relPath)
  if (isTestOrGeneratedFile(normalized) || isExemptPath(normalized, options.exemptFiles ?? [])) {
    return []
  }

  const forbidCssActive = options.forbidCssActivePseudo ?? true
  const forbidTwActiveScale = options.forbidTailwindActiveScale ?? true
  const forbidPressAttr = options.forbidNonCanonicalPressAttr ?? true
  const canonical = options.canonicalPressAttribute ?? 'data-app-pressing'
  const allowedAttrs = new Set<string>([
    canonical.toLowerCase(),
    ...(options.allowedPressMarkerAttributes ?? ['data-app-pressable']).map((a) => a.toLowerCase()),
  ])
  const violations: InteractionViolation[] = []

  if (normalized.endsWith('.css')) {
    const rules = parseCssRules(content, normalized)
    for (const rule of rules) {
      for (const selector of rule.selectors) {
        if (forbidCssActive && ACTIVE_PSEUDO_RE.test(selector)) {
          violations.push({
            rule: 'no-css-active-pseudo',
            file: normalized,
            line: rule.line,
            message: `CSS ":active" pseudo-class in "${selector}" is forbidden; drive press feedback via [${canonical}]`,
          })
        }
        if (forbidPressAttr) {
          checkPressAttrStrings(selector, canonical, allowedAttrs, normalized, rule.line, violations)
        }
      }
    }
    return violations
  }

  if (!normalized.endsWith('.ts') && !normalized.endsWith('.tsx')) return []
  const sf = createTsSourceFile(normalized, content)

  function visit(node: ts.Node) {
    if (forbidPressAttr && ts.isJsxAttribute(node) && ts.isIdentifier(node.name)) {
      const name = node.name.text
      if (/^data-[a-z0-9-]*press[a-z0-9-]*$/i.test(name) && !allowedAttrs.has(name.toLowerCase())) {
        violations.push({
          rule: 'non-canonical-press-attr',
          file: normalized,
          line: lineOfNode(sf, node),
          message: `Non-canonical JSX press attribute "${name}" is forbidden; use "${canonical}"`,
        })
      }
    }

    if (
      forbidPressAttr &&
      ts.isCallExpression(node) &&
      ts.isPropertyAccessExpression(node.expression) &&
      (node.expression.name.text === 'setAttribute' ||
        node.expression.name.text === 'removeAttribute' ||
        node.expression.name.text === 'getAttribute' ||
        node.expression.name.text === 'toggleAttribute') &&
      node.arguments.length >= 1
    ) {
      const arg = getStaticStringLiteral(node.arguments[0])
      if (arg) {
        checkPressAttrStrings(arg, canonical, allowedAttrs, normalized, lineOfNode(sf, node), violations)
      }
    }

    if (
      ts.isStringLiteral(node) ||
      ts.isNoSubstitutionTemplateLiteral(node) ||
      ts.isTemplateHead(node) ||
      ts.isTemplateMiddle(node) ||
      ts.isTemplateTail(node)
    ) {
      const line = lineOfNode(sf, node)
      if (forbidTwActiveScale) {
        ACTIVE_SCALE_RE.lastIndex = 0
        let m: RegExpExecArray | null
        while ((m = ACTIVE_SCALE_RE.exec(node.text)) !== null) {
          violations.push({
            rule: 'no-tailwind-active-scale',
            file: normalized,
            line,
            message: `Tailwind "${m[0].trim()}" is forbidden; drive press scale via [${canonical}]`,
          })
        }
      }
      if (forbidPressAttr) {
        const parent = node.parent
        const alreadyCheckedBySetAttr =
          parent &&
          ts.isCallExpression(parent) &&
          parent.arguments[0] === node &&
          ts.isPropertyAccessExpression(parent.expression) &&
          /^(set|remove|get|toggle)Attribute$/.test(parent.expression.name.text)
        if (!alreadyCheckedBySetAttr) {
          checkPressAttrStrings(node.text, canonical, allowedAttrs, normalized, line, violations)
        }
      }
    }

    ts.forEachChild(node, visit)
  }

  visit(sf)
  return violations
}

export function checkInteractionGovernance(
  frontendRoot: string,
  options: InteractionGovernanceOptions = {},
): InteractionViolation[] {
  const files = collectScopedFiles(frontendRoot, 'src', {
    extensions: ['.ts', '.tsx', '.css'],
    files: options.files,
  })
  const violations: InteractionViolation[] = []
  for (const abs of files) {
    const rel = normalizeRelPath(path.relative(frontendRoot, abs))
    violations.push(...checkInteractionFile(rel, fs.readFileSync(abs, 'utf8'), options))
  }
  return violations
}
