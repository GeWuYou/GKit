import fs from 'node:fs'
import path from 'node:path'

export interface ScrollbarViolation {
  rule: 'root-viewport-lock' | 'no-raw-overflow-scroll' | 'no-native-scrollbar-css' | 'no-window-scroll-api'
  file: string
  line: number
  message: string
}

export interface ScrollbarGovernanceOptions {
  /** Path relative to frontendRoot for root CSS file. Defaults to `'src/index.css'`. */
  indexCssPath?: string
  /** Whether to require root viewport overflow lock in indexCssPath. Defaults to `true`. */
  requireRootViewportLock?: boolean
  /** Relative file paths (or suffixes) exempt from scrollbar source scanning. */
  exemptFiles?: readonly string[]
  /** Directory names to skip during scanning. */
  skipDirs?: readonly string[]
}

const DEFAULT_SKIP_DIRS = ['node_modules', 'dist', 'generated']
const DEFAULT_EXEMPT_SUFFIXES = ['components/ui/scroll-area.tsx', 'components/ui/AppScrollArea.tsx']

function walkFiles(dir: string, skipDirs: ReadonlySet<string>, out: string[] = []): string[] {
  if (!fs.existsSync(dir)) return out
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (skipDirs.has(entry.name)) continue
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) {
      walkFiles(full, skipDirs, out)
    } else if (/\.(ts|tsx|css)$/.test(entry.name) && !/\.(test|spec)\.(ts|tsx)$/.test(entry.name)) {
      out.push(full)
    }
  }
  return out.sort()
}

function stripComments(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' ')).replace(/(^|[^:])\/\/.*$/gm, '$1')
}

function isExempt(normalizedPath: string, exemptFiles: readonly string[]): boolean {
  for (const suffix of DEFAULT_EXEMPT_SUFFIXES) {
    if (normalizedPath.endsWith(suffix)) return true
  }
  for (const entry of exemptFiles) {
    const clean = entry.replace(/\\/g, '/')
    if (normalizedPath === clean || normalizedPath.endsWith(`/${clean}`) || normalizedPath.endsWith(clean)) {
      return true
    }
  }
  return false
}

export function auditIndexCssRootLock(css: string, fileLabel = 'src/index.css'): ScrollbarViolation[] {
  const violations: ScrollbarViolation[] = []
  const cleaned = stripComments(css)

  const hasExplicitLock = (() => {
    const rootRuleMatch = cleaned.match(/html\s*,\s*body\s*,\s*#root\s*\{([^}]*)\}/m)
    return Boolean(rootRuleMatch && /overflow\s*:\s*hidden\b/.test(rootRuleMatch[1]))
  })()

  const importsGKitStyles = /@import\s+['"]@gewuyou\/gkit-ui\/styles\.css['"]/.test(cleaned)

  if (!hasExplicitLock && !importsGKitStyles) {
    violations.push({
      rule: 'root-viewport-lock',
      file: fileLabel,
      line: 1,
      message:
        'Root CSS must lock "html, body, #root" with "overflow: hidden" (or import "@gewuyou/gkit-ui/styles.css") to prevent dual scrollbars.',
    })
  }

  const lines = cleaned.split('\n')
  lines.forEach((line, idx) => {
    if (/\.app-scroll\b/.test(line)) {
      violations.push({
        rule: 'no-native-scrollbar-css',
        file: fileLabel,
        line: idx + 1,
        message: 'Legacy ".app-scroll" class is forbidden; use <AppScrollArea> instead.',
      })
    }
    if (/::-webkit-scrollbar|\bscrollbar-(width|color|gutter)\s*:/.test(line)) {
      violations.push({
        rule: 'no-native-scrollbar-css',
        file: fileLabel,
        line: idx + 1,
        message: 'Native scrollbar CSS rules are forbidden; use <AppScrollArea>.',
      })
    }
  })

  return violations
}

export function auditScrollbarSource(
  content: string,
  relPath: string,
  options: Pick<ScrollbarGovernanceOptions, 'exemptFiles'> = {},
): ScrollbarViolation[] {
  const normalized = relPath.replace(/\\/g, '/')
  if (isExempt(normalized, options.exemptFiles ?? [])) {
    return []
  }

  const violations: ScrollbarViolation[] = []
  const cleaned = stripComments(content)
  const lines = cleaned.split('\n')

  lines.forEach((line, idx) => {
    const lineNo = idx + 1
    if (/(?:^|[\s"'`:])overflow(?:-[xy])?-(auto|scroll)\b/.test(line)) {
      violations.push({
        rule: 'no-raw-overflow-scroll',
        file: normalized,
        line: lineNo,
        message: 'Raw Tailwind overflow auto/scroll class is forbidden; use <AppScrollArea>.',
      })
    }
    if (/overflow(?:-[xy])?\s*:\s*(auto|scroll)\b/.test(line) && /\.css$/.test(normalized)) {
      violations.push({
        rule: 'no-raw-overflow-scroll',
        file: normalized,
        line: lineNo,
        message: 'Raw CSS overflow auto/scroll is forbidden; use <AppScrollArea>.',
      })
    }
    if (/\bapp-scroll\b|\[scrollbar-[^\]]+\]|::-webkit-scrollbar/.test(line)) {
      violations.push({
        rule: 'no-native-scrollbar-css',
        file: normalized,
        line: lineNo,
        message: 'Legacy scrollbar class or ::-webkit-scrollbar override is forbidden; use <AppScrollArea>.',
      })
    }
    if (
      /\bwindow\.(scrollTo|scrollBy|scroll)\s*\(/.test(line) ||
      /\bdocument\.scrollingElement\b|\bdocument\.(documentElement|body)\.scrollTop\b/.test(line)
    ) {
      violations.push({
        rule: 'no-window-scroll-api',
        file: normalized,
        line: lineNo,
        message:
          'Document/window scroll APIs are forbidden under root overflow lock; scroll the <AppScrollArea> viewportRef.',
      })
    }
  })

  return violations
}

export function runScrollbarGovernance(
  frontendRoot: string,
  options: ScrollbarGovernanceOptions = {},
): ScrollbarViolation[] {
  const srcDir = path.join(frontendRoot, 'src')
  const indexRel = (options.indexCssPath ?? 'src/index.css').replace(/\\/g, '/')
  const indexCssPath = path.join(frontendRoot, indexRel)
  const requireLock = options.requireRootViewportLock ?? true
  const skipDirs = new Set([...DEFAULT_SKIP_DIRS, ...(options.skipDirs ?? [])])
  const violations: ScrollbarViolation[] = []

  if (requireLock) {
    if (fs.existsSync(indexCssPath)) {
      violations.push(...auditIndexCssRootLock(fs.readFileSync(indexCssPath, 'utf8'), indexRel))
    } else {
      violations.push({
        rule: 'root-viewport-lock',
        file: indexRel,
        line: 1,
        message: `Missing ${indexRel}.`,
      })
    }
  }

  for (const file of walkFiles(srcDir, skipDirs)) {
    const rel = path.relative(frontendRoot, file).replace(/\\/g, '/')
    violations.push(...auditScrollbarSource(fs.readFileSync(file, 'utf8'), rel, options))
  }
  return violations
}
