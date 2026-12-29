import fs from 'node:fs'
import path from 'node:path'
import ts from 'typescript'
import {
  createTsSourceFile,
  extractStaticObjectLiteral,
  getJsxAttribute,
  getJsxTagName,
  getStaticStringLiteral,
  lineOfNode,
} from './astUtils.js'
import {
  collectScopedFiles,
  isTestOrGeneratedFile,
  normalizeRelPath,
  stripJsComments,
  type ScopedCheckOptions,
} from './shared.js'
import {
  checkI18nParity,
  findSingleArgFormatRelativeTimeCalls,
  inspectLayoutHygieneAst,
  lineNumberAt,
  matchesAnyPath,
  type GovernanceRuleId,
  type GovernanceViolation,
} from './uiGovernanceHelpers.js'

export { checkI18nParity, type GovernanceRuleId, type GovernanceViolation }

export interface UiGovernanceOptions extends ScopedCheckOptions {
  /** Native `<input type="...">` types explicitly permitted in this repository. */
  allowInputTypes?: readonly string[]
  /** Directory prefixes exempt from `no-raw-hex-in-modules` (e.g. color/canvas tool dirs). */
  exemptColorDirs?: readonly string[]
  /** Directory prefixes treated as feature modules. Defaults to `['src/modules/']`. */
  moduleDirs?: readonly string[]
  /** Rule IDs to disable for this repository. */
  disabledRules?: readonly GovernanceRuleId[]
  /**
   * Whether to check `src/locales/{zh-CN,en}.ts` parity inside `uiGovernance`.
   * Defaults to `false` so `i18n.ts` is the single authority (no duplicate violations in `--preset pre-build`).
   * Pass `true` explicitly for legacy standalone `ui`-only runs.
   */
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

const NATIVE_DIALOG_FNS = new Set(['alert', 'confirm', 'prompt'])

function getNativeDialogCallName(node: ts.CallExpression): string | null {
  if (ts.isIdentifier(node.expression) && NATIVE_DIALOG_FNS.has(node.expression.text)) {
    return node.expression.text
  }
  if (ts.isPropertyAccessExpression(node.expression)) {
    if (node.expression.name.text === 'showModal') {
      return 'showModal'
    }
    if (
      ts.isIdentifier(node.expression.expression) &&
      (node.expression.expression.text === 'window' ||
        node.expression.expression.text === 'globalThis' ||
        node.expression.expression.text === 'self') &&
      NATIVE_DIALOG_FNS.has(node.expression.name.text)
    ) {
      return node.expression.name.text
    }
  }
  return null
}

function getStringAttr(attributes: ts.JsxAttributes, name: string): string | null {
  const attr = getJsxAttribute(attributes, name)
  if (!attr?.initializer) return null
  if (ts.isStringLiteral(attr.initializer)) return attr.initializer.text
  if (ts.isJsxExpression(attr.initializer)) {
    return getStaticStringLiteral(attr.initializer.expression)
  }
  return null
}

export function checkSourceFile(
  relPath: string,
  content: string,
  options: UiGovernanceOptions = {},
): GovernanceViolation[] {
  const normalized = normalizeRelPath(relPath)
  if (isTestOrGeneratedFile(normalized) || matchesAnyPath(normalized, options.exemptFiles ?? [])) {
    return []
  }

  const disabled = new Set<GovernanceRuleId>(options.disabledRules ?? [])
  const moduleDirs = (options.moduleDirs ?? ['src/modules/']).map((d) => normalizeRelPath(d))
  const inModules = moduleDirs.some((dir) => normalized.startsWith(dir))
  const exemptColorDirs = (options.exemptColorDirs ?? []).map((d) => normalizeRelPath(d))
  const allowedDateTime = options.allowedDateTimeFiles ?? ['src/lib/utils.ts']
  const allowedPagination = options.allowedPaginationFiles ?? ['src/components/ui/AppPagination.tsx']
  const uiStorePath = normalizeRelPath(options.uiStorePath ?? 'src/stores/uiStore.ts')

  const allowedInputs = new Set(options.allowInputTypes ?? [])
  const forbiddenInputTypes = new Set(DEFAULT_FORBIDDEN_INPUT_TYPES.filter((t) => !allowedInputs.has(t)))

  const violations: GovernanceViolation[] = []
  const push = (v: GovernanceViolation) => {
    if (!disabled.has(v.rule)) violations.push(v)
  }

  // AST checks for TSX/TS constructs (immune to comments & string literals)
  const sf = createTsSourceFile(normalized, content)
  let foundRawTableInModule = false
  let foundMobileCardsTestId = false

  function inspectJsxTag(node: ts.JsxOpeningElement | ts.JsxSelfClosingElement) {
    const tag = getJsxTagName(node.tagName)
    const attrs = node.attributes
    const line = lineOfNode(sf, node)

    if (tag === 'select' || tag === 'option') {
      push({
        rule: 'no-native-select',
        file: normalized,
        line,
        message: 'Forbidden native <select>/<option> element; use <AppSelect /> instead',
      })
    }

    if (tag === 'input' && forbiddenInputTypes.size > 0) {
      const inputType = getStringAttr(attrs, 'type')?.toLowerCase()
      if (inputType && forbiddenInputTypes.has(inputType)) {
        push({
          rule: 'no-native-controls',
          file: normalized,
          line,
          message:
            'Forbidden native browser control <input type="...">; use shared design-system controls (e.g. <AppCheckbox />, <AppSlider />)',
        })
      }
    }

    if (tag === 'dialog') {
      push({
        rule: 'no-native-dialogs',
        file: normalized,
        line,
        message: 'Forbidden raw <dialog> element; use Radix <Dialog /> from @gewuyou/gkit-ui',
      })
    }

    if (inModules && normalized.endsWith('.tsx')) {
      if (tag === 'table') {
        foundRawTableInModule = true
        push({
          rule: 'no-raw-table-in-modules',
          file: normalized,
          line,
          message: 'Raw <table> forbidden in modules; use shared <AppDataTable /> from @gewuyou/gkit-ui',
        })
      }
      const testId = getStringAttr(attrs, 'data-testid')
      if (testId && /^[a-z0-9-]+-mobile-cards$/.test(testId)) {
        foundMobileCardsTestId = true
      }
    }

    if (normalized.endsWith('.tsx')) {
      if (tag === 'img' && !getJsxAttribute(attrs, 'alt')) {
        push({
          rule: 'a11y-button-img-guard',
          file: normalized,
          line,
          message: '<img> element must include an explicit alt attribute',
        })
      }
      if ((tag === 'button' || tag === 'Button') && getJsxAttribute(attrs, 'title')) {
        push({
          rule: 'a11y-button-img-guard',
          file: normalized,
          line,
          message: 'Avoid native title= tooltips on interactive buttons; use <Tooltip /> and aria-label',
        })
      }
    }
  }

  function visitAst(node: ts.Node) {
    if (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) {
      inspectJsxTag(node)
    }

    if (ts.isCallExpression(node)) {
      const dialogFn = getNativeDialogCallName(node)
      if (dialogFn) {
        push({
          rule: 'no-native-dialogs',
          file: normalized,
          line: lineOfNode(sf, node),
          message: `Forbidden native browser dialog ${dialogFn}(); use <ConfirmDialog /> or <Dialog />`,
        })
      }
    }

    if ((ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) && node.text === 'beforeunload') {
      push({
        rule: 'no-native-dialogs',
        file: normalized,
        line: lineOfNode(sf, node),
        message: 'Forbidden browser beforeunload prompt',
      })
    }

    if (ts.isPropertyAccessExpression(node) && node.name.text === 'onbeforeunload') {
      push({
        rule: 'no-native-dialogs',
        file: normalized,
        line: lineOfNode(sf, node),
        message: 'Forbidden browser beforeunload prompt',
      })
    }

    if (node.kind === ts.SyntaxKind.AnyKeyword) {
      push({
        rule: 'no-explicit-any',
        file: normalized,
        line: lineOfNode(sf, node),
        message: 'Explicit TypeScript "any" is forbidden in src/; use concrete types or unknown',
      })
    }

    ts.forEachChild(node, visitAst)
  }

  visitAst(sf)
  inspectLayoutHygieneAst(sf, normalized, push)

  if (foundRawTableInModule && !foundMobileCardsTestId) {
    push({
      rule: 'table-mobile-fallback',
      file: normalized,
      message: 'Module containing <table> must include a responsive fallback with data-testid="...-mobile-cards"',
    })
  }

  const stripped = stripJsComments(content)

  if (!matchesAnyPath(normalized, allowedDateTime)) {
    const bareLocaleRe = /\.(toLocaleString|toLocaleDateString|toLocaleTimeString)\s*\(/g
    let m: RegExpExecArray | null
    while ((m = bareLocaleRe.exec(stripped)) !== null) {
      push({
        rule: 'datetime-locale-helper',
        file: normalized,
        line: lineNumberAt(stripped, m.index),
        message: `Forbidden bare .${m[1]}() call; use centralized locale formatting helpers`,
      })
    }

    const intlDtRe = /\bnew\s+Intl\.DateTimeFormat\s*\(/g
    while ((m = intlDtRe.exec(stripped)) !== null) {
      push({
        rule: 'datetime-locale-helper',
        file: normalized,
        line: lineNumberAt(stripped, m.index),
        message: 'Forbidden direct new Intl.DateTimeFormat(); use centralized formatting helpers',
      })
    }

    for (const line of findSingleArgFormatRelativeTimeCalls(stripped)) {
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
    while ((m = logoRe.exec(stripped)) !== null) {
      push({
        rule: 'no-static-logo-img',
        file: normalized,
        line: lineNumberAt(stripped, m.index),
        message: 'Forbidden static /logo.png image reference; use a vector brand component instead',
      })
    }
  }

  if (normalized.startsWith('src/components/') || inModules) {
    const a11yRe = /\b(aria-label|title)\s*=\s*(?:"([^"]*)"|'([^']*)')/g
    let m: RegExpExecArray | null
    while ((m = a11yRe.exec(stripped)) !== null) {
      const literal = m[2] ?? m[3] ?? ''
      if (/[A-Za-z]/.test(literal)) {
        push({
          rule: 'no-hardcoded-a11y-or-toast',
          file: normalized,
          line: lineNumberAt(stripped, m.index),
          message: `Hardcoded ASCII literal in ${m[1]}="${literal}"; localize via locale messages`,
        })
      }
    }

    const toastRe = /\bshowToast\s*\(\s*(?:'[^']*'|"[^"]*"|[^,]+)\s*,\s*(?:'([^']*)'|"([^"]*)")/g
    while ((m = toastRe.exec(stripped)) !== null) {
      const literal = m[1] ?? m[2] ?? ''
      if (/[A-Za-z]/.test(literal)) {
        push({
          rule: 'no-hardcoded-a11y-or-toast',
          file: normalized,
          line: lineNumberAt(stripped, m.index),
          message: `Hardcoded ASCII literal in showToast(..., "${literal}"); localize via locale messages`,
        })
      }
    }
  }

  if (!matchesAnyPath(normalized, allowedPagination) && !normalized.startsWith('src/locales/')) {
    const adHocPagRe = /\b(prevPage|nextPage)\b/g
    let m: RegExpExecArray | null
    while ((m = adHocPagRe.exec(stripped)) !== null) {
      push({
        rule: 'shared-pagination-only',
        file: normalized,
        line: lineNumberAt(stripped, m.index),
        message: `Ad-hoc pagination reference "${m[1]}" forbidden; use <AppPagination />`,
      })
    }
  }

  if (inModules && !exemptColorDirs.some((dir) => normalized.startsWith(dir))) {
    const hexRe = /(?<![A-Za-z0-9_])#(?:[0-9a-fA-F]{3,4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})\b/g
    let m: RegExpExecArray | null
    while ((m = hexRe.exec(stripped)) !== null) {
      push({
        rule: 'no-raw-hex-in-modules',
        file: normalized,
        line: lineNumberAt(stripped, m.index),
        message: `Raw hex color "${m[0]}" forbidden in modules; use CSS design tokens`,
      })
    }
  }

  if (normalized === uiStorePath && !/documentElement\.lang\s*=/.test(stripped)) {
    push({
      rule: 'document-lang-sync',
      file: normalized,
      message: `${uiStorePath} must sync document.documentElement.lang with active locale`,
    })
  }

  if (inModules) {
    const fetchRe = /\b(?:window\.)?fetch\s*\(/g
    let m: RegExpExecArray | null
    while ((m = fetchRe.exec(stripped)) !== null) {
      push({
        rule: 'no-direct-fetch-in-modules',
        file: normalized,
        line: lineNumberAt(stripped, m.index),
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
  const shouldCheckI18n = !disabled.has('i18n-key-parity') && (options.checkI18n ?? false)
  if (shouldCheckI18n) {
    if (hasBothLocales) {
      const zhSf = createTsSourceFile('src/locales/zh-CN.ts', fs.readFileSync(zhPath, 'utf8'))
      const enSf = createTsSourceFile('src/locales/en.ts', fs.readFileSync(enPath, 'utf8'))
      const zhObj = extractStaticObjectLiteral(zhSf, 'zhCN', { filePath: zhPath })
      const enObj = extractStaticObjectLiteral(enSf, 'en', { filePath: enPath })
      if (!zhObj || !enObj) {
        violations.push({
          rule: 'i18n-key-parity',
          file: 'src/locales/{zh-CN,en}.ts',
          message: 'Expected statically analyzable named object exports zhCN in zh-CN.ts and en in en.ts',
        })
      } else {
        violations.push(...checkI18nParity(zhObj, enObj))
      }
    } else {
      violations.push({
        rule: 'i18n-key-parity',
        file: 'src/locales/{zh-CN,en}.ts',
        message: 'Missing locale files src/locales/zh-CN.ts or src/locales/en.ts',
      })
    }
  }

  const uiStoreRel = normalizeRelPath(options.uiStorePath ?? 'src/stores/uiStore.ts')
  if (!disabled.has('document-lang-sync') && options.checkDocumentLangSync) {
    if (!fs.existsSync(path.join(frontendRoot, uiStoreRel))) {
      violations.push({
        rule: 'document-lang-sync',
        file: uiStoreRel,
        message: `Missing ${uiStoreRel}`,
      })
    }
  }

  const files = collectScopedFiles(frontendRoot, 'src', {
    extensions: ['.ts', '.tsx'],
    files: options.files,
  })
  for (const absPath of files) {
    const relPath = normalizeRelPath(path.relative(frontendRoot, absPath))
    const content = fs.readFileSync(absPath, 'utf8')
    violations.push(...checkSourceFile(relPath, content, options))
  }

  return violations
}
