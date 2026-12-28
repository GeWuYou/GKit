import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import * as csstree from 'css-tree'

export interface ThemeTokenViolation {
  rule:
    'missing-required-token' | 'chart-token-accent-override' | 'incomplete-accent-preset' | 'undefined-token-reference'
  file: string
  message: string
}

export interface ThemeTokenGovernanceOptions {
  /** Consumer tokens file path relative to frontendRoot. Defaults to `'src/styles/tokens.css'`. */
  tokensPath?: string
  /**
   * Include GKit's bundled `tokens.css` as base token definitions alongside consumer tokens.
   * Defaults to `true`.
   */
  includeGKitBaseTokens?: boolean
  /** Override base required light & dark tokens. */
  requiredLightAndDarkTokens?: readonly string[]
  /** Extra tokens required in both light and dark modes in addition to the base set. */
  extraRequiredTokens?: readonly string[]
  /** Non-default accent presets required to define all accent override tokens. Defaults to `['sakura', 'astral', 'emerald']`. */
  requiredAccents?: readonly string[]
  /** Relative file paths (or suffixes) exempt from `var(--app-*)` scanning. */
  exemptFiles?: readonly string[]
}

export const REQUIRED_GKIT_LIGHT_AND_DARK_TOKENS = [
  '--app-bg',
  '--app-surface',
  '--app-surface-raised',
  '--app-surface-muted',
  '--app-surface-hover',
  '--app-header-bg',
  '--app-fg',
  '--app-fg-muted',
  '--app-fg-faint',
  '--app-border',
  '--app-border-strong',
  '--app-border-control',
  '--app-shadow-card',
  '--app-shadow-floating',
  '--app-success',
  '--app-warning',
  '--app-danger',
  '--app-info',
  '--app-on-primary',
  '--app-on-danger',
  '--app-switch-thumb',
  '--app-scrim',
  '--app-primary',
  '--app-primary-hover',
  '--app-primary-text',
  '--app-accent-secondary',
  '--app-swatch-cobalt',
  '--app-swatch-sakura',
  '--app-swatch-astral',
  '--app-swatch-emerald',
  '--app-scrollbar-thumb',
  '--app-scrollbar-thumb-hover',
] as const

export const REQUIRED_ACCENT_OVERRIDE_TOKENS = [
  '--app-primary',
  '--app-primary-hover',
  '--app-primary-text',
  '--app-accent-secondary',
] as const

export const NON_DEFAULT_ACCENTS = ['sakura', 'astral', 'emerald'] as const

interface ParsedTokenBuckets {
  lightRootVars: Set<string>
  darkRootVars: Set<string>
  allDefinedVars: Set<string>
  accentLightVars: Map<string, Set<string>>
  accentDarkVars: Map<string, Set<string>>
}

function createBuckets(): ParsedTokenBuckets {
  return {
    lightRootVars: new Set(),
    darkRootVars: new Set(),
    allDefinedVars: new Set(),
    accentLightVars: new Map(),
    accentDarkVars: new Map(),
  }
}

function parseTokensIntoBuckets(
  cssText: string,
  fileLabel: string,
  buckets: ParsedTokenBuckets,
  violations: ThemeTokenViolation[],
): void {
  const ast = csstree.parse(cssText, { filename: fileLabel })

  csstree.walk(ast, {
    visit: 'Rule',
    enter(node) {
      if (node.type !== 'Rule' || node.prelude.type !== 'SelectorList') return
      const selectors = csstree
        .generate(node.prelude)
        .split(',')
        .map((s) => s.trim())

      const decls: string[] = []
      csstree.walk(node.block, {
        visit: 'Declaration',
        enter(decl) {
          if (decl.type === 'Declaration' && decl.property.startsWith('--')) {
            decls.push(decl.property)
            buckets.allDefinedVars.add(decl.property)
          }
        },
      })

      for (const sel of selectors) {
        if (sel === ':root') {
          decls.forEach((d) => buckets.lightRootVars.add(d))
        }
        if (sel === ":root[data-theme='dark']" || sel === ':root[data-theme="dark"]' || sel === ':root.dark') {
          decls.forEach((d) => buckets.darkRootVars.add(d))
        }

        const accentMatch = sel.match(/\[data-accent=['"]?([a-z0-9-]+)['"]?\]/)
        if (accentMatch) {
          const accent = accentMatch[1]
          const isDark = sel.includes("data-theme='dark'") || sel.includes('data-theme="dark"') || sel.includes('.dark')
          const bucket = isDark ? buckets.accentDarkVars : buckets.accentLightVars
          if (!bucket.has(accent)) bucket.set(accent, new Set())
          const targetSet = bucket.get(accent)!
          for (const d of decls) {
            targetSet.add(d)
            if (d.startsWith('--app-chart-')) {
              violations.push({
                rule: 'chart-token-accent-override',
                file: fileLabel,
                message: `Data-viz token "${d}" must never be overridden inside accent selector "${sel}"`,
              })
            }
          }
        }
      }
    },
  })
}

export function resolveGKitBaseTokensPath(): string | null {
  const currentDir = path.dirname(fileURLToPath(import.meta.url))
  const candidates = [
    path.resolve(currentDir, '..', 'tokens.css'),
    path.resolve(currentDir, '..', 'styles', 'tokens.css'),
    path.resolve(currentDir, '..', '..', 'dist', 'tokens.css'),
  ]
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) return candidate
  }
  return null
}

function collectFiles(dir: string, exts: readonly string[]): string[] {
  const out: string[] = []
  if (!fs.existsSync(dir)) return out
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const abs = path.join(dir, entry.name)
    if (entry.isDirectory()) {
      out.push(...collectFiles(abs, exts))
    } else if (entry.isFile() && exts.some((ext) => entry.name.endsWith(ext))) {
      out.push(abs)
    }
  }
  return out.sort()
}

