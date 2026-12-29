import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  auditScrollbarSource,
  auditSelectLayoutSource,
  checkA11yFile,
  checkBoundariesGovernance,
  checkButtonLayoutFile,
  checkDesignTokensFile,
  checkDesignTokensGovernance,
  checkDialogFeedbackFile,
  checkFileSizeGovernance,
  checkI18nGovernance,
  checkI18nSourceFile,
  checkInteractionFile,
  checkMockExclusionFile,
  checkMockExclusionGovernance,
  checkPerformanceBudgetGovernance,
  checkSkeletonFile,
  checkSourceFile,
  checkThemeTokenGovernance,
  findCircularDependencies,
  runAllGovernanceChecks,
  runUiGovernance,
} from '../src/checks/index.js'
import { resolveEntrypointRealpath, runCli } from '../src/checks/cli.js'

const tempDirs: string[] = []

function makeTempProject(files: Record<string, string>): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gkit-checks-v2-'))
  tempDirs.push(dir)
  for (const [rel, content] of Object.entries(files)) {
    const full = path.join(dir, rel)
    fs.mkdirSync(path.dirname(full), { recursive: true })
    fs.writeFileSync(full, content, 'utf8')
  }
  return dir
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

describe('Checks V2: Bug Fixes & CLI/API', () => {
  it('merges shared exemptFiles with per-check exemptFiles without overwriting in runAllGovernanceChecks and CLI', async () => {
    const root = makeTempProject({
      'src/index.css': `@import '@gewuyou/gkit-ui/tokens.css';\n@import '@gewuyou/gkit-ui/styles.css';`,
      'src/modules/SharedExempt.tsx': `export const A = () => <div className="overflow-y-auto" />`,
      'src/modules/SubExempt.tsx': `export const B = () => <div className="overflow-x-scroll" />`,
      'gkit.checks.json': JSON.stringify({
        exemptFiles: ['src/modules/SharedExempt.tsx'],
        scrollbar: {
          exemptFiles: ['src/modules/SubExempt.tsx'],
        },
      }),
    })

    const report = await runAllGovernanceChecks(root, {
      exemptFiles: ['src/modules/SharedExempt.tsx'],
      scrollbar: {
        exemptFiles: ['src/modules/SubExempt.tsx'],
      },
    })
    expect(report.scrollbar).toEqual([])

    const logSpy = vi.spyOn(console, 'log').mockImplementation(() => {})
    const code = await runCli(['scrollbar', '--root', root])
    logSpy.mockRestore()
    expect(code).toBe(0)
  })

  it('resolves symlinked CLI entrypoints via fs.realpathSync', () => {
    const root = makeTempProject({
      'dist/cli.js': '// cli entry',
    })
    const target = path.join(root, 'dist/cli.js')
    const link = path.join(root, 'gkit-check-bin')
    fs.symlinkSync(target, link)
    expect(resolveEntrypointRealpath(link)).toBe(resolveEntrypointRealpath(target))
  })

  it('supports --files-json scoping and parallel execution in CLI', async () => {
    const root = makeTempProject({
      'src/index.css': `@import '@gewuyou/gkit-ui/tokens.css';\n@import '@gewuyou/gkit-ui/styles.css';`,
      'src/modules/Clean.tsx': `export const Clean = () => <div className="bg-[var(--app-surface)]" />`,
      'src/modules/Bad.tsx': `export const Bad = () => <div className="overflow-y-auto bg-slate-500" />`,
      'clean-scope.json': JSON.stringify(['src/modules/Clean.tsx']),
      'bad-scope.json': JSON.stringify(['src/modules/Bad.tsx']),
    })

    const logSpy = vi.spyOn(console, 'log').mockImplementation(() => {})
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {})

    const passCode = await runCli([
      'scrollbar',
      'design-tokens',
      '--root',
      root,
      '--files-json',
      path.join(root, 'clean-scope.json'),
    ])
    expect(passCode).toBe(0)

    let jsonOut = ''
    logSpy.mockImplementation((msg: unknown) => {
      jsonOut += String(msg)
    })
    const failCode = await runCli([
      'scrollbar',
      'design-tokens',
      '--root',
      root,
      '--files-json',
      path.join(root, 'bad-scope.json'),
      '--json',
    ])
    expect(failCode).toBe(1)
    const parsed = JSON.parse(jsonOut) as { totalViolations: number; results: Record<string, unknown[]> }
    expect(parsed.totalViolations).toBeGreaterThanOrEqual(2)
    expect(parsed.results.scrollbar.length).toBeGreaterThan(0)
    expect(parsed.results['design-tokens'].length).toBeGreaterThan(0)

    logSpy.mockRestore()
    errSpy.mockRestore()
  })

  it('runUiGovernance parses TS locale catalogs statically via AST without dynamic import()', async () => {
    const root = makeTempProject({
      'src/locales/zh-CN.ts': `
        const shared = { ok: '确定' } as const
        export const zhCN = {
          ...shared,
          greeting: '你好 {name}',
          onlyInZh: '仅中文',
        } as const
      `,
      'src/locales/en.ts': `
        export const en = {
          ok: 'OK',
          greeting: 'Hello {user}',
        } satisfies Record<string, string>
      `,
    })

    const violations = await runUiGovernance(root, { checkI18n: true })
    expect(violations.filter((v) => v.rule === 'i18n-key-parity')).toHaveLength(2)
  })
})

