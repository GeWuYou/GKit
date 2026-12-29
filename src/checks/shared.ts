import fs from 'node:fs'
import path from 'node:path'

/** Unified governance check violation shape across all GKit checks. */
export interface GovernanceCheckViolation<TRule extends string = string> {
  rule: TRule
  file: string
  line?: number
  message: string
}

/** Shared file-scoping and exemption options supported across governance checks. */
export interface ScopedCheckOptions {
  /** Optional relative file path allow-list (e.g. from `--files-json`) to scope scanning. */
  files?: readonly string[]
  /** Specific relative file paths (or suffixes) exempt from scanning. */
  exemptFiles?: readonly string[]
}

export const DEFAULT_SKIP_DIRS = ['node_modules', 'dist', 'generated', '.git', 'coverage'] as const

export function normalizeRelPath(filePath: string): string {
  return filePath.replace(/\\/g, '/').replace(/^\.\//, '')
}

function globToRegExp(globPattern: string): RegExp {
  let out = '^'
  for (let i = 0; i < globPattern.length; i += 1) {
    const ch = globPattern[i]!
    if (ch === '*') {
      if (globPattern[i + 1] === '*') {
        if (globPattern[i + 2] === '/') {
          out += '(?:.*/)?'
          i += 2
        } else {
          out += '.*'
          i += 1
        }
      } else {
        out += '[^/]*'
      }
    } else if (ch === '?') {
      out += '[^/]'
    } else {
      out += ch.replace(/[.+^${}()|[\]\\]/g, '\\$&')
    }
  }
  out += '$'
  return new RegExp(out)
}

export function isExemptPath(relPath: string, exemptFiles: readonly string[]): boolean {
  const normalized = normalizeRelPath(relPath)
  return exemptFiles.some((entry) => {
    const clean = normalizeRelPath(entry)
    if (!clean) return false
    if (clean.includes('*') || clean.includes('?')) {
      return globToRegExp(clean).test(normalized)
    }
    if (clean.endsWith('/')) {
      return normalized.startsWith(clean) || normalized.includes(`/${clean}`)
    }
    return normalized === clean || normalized.endsWith(`/${clean}`) || normalized.endsWith(clean)
  })
}

export function matchesPrefixOrPattern(relPath: string, patterns: readonly string[]): boolean {
  const normalized = normalizeRelPath(relPath)
  return patterns.some((pattern) => {
    const clean = normalizeRelPath(pattern)
    if (!clean) return false
    if (normalized === clean || normalized.startsWith(clean) || normalized.endsWith(clean)) return true
    return normalized.includes(clean)
  })
}

export function isTestOrGeneratedFile(relPath: string): boolean {
  const normalized = normalizeRelPath(relPath)
  return (
    /\.(test|spec)\.(ts|tsx|js|jsx|mts|cts)$/.test(normalized) ||
    normalized.startsWith('src/test/') ||
    normalized.startsWith('src/api/generated/')
  )
}

export function buildScopeSet(files?: readonly string[]): ReadonlySet<string> | null {
  if (!files) return null
  return new Set(files.map((f) => normalizeRelPath(f)))
}

export function isInFileScope(relPath: string, scopeSet: ReadonlySet<string> | null): boolean {
  if (!scopeSet) return true
  return scopeSet.has(normalizeRelPath(relPath))
}

export interface WalkFilesOptions {
  extensions: readonly string[]
  skipDirs?: readonly string[]
  includeTests?: boolean
  includeGenerated?: boolean
  files?: readonly string[]
}

function walkDirRecursive(
  dir: string,
  extensions: readonly string[],
  skipDirs: ReadonlySet<string>,
  includeTests: boolean,
  out: string[],
): void {
  if (!fs.existsSync(dir)) return
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (skipDirs.has(entry.name)) continue
    const abs = path.join(dir, entry.name)
    if (entry.isDirectory()) {
      walkDirRecursive(abs, extensions, skipDirs, includeTests, out)
    } else if (entry.isFile() && extensions.some((ext) => entry.name.endsWith(ext))) {
      if (!includeTests && /\.(test|spec)\.(ts|tsx|js|jsx)$/.test(entry.name)) continue
      out.push(abs)
    }
  }
}

export function collectScopedFiles(frontendRoot: string, baseSubdir: string, options: WalkFilesOptions): string[] {
  const scopeSet = buildScopeSet(options.files)
  const skipDirs = new Set<string>([...DEFAULT_SKIP_DIRS, ...(options.skipDirs ?? [])])
  if (options.includeGenerated) {
    skipDirs.delete('generated')
  }
  const includeTests = options.includeTests ?? false
  const baseDir = baseSubdir ? path.join(frontendRoot, baseSubdir) : frontendRoot

  if (scopeSet) {
    const out: string[] = []
    for (const rel of [...scopeSet].sort()) {
      if (baseSubdir) {
        const prefix = `${normalizeRelPath(baseSubdir).replace(/\/$/, '')}/`
        if (!rel.startsWith(prefix)) continue
      }
      if (!options.extensions.some((ext) => rel.endsWith(ext))) continue
      if (!includeTests && /\.(test|spec)\.(ts|tsx|js|jsx)$/.test(rel)) continue
      const segments = rel.split('/')
      if (segments.some((seg) => skipDirs.has(seg))) continue
      const abs = path.join(frontendRoot, rel)
      if (fs.existsSync(abs) && fs.statSync(abs).isFile()) {
        out.push(abs)
      }
    }
    return out
  }

  const out: string[] = []
  walkDirRecursive(baseDir, options.extensions, skipDirs, includeTests, out)
  return out.sort()
}

export function stripCssComments(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\//g, (match) => match.replace(/[^\n]/g, ' '))
}

export function stripJsAndCssComments(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\//g, (match) => match.replace(/[^\n]/g, ' ')).replace(/(^|[^:])\/\/.*$/gm, '$1')
}

export function mergeScopedOptions<T extends ScopedCheckOptions>(
  sharedExempt: readonly string[],
  sharedFiles: readonly string[] | undefined,
  sub: T | undefined,
  extraDefaults?: Partial<T>,
): T {
  const mergedExempt = [...sharedExempt, ...(sub?.exemptFiles ?? [])]
  const effectiveFiles = sub?.files ?? sharedFiles
  return {
    ...extraDefaults,
    ...sub,
    exemptFiles: mergedExempt,
    ...(effectiveFiles !== undefined ? { files: effectiveFiles } : {}),
  } as unknown as T
}
