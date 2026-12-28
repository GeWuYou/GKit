import fs from 'node:fs'
import path from 'node:path'
import ts from 'typescript'

export type SkeletonRuleId = 'no-adhoc-animate-pulse' | 'skeleton-slot-contract'

export interface SkeletonViolation {
  rule: SkeletonRuleId
  file: string
  line?: number
  message: string
}

export interface SkeletonGovernanceOptions {
  /**
   * Whether a local Skeleton file must exist under `localSkeletonPath`.
   * Defaults to `false` so consumers importing `<Skeleton />` from `@gewuyou/gkit-ui` pass cleanly.
   */
  requireLocalSkeletonFile?: boolean
  /** Relative path to local Skeleton file when `requireLocalSkeletonFile` is true. Defaults to `'src/components/ui/controls.tsx'`. */
  localSkeletonPath?: string
  /** Path prefixes exempt from the ad-hoc `animate-pulse` check. Defaults to `['src/components/ui/']`. */
  exemptPrefixes?: readonly string[]
  /** Specific relative file paths exempt from scanning. */
  exemptFiles?: readonly string[]
}

const DEFAULT_EXEMPT_PREFIXES = ['src/components/ui/']

function collectSourceFiles(dir: string): string[] {
  const out: string[] = []
  if (!fs.existsSync(dir)) return out
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const abs = path.join(dir, entry.name)
    if (entry.isDirectory()) out.push(...collectSourceFiles(abs))
    else if (entry.isFile() && /\.(ts|tsx)$/.test(entry.name)) out.push(abs)
  }
  return out.sort()
}

function isExemptFile(relPath: string, exemptFiles: readonly string[]): boolean {
  return exemptFiles.some((entry) => {
    const clean = entry.replace(/\\/g, '/')
    return relPath === clean || relPath.endsWith(`/${clean}`) || relPath.endsWith(clean)
  })
}

export function checkSkeletonFile(
  relPath: string,
  content: string,
  options: SkeletonGovernanceOptions = {},
): SkeletonViolation[] {
  const normalized = relPath.replace(/\\/g, '/')
  if (/\.(test|spec)\.(ts|tsx)$/.test(normalized) || normalized.startsWith('src/test/')) return []
  if (normalized.startsWith('src/api/generated/')) return []
  if (isExemptFile(normalized, options.exemptFiles ?? [])) return []

  const localSkeletonPath = (options.localSkeletonPath ?? 'src/components/ui/controls.tsx').replace(/\\/g, '/')
  const exemptPrefixes = options.exemptPrefixes ?? DEFAULT_EXEMPT_PREFIXES

  const violations: SkeletonViolation[] = []
  const kind = normalized.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS
  const sf = ts.createSourceFile(normalized, content, ts.ScriptTarget.Latest, true, kind)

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

  if (exemptPrefixes.some((prefix) => normalized.startsWith(prefix))) return []

  function inspectLiterals(node: ts.Node) {
    if (
      ts.isStringLiteral(node) ||
      ts.isNoSubstitutionTemplateLiteral(node) ||
      ts.isTemplateHead(node) ||
      ts.isTemplateMiddle(node) ||
      ts.isTemplateTail(node)
    ) {
      if (/\banimate-pulse\b/.test(node.text)) {
        const line = sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1
        violations.push({
          rule: 'no-adhoc-animate-pulse',
          file: normalized,
          line,
          message:
            'Ad-hoc "animate-pulse" placeholder forbidden outside UI primitives; use shared <Skeleton /> (data-slot="skeleton").',
        })
      }
    }
    ts.forEachChild(node, inspectLiterals)
  }

  inspectLiterals(sf)
  return violations
}

export function checkSkeletonGovernance(
  frontendRoot: string,
  options: SkeletonGovernanceOptions = {},
): SkeletonViolation[] {
  const srcDir = path.join(frontendRoot, 'src')
  const violations: SkeletonViolation[] = []
  const localSkeletonPath = (options.localSkeletonPath ?? 'src/components/ui/controls.tsx').replace(/\\/g, '/')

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

  for (const abs of collectSourceFiles(srcDir)) {
    const rel = path.relative(frontendRoot, abs).split(path.sep).join('/')
    const content = fs.readFileSync(abs, 'utf8')
    violations.push(...checkSkeletonFile(rel, content, options))
  }
  return violations
}
