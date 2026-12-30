import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { useState } from 'react'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  checkI18nGovernance,
  checkRouteTabBudgetFile,
  checkRouteTabBudgetGovernance,
  extractRouteTitleKeys,
} from '../src/checks/index.js'
import { CHECK_ALIASES, getCliHelpText, runCli } from '../src/checks/cli.js'
import { AppPersonalizationDrawer, PersonalizationFontControl } from '../src/components/personalization/index.js'
import { AppNumericInput } from '../src/components/ui/AppNumericInput.js'
import {
  ANONYMOUS_ACCESS_SNAPSHOT,
  evaluateAccessRequirement,
  evaluateAccessRequirements,
  type AccessSnapshot,
} from '../src/platform/index.js'
import { WorkbenchUiProvider } from '../src/provider/index.js'
import {
  auditCssTokens,
  auditTouchTargets,
  collectRawI18nKeys,
  detectRawI18nLeaks,
  evaluateCssTokenAudit,
  expectNoHorizontalSpill,
  normalizeCssTokenName,
} from '../src/testing/index.js'
import {
  createPersonalizationController,
  type PersonalizationPreset,
  type PersonalizationStorage,
} from '../src/theme/index.js'

const tempDirs: string[] = []

function makeTempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gkit-v12-tier1-'))
  tempDirs.push(dir)
  return dir
}

function writeTmpFile(root: string, relPath: string, content: string): void {
  const abs = path.join(root, relPath)
  fs.mkdirSync(path.dirname(abs), { recursive: true })
  fs.writeFileSync(abs, content, 'utf8')
}

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

describe('GKit v0.12.0 i18n additionalCatalogs & routeTabBudget & CLI', () => {
  it('audits additionalCatalogs for missing keys and placeholder mismatches', () => {
    const root = makeTempDir()
    writeTmpFile(root, 'src/locales/zh-CN.ts', `export const zhCN = { app: { title: '工作台' } }`)
    writeTmpFile(root, 'src/locales/en.ts', `export const en = { app: { title: 'Workbench' } }`)
    writeTmpFile(
      root,
      'src/locales/runtime.zh-CN.ts',
      `export const runtimeZh = { update: '升级至 {version}', onlyZh: '仅中文' }`,
    )
    writeTmpFile(root, 'src/locales/runtime.en.ts', `export const runtimeEn = { update: 'Upgrade to {targetVersion}' }`)

    const violations = checkI18nGovernance(root, {
      localeFiles: [
        { locale: 'zh-CN', path: 'src/locales/zh-CN.ts', exportName: 'zhCN' },
        { locale: 'en', path: 'src/locales/en.ts', exportName: 'en' },
      ],
      additionalCatalogs: [
        {
          label: 'runtimeMessages',
          localeFiles: [
            { locale: 'zh-CN', path: 'src/locales/runtime.zh-CN.ts', exportName: 'runtimeZh' },
            { locale: 'en', path: 'src/locales/runtime.en.ts', exportName: 'runtimeEn' },
          ],
        },
      ],
    })

    expect(violations).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          rule: 'i18n-key-parity',
          file: 'src/locales/runtime.en.ts',
          message: expect.stringContaining('[runtimeMessages] Missing key "onlyZh"'),
        }),
        expect.objectContaining({
          rule: 'i18n-placeholder-parity',
          message: expect.stringContaining('[runtimeMessages] Placeholder mismatch at "update"'),
        }),
      ]),
    )
  })

  it('verifies declared route titleKey entries against i18n.compactBudgets tab category', () => {
    const routeSource = `
      export const routes = [
        { path: '/queues', meta: { titleKey: 'nav.queues' } },
        { path: '/events', meta: { titleKey: 'nav.events' } },
        { path: '/audit', meta: { titleKey: 'nav.audit' } },
      ]
    `
    expect(extractRouteTitleKeys('src/app/routes.ts', routeSource).map((e) => e.key)).toEqual([
      'nav.queues',
      'nav.events',
      'nav.audit',
    ])

    const violations = checkRouteTabBudgetFile('src/app/routes.ts', routeSource, {
      keyCategories: {
        'nav.queues': 'tab',
        'nav.events': 'navigation',
      },
    })

    expect(violations).toHaveLength(2)
    expect(violations[0]).toMatchObject({
      rule: 'route-tab-budget-wrong-category',
      message: expect.stringContaining('nav.events'),
    })
    expect(violations[1]).toMatchObject({
      rule: 'route-tab-budget-missing',
      message: expect.stringContaining('nav.audit'),
    })

    // Opt-in governance no-op when routeFiles is omitted
    const root = makeTempDir()
    writeTmpFile(root, 'src/app/routes.ts', routeSource)
    expect(checkRouteTabBudgetGovernance(root)).toEqual([])
    expect(
      checkRouteTabBudgetGovernance(root, {
        routeFiles: ['src/app/routes.ts'],
        keyCategories: {
          'nav.queues': 'tab',
          'nav.events': 'tab',
          'nav.audit': 'tab',
        },
      }),
    ).toEqual([])
  })

  it('fixes CLI form-validation alias, lists v0.11+v0.12 checks in --help, and runs route-tab-budget', async () => {
    expect(CHECK_ALIASES['form-validation']).toBe('form-validation')

    const help = getCliHelpText()
    for (const check of ['datetime', 'responsive', 'form-validation', 'auto-load', 'route-tab-budget']) {
      expect(help).toContain(check)
    }

    const root = makeTempDir()
    writeTmpFile(root, 'src/app/routes.ts', `export const routes = [{ path: '/a', titleKey: 'tab.alpha' }]`)
    writeTmpFile(
      root,
      'gkit.checks.json',
      JSON.stringify({
        i18n: {
          compactBudgets: {
            limits: { tab: { en: 16 } },
            keyCategories: {},
          },
        },
        routeTabBudget: {
          routeFiles: ['src/app/routes.ts'],
        },
      }),
    )

    const logSpy = vi.spyOn(console, 'log').mockImplementation(() => {})
    const exitCode = await runCli(['route-tab-budget', '--root', root, '--json'])
    expect(exitCode).toBe(1)
    const payload = JSON.parse(String(logSpy.mock.calls.at(-1)?.[0] ?? '{}')) as {
      totalViolations: number
      results: Record<string, Array<{ rule: string }>>
    }
    expect(payload.totalViolations).toBe(1)
    expect(payload.results['route-tab-budget']?.[0]?.rule).toBe('route-tab-budget-missing')
  })
})

