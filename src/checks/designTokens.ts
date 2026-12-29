import fs from 'node:fs'
import path from 'node:path'
import ts from 'typescript'
import { createTsSourceFile, lineOfNode } from './astUtils.js'
import { parseCssRules } from './cssTreeLoader.js'
import {
  collectScopedFiles,
  isExemptPath,
  isTestOrGeneratedFile,
  matchesPrefixOrPattern,
  normalizeRelPath,
  type ScopedCheckOptions,
} from './shared.js'

export type DesignTokensRuleId =
  | 'no-raw-hex'
  | 'no-raw-color-fn'
  | 'no-raw-tailwind-color'
  | 'no-bare-100vh'
  | 'no-magic-z-index'
  | 'missing-runtime-contract'

export interface DesignTokensViolation {
  rule: DesignTokensRuleId
  file: string
  line?: number
  message: string
}

export interface DesignTokenRuntimeContract {
  file: string
  mustContain: readonly string[]
  description?: string
}

export interface DesignTokensGovernanceOptions extends ScopedCheckOptions {
  /** Files authorized to define raw design-token primitives. Defaults to `['src/styles/tokens.css', 'src/index.css']`. */
  tokenAuthorityFiles?: readonly string[]
  /** Additional path patterns/prefixes exempt from raw color & token checks (e.g. canvas/swatch tools). */
  exemptPatterns?: readonly string[]
  /** Per-rule file exemption lists allowing surgical exemptions without disabling other rules for a file. */
  ruleExemptFiles?: Partial<Record<DesignTokensRuleId, readonly string[]>>
  /** Optional runtime contract assertions verifying required token/style snippets exist in declared files. */
  runtimeContracts?: readonly DesignTokenRuntimeContract[]
  /** Forbid raw Tailwind palette color utilities (e.g. `bg-slate-500`, `text-red-600`). Defaults to `true`. */
  forbidTailwindPaletteColors?: boolean
  /** Forbid bare `100vh` (prefer `100dvh` or `100%`). Defaults to `true`. */
  forbidBare100vh?: boolean
  /** Forbid magic/arbitrary numeric z-index values (e.g. `z-[999]`, `z-index: 999`). Defaults to `true`. */
  forbidMagicZIndex?: boolean
  /** Numeric CSS `z-index` values permitted outside token authority files. Defaults to `[0, 1, -1]`. */
  allowedNumericZIndices?: readonly number[]
  /** Scan `.css` files in addition to `.ts`/`.tsx`. Defaults to `true`. */
  checkCssFiles?: boolean
}

const DEFAULT_AUTHORITY_FILES = ['src/styles/tokens.css', 'src/index.css'] as const
const DEFAULT_ALLOWED_Z_INDICES = [0, 1, -1] as const

