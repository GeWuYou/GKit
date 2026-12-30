import fs from 'node:fs'
import path from 'node:path'
import {
  collectScopedFiles,
  isExemptPath,
  isTestOrGeneratedFile,
  lineNumberAtOffset,
  normalizeRelPath,
  stripJsComments,
  type ScopedCheckOptions,
} from './shared.js'

export type AutoLoadRuleId = 'auto-load-manual-trigger'

export interface AutoLoadViolation {
  rule: AutoLoadRuleId
  file: string
  line: number
  message: string
}

export interface AutoLoadGovernanceOptions extends ScopedCheckOptions {
  /**
   * Opt-in patterns (string regexes or RegExp instances) representing manual load-more triggers
   * that should be replaced by automatic incremental loading (e.g. `AppInfiniteScroll`).
   * When omitted or empty, the check is a no-op so existing consumers are unaffected.
   */
  patterns?: readonly (string | RegExp)[]
  /**
   * Primitives or APIs whose presence in a file marks it compliant with automatic loading.
   * Defaults to `['AppInfiniteScroll', 'IntersectionObserver']`.
   */
  allowedPrimitives?: readonly string[]
}

const DEFAULT_ALLOWED_PRIMITIVES: readonly string[] = ['AppInfiniteScroll', 'IntersectionObserver']

function compilePattern(raw: string | RegExp): RegExp | null {
  if (raw instanceof RegExp) {
    const flags = raw.flags.includes('g') ? raw.flags : `${raw.flags}g`
    return new RegExp(raw.source, flags)
  }
  const trimmed = raw.trim()
  if (trimmed.length === 0) return null
  return new RegExp(trimmed, 'gu')
}

function hasAllowedPrimitive(content: string, primitives: readonly string[]): boolean {
  return primitives.some((token) => token.length > 0 && content.includes(token))
}

/**
 * Checks a single source file for configured manual load-more patterns when no approved
 * automatic incremental-loading primitive is referenced in the file.
 */
export function checkAutoLoadFile(
  relPath: string,
  content: string,
  options: AutoLoadGovernanceOptions = {},
): AutoLoadViolation[] {
  const rawPatterns = options.patterns ?? []
  if (rawPatterns.length === 0) return []

  const normalized = normalizeRelPath(relPath)
  if (!/\.(?:[cm]?[jt]sx?|vue)$/.test(normalized)) return []
  if (isTestOrGeneratedFile(normalized) || isExemptPath(normalized, options.exemptFiles ?? [])) return []

  const stripped = stripJsComments(content)
  const allowedPrimitives = options.allowedPrimitives ?? DEFAULT_ALLOWED_PRIMITIVES
  if (hasAllowedPrimitive(stripped, allowedPrimitives)) return []

  const compiled = rawPatterns.map(compilePattern).filter((rx): rx is RegExp => rx !== null)
  if (compiled.length === 0) return []

  const violations: AutoLoadViolation[] = []
  const seenLines = new Set<number>()

  for (const regex of compiled) {
    regex.lastIndex = 0
    for (const match of stripped.matchAll(regex)) {
      const line = lineNumberAtOffset(stripped, match.index ?? 0)
      if (seenLines.has(line)) continue
      seenLines.add(line)
      violations.push({
        rule: 'auto-load-manual-trigger',
        file: normalized,
        line,
        message: `Manual load-more pattern "${match[0]}" found without an approved auto-load primitive (${allowedPrimitives.join(', ')})`,
      })
    }
  }

  return violations.sort((a, b) => a.line - b.line)
}

/**
 * Opt-in governance check ensuring configured manual load-more triggers are replaced
 * with automatic incremental loading primitives such as `AppInfiniteScroll`.
 */
export function checkAutoLoadGovernance(
  frontendRoot: string,
  options: AutoLoadGovernanceOptions = {},
): AutoLoadViolation[] {
  if (!options.patterns || options.patterns.length === 0) return []

  const files = collectScopedFiles(frontendRoot, 'src', {
    extensions: ['.ts', '.tsx', '.js', '.jsx', '.vue'],
    files: options.files,
  })
  const violations: AutoLoadViolation[] = []
  for (const abs of files) {
    const rel = normalizeRelPath(path.relative(frontendRoot, abs))
    violations.push(...checkAutoLoadFile(rel, fs.readFileSync(abs, 'utf8'), options))
  }
  return violations
}