describe('GKit v0.12.0 AppPersonalizationDrawer UI suite', () => {
  const presets: readonly PersonalizationPreset<'cobalt' | 'emerald'>[] = [
    { id: 'cobalt', label: 'Cobalt', lightAccent: '#2563eb', darkAccent: '#60a5fa' },
    { id: 'emerald', label: 'Emerald', lightAccent: '#059669', darkAccent: '#34d399' },
  ]

  it('supports preset switching, custom hex input, undo, reset, and storageFailed warning banner', () => {
    const failingStorage: PersonalizationStorage = {
      getItem: () => null,
      setItem: () => {
        throw new Error('QuotaExceededError')
      },
    }
    const controller = createPersonalizationController({
      presets,
      defaultPresetId: 'cobalt',
      storage: failingStorage,
    })

    render(
      <WorkbenchUiProvider locale="en">
        <AppPersonalizationDrawer open onOpenChange={() => {}} presets={presets} controller={controller} />
      </WorkbenchUiProvider>,
    )

    const presetsRegion = screen.getByRole('region', { name: 'Theme presets' })
    const cobaltCard = within(presetsRegion).getByRole('button', { name: 'Cobalt', pressed: true })
    const emeraldCard = within(presetsRegion).getByRole('button', { name: 'Emerald', pressed: false })
    expect(cobaltCard).toHaveAttribute('aria-pressed', 'true')

    fireEvent.click(emeraldCard)
    expect(controller.getSnapshot().state.presetId).toBe('emerald')
    expect(emeraldCard).toHaveAttribute('aria-pressed', 'true')

    // Persistence failed during setPreset -> storageFailed warning banner appears
    expect(screen.getByRole('alert')).toHaveTextContent('Could not save preferences to browser storage.')

    // Custom hex input validation + update
    const hexInput = screen.getByLabelText('Custom hex color', { selector: 'input[type="text"]' })
    fireEvent.change(hexInput, { target: { value: 'not-a-hex' } })
    fireEvent.blur(hexInput)
    expect(hexInput).toHaveAttribute('aria-invalid', 'true')

    fireEvent.change(hexInput, { target: { value: '#7c3aed' } })
    expect(controller.getSnapshot().state.customLightAccent).toBe('#7c3aed')
    expect(hexInput).not.toHaveAttribute('aria-invalid')

    // Undo restores prior state, Reset returns to defaults
    const undoBtn = screen.getByRole('button', { name: 'Undo' })
    expect(undoBtn).not.toBeDisabled()
    fireEvent.click(undoBtn)
    expect(controller.getSnapshot().state.customLightAccent).toBeNull()

    const resetBtn = screen.getByRole('button', { name: 'Reset to defaults' })
    fireEvent.click(resetBtn)
    expect(controller.getSnapshot().state.presetId).toBe('cobalt')
  })

  it('loads local font families when supported and gracefully hides when unsupported', async () => {
    const onChange = vi.fn()
    const { rerender } = render(
      <WorkbenchUiProvider locale="en">
        <PersonalizationFontControl
          value=""
          onChange={onChange}
          localFontTarget={{ isSecureContext: true, queryLocalFonts: undefined }}
          hideUnsupportedLocalFonts
        />
      </WorkbenchUiProvider>,
    )
    expect(screen.queryByRole('button', { name: 'Load local fonts' })).toBeNull()

    const queryLocalFonts = vi.fn(async () => [{ family: 'Inter' }, { family: 'IBM Plex Sans' }])
    rerender(
      <WorkbenchUiProvider locale="en">
        <PersonalizationFontControl
          value=""
          onChange={onChange}
          localFontTarget={{ isSecureContext: true, queryLocalFonts }}
        />
      </WorkbenchUiProvider>,
    )

    const loadBtn = screen.getByRole('button', { name: 'Load local fonts' })
    expect(loadBtn).not.toBeDisabled()
    fireEvent.click(loadBtn)

    await waitFor(() => {
      expect(queryLocalFonts).toHaveBeenCalledTimes(1)
      expect(screen.getByRole('status')).toHaveTextContent('2')
    })
  })
})

