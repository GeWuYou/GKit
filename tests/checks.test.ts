import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import {
  auditIndexCssRootLock,
  auditScrollbarSource,
  auditSelectLayoutSource,
  checkA11yFile,
  checkA11yGovernance,
  checkI18nParity,
  checkSkeletonFile,
  checkSkeletonGovernance,
  checkSourceFile,
  checkThemeTokenGovernance,
  runAllGovernanceChecks,
} from '../src/checks/index.js'
import { runCli } from '../src/checks/cli.js'

const tempDirs: string[] = []

function makeTempProject(files: Record<string, string>): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gkit-checks-'))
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

describe('Governance Checks', () => {
  it('scrollbar check accepts gkit styles.css import or explicit root lock and flags raw overflow-auto', () => {
    expect(auditIndexCssRootLock("@import '@gewuyou/gkit-ui/styles.css';")).toEqual([])
    expect(auditIndexCssRootLock('html, body, #root { block-size: 100%; overflow: hidden; }')).toEqual([])
    expect(auditIndexCssRootLock('body { margin: 0; }')).toHaveLength(1)

    const violations = auditScrollbarSource('<div className="overflow-y-auto" />', 'src/modules/Demo.tsx')
    expect(violations.map((v) => v.rule)).toContain('no-raw-overflow-scroll')
    expect(
      auditScrollbarSource('<div className="overflow-y-auto" />', 'src/modules/Demo.tsx', {
        exemptFiles: ['src/modules/Demo.tsx'],
      }),
    ).toEqual([])
  })

  it('select-layout check enforces bounded layout and forbids w-full overrides', () => {
    const valid = `export const A = () => <AppSelect layout="compact" value="a" onValueChange={() => {}} options={[]} />`
    expect(auditSelectLayoutSource(valid, 'src/modules/Filter.tsx')).toEqual([])

    const missing = `export const B = () => <AppSelect value="a" onValueChange={() => {}} options={[]} />`
    expect(auditSelectLayoutSource(missing, 'src/modules/Filter.tsx')[0]?.rule).toBe('missing-or-invalid-layout')

    const unbounded = `export const C = () => <AppSelect layout="field" className="w-full" value="a" onValueChange={() => {}} options={[]} />`
    expect(auditSelectLayoutSource(unbounded, 'src/modules/Filter.tsx')[0]?.rule).toBe('unbounded-width-class')
  })

  it('skeleton check allows consumers importing Skeleton from GKit when requireLocalSkeletonFile is false', () => {
    const root = makeTempProject({
      'src/modules/Page.tsx': `import { Skeleton } from '@gewuyou/gkit-ui'; export const P = () => <Skeleton className="h-6" />`,
    })
    expect(checkSkeletonGovernance(root)).toEqual([])
    expect(checkSkeletonGovernance(root, { requireLocalSkeletonFile: true })[0]?.rule).toBe('skeleton-slot-contract')

    const bad = checkSkeletonFile('src/modules/Page.tsx', `export const X = () => <div className="animate-pulse" />`)
    expect(bad[0]?.rule).toBe('no-adhoc-animate-pulse')
  })

  it('uiGovernance supports allowInputTypes, exemptColorDirs, and i18n parity', () => {
    const inputCode = `export const Picker = () => <input type="file" />`
    expect(checkSourceFile('src/modules/Upload.tsx', inputCode)[0]?.rule).toBe('no-native-controls')
    expect(checkSourceFile('src/modules/Upload.tsx', inputCode, { allowInputTypes: ['file'] })).toEqual([])

    const hexCode = `export const swatch = '#ff00aa'`
    expect(checkSourceFile('src/modules/Studio/Color.tsx', hexCode)[0]?.rule).toBe('no-raw-hex-in-modules')
    expect(
      checkSourceFile('src/modules/Studio/Color.tsx', hexCode, { exemptColorDirs: ['src/modules/Studio/'] }),
    ).toEqual([])

    const parity = checkI18nParity({ a: '你好 {name}' }, { a: 'Hello {user}', b: 'Extra' })
    expect(parity).toHaveLength(2)
  })

  it('themeTokens merges GKit base tokens by default and flags undefined var(--app-*) references', () => {
    const root = makeTempProject({
      'src/index.css': `@import '@gewuyou/gkit-ui/tokens.css';\n@import '@gewuyou/gkit-ui/styles.css';`,
      'src/modules/Card.tsx': `export const C = () => <div className="bg-[var(--app-surface)] text-[var(--app-fg)]" />`,
    })
    expect(checkThemeTokenGovernance(root)).toEqual([])

    const badRoot = makeTempProject({
      'src/index.css': `@import '@gewuyou/gkit-ui/tokens.css';`,
      'src/modules/Card.tsx': `export const C = () => <div className="bg-[var(--app-nonexistent-token)]" />`,
    })
    const violations = checkThemeTokenGovernance(badRoot)
    expect(violations.map((v) => v.rule)).toContain('undefined-token-reference')
  })

  it('runAllGovernanceChecks passes on a clean GKit-consuming project', async () => {
    const root = makeTempProject({
      'src/index.css': `@import '@gewuyou/gkit-ui/tokens.css';\n@import '@gewuyou/gkit-ui/styles.css';`,
      'src/modules/Dashboard.tsx': `import { AppSelect, Skeleton } from '@gewuyou/gkit-ui'
export function Dashboard() {
  return (
    <div className="bg-[var(--app-surface)]">
      <AppSelect layout="compact" value="all" onValueChange={() => {}} options={[{ value: 'all', label: 'All' }]} />
      <Skeleton className="h-8 w-full" />
    </div>
  )
}
`,
    })

    const report = await runAllGovernanceChecks(root)
    expect(report.totalViolations).toBe(0)
    expect(report.a11y).toEqual([])
  })

  it('a11y AST check catches icon-only buttons, nested interactive, clickable non-interactive, and optional native title', async () => {
    const badCode = `
      export function Bad() {
        return (
          <div>
            <Button><Trash2 /></Button>
            <AppButton><Icon /></AppButton>
            <a href="/x"><Button>Inside</Button></a>
            <div onClick={() => {}}>Clickable div</div>
            <span title="Hover me">Text</span>
            <iframe title="Embedded" />
          </div>
        )
      }
    `

    const defaultViolations = checkA11yFile('src/modules/Bad.tsx', badCode)
    expect(defaultViolations.map((v) => v.rule)).toEqual([
      'icon-only-button-label',
      'icon-only-button-label',
      'no-nested-interactive',
      'no-clickable-non-interactive',
    ])

    const strictViolations = checkA11yFile('src/modules/Bad.tsx', badCode, { forbidNativeTitle: true })
    expect(strictViolations.map((v) => v.rule)).toContain('no-native-title')
    // iframe title should not be flagged
    expect(strictViolations.filter((v) => v.rule === 'no-native-title')).toHaveLength(1)

    // Nested TooltipProvider check
    const nestedTip = `export function Sub() { return <TooltipProvider><div /></TooltipProvider> }`
    expect(
      checkA11yFile('src/components/Sub.tsx', nestedTip, {
        forbidNestedTooltipProvider: true,
        tooltipProviderRootFiles: ['src/app/AppShell.tsx'],
      }).map((v) => v.rule),
    ).toEqual(['no-nested-tooltip-provider'])
    expect(
      checkA11yFile('src/app/AppShell.tsx', nestedTip, {
        forbidNestedTooltipProvider: true,
        tooltipProviderRootFiles: ['src/app/AppShell.tsx'],
      }),
    ).toEqual([])

    // Exempt file returns empty
    expect(checkA11yFile('src/modules/Bad.tsx', badCode, { exemptFiles: ['src/modules/Bad.tsx'] })).toEqual([])

    // Valid patterns pass cleanly (aria-label, sr-only, Button asChild wrapping Link, div with role + onKeyDown)
    const goodCode = `
      export function Good() {
        return (
          <div>
            <Button aria-label="Delete"><Trash2 /></Button>
            <button><span className="sr-only">Close</span><X /></button>
            <Button asChild><a href="/docs">Docs</a></Button>
            <div role="button" tabIndex={0} onClick={() => {}} onKeyDown={() => {}}>OK</div>
            <EmptyState title="No items" />
            <PageHeader title="Title" />
          </div>
        )
      }
    `
    expect(checkA11yFile('src/modules/Good.tsx', goodCode, { forbidNativeTitle: true })).toEqual([])

    // Directory scan + CLI wiring
    const root = makeTempProject({
      'src/modules/Bad.tsx': badCode,
    })
    expect(checkA11yGovernance(root)).toHaveLength(4)

    const logSpy = await import('vitest').then((m) => m.vi.spyOn(console, 'error').mockImplementation(() => {}))
    const code = await runCli(['a11y', '--root', root])
    expect(code).toBe(1)
    logSpy.mockRestore()
  })
})