describe('Checks V2: Upgraded 6 Checks', () => {
  it('selectLayout inspects cn/clsx/template/conditional expressions in className and triggerClassName', () => {
    const code = `
      export const Demo = ({ wide }: { wide: boolean }) => (
        <>
          <AppSelect layout="compact" className={cn('px-2', wide && 'w-full')} />
          <AppSelect layout="field" triggerClassName={clsx({ 'flex-1': wide })} />
          <AppSelect layout="inline" className={\`h-8 \${wide ? 'sm:grow' : 'w-32'}\`} />
          <AppSelect layout="compact" className={cn('px-2', 'w-40')} />
        </>
      )
    `
    const violations = auditSelectLayoutSource(code, 'src/modules/Demo.tsx')
    expect(violations.map((v) => v.rule)).toEqual([
      'unbounded-width-class',
      'unbounded-width-class',
      'unbounded-width-class',
    ])
  })

  it('themeTokens supports configurable nonAccentTokenPrefixes and WCAG AA contrast auditing', () => {
    const root = makeTempProject({
      'src/styles/tokens.css': `
        :root {
          --app-fg: #cccccc;
          --app-surface: #ffffff;
        }
        :root[data-accent='sakura'] {
          --app-viz-series-1: #ff00aa;
          --app-chart-1: #ff00aa;
        }
      `,
    })

    const violations = checkThemeTokenGovernance(root, {
      nonAccentTokenPrefixes: ['--app-chart-', '--app-viz-'],
      checkContrast: true,
    })
    const rules = violations.map((v) => v.rule)
    expect(rules).toContain('chart-token-accent-override')
    expect(rules).toContain('non-accent-token-override')
    expect(rules).toContain('contrast-aa-violation')

    const noContrast = checkThemeTokenGovernance(root, {
      nonAccentTokenPrefixes: ['--app-viz-'],
      checkContrast: false,
    })
    expect(noContrast.map((v) => v.rule)).not.toContain('contrast-aa-violation')
    expect(noContrast.map((v) => v.rule)).toContain('non-accent-token-override')
  })

  it('scrollbar detects CSS logical overflow-inline/overflow-block and React inline style overflow', () => {
    const cssViolations = auditScrollbarSource(
      `.panel { overflow-inline: auto; overflow-block: scroll; }`,
      'src/styles/panel.css',
    )
    expect(cssViolations).toHaveLength(2)
    expect(cssViolations.every((v) => v.rule === 'no-raw-overflow-scroll')).toBe(true)

    const tsxCode = `
      export const Panel = () => (
        <div>
          <div style={{ overflow: 'auto' }} />
          <div style={{ overflowBlock: 'scroll', overflowInline: 'auto' }} />
          <div style={{ overflow: 'hidden' }} />
        </div>
      )
    `
    const tsxViolations = auditScrollbarSource(tsxCode, 'src/modules/Panel.tsx')
    expect(tsxViolations).toHaveLength(3)
  })

  it('a11y requires focusable tabIndex on clickable non-interactive elements and detects imperative setAttribute title', () => {
    const code = `
      export function Sample({ el }: { el: HTMLElement }) {
        el.setAttribute('title', 'Native tooltip')
        return (
          <div>
            <div role="button" onClick={() => {}} onKeyDown={() => {}}>Missing tabIndex</div>
            <span role="button" tabIndex={-1} onClick={() => {}} onKeyDown={() => {}}>Negative tabIndex</span>
            <div role="button" tabIndex={0} onClick={() => {}} onKeyDown={() => {}}>Valid</div>
          </div>
        )
      }
    `
    const violations = checkA11yFile('src/modules/Sample.tsx', code, { forbidNativeTitle: true })
    expect(violations.map((v) => v.rule)).toEqual([
      'no-native-title',
      'no-clickable-non-interactive',
      'no-clickable-non-interactive',
    ])
  })

  it('skeleton requireDeferredPending flags raw loading/isPending skeleton guards and accepts useDeferredPending', () => {
    const badCode = `
      export function List({ isPending, loading }: { isPending: boolean; loading: boolean }) {
        if (loading) return <Skeleton className="h-4" />
        return <div>{isPending && <Skeleton className="h-6" />}</div>
      }
    `
    const bad = checkSkeletonFile('src/modules/List.tsx', badCode, { requireDeferredPending: true })
    expect(bad.map((v) => v.rule)).toEqual(['require-deferred-pending', 'require-deferred-pending'])

    const goodCode = `
      export function List({ isPending }: { isPending: boolean }) {
        const showSkeleton = useDeferredPending(isPending)
        return <div>{showSkeleton ? <Skeleton className="h-6" /> : <span>Ready</span>}</div>
      }
    `
    expect(checkSkeletonFile('src/modules/List.tsx', goodCode, { requireDeferredPending: true })).toEqual([])
  })

  it('uiGovernance AST upgrade avoids false positives in comments and string literals', () => {
    const safeCode = `
      // Avoid <select>, <input type="checkbox" />, alert(), <table>, <img />, and : any
      const doc = '<select><option>x</option></select> <dialog /> <table></table> window.confirm("x")'
      export const message: string = doc
    `
    expect(checkSourceFile('src/modules/Docs.tsx', safeCode)).toEqual([])

    const realBad = `
      export const Bad = (x: any) => (
        <div>
          <select><option>a</option></select>
          <input type="checkbox" />
          <dialog />
          <img src="/a.png" />
          <button title="Save">Save</button>
          <table><tbody /></table>
          {window.confirm('sure?')}
        </div>
      )
    `
    const rules = checkSourceFile('src/modules/Bad.tsx', realBad).map((v) => v.rule)
    expect(rules).toContain('no-explicit-any')
    expect(rules).toContain('no-native-select')
    expect(rules).toContain('no-native-controls')
    expect(rules).toContain('no-native-dialogs')
    expect(rules).toContain('a11y-button-img-guard')
    expect(rules).toContain('no-raw-table-in-modules')
    expect(rules).toContain('table-mobile-fallback')
  })
})