const RAW_HEX_RE = /(?<![A-Za-z0-9_/-])#(?:[0-9a-fA-F]{3,4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})\b/g
const RAW_COLOR_FN_RE = /\b(?:rgba?|hsla?|oklch|oklab|lch|lab|hwb|color)\s*\(/gi
const RAW_TW_COLOR_RE =
  /(?:^|[\s"'`:])(?:[a-z0-9-]+:)*(?:bg|text|border|ring|outline|fill|stroke|from|via|to|divide|decoration|accent|caret|shadow|placeholder)-(?:(?:slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)-(?:50|100|200|300|400|500|600|700|800|900|950)|black|white)(?:\/[0-9]{1,3})?(?=$|[\s"'`])/g
const BARE_100VH_RE = /\b100vh\b/gi
const MAGIC_TW_Z_RE = /(?:^|[\s"'`:])(?:[a-z0-9-]+:)*z-\[\s*(-?\d+)\s*\](?=$|[\s"'`])/g

function isRuleExemptForFile(
  relPath: string,
  rule: DesignTokensRuleId,
  options: DesignTokensGovernanceOptions,
): boolean {
  const exempt = options.ruleExemptFiles?.[rule]
  return Boolean(exempt && exempt.length > 0 && isExemptPath(relPath, exempt))
}

function scanStringValue(
  text: string,
  relPath: string,
  line: number,
  options: DesignTokensGovernanceOptions,
  allowedZ: ReadonlySet<number>,
  violations: DesignTokensViolation[],
): void {
  const withoutUrls = text.replace(/url\(\s*['"]?#[^)]+\)/gi, '')

  if (!isRuleExemptForFile(relPath, 'no-raw-hex', options)) {
    RAW_HEX_RE.lastIndex = 0
    let m: RegExpExecArray | null
    while ((m = RAW_HEX_RE.exec(withoutUrls)) !== null) {
      violations.push({
        rule: 'no-raw-hex',
        file: relPath,
        line,
        message: `Raw hex color "${m[0]}" is forbidden outside token authority files; use semantic CSS tokens`,
      })
    }
  }

  if (!isRuleExemptForFile(relPath, 'no-raw-color-fn', options)) {
    RAW_COLOR_FN_RE.lastIndex = 0
    let m: RegExpExecArray | null
    while ((m = RAW_COLOR_FN_RE.exec(withoutUrls)) !== null) {
      violations.push({
        rule: 'no-raw-color-fn',
        file: relPath,
        line,
        message: `Raw CSS color function "${m[0].trim()}" is forbidden; use semantic CSS tokens or color-mix()`,
      })
    }
  }

  if (
    (options.forbidTailwindPaletteColors ?? true) &&
    !isRuleExemptForFile(relPath, 'no-raw-tailwind-color', options)
  ) {
    RAW_TW_COLOR_RE.lastIndex = 0
    let m: RegExpExecArray | null
    while ((m = RAW_TW_COLOR_RE.exec(text)) !== null) {
      const token = m[0].trim().replace(/^['"`]/, '')
      violations.push({
        rule: 'no-raw-tailwind-color',
        file: relPath,
        line,
        message: `Raw Tailwind palette color utility "${token}" is forbidden; use semantic CSS token classes`,
      })
    }
  }

  if ((options.forbidBare100vh ?? true) && !isRuleExemptForFile(relPath, 'no-bare-100vh', options)) {
    BARE_100VH_RE.lastIndex = 0
    if (BARE_100VH_RE.test(text)) {
      violations.push({
        rule: 'no-bare-100vh',
        file: relPath,
        line,
        message: 'Bare "100vh" is forbidden; use "100dvh" or viewport-locked "100%" layout',
      })
    }
  }

  if ((options.forbidMagicZIndex ?? true) && !isRuleExemptForFile(relPath, 'no-magic-z-index', options)) {
    MAGIC_TW_Z_RE.lastIndex = 0
    let m: RegExpExecArray | null
    while ((m = MAGIC_TW_Z_RE.exec(text)) !== null) {
      const num = Number(m[1])
      if (!allowedZ.has(num)) {
        violations.push({
          rule: 'no-magic-z-index',
          file: relPath,
          line,
          message: `Magic z-index utility "z-[${m[1]}]" is forbidden; use semantic elevation tokens (var(--app-z-*))`,
        })
      }
    }
  }
}

export function checkDesignTokensFile(
  relPath: string,
  content: string,
  options: DesignTokensGovernanceOptions = {},
): DesignTokensViolation[] {
  const normalized = normalizeRelPath(relPath)
  if (isTestOrGeneratedFile(normalized)) return []
  const authorityFiles = options.tokenAuthorityFiles ?? DEFAULT_AUTHORITY_FILES
  if (isExemptPath(normalized, authorityFiles)) return []
  if (isExemptPath(normalized, options.exemptFiles ?? [])) return []
  if (matchesPrefixOrPattern(normalized, options.exemptPatterns ?? [])) return []

  const allowedZ = new Set<number>(options.allowedNumericZIndices ?? DEFAULT_ALLOWED_Z_INDICES)
  const violations: DesignTokensViolation[] = []

  if (normalized.endsWith('.css')) {
    if (options.checkCssFiles === false) return []
    const rules = parseCssRules(content, normalized)
    for (const rule of rules) {
      for (const decl of rule.declarations) {
        scanStringValue(decl.value, normalized, decl.line, options, allowedZ, violations)
        if (
          (options.forbidMagicZIndex ?? true) &&
          !isRuleExemptForFile(normalized, 'no-magic-z-index', options) &&
          decl.property === 'z-index'
        ) {
          const numMatch = decl.value.trim().match(/^(-?\d+)(?:\s*!important)?$/i)
          if (numMatch && !allowedZ.has(Number(numMatch[1]))) {
            violations.push({
              rule: 'no-magic-z-index',
              file: normalized,
              line: decl.line,
              message: `Magic CSS z-index "${decl.value.trim()}" is forbidden; use elevation token var(--app-z-*)`,
            })
          }
        }
      }
    }
    return violations
  }

  if (!normalized.endsWith('.ts') && !normalized.endsWith('.tsx')) return []
  const sf = createTsSourceFile(normalized, content)

  function visit(node: ts.Node) {
    if (
      ts.isStringLiteral(node) ||
      ts.isNoSubstitutionTemplateLiteral(node) ||
      ts.isTemplateHead(node) ||
      ts.isTemplateMiddle(node) ||
      ts.isTemplateTail(node)
    ) {
      // Skip module import/export specifiers
      const parent = node.parent
      if (
        parent &&
        ((ts.isImportDeclaration(parent) && parent.moduleSpecifier === node) ||
          (ts.isExportDeclaration(parent) && parent.moduleSpecifier === node) ||
          (ts.isExternalModuleReference(parent) && parent.expression === node))
      ) {
        return
      }
      scanStringValue(node.text, normalized, lineOfNode(sf, node), options, allowedZ, violations)
    }

    if (
      (options.forbidMagicZIndex ?? true) &&
      !isRuleExemptForFile(normalized, 'no-magic-z-index', options) &&
      ts.isPropertyAssignment(node) &&
      ts.isIdentifier(node.name) &&
      node.name.text === 'zIndex' &&
      ts.isNumericLiteral(node.initializer)
    ) {
      const val = Number(node.initializer.text)
      if (!allowedZ.has(val)) {
        violations.push({
          rule: 'no-magic-z-index',
          file: normalized,
          line: lineOfNode(sf, node),
          message: `Magic inline style zIndex: ${val} is forbidden; use semantic elevation token var(--app-z-*)`,
        })
      }
    }

    ts.forEachChild(node, visit)
  }

  visit(sf)
  return violations
}

export function checkDesignTokensGovernance(
  frontendRoot: string,
  options: DesignTokensGovernanceOptions = {},
): DesignTokensViolation[] {
  const violations: DesignTokensViolation[] = []
  const exts = options.checkCssFiles === false ? ['.ts', '.tsx'] : ['.ts', '.tsx', '.css']
  const files = collectScopedFiles(frontendRoot, 'src', {
    extensions: exts,
    files: options.files,
  })

  for (const abs of files) {
    const rel = normalizeRelPath(path.relative(frontendRoot, abs))
    const content = fs.readFileSync(abs, 'utf8')
    violations.push(...checkDesignTokensFile(rel, content, options))
  }

  for (const contract of options.runtimeContracts ?? []) {
    const rel = normalizeRelPath(contract.file)
    const abs = path.join(frontendRoot, rel)
    if (!fs.existsSync(abs)) {
      violations.push({
        rule: 'missing-runtime-contract',
        file: rel,
        message: `Missing design-token runtime contract file "${rel}"${contract.description ? ` (${contract.description})` : ''}`,
      })
      continue
    }
    const content = fs.readFileSync(abs, 'utf8')
    for (const needle of contract.mustContain) {
      if (!content.includes(needle)) {
        violations.push({
          rule: 'missing-runtime-contract',
          file: rel,
          message: `Runtime contract file "${rel}" is missing required token/contract "${needle}"`,
        })
      }
    }
  }

  return violations
}