describe('GKit v0.12.0 AppNumericInput', () => {
  it('preserves empty draft while focused so typing 30 never produces 030, and clamps on blur', () => {
    const committed: number[] = []
    function Harness() {
      const [val, setVal] = useState(0)
      return (
        <AppNumericInput
          aria-label="Timeout seconds"
          value={val}
          min={5}
          max={60}
          integer
          onValueChange={(next) => {
            committed.push(next)
            setVal(next)
          }}
        />
      )
    }

    render(<Harness />)
    const input = screen.getByLabelText('Timeout seconds') as HTMLInputElement
    expect(input.value).toBe('0')

    fireEvent.focus(input)
    fireEvent.change(input, { target: { value: '' } })
    expect(input.value).toBe('')
    expect(committed).toEqual([])

    fireEvent.change(input, { target: { value: '30' } })
    expect(input.value).toBe('30')
    expect(committed).toEqual([30])

    // Out-of-bounds value clamps cleanly on blur
    fireEvent.change(input, { target: { value: '120' } })
    fireEvent.blur(input)
    expect(input.value).toBe('60')
    expect(committed.at(-1)).toBe(60)

    // Empty on blur restores committed value when allowEmpty is false
    fireEvent.focus(input)
    fireEvent.change(input, { target: { value: '' } })
    fireEvent.blur(input)
    expect(input.value).toBe('60')
  })

  it('commits null on clear when allowEmpty is true', () => {
    const onValueChange = vi.fn()
    render(<AppNumericInput aria-label="Optional limit" allowEmpty value={15} onValueChange={onValueChange} />)
    const input = screen.getByLabelText('Optional limit') as HTMLInputElement
    fireEvent.focus(input)
    fireEvent.change(input, { target: { value: '' } })
    expect(onValueChange).toHaveBeenLastCalledWith(null)
  })
})

