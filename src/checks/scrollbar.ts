import fs from 'node:fs'
import path from 'node:path'
import ts from 'typescript'
import { createTsSourceFile, getStaticStringLiteral, lineOfNode } from './astUtils.js'
import {
  collectScopedFiles,
  isExemptPath,
  normalizeRelPath,
  stripJsAndCssComments,
  type ScopedCheckOptions,
} from './shared.js'

export interface ScrollbarViolation {
  rule: 'root-viewport-lock' | 'no-raw-overflow-scroll' | 'no-native-scrollbar-css' | 'no-window-scroll-api'
  file: string
  line: number
  message: string
}

export interface ScrollbarGovernanceOptions extends ScopedCheckOptions {
  /** Path relative to frontendRoot for root CSS file. Defaults to `'src/index.css'`. */
  indexCssPath?: string
  /** Whether to require root viewport overflow lock in indexCssPath. Defaults to `true`. */
  requireRootViewportLock?: boolean
  /** Directory names to skip during scanning. */
  skipDirs?: readonly string[]
}

const DEFAULT_EXEMPT_SUFFIXES = ['components/ui/scroll-area.tsx', 'components/ui/AppScrollArea.tsx']
const INLINE_OVERFLOW_STYLE_KEYS = new Set(['overflow', 'overflowX', 'overflowY', 'overflowInline', 'overflowBlock'])

function isScrollbarExempt(normalizedPath: string, exemptFiles: readonly string[]): boolean {
  for (const suffix of DEFAULT_EXEMPT_SUFFIXES) {
    if (normalizedPath.endsWith(suffix)) return true
  }
  return isExemptPath(normalizedPath, exemptFiles)
}

export function auditIndexCssRootLock(css: string, fileLabel = 'src/index.css'): ScrollbarViolation[] {
  const violations: ScrollbarViolation[] = []
  const cleaned = stripJsAndCssComments(css)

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

function inspectReactInlineOverflowStyles(content: string, normalized: string, violations: ScrollbarViolation[]): void {
  const sf = createTsSourceFile(normalized, content)

  function checkStyleObject(obj: ts.ObjectLiteralExpression) {
    for (const prop of obj.properties) {
      if (!ts.isPropertyAssignment(prop)) continue
      const key =
        ts.isIdentifier(prop.name) || ts.isStringLiteral(prop.name) || ts.isNoSubstitutionTemplateLiteral(prop.name)
          ? prop.name.text
          : null
      if (!key || !INLINE_OVERFLOW_STYLE_KEYS.has(key)) continue
      const val = getStaticStringLiteral(prop.initializer)
      if (!val) continue
      const tokens = val.trim().toLowerCase().split(/\s+/)
      if (tokens.some((tok) => tok === 'auto' || tok === 'scroll')) {
        violations.push({
          rule: 'no-raw-overflow-scroll',
          file: normalized,
          line: lineOfNode(sf, prop),
          message: `Inline style "${key}: '${val}'" is forbidden; use <AppScrollArea> instead.`,
        })
      }
    }
  }

  function visit(node: ts.Node) {
    if (ts.isJsxAttribute(node) && ts.isIdentifier(node.name) && node.name.text === 'style') {
      if (node.initializer && ts.isJsxExpression(node.initializer) && node.initializer.expression) {
        let expr = node.initializer.expression
        while (ts.isParenthesizedExpression(expr) || ts.isAsExpression(expr) || ts.isSatisfiesExpression(expr)) {
          expr = expr.expression
        }
        if (ts.isObjectLiteralExpression(expr)) {
          checkStyleObject(expr)
        }
      }
    }
    ts.forEachChild(node, visit)
  }

  visit(sf)
}

export function auditScrollbarSource(
  content: string,
  relPath: string,
  options: Pick<ScrollbarGovernanceOptions, 'exemptFiles'> = {},
): ScrollbarViolation[] {
  const normalized = normalizeRelPath(relPath)
  if (isScrollbarExempt(normalized, options.exemptFiles ?? [])) {
    return []
  }

  const violations: ScrollbarViolation[] = []
  const cleaned = stripJsAndCssComments(content)
  const lines = cleaned.split('\n')
  const isCss = /\.css$/.test(normalized)

  lines.forEach((line, idx) => {
    const lineNo = idx + 1
    if (
      /(?:^|[\s"'`:])overflow(?:-[xy]|-inline|-block)?-(auto|scroll)\b/.test(line) ||
      /\[overflow(?:-[xy]|-inline|-block)?\s*:\s*(auto|scroll)\]/.test(line)
    ) {
      violations.push({
        rule: 'no-raw-overflow-scroll',
        file: normalized,
        line: lineNo,
        message: 'Raw Tailwind overflow auto/scroll class is forbidden; use <AppScrollArea>.',
      })
    }
    if (isCss) {
      const cssOverflowRe = /\b(overflow(?:-[xy]|-inline|-block)?)\s*:\s*(auto|scroll)\b/g
      let cm: RegExpExecArray | null
      while ((cm = cssOverflowRe.exec(line)) !== null) {
        violations.push({
          rule: 'no-raw-overflow-scroll',
          file: normalized,
          line: lineNo,
          message: `Raw CSS "${cm[1]}: ${cm[2]}" is forbidden; use <AppScrollArea>.`,
        })
      }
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

  if (/\.(ts|tsx)$/.test(normalized)) {
    inspectReactInlineOverflowStyles(content, normalized, violations)
  }

  return violations
}

export function runScrollbarGovernance(
  frontendRoot: string,
  options: ScrollbarGovernanceOptions = {},
): ScrollbarViolation[] {
  const indexRel = normalizeRelPath(options.indexCssPath ?? 'src/index.css')
  const indexCssPath = path.join(frontendRoot, indexRel)
  const requireLock = options.requireRootViewportLock ?? true
  const violations: ScrollbarViolation[] = []

  if (requireLock && (!options.files || options.files.some((f) => normalizeRelPath(f) === indexRel))) {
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

  const files = collectScopedFiles(frontendRoot, 'src', {
    extensions: ['.ts', '.tsx', '.css'],
    skipDirs: options.skipDirs,
    files: options.files,
  })
  for (const file of files) {
    const rel = normalizeRelPath(path.relative(frontendRoot, file))
    violations.push(...auditScrollbarSource(fs.readFileSync(file, 'utf8'), rel, options))
  }
  return violations
}
