import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import {
  checkI18nParity,
  collectTsSourceFiles,
  findSingleArgFormatRelativeTimeCalls,
  lineNumberAt,
  matchesAnyPath,
  type GovernanceRuleId,
  type GovernanceViolation,
} from './uiGovernanceHelpers.js'

export { checkI18nParity, type GovernanceRuleId, type GovernanceViolation }

export interface UiGovernanceOptions {
  /** Relative file paths (or suffixes) exempt from source checks. */
  exemptFiles?: readonly string[]
  /** Native `<input type="...">` types explicitly permitted in this repository. */
  allowInputTypes?: readonly string[]
  /** Directory prefixes exempt from `no-raw-hex-in-modules` (e.g. color/canvas tool dirs). */
  exemptColorDirs?: readonly string[]
  /** Directory prefixes treated as feature modules. Defaults to `['src/modules/']`. */
  moduleDirs?: readonly string[]
  /** Rule IDs to disable for this repository. */
  disabledRules?: readonly GovernanceRuleId[]
  /** Whether to check `src/locales/{zh-CN,en}.ts` parity. Defaults to auto (runs if locale files exist). */
  checkI18n?: boolean
  /** Whether to require `document.documentElement.lang` sync in `uiStorePath`. Defaults to auto (runs if file exists). */
  checkDocumentLangSync?: boolean
  /** Relative path to UI store checked for `documentElement.lang`. Defaults to `'src/stores/uiStore.ts'`. */
  uiStorePath?: string
  /** Files allowed to use Intl/toLocaleString date helpers. Defaults to `['src/lib/utils.ts']`. */
  allowedDateTimeFiles?: readonly string[]
  /** Files allowed to define pagination controls. Defaults to `['src/components/ui/AppPagination.tsx']`. */
  allowedPaginationFiles?: readonly string[]
}

const DEFAULT_FORBIDDEN_INPUT_TYPES = [
  'checkbox',
  'file',
  'date',
  'datetime-local',
  'time',
  'month',
  'week',
  'color',
  'range',
]

