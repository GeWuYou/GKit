import fs from 'node:fs'
import path from 'node:path'
import {
  buildScopeSet,
  collectScopedFiles,
  isExemptPath,
  isInFileScope,
  normalizeRelPath,
  type ScopedCheckOptions,
} from './shared.js'

export type FileSizeRuleId = 'file-too-large' | 'invalid-baseline' | 'stale-baseline'

export interface FileSizeViolation {
  rule: FileSizeRuleId
  file: string
  line?: number
  message: string
}

export interface FileSizeGovernanceOptions extends ScopedCheckOptions {
  /** Default maximum physical line count for non-generated files. Defaults to `500`. */
  defaultMaxLines?: number
  /** Per-file maximum line count ratchet overrides (keyed by normalized relative path). */
  ratchetOverrides?: Readonly<Record<string, number>>
  /** Optional relative path to a JSON baseline file mapping relative paths to max line counts. */
  baselinePath?: string
  /** Flag stale baseline/override entries whose file is missing or already `<= defaultMaxLines`. Defaults to `false`. */
  strictRatchet?: boolean
  /** File extensions included in scanning. Defaults to `['.ts', '.tsx', '.css']`. */
  includeExtensions?: readonly string[]
  /** Relative path prefixes exempt from line-count limits. Defaults to `['src/api/generated/']`. */
  exemptPrefixes?: readonly string[]
  /** Whether to include `.test.*`/`.spec.*` files. Defaults to `false`. */
  includeTests?: boolean
}

const DEFAULT_EXTENSIONS = ['.ts', '.tsx', '.css'] as const
const DEFAULT_EXEMPT_PREFIXES = ['src/api/generated/'] as const

export function countPhysicalLines(content: string): number {
  if (content.length === 0) return 0
  const trimmed = content.endsWith('\r\n')
    ? content.slice(0, -2)
    : content.endsWith('\n')
      ? content.slice(0, -1)
      : content
  if (trimmed.length === 0) return 1
  return trimmed.split(/\r?\n/).length
}

function loadBaselineOverrides(frontendRoot: string, baselinePath: string): Record<string, number> {
  const abs = path.join(frontendRoot, baselinePath)
  if (!fs.existsSync(abs)) {
    throw new Error(`File-size baseline not found: ${baselinePath}`)
  }
  const parsed = JSON.parse(fs.readFileSync(abs, 'utf8')) as unknown
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error(`Invalid file-size baseline JSON in ${baselinePath}`)
  }
  const record = parsed as Record<string, unknown>
  const nested =
    (record.overrides && typeof record.overrides === 'object' ? (record.overrides as Record<string, unknown>) : null) ??
    (record.files && typeof record.files === 'object' ? (record.files as Record<string, unknown>) : null) ??
    record

  const out: Record<string, number> = {}
  for (const [k, v] of Object.entries(nested)) {
    if (typeof v === 'number' && Number.isFinite(v)) {
      out[normalizeRelPath(k)] = v
    }
  }
  return out
}

export function checkFileSizeFile(
  relPath: string,
  content: string,
  options: FileSizeGovernanceOptions = {},
  mergedOverrides?: Readonly<Record<string, number>>,
): FileSizeViolation[] {
  const normalized = normalizeRelPath(relPath)
  const exemptPrefixes = (options.exemptPrefixes ?? DEFAULT_EXEMPT_PREFIXES).map((p) => normalizeRelPath(p))
  if (exemptPrefixes.some((prefix) => normalized.startsWith(prefix))) return []
  if (isExemptPath(normalized, options.exemptFiles ?? [])) return []

  const defaultMax = options.defaultMaxLines ?? 500
  const overrides = mergedOverrides ?? normalizeOverrideKeys(options.ratchetOverrides ?? {})
  const maxLines = overrides[normalized] ?? defaultMax
  const lineCount = countPhysicalLines(content)

  if (lineCount > maxLines) {
    return [
      {
        rule: 'file-too-large',
        file: normalized,
        line: lineCount,
        message: `File has ${lineCount} physical lines, exceeding limit of ${maxLines} lines`,
      },
    ]
  }
  return []
}

function normalizeOverrideKeys(overrides: Readonly<Record<string, number>>): Record<string, number> {
  const out: Record<string, number> = {}
  for (const [k, v] of Object.entries(overrides)) {
    out[normalizeRelPath(k)] = v
  }
  return out
}

export function checkFileSizeGovernance(
  frontendRoot: string,
  options: FileSizeGovernanceOptions = {},
): FileSizeViolation[] {
  const violations: FileSizeViolation[] = []
  let mergedOverrides: Record<string, number> = {}

  if (options.baselinePath) {
    const baselineRel = normalizeRelPath(options.baselinePath)
    try {
      mergedOverrides = loadBaselineOverrides(frontendRoot, baselineRel)
    } catch (err) {
      violations.push({
        rule: 'invalid-baseline',
        file: baselineRel,
        message: (err as Error).message,
      })
    }
  }

  if (options.ratchetOverrides) {
    mergedOverrides = { ...mergedOverrides, ...normalizeOverrideKeys(options.ratchetOverrides) }
  }

  const files = collectScopedFiles(frontendRoot, 'src', {
    extensions: options.includeExtensions ?? DEFAULT_EXTENSIONS,
    includeTests: options.includeTests ?? false,
    files: options.files,
  })

  const scannedLineCounts = new Map<string, number>()
  for (const abs of files) {
    const rel = normalizeRelPath(path.relative(frontendRoot, abs))
    const content = fs.readFileSync(abs, 'utf8')
    scannedLineCounts.set(rel, countPhysicalLines(content))
    violations.push(...checkFileSizeFile(rel, content, options, mergedOverrides))
  }

  if (options.strictRatchet) {
    const defaultMax = options.defaultMaxLines ?? 500
    const scopeSet = buildScopeSet(options.files)
    for (const [rel, limit] of Object.entries(mergedOverrides).sort(([a], [b]) => a.localeCompare(b))) {
      if (!isInFileScope(rel, scopeSet)) continue
      const abs = path.join(frontendRoot, rel)
      if (!fs.existsSync(abs) || !fs.statSync(abs).isFile()) {
        violations.push({
          rule: 'stale-baseline',
          file: rel,
          message: `Stale file-size baseline entry for missing file "${rel}" (limit ${limit}); remove it from baseline/ratchetOverrides`,
        })
        continue
      }
      const lineCount = scannedLineCounts.get(rel) ?? countPhysicalLines(fs.readFileSync(abs, 'utf8'))
      if (lineCount <= defaultMax) {
        violations.push({
          rule: 'stale-baseline',
          file: rel,
          line: lineCount,
          message: `Stale file-size baseline entry for "${rel}" (${lineCount} lines <= default limit ${defaultMax}); remove override`,
        })
      }
    }
  }

  return violations
}
