import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { auditThemeContrast, DEFAULT_CONTRAST_AUDIT_PAIRS, type ContrastAuditPair } from '../theme/contrast.js'
import { parseCssRules } from './cssTreeLoader.js'
import { collectScopedFiles, isExemptPath, normalizeRelPath, type ScopedCheckOptions } from './shared.js'

export type ThemeTokenRuleId =
  | 'missing-required-token'
  | 'chart-token-accent-override'
  | 'non-accent-token-override'
  | 'incomplete-accent-preset'
  | 'undefined-token-reference'
  | 'contrast-aa-violation'

export interface ThemeTokenViolation {
  rule: ThemeTokenRuleId
  file: string
  line?: number
  message: string
}

export interface ThemeTokenGovernanceOptions extends ScopedCheckOptions {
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
  /**
   * Token prefixes that must not be overridden inside `[data-accent=...]` selectors.
   * Defaults to `['--app-chart-']` for backward compatibility.
   */
  nonAccentTokenPrefixes?: readonly string[]
  /** Run WCAG AA contrast audit on resolved light & dark hex/rgb tokens. Defaults to `true`. */
  checkContrast?: boolean
  /** Custom contrast pairs to audit. Defaults to `DEFAULT_CONTRAST_AUDIT_PAIRS`. */
  contrastPairs?: readonly ContrastAuditPair[]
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

const DEFAULT_NON_ACCENT_PREFIXES = ['--app-chart-'] as const

interface ParsedTokenBuckets {
  lightRootVars: Set<string>
  darkRootVars: Set<string>
  lightValues: Record<string, string>
  darkValues: Record<string, string>
  calibratedLightValues: Record<string, string>
  calibratedDarkValues: Record<string, string>
  allDefinedVars: Set<string>
  accentLightVars: Map<string, Set<string>>
  accentDarkVars: Map<string, Set<string>>
  accentLightValues: Map<string, Record<string, string>>
  accentDarkValues: Map<string, Record<string, string>>
}

function createBuckets(): ParsedTokenBuckets {
  return {
    lightRootVars: new Set(),
    darkRootVars: new Set(),
    lightValues: {},
    darkValues: {},
    calibratedLightValues: {},
    calibratedDarkValues: {},
    allDefinedVars: new Set(),
    accentLightVars: new Map(),
    accentDarkVars: new Map(),
    accentLightValues: new Map(),
    accentDarkValues: new Map(),
  }
}

function resolveTokenValues(rawMap: Readonly<Record<string, string>>): Record<string, string> {
  const resolved: Record<string, string> = {}
  const resolveOne = (key: string, depth: number): string | undefined => {
    if (depth > 8) return undefined
    const val = rawMap[key]
    if (!val) return undefined
    const varRef = val.match(/^var\(\s*(--[a-zA-Z0-9-]+)\s*\)$/)
    if (varRef) {
      return resolveOne(varRef[1], depth + 1) ?? val
    }
    return val
  }
  for (const key of Object.keys(rawMap)) {
    const v = resolveOne(key, 0)
    if (v !== undefined) resolved[key] = v
  }
  return resolved
}

function parseTokensIntoBuckets(
  cssText: string,
  fileLabel: string,
  buckets: ParsedTokenBuckets,
  violations: ThemeTokenViolation[],
  nonAccentPrefixes: readonly string[],
): void {
  const rules = parseCssRules(cssText, fileLabel)

  for (const rule of rules) {
    const customDecls = rule.declarations.filter((d) => d.property.startsWith('--'))
    if (customDecls.length === 0) continue

    for (const decl of customDecls) {
      buckets.allDefinedVars.add(decl.property)
    }

    for (const sel of rule.selectors) {
      if (sel === ':root') {
        for (const decl of customDecls) {
          buckets.lightRootVars.add(decl.property)
          buckets.lightValues[decl.property] = decl.value
        }
      }
      if (sel === ":root[data-theme='dark']" || sel === ':root[data-theme="dark"]' || sel === ':root.dark') {
        for (const decl of customDecls) {
          buckets.darkRootVars.add(decl.property)
          buckets.darkValues[decl.property] = decl.value
        }
      }
      if (sel === ":root[data-surface='calibrated']" || sel === ':root[data-surface="calibrated"]') {
        for (const decl of customDecls) {
          buckets.calibratedLightValues[decl.property] = decl.value
        }
      }
      if (
        sel === ":root[data-theme='dark'][data-surface='calibrated']" ||
        sel === ':root[data-theme="dark"][data-surface="calibrated"]' ||
        sel === ":root.dark[data-surface='calibrated']" ||
        sel === ':root.dark[data-surface="calibrated"]'
      ) {
        for (const decl of customDecls) {
          buckets.calibratedDarkValues[decl.property] = decl.value
        }
      }

      const accentMatch = sel.match(/\[data-accent=['"]?([a-z0-9-]+)['"]?\]/)
      if (accentMatch) {
        const accent = accentMatch[1]
        const isDark = sel.includes("data-theme='dark'") || sel.includes('data-theme="dark"') || sel.includes('.dark')
        const bucket = isDark ? buckets.accentDarkVars : buckets.accentLightVars
        const valueBucket = isDark ? buckets.accentDarkValues : buckets.accentLightValues
        if (!bucket.has(accent)) bucket.set(accent, new Set())
        if (!valueBucket.has(accent)) valueBucket.set(accent, {})
        const targetSet = bucket.get(accent)!
        const targetValues = valueBucket.get(accent)!
        for (const decl of customDecls) {
          targetSet.add(decl.property)
          targetValues[decl.property] = decl.value
          const matchedPrefix = nonAccentPrefixes.find((prefix) => decl.property.startsWith(prefix))
          if (matchedPrefix) {
            const ruleId: ThemeTokenRuleId =
              matchedPrefix === '--app-chart-' ? 'chart-token-accent-override' : 'non-accent-token-override'
            violations.push({
              rule: ruleId,
              file: fileLabel,
              line: decl.line,
              message: `Non-accent token "${decl.property}" (prefix "${matchedPrefix}") must not be overridden inside accent selector "${sel}"`,
            })
          }
        }
      }
    }
  }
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

function auditModeContrast(
  modeLabel: string,
  baseMode: 'light' | 'dark' | 'light-calibrated' | 'dark-calibrated',
  tokens: Readonly<Record<string, string>>,
  pairs: readonly ContrastAuditPair[],
  fileLabel: string,
  violations: ThemeTokenViolation[],
  seenFailures: Set<string>,
): void {
  const report = auditThemeContrast(tokens, pairs)
  for (const fail of report.failures) {
    const sig = `${baseMode}|${fail.foregroundToken}|${fail.backgroundToken}|${fail.foreground}|${fail.background}`
    if (seenFailures.has(sig)) continue
    seenFailures.add(sig)
    violations.push({
      rule: 'contrast-aa-violation',
      file: fileLabel,
      message: `${modeLabel} mode contrast failure for "${fail.name}" (${fail.foregroundToken} ${fail.foreground} on ${fail.backgroundToken} ${fail.background}): ratio ${fail.ratio.toFixed(2)}:1 < required ${fail.minRatio}:1`,
    })
  }
}

export function checkThemeTokenGovernance(
  frontendRoot: string,
  options: ThemeTokenGovernanceOptions = {},
): ThemeTokenViolation[] {
  const violations: ThemeTokenViolation[] = []
  const includeGKitBaseTokens = options.includeGKitBaseTokens ?? true
  const tokensRel = normalizeRelPath(options.tokensPath ?? 'src/styles/tokens.css')
  const tokensPath = path.join(frontendRoot, tokensRel)
  const nonAccentPrefixes = options.nonAccentTokenPrefixes ?? DEFAULT_NON_ACCENT_PREFIXES
  const buckets = createBuckets()

  let parsedAny = false
  if (includeGKitBaseTokens) {
    const basePath = resolveGKitBaseTokensPath()
    if (basePath) {
      parseTokensIntoBuckets(
        fs.readFileSync(basePath, 'utf8'),
        '@gewuyou/gkit-ui/tokens.css',
        buckets,
        violations,
        nonAccentPrefixes,
      )
      parsedAny = true
    }
  }

  const hasConsumerTokens = fs.existsSync(tokensPath)
  if (hasConsumerTokens) {
    parseTokensIntoBuckets(fs.readFileSync(tokensPath, 'utf8'), tokensRel, buckets, violations, nonAccentPrefixes)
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

  if (options.checkContrast ?? true) {
    const pairs = options.contrastPairs ?? DEFAULT_CONTRAST_AUDIT_PAIRS
    const contrastFile = hasConsumerTokens ? tokensRel : '@gewuyou/gkit-ui/tokens.css'
    const seenFailures = new Set<string>()
    const hasCalLight = Object.keys(buckets.calibratedLightValues).length > 0
    const hasCalDark = Object.keys(buckets.calibratedDarkValues).length > 0

    const resolvedLight = resolveTokenValues(buckets.lightValues)
    const resolvedDark = resolveTokenValues({ ...buckets.lightValues, ...buckets.darkValues })
    auditModeContrast('light', 'light', resolvedLight, pairs, contrastFile, violations, seenFailures)
    auditModeContrast('dark', 'dark', resolvedDark, pairs, contrastFile, violations, seenFailures)

    if (hasCalLight) {
      const resolvedCalLight = resolveTokenValues({
        ...buckets.lightValues,
        ...buckets.calibratedLightValues,
      })
      auditModeContrast(
        'light-calibrated',
        'light-calibrated',
        resolvedCalLight,
        pairs,
        contrastFile,
        violations,
        seenFailures,
      )
    }

    if (hasCalDark) {
      const resolvedCalDark = resolveTokenValues({
        ...buckets.lightValues,
        ...buckets.darkValues,
        ...buckets.calibratedLightValues,
        ...buckets.calibratedDarkValues,
      })
      auditModeContrast(
        'dark-calibrated',
        'dark-calibrated',
        resolvedCalDark,
        pairs,
        contrastFile,
        violations,
        seenFailures,
      )
    }

    const declaredAccents = [
      ...new Set([...buckets.accentLightValues.keys(), ...buckets.accentDarkValues.keys()]),
    ].sort()
    for (const accent of declaredAccents) {
      const accentLight = buckets.accentLightValues.get(accent)
      const accentDark = buckets.accentDarkValues.get(accent)

      if (accentLight) {
        const lightAccentTokens = resolveTokenValues({ ...buckets.lightValues, ...accentLight })
        auditModeContrast(`light/${accent}`, 'light', lightAccentTokens, pairs, contrastFile, violations, seenFailures)

        if (hasCalLight) {
          const calLightAccentTokens = resolveTokenValues({
            ...buckets.lightValues,
            ...accentLight,
            ...buckets.calibratedLightValues,
          })
          auditModeContrast(
            `light-calibrated/${accent}`,
            'light-calibrated',
            calLightAccentTokens,
            pairs,
            contrastFile,
            violations,
            seenFailures,
          )
        }
      }

      if (accentDark) {
        const darkAccentTokens = resolveTokenValues({
          ...buckets.lightValues,
          ...buckets.darkValues,
          ...accentDark,
        })
        auditModeContrast(`dark/${accent}`, 'dark', darkAccentTokens, pairs, contrastFile, violations, seenFailures)

        if (hasCalDark) {
          const calDarkAccentTokens = resolveTokenValues({
            ...buckets.lightValues,
            ...buckets.darkValues,
            ...accentDark,
            ...buckets.calibratedLightValues,
            ...buckets.calibratedDarkValues,
          })
          auditModeContrast(
            `dark-calibrated/${accent}`,
            'dark-calibrated',
            calDarkAccentTokens,
            pairs,
            contrastFile,
            violations,
            seenFailures,
          )
        }
      }
    }
  }

  const files = collectScopedFiles(frontendRoot, 'src', {
    extensions: ['.ts', '.tsx', '.css'],
    files: options.files,
  })
  const refRe = /\bvar\(\s*(--app-[a-z0-9-]+)\b/g
  const runtimeGetRe = /getPropertyValue\(\s*['"](--app-[a-z0-9-]+)['"]\s*\)/g
  const exemptFiles = options.exemptFiles ?? []

  for (const abs of files) {
    const rel = normalizeRelPath(path.relative(frontendRoot, abs))
    if (isExemptPath(rel, exemptFiles)) continue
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
