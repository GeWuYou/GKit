import fs from 'node:fs'
import path from 'node:path'
import ts from 'typescript'

export interface SelectLayoutViolation {
  rule: 'missing-or-invalid-layout' | 'unbounded-width-class' | 'unbounded-inline-style'
  file: string
  line: number
  message: string
}

export interface SelectLayoutGovernanceOptions {
  /** Relative file paths (or suffixes) exempt from scanning. */
  exemptFiles?: readonly string[]
  /** Directory names to skip during scanning. */
  skipDirs?: readonly string[]
  /** Select component JSX tag names to audit. Defaults to `['AppSelect']`. */
  componentNames?: readonly string[]
}

const VALID_LAYOUTS = new Set(['compact', 'field', 'inline'])
const UNBOUNDED_CLASS_RE =
  /(?:^|\s)(?:[a-z0-9-]+:)*(w-full|max-w-none|max-w-full|flex-1|grow|basis-full|w-\[min\(100%,[^\]]+\)\])(?=\s|$)/
const DEFAULT_SKIP_DIRS = ['node_modules', 'dist', 'generated']

function walkTsxFiles(dir: string, skipDirs: ReadonlySet<string>, out: string[] = []): string[] {
  if (!fs.existsSync(dir)) return out
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (skipDirs.has(entry.name)) continue
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) {
      walkTsxFiles(full, skipDirs, out)
    } else if (/\.tsx$/.test(entry.name) && !/\.(test|spec)\.tsx$/.test(entry.name)) {
      out.push(full)
    }
  }
  return out.sort()
}

function isExempt(normalizedPath: string, exemptFiles: readonly string[]): boolean {
  return exemptFiles.some((entry) => {
    const clean = entry.replace(/\\/g, '/')
    return normalizedPath === clean || normalizedPath.endsWith(`/${clean}`) || normalizedPath.endsWith(clean)
  })
}

function getStringAttrValue(attr: ts.JsxAttribute): string | null {
  if (!attr.initializer) return null
  if (ts.isStringLiteral(attr.initializer)) return attr.initializer.text
  if (
    ts.isJsxExpression(attr.initializer) &&
    attr.initializer.expression &&
    (ts.isStringLiteral(attr.initializer.expression) || ts.isNoSubstitutionTemplateLiteral(attr.initializer.expression))
  ) {
    return attr.initializer.expression.text
  }
  return null
}

function auditSelectElement(
  node: ts.JsxOpeningLikeElement,
  sf: ts.SourceFile,
  relPath: string,
  tagName: string,
  violations: SelectLayoutViolation[],
): void {
  const line = sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1
  let layoutValue: string | null = null

  for (const prop of node.attributes.properties) {
    if (!ts.isJsxAttribute(prop) || !ts.isIdentifier(prop.name)) continue
    const attrName = prop.name.text
    if (attrName === 'layout') {
      layoutValue = getStringAttrValue(prop)
      continue
    }
    if (attrName === 'className' || attrName === 'triggerClassName') {
      const cls = getStringAttrValue(prop)
      if (cls && UNBOUNDED_CLASS_RE.test(cls)) {
        const match = cls.match(UNBOUNDED_CLASS_RE)?.[1] ?? cls
        violations.push({
          rule: 'unbounded-width-class',
          file: relPath,
          line,
          message: `<${tagName}> ${attrName} must not use unbounded width class "${match}". Use layout="compact" | "field" | "inline".`,
        })
      }
      continue
    }
    if (
      attrName === 'style' &&
      prop.initializer &&
      ts.isJsxExpression(prop.initializer) &&
      prop.initializer.expression
    ) {
      const exprText = prop.initializer.expression.getText(sf)
      if (/\b(width|minWidth)\s*:\s*['"](100%|100vw)['"]/.test(exprText)) {
        violations.push({
          rule: 'unbounded-inline-style',
          file: relPath,
          line,
          message: `<${tagName}> style must not set unbounded width/minWidth to 100%.`,
        })
      }
    }
  }

  if (!layoutValue || !VALID_LAYOUTS.has(layoutValue)) {
    violations.push({
      rule: 'missing-or-invalid-layout',
      file: relPath,
      line,
      message: `<${tagName}> requires an explicit layout prop ("compact" | "field" | "inline").`,
    })
  }
}

export function auditSelectLayoutSource(
  source: string,
  relPath: string,
  options: Pick<SelectLayoutGovernanceOptions, 'exemptFiles' | 'componentNames'> = {},
): SelectLayoutViolation[] {
  const normalized = relPath.replace(/\\/g, '/')
  if (isExempt(normalized, options.exemptFiles ?? [])) return []

  const names = new Set(options.componentNames ?? ['AppSelect'])
  const sf = ts.createSourceFile(normalized, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX)
  const violations: SelectLayoutViolation[] = []

  function visit(node: ts.Node) {
    if (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) {
      const tagName = node.tagName.getText(sf)
      if (names.has(tagName)) {
        auditSelectElement(node, sf, normalized, tagName, violations)
      }
    }
    ts.forEachChild(node, visit)
  }

  visit(sf)
  return violations
}

export function runSelectLayoutGovernance(
  frontendRoot: string,
  options: SelectLayoutGovernanceOptions = {},
): SelectLayoutViolation[] {
  const srcDir = path.join(frontendRoot, 'src')
  const skipDirs = new Set([...DEFAULT_SKIP_DIRS, ...(options.skipDirs ?? [])])
  const violations: SelectLayoutViolation[] = []
  for (const file of walkTsxFiles(srcDir, skipDirs)) {
    const rel = path.relative(frontendRoot, file).replace(/\\/g, '/')
    violations.push(...auditSelectLayoutSource(fs.readFileSync(file, 'utf8'), rel, options))
  }
  return violations
}