function isExempt(relPath: string, exemptFiles: readonly string[]): boolean {
  return exemptFiles.some((entry) => {
    const clean = entry.replace(/\\/g, '/')
    return relPath === clean || relPath.endsWith(`/${clean}`) || relPath.endsWith(clean)
  })
}

export function checkThemeTokenGovernance(
  frontendRoot: string,
  options: ThemeTokenGovernanceOptions = {},
): ThemeTokenViolation[] {
  const violations: ThemeTokenViolation[] = []
  const includeGKitBaseTokens = options.includeGKitBaseTokens ?? true
  const tokensRel = (options.tokensPath ?? 'src/styles/tokens.css').replace(/\\/g, '/')
  const tokensPath = path.join(frontendRoot, tokensRel)
  const buckets = createBuckets()

  let parsedAny = false
  if (includeGKitBaseTokens) {
    const basePath = resolveGKitBaseTokensPath()
    if (basePath) {
      parseTokensIntoBuckets(fs.readFileSync(basePath, 'utf8'), '@gewuyou/gkit-ui/tokens.css', buckets, violations)
      parsedAny = true
    }
  }

  if (fs.existsSync(tokensPath)) {
    parseTokensIntoBuckets(fs.readFileSync(tokensPath, 'utf8'), tokensRel, buckets, violations)
    parsedAny = true
  } else if (!parsedAny) {
    return [{ rule: 'missing-required-token', file: tokensRel, message: `Missing ${tokensRel}` }]
  }

  const requiredTokens = [
    ...(options.requiredLightAndDarkTokens ?? REQUIRED_GKIT_LIGHT_AND_DARK_TOKENS),
    ...(options.extraRequiredTokens ?? []),
  ]
  const requiredAccents = options.requiredAccents ?? NON_DEFAULT_ACCENTS

  for (const token of requiredTokens) {
    if (!buckets.lightRootVars.has(token)) {
      violations.push({
        rule: 'missing-required-token',
        file: tokensRel,
        message: `Missing required Light mode token "${token}" in :root`,
      })
    }
    if (!buckets.darkRootVars.has(token)) {
      violations.push({
        rule: 'missing-required-token',
        file: tokensRel,
        message: `Missing required Dark mode token "${token}" in :root[data-theme='dark']`,
      })
    }
  }

  for (const accent of requiredAccents) {
    const lightSet = buckets.accentLightVars.get(accent)
    const darkSet = buckets.accentDarkVars.get(accent)
    for (const token of REQUIRED_ACCENT_OVERRIDE_TOKENS) {
      if (!lightSet?.has(token)) {
        violations.push({
          rule: 'incomplete-accent-preset',
          file: tokensRel,
          message: `Accent preset "${accent}" (light) is missing override for "${token}"`,
        })
      }
      if (!darkSet?.has(token)) {
        violations.push({
          rule: 'incomplete-accent-preset',
          file: tokensRel,
          message: `Accent preset "${accent}" (dark) is missing override for "${token}"`,
        })
      }
    }
  }

  const srcDir = path.join(frontendRoot, 'src')
  const files = collectFiles(srcDir, ['.ts', '.tsx', '.css'])
  const refRe = /\bvar\(\s*(--app-[a-z0-9-]+)\b/g
  const runtimeGetRe = /getPropertyValue\(\s*['"](--app-[a-z0-9-]+)['"]\s*\)/g
  const exemptFiles = options.exemptFiles ?? []

  for (const abs of files) {
    const rel = path.relative(frontendRoot, abs).split(path.sep).join('/')
    if (/\.(test|spec)\.(ts|tsx)$/.test(rel) || isExempt(rel, exemptFiles)) continue
    const content = fs.readFileSync(abs, 'utf8')
    for (const re of [refRe, runtimeGetRe]) {
      re.lastIndex = 0
      let m: RegExpExecArray | null
      while ((m = re.exec(content)) !== null) {
        const varName = m[1]
        if (!buckets.allDefinedVars.has(varName)) {
          violations.push({
            rule: 'undefined-token-reference',
            file: rel,
            message: `Referenced CSS token "${varName}" is not defined in tokens.css`,
          })
        }
      }
    }
  }

  return violations
}
