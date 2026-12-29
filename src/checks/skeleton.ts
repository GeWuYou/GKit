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

export type SkeletonRuleId = 'no-adhoc-animate-pulse' | 'skeleton-slot-contract' | 'require-deferred-pending'

export interface SkeletonViolation {
  rule: SkeletonRuleId
  file: string
  line?: number
  message: string
}

export interface SkeletonGovernanceOptions extends ScopedCheckOptions {
  /**
   * Whether a local Skeleton file must exist under `localSkeletonPath`.
   * Defaults to `false` so consumers importing `<Skeleton />` from `@gewuyou/gkit-ui` pass cleanly.
   */
  requireLocalSkeletonFile?: boolean
  /** Relative path to local Skeleton file when `requireLocalSkeletonFile` is true. Defaults to `'src/components/ui/controls.tsx'`. */
  localSkeletonPath?: string
  /** Path prefixes exempt from the ad-hoc `animate-pulse` check. Defaults to `['src/components/ui/']`. */
  exemptPrefixes?: readonly string[]
  /**
   * When true, flags raw `loading`/`isPending` skeleton rendering without `useDeferredPending`.
   * Defaults to `false`.
   */
  requireDeferredPending?: boolean
  /** Hook names accepted as deferred pending wrappers. Defaults to `['useDeferredPending']`. */
  deferredPendingHooks?: readonly string[]
  /** JSX tag names treated as skeletons for deferred-pending checks. Defaults to `['Skeleton']`. */
  skeletonTags?: readonly string[]
}

const DEFAULT_EXEMPT_PREFIXES = ['src/components/ui/']
const DEFAULT_DEFERRED_HOOKS = ['useDeferredPending']
const DEFAULT_SKELETON_TAGS = ['Skeleton']
const RAW_PENDING_IDENT_RE = /^(?:is|has)?(?:Loading|Pending|Fetching)$|^(?:loading|pending|fetching)$/

function subtreeContainsSkeleton(node: ts.Node, skeletonTags: ReadonlySet<string>): boolean {
  let found = false
  function walk(cur: ts.Node) {
    if (found) return
    if (ts.isJsxOpeningElement(cur) || ts.isJsxSelfClosingElement(cur)) {
      const tag = getJsxTagName(cur.tagName)
      if (skeletonTags.has(tag) || tag.endsWith('Skeleton')) {
        found = true
        return
      }
    }
    ts.forEachChild(cur, walk)
  }
  walk(node)
  return found
}

function collectDeferredVars(sf: ts.SourceFile, hooks: ReadonlySet<string>): Set<string> {
  const deferred = new Set<string>()
  function walk(node: ts.Node) {
    if (
      ts.isVariableDeclaration(node) &&
      ts.isIdentifier(node.name) &&
      node.initializer &&
      ts.isCallExpression(node.initializer)
    ) {
      const callee = node.initializer.expression
      const calleeName = ts.isIdentifier(callee)
        ? callee.text
        : ts.isPropertyAccessExpression(callee)
          ? callee.name.text
          : ''
      if (hooks.has(calleeName)) {
        deferred.add(node.name.text)
      }
    }
    ts.forEachChild(node, walk)
  }
  walk(sf)
  return deferred
}

function expressionUsesRawPending(expr: ts.Expression, deferredVars: ReadonlySet<string>): string | null {
  let found: string | null = null
  function walk(cur: ts.Node) {
    if (found) return
    if (ts.isIdentifier(cur)) {
      if (!deferredVars.has(cur.text) && RAW_PENDING_IDENT_RE.test(cur.text)) {
        found = cur.text
        return
      }
    } else if (ts.isPropertyAccessExpression(cur)) {
      if (RAW_PENDING_IDENT_RE.test(cur.name.text)) {
        found = cur.getText()
        return
      }
    }
    ts.forEachChild(cur, walk)
  }
  walk(expr)
  return found
}

