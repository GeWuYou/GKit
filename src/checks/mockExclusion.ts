import fs from 'node:fs'
import path from 'node:path'
import ts from 'typescript'
import { createTsSourceFile, getStaticStringLiteral, lineOfNode } from './astUtils.js'
import {
  collectScopedFiles,
  isExemptPath,
  isTestOrGeneratedFile,
  normalizeRelPath,
  type ScopedCheckOptions,
} from './shared.js'

export type MockExclusionRuleId = 'forbidden-mock-file' | 'forbidden-mock-import' | 'forbidden-dist-mock-artifact'

export interface MockExclusionViolation {
  rule: MockExclusionRuleId
  file: string
  line?: number
  message: string
}

export interface MockExclusionOptions extends ScopedCheckOptions {
  /** Import specifier prefixes/substrings forbidden in runtime `src/`. */
  forbiddenImportSpecifiers?: readonly string[]
  /** File path substrings/suffixes forbidden inside runtime `src/`. */
  forbiddenFilePatterns?: readonly string[]
  /** Optionally scan `dist/` manifest and built JS chunks for mock/test artifacts. Defaults to `false`. */
  scanDist?: boolean
  /** Build directory relative to frontendRoot when `scanDist` is true. Defaults to `'dist'`. */
  distDir?: string
  /** Substrings forbidden inside `dist/` manifest keys, filenames, or JS chunks when `scanDist` is true. */
  distForbiddenMarkers?: readonly string[]
}

const DEFAULT_FORBIDDEN_IMPORTS = [
  'vitest',
  '@testing-library/',
  'msw',
  'happy-dom',
  '__mocks__',
  '/mocks/',
  '.mock',
  '.fixture',
] as const

const DEFAULT_FORBIDDEN_FILE_PATTERNS = ['__mocks__/', '/mocks/', '.mock.', '.fixture.'] as const

const DEFAULT_DIST_MARKERS = ['msw', '__mocks__', 'mockServiceWorker', '@testing-library', 'vitest'] as const

function matchesSpecifier(specifier: string, forbidden: readonly string[]): string | null {
  for (const pattern of forbidden) {
    if (
      specifier === pattern ||
      specifier.startsWith(`${pattern}/`) ||
      specifier.startsWith(pattern) ||
      specifier.includes(pattern)
    ) {
      return pattern
    }
  }
  return null
}

function matchesMockFilePath(relPath: string, patterns: readonly string[]): string | null {
  const withLeadingSlash = `/${relPath}`
  for (const pattern of patterns) {
    const clean = pattern.replace(/\\/g, '/')
    if (relPath.includes(clean) || withLeadingSlash.includes(clean)) {
      return pattern
    }
  }
  return null
}

export function checkMockExclusionFile(
  relPath: string,
  content: string,
  options: MockExclusionOptions = {},
): MockExclusionViolation[] {
  const normalized = normalizeRelPath(relPath)
  if (!normalized.endsWith('.ts') && !normalized.endsWith('.tsx')) return []
  if (isTestOrGeneratedFile(normalized)) return []
  if (isExemptPath(normalized, options.exemptFiles ?? [])) return []

  const violations: MockExclusionViolation[] = []
  const filePatterns = options.forbiddenFilePatterns ?? DEFAULT_FORBIDDEN_FILE_PATTERNS
  const importPatterns = options.forbiddenImportSpecifiers ?? DEFAULT_FORBIDDEN_IMPORTS

  const matchedFile = matchesMockFilePath(normalized, filePatterns)
  if (matchedFile) {
    violations.push({
      rule: 'forbidden-mock-file',
      file: normalized,
      line: 1,
      message: `Mock/fixture file "${normalized}" (matched "${matchedFile}") is forbidden inside runtime src/`,
    })
  }

  const sf = createTsSourceFile(normalized, content)

  function checkSpec(specifier: string, node: ts.Node) {
    const matched = matchesSpecifier(specifier, importPatterns)
    if (matched) {
      violations.push({
        rule: 'forbidden-mock-import',
        file: normalized,
        line: lineOfNode(sf, node),
        message: `Forbidden test/mock import "${specifier}" (matched "${matched}") in runtime source`,
      })
    }
  }

  function visit(node: ts.Node) {
    if (ts.isImportDeclaration(node) && ts.isStringLiteral(node.moduleSpecifier)) {
      checkSpec(node.moduleSpecifier.text, node)
    } else if (ts.isExportDeclaration(node) && node.moduleSpecifier && ts.isStringLiteral(node.moduleSpecifier)) {
      checkSpec(node.moduleSpecifier.text, node)
    } else if (ts.isCallExpression(node)) {
      if (node.expression.kind === ts.SyntaxKind.ImportKeyword && node.arguments.length >= 1) {
        const spec = getStaticStringLiteral(node.arguments[0])
        if (spec) checkSpec(spec, node)
      } else if (ts.isIdentifier(node.expression) && node.expression.text === 'require' && node.arguments.length >= 1) {
        const spec = getStaticStringLiteral(node.arguments[0])
        if (spec) checkSpec(spec, node)
      }
    }
    ts.forEachChild(node, visit)
  }

  visit(sf)
  return violations
}

function scanDistForMocks(
  frontendRoot: string,
  distRel: string,
  markers: readonly string[],
  violations: MockExclusionViolation[],
): void {
  const distAbs = path.join(frontendRoot, distRel)
  if (!fs.existsSync(distAbs)) return

  const manifestCandidates = [path.join(distAbs, '.vite/manifest.json'), path.join(distAbs, 'manifest.json')]
  const manifestAbs = manifestCandidates.find((p) => fs.existsSync(p))
  if (manifestAbs) {
    const raw = fs.readFileSync(manifestAbs, 'utf8')
    const relManifest = normalizeRelPath(path.relative(frontendRoot, manifestAbs))
    for (const marker of markers) {
      if (raw.includes(marker)) {
        violations.push({
          rule: 'forbidden-dist-mock-artifact',
          file: relManifest,
          message: `Build manifest contains forbidden mock/test reference "${marker}"`,
        })
      }
    }
  }

  const assets = collectScopedFiles(frontendRoot, distRel, {
    extensions: ['.js', '.mjs', '.cjs'],
    skipDirs: ['node_modules', '.git'],
  })
  for (const abs of assets) {
    const rel = normalizeRelPath(path.relative(frontendRoot, abs))
    const code = fs.readFileSync(abs, 'utf8')
    for (const marker of markers) {
      if (rel.includes(marker) || code.includes(marker)) {
        violations.push({
          rule: 'forbidden-dist-mock-artifact',
          file: rel,
          message: `Built asset "${rel}" contains forbidden mock/test artifact "${marker}"`,
        })
      }
    }
  }
}

export function checkMockExclusionGovernance(
  frontendRoot: string,
  options: MockExclusionOptions = {},
): MockExclusionViolation[] {
  const violations: MockExclusionViolation[] = []
  const files = collectScopedFiles(frontendRoot, 'src', {
    extensions: ['.ts', '.tsx'],
    files: options.files,
  })

  for (const abs of files) {
    const rel = normalizeRelPath(path.relative(frontendRoot, abs))
    const content = fs.readFileSync(abs, 'utf8')
    violations.push(...checkMockExclusionFile(rel, content, options))
  }

  if (options.scanDist) {
    const distRel = normalizeRelPath(options.distDir ?? 'dist')
    const markers = options.distForbiddenMarkers ?? DEFAULT_DIST_MARKERS
    scanDistForMocks(frontendRoot, distRel, markers, violations)
  }

  return violations
}
