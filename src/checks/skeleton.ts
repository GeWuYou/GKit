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

export type SkeletonRuleId =
  | 'no-adhoc-animate-pulse'
  | 'skeleton-slot-contract'
  | 'require-deferred-pending'
  | 'skeleton-region-missing'
  | 'skeleton-region-unpaired'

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
  /** Optional list of declared `data-loading-region` IDs that must appear in runtime source. */
  expectedRegions?: readonly string[]
  /** When true, verifies every `data-loading-phase` region pairs both `"skeleton"` and `"content"`. Defaults to `true`. */
  checkPhasePairing?: boolean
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

function readStaticJsxString(attrs: ts.JsxAttributes, name: string): string | null {
  const attr = getJsxAttribute(attrs, name)
  if (!attr?.initializer) return null
  if (ts.isStringLiteral(attr.initializer)) return attr.initializer.text
  if (ts.isJsxExpression(attr.initializer)) return getStaticStringLiteral(attr.initializer.expression)
  return null
}

function collectRegionPhases(
  sf: ts.SourceFile,
  regionsFound: Set<string>,
  regionPhases: Map<string, { phases: Set<string>; file: string; line: number }>,
  relPath: string,
): void {
  const visit = (node: ts.Node) => {
    if (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) {
      const regionId = readStaticJsxString(node.attributes, 'data-loading-region')
      const multiRegions = readStaticJsxString(node.attributes, 'data-loading-regions')
      const phase = readStaticJsxString(node.attributes, 'data-loading-phase')
      if (multiRegions) {
        for (const id of multiRegions.split(/\s+/).filter(Boolean)) regionsFound.add(id)
      }
      if (regionId) {
        regionsFound.add(regionId)
        if (phase) {
          let entry = regionPhases.get(regionId)
          if (!entry) {
            entry = { phases: new Set(), file: relPath, line: lineOfNode(sf, node) }
            regionPhases.set(regionId, entry)
          }
          entry.phases.add(phase)
        }
      }
    }
    ts.forEachChild(node, visit)
  }
  visit(sf)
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
  const regionsFound = new Set<string>()
  const regionPhases = new Map<string, { phases: Set<string>; file: string; line: number }>()

  for (const abs of files) {
    const rel = normalizeRelPath(path.relative(frontendRoot, abs))
    const content = fs.readFileSync(abs, 'utf8')
    violations.push(...checkSkeletonFile(rel, content, options))
    if (rel.endsWith('.tsx') && !isTestOrGeneratedFile(rel) && !isExemptPath(rel, options.exemptFiles ?? [])) {
      collectRegionPhases(createTsSourceFile(rel, content), regionsFound, regionPhases, rel)
    }
  }

  if (options.checkPhasePairing ?? true) {
    for (const [regionId, info] of regionPhases.entries()) {
      if (!info.phases.has('skeleton') || !info.phases.has('content')) {
        violations.push({
          rule: 'skeleton-region-unpaired',
          file: info.file,
          line: info.line,
          message: `Loading region "${regionId}" declares data-loading-phase (${[...info.phases].join(', ')}) without pairing both "skeleton" and "content" branches.`,
        })
      }
    }
  }

  if (options.expectedRegions && options.expectedRegions.length > 0 && !options.files) {
    for (const expected of options.expectedRegions) {
      if (!regionsFound.has(expected)) {
        violations.push({
          rule: 'skeleton-region-missing',
          file: 'src/',
          message: `Declared loading region "${expected}" was not found via data-loading-region / data-loading-regions in runtime source.`,
        })
      }
    }
  }

  return violations
}