export function checkSourceFile(
  relPath: string,
  content: string,
  options: UiGovernanceOptions = {},
): GovernanceViolation[] {
  const normalized = relPath.replace(/\\/g, '/')
  const isTest = /\.(test|spec)\.(ts|tsx)$/.test(normalized) || normalized.startsWith('src/test/')
  const isGenerated = normalized.startsWith('src/api/generated/')
  if (isTest || isGenerated || matchesAnyPath(normalized, options.exemptFiles ?? [])) {
    return []
  }

  const disabled = new Set<GovernanceRuleId>(options.disabledRules ?? [])
  const moduleDirs = options.moduleDirs ?? ['src/modules/']
  const inModules = moduleDirs.some((dir) => normalized.startsWith(dir))
  const exemptColorDirs = options.exemptColorDirs ?? []
  const allowedDateTime = options.allowedDateTimeFiles ?? ['src/lib/utils.ts']
  const allowedPagination = options.allowedPaginationFiles ?? ['src/components/ui/AppPagination.tsx']
  const uiStorePath = (options.uiStorePath ?? 'src/stores/uiStore.ts').replace(/\\/g, '/')

  const violations: GovernanceViolation[] = []
  const push = (v: GovernanceViolation) => {
    if (!disabled.has(v.rule)) violations.push(v)
  }

  if (!matchesAnyPath(normalized, allowedDateTime)) {
    const bareLocaleRe = /\.(toLocaleString|toLocaleDateString|toLocaleTimeString)\s*\(/g
    let m: RegExpExecArray | null
    while ((m = bareLocaleRe.exec(content)) !== null) {
      push({
        rule: 'datetime-locale-helper',
        file: normalized,
        line: lineNumberAt(content, m.index),
        message: `Forbidden bare .${m[1]}() call; use centralized locale formatting helpers`,
      })
    }

    const intlDtRe = /\bnew\s+Intl\.DateTimeFormat\s*\(/g
    while ((m = intlDtRe.exec(content)) !== null) {
      push({
        rule: 'datetime-locale-helper',
        file: normalized,
        line: lineNumberAt(content, m.index),
        message: 'Forbidden direct new Intl.DateTimeFormat(); use centralized formatting helpers',
      })
    }

    for (const line of findSingleArgFormatRelativeTimeCalls(content)) {
      push({
        rule: 'datetime-locale-helper',
        file: normalized,
        line,
        message: 'formatRelativeTime() must pass explicit locale as the second argument',
      })
    }
  }

  {
    const logoRe = /\/logo\.png\b/g
    let m: RegExpExecArray | null
    while ((m = logoRe.exec(content)) !== null) {
      push({
        rule: 'no-static-logo-img',
        file: normalized,
        line: lineNumberAt(content, m.index),
        message: 'Forbidden static /logo.png image reference; use a vector brand component instead',
      })
    }
  }

  {
    const selectRe = /<(?:select|option)(?:\s|>|\/)/g
    let m: RegExpExecArray | null
    while ((m = selectRe.exec(content)) !== null) {
      push({
        rule: 'no-native-select',
        file: normalized,
        line: lineNumberAt(content, m.index),
        message: 'Forbidden native <select>/<option> element; use <AppSelect /> instead',
      })
    }

    const allowedInputs = new Set(options.allowInputTypes ?? [])
    const forbiddenTypes = DEFAULT_FORBIDDEN_INPUT_TYPES.filter((t) => !allowedInputs.has(t))
    if (forbiddenTypes.length > 0) {
      const forbiddenInputRe = new RegExp(`<input\\b[^>]*\\btype\\s*=\\s*["'](?:${forbiddenTypes.join('|')})["']`, 'g')
      while ((m = forbiddenInputRe.exec(content)) !== null) {
        push({
          rule: 'no-native-controls',
          file: normalized,
          line: lineNumberAt(content, m.index),
          message:
            'Forbidden native browser control <input type="...">; use shared design-system controls (e.g. <AppCheckbox />, <AppSlider />)',
        })
      }
    }
  }

  {
    const dialogFnRe = /\b(?:window\.)?(alert|confirm|prompt)\s*\(/g
    let m: RegExpExecArray | null
    while ((m = dialogFnRe.exec(content)) !== null) {
      push({
        rule: 'no-native-dialogs',
        file: normalized,
        line: lineNumberAt(content, m.index),
        message: `Forbidden native browser dialog ${m[1]}(); use <ConfirmDialog /> or <Dialog />`,
      })
    }

    const nativeDialogElRe = /<dialog(?:\s|>|\/)/g
    while ((m = nativeDialogElRe.exec(content)) !== null) {
      push({
        rule: 'no-native-dialogs',
        file: normalized,
        line: lineNumberAt(content, m.index),
        message: 'Forbidden raw <dialog> element; use Radix <Dialog /> from @gewuyou/gkit-ui',
      })
    }

    const beforeUnloadRe = /\bbeforeunload\b/g
    while ((m = beforeUnloadRe.exec(content)) !== null) {
      push({
        rule: 'no-native-dialogs',
        file: normalized,
        line: lineNumberAt(content, m.index),
        message: 'Forbidden browser beforeunload prompt',
      })
    }
  }

  if (normalized.startsWith('src/components/') || inModules) {
    const a11yRe = /\b(aria-label|title)\s*=\s*(?:"([^"]*)"|'([^']*)')/g
    let m: RegExpExecArray | null
    while ((m = a11yRe.exec(content)) !== null) {
      const literal = m[2] ?? m[3] ?? ''
      if (/[A-Za-z]/.test(literal)) {
        push({
          rule: 'no-hardcoded-a11y-or-toast',
          file: normalized,
          line: lineNumberAt(content, m.index),
          message: `Hardcoded ASCII literal in ${m[1]}="${literal}"; localize via locale messages`,
        })
      }
    }

    const toastRe = /\bshowToast\s*\(\s*(?:'[^']*'|"[^"]*"|[^,]+)\s*,\s*(?:'([^']*)'|"([^"]*)")/g
    while ((m = toastRe.exec(content)) !== null) {
      const literal = m[1] ?? m[2] ?? ''
      if (/[A-Za-z]/.test(literal)) {
        push({
          rule: 'no-hardcoded-a11y-or-toast',
          file: normalized,
          line: lineNumberAt(content, m.index),
          message: `Hardcoded ASCII literal in showToast(..., "${literal}"); localize via locale messages`,
        })
      }
    }
  }

  if (inModules && normalized.endsWith('.tsx')) {
    const rawTableRe = /<table(?:\s|>)/g
    let m: RegExpExecArray | null
    while ((m = rawTableRe.exec(content)) !== null) {
      push({
        rule: 'no-raw-table-in-modules',
        file: normalized,
        line: lineNumberAt(content, m.index),
        message: 'Raw <table> forbidden in modules; use shared <AppDataTable /> from @gewuyou/gkit-ui',
      })
    }
    if (/<table(?:\s|>)/.test(content) && !/data-testid=["'][a-z0-9-]+-mobile-cards["']/.test(content)) {
      push({
        rule: 'table-mobile-fallback',
        file: normalized,
        message: 'Module containing <table> must include a responsive fallback with data-testid="...-mobile-cards"',
      })
    }
  }

  if (!matchesAnyPath(normalized, allowedPagination) && !normalized.startsWith('src/locales/')) {
    const adHocPagRe = /\b(prevPage|nextPage)\b/g
    let m: RegExpExecArray | null
    while ((m = adHocPagRe.exec(content)) !== null) {
      push({
        rule: 'shared-pagination-only',
        file: normalized,
        line: lineNumberAt(content, m.index),
        message: `Ad-hoc pagination reference "${m[1]}" forbidden; use <AppPagination />`,
      })
    }
  }

  if (inModules && !exemptColorDirs.some((dir) => normalized.startsWith(dir.replace(/\\/g, '/')))) {
    const hexRe = /(?<![A-Za-z0-9_])#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})\b/g
    let m: RegExpExecArray | null
    while ((m = hexRe.exec(content)) !== null) {
      push({
        rule: 'no-raw-hex-in-modules',
        file: normalized,
        line: lineNumberAt(content, m.index),
        message: `Raw hex color "${m[0]}" forbidden in modules; use CSS design tokens`,
      })
    }
  }

  if (normalized === uiStorePath && !/documentElement\.lang\s*=/.test(content)) {
    push({
      rule: 'document-lang-sync',
      file: normalized,
      message: `${uiStorePath} must sync document.documentElement.lang with active locale`,
    })
  }

  {
    const anyRe = /(?:[:<]\s*any\b|\bas\s+any\b)/g
    let m: RegExpExecArray | null
    while ((m = anyRe.exec(content)) !== null) {
      push({
        rule: 'no-explicit-any',
        file: normalized,
        line: lineNumberAt(content, m.index),
        message: 'Explicit TypeScript "any" is forbidden in src/; use concrete types or unknown',
      })
    }
  }

  if (normalized.endsWith('.tsx')) {
    const imgRe = /<img\b([^>]*?)\/?>/g
    let m: RegExpExecArray | null
    while ((m = imgRe.exec(content)) !== null) {
      if (!/\balt\s*=/.test(m[1])) {
        push({
          rule: 'a11y-button-img-guard',
          file: normalized,
          line: lineNumberAt(content, m.index),
          message: '<img> element must include an explicit alt attribute',
        })
      }
    }

    const buttonTitleRe = /<(?:button|Button)\b[^>]*\btitle\s*=/g
    while ((m = buttonTitleRe.exec(content)) !== null) {
      push({
        rule: 'a11y-button-img-guard',
        file: normalized,
        line: lineNumberAt(content, m.index),
        message: 'Avoid native title= tooltips on interactive buttons; use <Tooltip /> and aria-label',
      })
    }
  }

  if (inModules) {
    const fetchRe = /\b(?:window\.)?fetch\s*\(/g
    let m: RegExpExecArray | null
    while ((m = fetchRe.exec(content)) !== null) {
      push({
        rule: 'no-direct-fetch-in-modules',
        file: normalized,
        line: lineNumberAt(content, m.index),
        message: 'Direct fetch() forbidden in modules; route network requests through a shared API client',
      })
    }
  }

  return violations
}

export async function runUiGovernance(
  frontendRoot: string,
  options: UiGovernanceOptions = {},
): Promise<GovernanceViolation[]> {
  const violations: GovernanceViolation[] = []
  const disabled = new Set<GovernanceRuleId>(options.disabledRules ?? [])
  const srcDir = path.join(frontendRoot, 'src')

  const zhPath = path.join(srcDir, 'locales', 'zh-CN.ts')
  const enPath = path.join(srcDir, 'locales', 'en.ts')
  const hasBothLocales = fs.existsSync(zhPath) && fs.existsSync(enPath)
  const shouldCheckI18n = !disabled.has('i18n-key-parity') && (options.checkI18n ?? hasBothLocales)
  if (shouldCheckI18n) {
    if (hasBothLocales) {
      const cacheBust = `?t=${Date.now()}-${Math.random().toString(36).slice(2)}`
      const zhMod = (await import(`${pathToFileURL(zhPath).href}${cacheBust}`)) as { zhCN?: Record<string, unknown> }
      const enMod = (await import(`${pathToFileURL(enPath).href}${cacheBust}`)) as { en?: Record<string, unknown> }
      if (!zhMod.zhCN || !enMod.en) {
        violations.push({
          rule: 'i18n-key-parity',
          file: 'src/locales/{zh-CN,en}.ts',
          message: 'Expected named exports zhCN in zh-CN.ts and en in en.ts',
        })
      } else {
        violations.push(...checkI18nParity(zhMod.zhCN, enMod.en))
      }
    } else {
      violations.push({
        rule: 'i18n-key-parity',
        file: 'src/locales/{zh-CN,en}.ts',
        message: 'Missing locale files src/locales/zh-CN.ts or src/locales/en.ts',
      })
    }
  }

  const uiStoreRel = (options.uiStorePath ?? 'src/stores/uiStore.ts').replace(/\\/g, '/')
  if (!disabled.has('document-lang-sync') && options.checkDocumentLangSync) {
    if (!fs.existsSync(path.join(frontendRoot, uiStoreRel))) {
      violations.push({
        rule: 'document-lang-sync',
        file: uiStoreRel,
        message: `Missing ${uiStoreRel}`,
      })
    }
  }

  for (const absPath of collectTsSourceFiles(srcDir)) {
    const relPath = path.relative(frontendRoot, absPath).split(path.sep).join('/')
    const content = fs.readFileSync(absPath, 'utf8')
    violations.push(...checkSourceFile(relPath, content, options))
  }

  return violations
}