describe('Checks V2: 9 Unified Config-Driven Checks', () => {
  it('1. design-tokens catches raw hex, color fns, Tailwind palette colors, 100vh, magic z-index, and runtime contracts', () => {
    const badTsx = `
      // Comment #ffffff rgb(0,0,0) bg-red-500 100vh z-[999] should be ignored
      export const Card = () => (
        <div className="bg-slate-500 h-[100vh] z-[999]" style={{ color: '#ff00aa', background: 'oklch(0.7 0.1 180)', zIndex: 500 }} />
      )
    `
    const rules = checkDesignTokensFile('src/modules/Card.tsx', badTsx).map((v) => v.rule)
    expect(rules).toContain('no-raw-tailwind-color')
    expect(rules).toContain('no-bare-100vh')
    expect(rules).toContain('no-magic-z-index')
    expect(rules).toContain('no-raw-hex')
    expect(rules).toContain('no-raw-color-fn')

    // Authority & exempt patterns pass
    expect(checkDesignTokensFile('src/styles/tokens.css', `:root { --app-bg: #ffffff; z-index: 999; }`)).toEqual([])
    expect(
      checkDesignTokensFile('src/modules/Swatch/Picker.tsx', badTsx, { exemptPatterns: ['src/modules/Swatch/'] }),
    ).toEqual([])

    const root = makeTempProject({
      'src/index.css': `@import '@gewuyou/gkit-ui/tokens.css';`,
    })
    const contractFails = checkDesignTokensGovernance(root, {
      runtimeContracts: [{ file: 'src/index.css', mustContain: ['--app-custom-contract'] }],
    })
    expect(contractFails[0]?.rule).toBe('missing-runtime-contract')
  })

  it('2. boundaries enforces layer rules, Tarjan SCC circular dependencies, and generated-dir guards', () => {
    // Direct Tarjan SCC unit check
    const graph = new Map<string, string[]>([
      ['a.ts', ['b.ts']],
      ['b.ts', ['c.ts']],
      ['c.ts', ['a.ts']],
      ['d.ts', []],
    ])
    expect(findCircularDependencies(graph)).toEqual([['a.ts', 'b.ts', 'c.ts']])

    const root = makeTempProject({
      'src/components/ui/Btn.tsx': `import { useUser } from '@/modules/user/hook'\nexport const Btn = () => useUser()`,
      'src/modules/user/hook.ts': `import { helper } from './helper'\nexport const useUser = () => helper()`,
      'src/modules/user/helper.ts': `import { useUser } from './hook'\nexport const helper = () => useUser()`,
      'src/modules/page/Page.tsx': `import { client } from '@/api/generated/client'\nexport const P = () => client`,
      'src/api/generated/client.ts': `// @generated by openapi\nexport const client = {}`,
      'src/api/generated/manual.ts': `export const handWritten = true`,
    })

    const violations = checkBoundariesGovernance(root, {
      rules: [{ name: 'ui-no-modules', from: 'src/components/ui/', forbidImportsFrom: ['src/modules/'] }],
      detectCycles: true,
      generatedDirs: ['src/api/generated'],
      allowedGeneratedImporters: ['src/api/'],
    })
    const rules = violations.map((v) => v.rule)
    expect(rules).toContain('forbidden-layer-import')
    expect(rules).toContain('circular-dependency')
    expect(rules.filter((r) => r === 'generated-dir-guard')).toHaveLength(2)
  })

  it('3. file-size enforces defaultMaxLines, ratchetOverrides, and baselinePath', () => {
    const lines = (n: number) => Array.from({ length: n }, (_, i) => `export const x${i} = ${i}`).join('\n') + '\n'
    const root = makeTempProject({
      'src/Small.ts': lines(10),
      'src/Ratcheted.ts': lines(25),
      'src/TooBig.ts': lines(30),
      'src/api/generated/Huge.ts': lines(100),
      'baseline.json': JSON.stringify({ 'src/Ratcheted.ts': 25 }),
    })

    const violations = checkFileSizeGovernance(root, {
      defaultMaxLines: 20,
      baselinePath: 'baseline.json',
    })
    expect(violations).toHaveLength(1)
    expect(violations[0]?.file).toBe('src/TooBig.ts')
    expect(violations[0]?.rule).toBe('file-too-large')
  })

  it('4. i18n checks static catalog parity, value locale, snapshot parity, inline locale maps, raw API error toast, and hardcoded JSX copy', () => {
    const root = makeTempProject({
      'src/locales/zh-CN.ts': `export const zhCN = { title: '标题', greet: '你好 {name}', extra: '多出' } as const`,
      'src/locales/en.ts': `export const en = { title: '中文泄漏', greet: 'Hello {user}' } as const`,
      'i18n-snapshot.json': JSON.stringify({
        zh: { title: 'x', greet: 'x' },
        en: { title: 'x', greet: 'x' },
      }),
      'src/modules/View.tsx': `
        export function View({ locale, error }: { locale: string; error: Error }) {
          const map = { 'zh-CN': '保存', en: 'Save' }
          const label = locale === 'zh-CN' ? '取消' : 'Cancel'
          showToast('error', error.message)
          return <div>Hardcoded copy {map['en']} {label}<code>keep-code</code></div>
        }
      `,
    })

    const violations = checkI18nGovernance(root, {
      snapshotPath: 'i18n-snapshot.json',
      catalogMappings: { 'zh-CN': 'zh', en: 'en' },
      forbidHardcodedJsxCopy: true,
    })
    const rules = violations.map((v) => v.rule)
    expect(rules).toContain('i18n-key-parity')
    expect(rules).toContain('i18n-value-locale-parity')
    expect(rules).toContain('i18n-snapshot-parity')
    expect(rules).toContain('no-inline-locale-map')
    expect(rules).toContain('no-raw-api-error-toast')
    expect(rules).toContain('no-hardcoded-jsx-copy')

    // Clean code passes
    expect(checkI18nSourceFile('src/modules/Clean.tsx', `export const C = () => <div>{t.title}</div>`)).toEqual([])
  })

  it('5. performance-budget skips gracefully without dist and enforces gzip budgets & forbidden chunks/tokens', () => {
    const emptyRoot = makeTempProject({ 'src/main.ts': '' })
    expect(checkPerformanceBudgetGovernance(emptyRoot)).toEqual([])
    expect(checkPerformanceBudgetGovernance(emptyRoot, { requireDist: true })[0]?.rule).toBe('missing-build-manifest')

    // Create incompressible-ish payload to reliably exceed small KB thresholds
    const bigChunk = Array.from(
      { length: 400 },
      (_, i) => `export const v${i}="${Math.sin(i).toString(36)}${i}";`,
    ).join('\n')
    const root = makeTempProject({
      'dist/.vite/manifest.json': JSON.stringify({
        'src/main.tsx': {
          file: 'assets/index.js',
          isEntry: true,
          imports: ['_vendor-echarts.js'],
          css: ['assets/index.css'],
        },
        '_vendor-echarts.js': {
          file: 'assets/vendor-echarts.js',
        },
        'src/async.tsx': {
          file: 'assets/async.js',
          isDynamicEntry: true,
        },
      }),
      'dist/assets/index.js': `${bigChunk}\nconst secret = "__FORBIDDEN_TOKEN__";`,
      'dist/assets/vendor-echarts.js': bigChunk,
      'dist/assets/index.css': `.a{color:red}\n${bigChunk}`,
      'dist/assets/async.js': bigChunk,
    })

    const violations = checkPerformanceBudgetGovernance(root, {
      maxEntryJsGzipKb: 1,
      maxEntryCssGzipKb: 1,
      maxAsyncChunkGzipKb: 1,
      forbiddenEntryChunkFragments: ['echarts'],
      forbiddenEntryCodeTokens: ['__FORBIDDEN_TOKEN__'],
    })
    const rules = violations.map((v) => v.rule)
    expect(rules).toContain('entry-js-budget-exceeded')
    expect(rules).toContain('entry-css-budget-exceeded')
    expect(rules).toContain('async-chunk-budget-exceeded')
    expect(rules).toContain('forbidden-entry-chunk')
    expect(rules).toContain('forbidden-entry-code-token')
  })

  it('6. mock-exclusion forbids mock files, test imports in src/, and optional dist mock artifacts', () => {
    const badImports = `
      import { vi } from 'vitest'
      import { render } from '@testing-library/react'
      import { http } from 'msw'
      export const x = [vi, render, http]
    `
    expect(checkMockExclusionFile('src/modules/Api.ts', badImports)).toHaveLength(3)
    expect(checkMockExclusionFile('src/modules/Api.test.ts', badImports)).toEqual([])

    const root = makeTempProject({
      'src/mocks/handlers.ts': `export const handlers = []`,
      'src/modules/Service.ts': `import { handlers } from '../mocks/handlers'\nexport const s = handlers`,
      'dist/.vite/manifest.json': JSON.stringify({ 'src/mocks/handlers.ts': { file: 'assets/msw.js' } }),
      'dist/assets/msw.js': `console.log('mockServiceWorker')`,
    })

    const violations = checkMockExclusionGovernance(root, { scanDist: true })
    const rules = violations.map((v) => v.rule)
    expect(rules).toContain('forbidden-mock-file')
    expect(rules).toContain('forbidden-mock-import')
    expect(rules).toContain('forbidden-dist-mock-artifact')
  })

  it('7. interaction forbids :active in CSS, active:scale-* in TSX, and non-canonical data-*press* attributes', () => {
    const css = `
      /* :active inside comment is fine */
      .btn:active { transform: scale(0.97); }
      .btn[data-pressed='true'] { opacity: 0.9; }
      .btn[data-app-pressing='true'] { transform: scale(0.97); }
    `
    expect(checkInteractionFile('src/styles/btn.css', css).map((v) => v.rule)).toEqual([
      'no-css-active-pseudo',
      'non-canonical-press-attr',
    ])

    const tsx = `
      export const Btn = () => (
        <>
          <button className="transition active:scale-95" data-pressing="true">Bad</button>
          <button className="transition" data-app-pressing="true">Good</button>
        </>
      )
    `
    expect(checkInteractionFile('src/modules/Btn.tsx', tsx).map((v) => v.rule)).toEqual([
      'no-tailwind-active-scale',
      'non-canonical-press-attr',
    ])
  })

  it('8. button-layout prevents unintended button stretching and enforces AppRefreshActions child hygiene', () => {
    const code = `
      export const Actions = ({ wide }: { wide: boolean }) => (
        <div>
          <AppButton className={cn('px-3', wide && 'w-full')}>Bad stretch</AppButton>
          <Button style={{ width: '100%' }}>Bad inline</Button>
          <AppButton className="w-full" data-action-layout="block">Allowed block</AppButton>
          <Button className="flex-1" data-action-layout="tile">Allowed tile</Button>
          <AppButton className="w-full" block>Allowed block prop</AppButton>
          <AppRefreshActions>
            <div><AppButton>Wrapped</AppButton></div>
            <AppButton className="flex-1">Stretched child</AppButton>
          </AppRefreshActions>
        </div>
      )
    `
    const violations = checkButtonLayoutFile('src/modules/Actions.tsx', code)
    expect(violations.filter((v) => v.rule === 'unintended-button-stretch')).toHaveLength(3)
    expect(violations.filter((v) => v.rule === 'refresh-actions-child-hygiene')).toHaveLength(2)
  })

  it('9. dialog-feedback and form-validation enforce error-state surfacing and validation feedback visibility', () => {
    const badDialog = `
      export function EditDialog() {
        const [submitError, setSubmitError] = useState<string | null>(null)
        async function handleSubmit() {
          try {
            await save()
          } catch (e) {
            setSubmitError('Failed')
          }
        }
        return (
          <Dialog>
            <DialogContent>
              <button onClick={handleSubmit}>Save</button>
            </DialogContent>
          </Dialog>
        )
      }
    `
    expect(checkDialogFeedbackFile('src/modules/EditDialog.tsx', badDialog).map((v) => v.rule)).toEqual([
      'dialog-unsurfaced-error-state',
    ])

    const exemptDialog = `// dialog-feedback:exempt\n${badDialog}`
    expect(checkDialogFeedbackFile('src/modules/EditDialog.tsx', exemptDialog)).toEqual([])

    const goodDialog = `
      export function EditDialog() {
        const [submitError, setSubmitError] = useState<string | null>(null)
        async function handleSubmit() {
          try { await save() } catch { setSubmitError('Failed') }
        }
        return (
          <Dialog>
            <DialogContent>
              {submitError && <div role="alert">{submitError}</div>}
              <button onClick={handleSubmit}>Save</button>
            </DialogContent>
          </Dialog>
        )
      }
    `
    expect(checkDialogFeedbackFile('src/modules/EditDialog.tsx', goodDialog)).toEqual([])

    const badForm = `
      export function CreateForm({ isValid }: { isValid: boolean }) {
        return (
          <form>
            <input name="title" />
            <AppButton type="submit" disabled={!isValid}>Submit</AppButton>
          </form>
        )
      }
    `
    expect(checkDialogFeedbackFile('src/modules/CreateForm.tsx', badForm).map((v) => v.rule)).toEqual([
      'form-unsurfaced-validation-feedback',
    ])

    const goodForm = `
      export function CreateForm({ isValid, errors }: { isValid: boolean; errors: string[] }) {
        return (
          <form>
            <input name="title" />
            <AppFormValidationFeedback errors={errors} />
            <AppButton type="submit" disabled={!isValid}>Submit</AppButton>
          </form>
        )
      }
    `
    expect(checkDialogFeedbackFile('src/modules/CreateForm.tsx', goodForm)).toEqual([])
  })
})