export function checkSkeletonFile(
  relPath: string,
  content: string,
  options: SkeletonGovernanceOptions = {},
): SkeletonViolation[] {
  const normalized = normalizeRelPath(relPath)
  if (isTestOrGeneratedFile(normalized)) return []
  if (isExemptPath(normalized, options.exemptFiles ?? [])) return []

  const localSkeletonPath = normalizeRelPath(options.localSkeletonPath ?? 'src/components/ui/controls.tsx')
  const exemptPrefixes = options.exemptPrefixes ?? DEFAULT_EXEMPT_PREFIXES

  const violations: SkeletonViolation[] = []
  const sf = createTsSourceFile(normalized, content)

  if (normalized === localSkeletonPath) {
    let definesSkeleton = false
    let foundSkeletonSlot = false
    function inspectControls(node: ts.Node) {
      if (ts.isFunctionDeclaration(node) && node.name?.text === 'Skeleton') {
        definesSkeleton = true
      }
      if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.name.text === 'Skeleton') {
        definesSkeleton = true
      }
      if (ts.isJsxAttribute(node) && ts.isIdentifier(node.name) && node.name.text === 'data-slot') {
        if (node.initializer && ts.isStringLiteral(node.initializer) && node.initializer.text === 'skeleton') {
          foundSkeletonSlot = true
        }
      }
      ts.forEachChild(node, inspectControls)
    }
    inspectControls(sf)
    if ((options.requireLocalSkeletonFile || definesSkeleton) && !foundSkeletonSlot) {
      violations.push({
        rule: 'skeleton-slot-contract',
        file: normalized,
        message: `Shared <Skeleton /> in ${localSkeletonPath} must preserve data-slot="skeleton"`,
      })
    }
    return violations
  }

  if (exemptPrefixes.some((prefix) => normalized.startsWith(normalizeRelPath(prefix)))) return []

  function inspectLiterals(node: ts.Node) {
    if (
      ts.isStringLiteral(node) ||
      ts.isNoSubstitutionTemplateLiteral(node) ||
      ts.isTemplateHead(node) ||
      ts.isTemplateMiddle(node) ||
      ts.isTemplateTail(node)
    ) {
      if (/\banimate-pulse\b/.test(node.text)) {
        violations.push({
          rule: 'no-adhoc-animate-pulse',
          file: normalized,
          line: lineOfNode(sf, node),
          message:
            'Ad-hoc "animate-pulse" placeholder forbidden outside UI primitives; use shared <Skeleton /> (data-slot="skeleton").',
        })
      }
    }
    ts.forEachChild(node, inspectLiterals)
  }

  inspectLiterals(sf)

  if (options.requireDeferredPending && normalized.endsWith('.tsx')) {
    const deferredHooks = new Set(options.deferredPendingHooks ?? DEFAULT_DEFERRED_HOOKS)
    const skeletonTags = new Set(options.skeletonTags ?? DEFAULT_SKELETON_TAGS)
    const deferredVars = collectDeferredVars(sf, deferredHooks)
    const reportedLines = new Set<number>()

    const report = (node: ts.Node, rawIdent: string) => {
      const line = lineOfNode(sf, node)
      if (reportedLines.has(line)) return
      reportedLines.add(line)
      violations.push({
        rule: 'require-deferred-pending',
        file: normalized,
        line,
        message: `Skeleton rendering guarded by raw pending flag "${rawIdent}" must use useDeferredPending() to prevent loading flicker`,
      })
    }

    function inspectDeferred(node: ts.Node) {
      if (
        ts.isBinaryExpression(node) &&
        node.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken &&
        subtreeContainsSkeleton(node.right, skeletonTags)
      ) {
        const raw = expressionUsesRawPending(node.left, deferredVars)
        if (raw) report(node, raw)
      } else if (
        ts.isConditionalExpression(node) &&
        (subtreeContainsSkeleton(node.whenTrue, skeletonTags) || subtreeContainsSkeleton(node.whenFalse, skeletonTags))
      ) {
        const raw = expressionUsesRawPending(node.condition, deferredVars)
        if (raw) report(node, raw)
      } else if (ts.isIfStatement(node) && subtreeContainsSkeleton(node.thenStatement, skeletonTags)) {
        const raw = expressionUsesRawPending(node.expression, deferredVars)
        if (raw) report(node, raw)
      }
      ts.forEachChild(node, inspectDeferred)
    }

    inspectDeferred(sf)
  }

  return violations
}

export function checkSkeletonGovernance(
  frontendRoot: string,
  options: SkeletonGovernanceOptions = {},
): SkeletonViolation[] {
  const violations: SkeletonViolation[] = []
  const localSkeletonPath = normalizeRelPath(options.localSkeletonPath ?? 'src/components/ui/controls.tsx')

  if (options.requireLocalSkeletonFile) {
    const absControls = path.join(frontendRoot, localSkeletonPath)
    if (!fs.existsSync(absControls)) {
      violations.push({
        rule: 'skeleton-slot-contract',
        file: localSkeletonPath,
        message: `Missing ${localSkeletonPath} defining shared <Skeleton />`,
      })
    }
  }

  const files = collectScopedFiles(frontendRoot, 'src', {
    extensions: ['.ts', '.tsx'],
    files: options.files,
  })
  for (const abs of files) {
    const rel = normalizeRelPath(path.relative(frontendRoot, abs))
    const content = fs.readFileSync(abs, 'utf8')
    violations.push(...checkSkeletonFile(rel, content, options))
  }
  return violations
}
