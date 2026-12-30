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

export type DatetimeRuleId =
  | 'datetime-direct-formatter'
  | 'datetime-locale-method'
  | 'datetime-browser-timezone-detection'
  | 'datetime-explicit-timezone-literal'
  | 'datetime-forbidden-timezone-pattern'

export interface DatetimeViolation {
  rule: DatetimeRuleId
  file: string
  line: number
  message: string
}

export interface DatetimeGovernanceOptions extends ScopedCheckOptions {
  /** Central formatting/calendar paths allowed to call Intl / timezone APIs directly. Defaults to `['src/format/']`. */
  centralPaths?: readonly string[]
  /** Locale catalog prefixes exempted from datetime checks (copy may mention timezones). Defaults to `['src/locales/']`. */
  copyCatalogPrefixes?: readonly string[]
  /** Forbid explicit `timeZone: '...'` string literals in business code. Defaults to `true`. */
  forbidExplicitTimezoneLiteral?: boolean
  /** Timezone literals explicitly allowed (e.g. canonical `'UTC'` for calendar-date math). Defaults to `['UTC']`. */
  allowedTimezoneLiterals?: readonly string[]
  /** Optional regex source strings (e.g. hardcoded business timezone literals or offset math) to forbid. */
  forbiddenTimezonePatterns?: readonly string[]
  /** Optional rule IDs to disable. */
  disabledRules?: readonly DatetimeRuleId[]
}

interface DatetimeRuleSpec {
  readonly rule: DatetimeRuleId
  readonly pattern: RegExp
  readonly message: string
}

const DEFAULT_CENTRAL_PATHS: readonly string[] = ['src/format/']
const DEFAULT_COPY_CATALOG_PREFIXES: readonly string[] = ['src/locales/']

const CORE_DATETIME_RULES: readonly DatetimeRuleSpec[] = [
  {
    rule: 'datetime-direct-formatter',
    pattern: /\bnew\s+Intl\.(?:DateTimeFormat|RelativeTimeFormat)\b/gu,
    message: 'Construct Intl date/time formatters only inside central formatting utilities (@gewuyou/gkit-ui/format)',
  },
  {
    rule: 'datetime-locale-method',
    pattern: /\.\s*toLocale(?:Date|Time)?String\s*\(/gu,
    message:
      'Render timestamps via shared formatDateTime/formatRelativeTime helpers instead of Date.prototype.toLocale*String()',
  },
  {
    rule: 'datetime-browser-timezone-detection',
    pattern: /resolvedOptions\s*\(\s*\)\s*\.\s*timeZone\b/gu,
    message:
      'Detect the browser timezone via browserTimezone() from @gewuyou/gkit-ui/format instead of direct resolvedOptions().timeZone',
  },
]

const EXPLICIT_TIMEZONE_LITERAL_RULE: DatetimeRuleSpec = {
  rule: 'datetime-explicit-timezone-literal',
  pattern: /\btimeZone\s*:\s*['"]([^'"]+)['"]/gu,
  message:
    'Pass timeZone via shared constants or display timezone preference rather than hardcoded regional string literals',
}

export function checkDatetimeFile(
  relPath: string,
  content: string,
  options: DatetimeGovernanceOptions = {},
): DatetimeViolation[] {
  const normalized = normalizeRelPath(relPath)
  if (!/\.(?:[cm]?[jt]sx?|vue)$/.test(normalized)) return []
  if (isTestOrGeneratedFile(normalized) || isExemptPath(normalized, options.exemptFiles ?? [])) return []

  const centralPaths = options.centralPaths ?? DEFAULT_CENTRAL_PATHS
  const copyCatalogPrefixes = options.copyCatalogPrefixes ?? DEFAULT_COPY_CATALOG_PREFIXES
  if (isExemptPath(normalized, centralPaths) || isExemptPath(normalized, copyCatalogPrefixes)) {
    return []
  }

  const disabled = new Set<DatetimeRuleId>(options.disabledRules ?? [])
  const allowedTzLiterals = new Set<string>(options.allowedTimezoneLiterals ?? ['UTC'])
  const rules: DatetimeRuleSpec[] = [...CORE_DATETIME_RULES]
  if (options.forbidExplicitTimezoneLiteral ?? true) {
    rules.push(EXPLICIT_TIMEZONE_LITERAL_RULE)
  }
  for (const rawPattern of options.forbiddenTimezonePatterns ?? []) {
    if (!rawPattern) continue
    rules.push({
      rule: 'datetime-forbidden-timezone-pattern',
      pattern: new RegExp(rawPattern, 'gu'),
      message: `Forbidden timezone literal or offset math matched /${rawPattern}/; use shared calendar utilities`,
    })
  }

  const stripped = stripJsComments(content)
  const violations: DatetimeViolation[] = []

  for (const spec of rules) {
    if (disabled.has(spec.rule)) continue
    spec.pattern.lastIndex = 0
    for (const match of stripped.matchAll(spec.pattern)) {
      if (spec.rule === 'datetime-explicit-timezone-literal' && match[1] && allowedTzLiterals.has(match[1])) {
        continue
      }
      violations.push({
        rule: spec.rule,
        file: normalized,
        line: lineNumberAtOffset(stripped, match.index ?? 0),
        message: `${spec.message} (found: ${match[0].replace(/\s+/g, ' ').trim()})`,
      })
    }
  }

  return violations.sort((a, b) => a.line - b.line || a.rule.localeCompare(b.rule))
}

export function checkDatetimeGovernance(
  frontendRoot: string,
  options: DatetimeGovernanceOptions = {},
): DatetimeViolation[] {
  const files = collectScopedFiles(frontendRoot, 'src', {
    extensions: ['.ts', '.tsx', '.js', '.jsx', '.vue'],
    files: options.files,
  })
  const violations: DatetimeViolation[] = []
  for (const abs of files) {
    const rel = normalizeRelPath(path.relative(frontendRoot, abs))
    violations.push(...checkDatetimeFile(rel, fs.readFileSync(abs, 'utf8'), options))
  }
  return violations
}