describe('GKit v0.12.0 evaluateAccessRequirement', () => {
  type DemoAbility = 'read:queue' | 'write:queue' | 'admin:audit'
  const authed = (abilities: readonly DemoAbility[]): AccessSnapshot<DemoAbility> => ({
    authentication: 'authenticated',
    abilities,
  })

  it('enforces authenticated, allOf, anyOf, and deny-by-default semantics', () => {
    // Deny-by-default for null/undefined requirement or anonymous empty requirement
    expect(evaluateAccessRequirement(ANONYMOUS_ACCESS_SNAPSHOT, undefined)).toEqual({
      allowed: false,
      reason: 'authentication-required',
    })
    expect(evaluateAccessRequirement(authed(['read:queue']), undefined)).toEqual({
      allowed: false,
      reason: 'insufficient-permission',
    })
    expect(evaluateAccessRequirement(ANONYMOUS_ACCESS_SNAPSHOT, {})).toEqual({
      allowed: false,
      reason: 'authentication-required',
    })
    expect(evaluateAccessRequirement(ANONYMOUS_ACCESS_SNAPSHOT, { authenticated: false })).toEqual({
      allowed: true,
    })

    // authenticated-only
    expect(evaluateAccessRequirement(ANONYMOUS_ACCESS_SNAPSHOT, { authenticated: true })).toEqual({
      allowed: false,
      reason: 'authentication-required',
    })
    expect(evaluateAccessRequirement(authed([]), { authenticated: true })).toEqual({ allowed: true })

    // allOf
    expect(evaluateAccessRequirement(authed(['read:queue']), { allOf: ['read:queue', 'write:queue'] })).toEqual({
      allowed: false,
      reason: 'insufficient-permission',
    })
    expect(
      evaluateAccessRequirement(authed(['read:queue', 'write:queue']), { allOf: ['read:queue', 'write:queue'] }),
    ).toEqual({ allowed: true })

    // anyOf (including fail-closed empty anyOf)
    expect(evaluateAccessRequirement(authed(['read:queue']), { anyOf: ['write:queue', 'admin:audit'] })).toEqual({
      allowed: false,
      reason: 'insufficient-permission',
    })
    expect(evaluateAccessRequirement(authed(['admin:audit']), { anyOf: ['write:queue', 'admin:audit'] })).toEqual({
      allowed: true,
    })
    expect(evaluateAccessRequirement(authed(['admin:audit']), { anyOf: [] })).toEqual({
      allowed: false,
      reason: 'insufficient-permission',
    })

    // Stacked requirements helper
    expect(evaluateAccessRequirements(authed(['read:queue']), [])).toEqual({
      allowed: false,
      reason: 'insufficient-permission',
    })
    expect(
      evaluateAccessRequirements(authed(['read:queue', 'admin:audit']), [
        { authenticated: true },
        { allOf: ['read:queue'], anyOf: ['admin:audit'] },
      ]),
    ).toEqual({ allowed: true })
  })
})

describe('GKit v0.12.0 Playwright runtimeInvariants helpers', () => {
  it('exports runtime helpers and detects leaked i18n keys, uninterpolated placeholders, and missing CSS tokens', () => {
    expect(typeof collectRawI18nKeys).toBe('function')
    expect(typeof expectNoHorizontalSpill).toBe('function')
    expect(typeof auditTouchTargets).toBe('function')
    expect(typeof auditCssTokens).toBe('function')

    const leaks = detectRawI18nLeaks(
      [
        { text: 'audit.summary.updated', source: 'text' },
        { text: 'Triggered system update to {version}', source: 'text' },
        { text: 'search.placeholder', source: 'placeholder' },
        { text: 'v1.2.3', source: 'text' },
        { text: 'allowed.domain.key', source: 'aria-label' },
        { text: 'Normal readable heading', source: 'text' },
      ],
      {
        allowlist: [/^allowed\.domain\./],
      },
    )

    expect(leaks).toEqual([
      expect.objectContaining({ kind: 'raw-key', value: 'audit.summary.updated', source: 'text' }),
      expect.objectContaining({ kind: 'uninterpolated-placeholder', value: '{version}', source: 'text' }),
      expect.objectContaining({ kind: 'raw-key', value: 'search.placeholder', source: 'placeholder' }),
    ])

    expect(normalizeCssTokenName('app-primary')).toBe('--app-primary')
    const tokenAudit = evaluateCssTokenAudit({ '--app-bg': '#ffffff', '--app-fg': '' }, [
      '--app-bg',
      'app-fg',
      '--app-primary',
    ])
    expect(tokenAudit.missing).toEqual(['--app-fg', '--app-primary'])
    expect(tokenAudit.findings).toHaveLength(2)
  })
})
