import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import {
  checkCompactMessageBudgets,
  checkDatetimeFile,
  checkFormValidationFile,
  checkResponsiveGovernance,
  checkResponsivePageFile,
  countDisplayLength,
} from '../src/checks/index.js'

const tempDirs: string[] = []

function makeTempProject(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gkit-p0-p1-checks-'))
  tempDirs.push(dir)
  return dir
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

describe('datetime governance check', () => {
  it('flags direct Intl formatters, locale methods, timezone detection, and literal regional timeZone', () => {
    const sample = [
      "const f = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York' })",
      'const s = date.toLocaleString()',
      'const tz = Intl.DateTimeFormat().resolvedOptions().timeZone',
      "const ok = { timeZone: 'UTC' }",
    ].join('\n')

    const violations = checkDatetimeFile('src/modules/audit/AuditRow.tsx', sample)
    const rules = violations.map((v) => v.rule)
    expect(rules).toContain('datetime-direct-formatter')
    expect(rules).toContain('datetime-explicit-timezone-literal')
    expect(rules).toContain('datetime-locale-method')
    expect(rules).toContain('datetime-browser-timezone-detection')
    expect(violations.filter((v) => v.rule === 'datetime-explicit-timezone-literal')).toHaveLength(1)
  })

  it('exempts central formatting files and supports custom forbiddenTimezonePatterns', () => {
    expect(
      checkDatetimeFile('src/format/dateTime.ts', "new Intl.DateTimeFormat('en', { timeZone: 'UTC' })"),
    ).toHaveLength(0)

    const custom = checkDatetimeFile('src/modules/reports/Summary.ts', "const offset = '+08:00'", {
      forbiddenTimezonePatterns: ['[\'"]\\+08:00[\'"]'],
    })
    expect(custom).toHaveLength(1)
    expect(custom[0]?.rule).toBe('datetime-forbidden-timezone-pattern')
  })
})

describe('i18n compact message budgets', () => {
  it('enforces per-category locale character limits and strips placeholders', () => {
    expect(countDisplayLength('保存 {count}')).toBe(2)
    expect(countDisplayLength('保存 ({count})')).toBe(5)
    const loaded = [
      {
        spec: { locale: 'zh-CN', path: 'src/locales/zh-CN.ts' },
        obj: { nav: { home: '首页', veryLong: '这是一个超过四个字的导航标题' } },
      },
      {
        spec: { locale: 'en', path: 'src/locales/en.ts' },
        obj: { nav: { home: 'Home', veryLong: 'Extremely Long Navigation Label' } },
      },
    ]

    const violations = checkCompactMessageBudgets(loaded, {
      limits: { navigation: { 'zh-CN': 4, en: 14 } },
      keyCategories: { 'nav.home': 'navigation', 'nav.veryLong': 'navigation' },
      requiredKeys: ['nav.missing'],
    })

    expect(violations).toHaveLength(3)
    expect(violations.every((v) => v.rule === 'i18n-compact-budget')).toBe(true)
  })
})

describe('responsive governance check', () => {
  it('flags page-local media queries, viewport APIs, device branches, and literal pixel widths', () => {
    const page = [
      'const isMobile = window.innerWidth < 768',
      'const style = { maxWidth: "420px" }',
      'const css = "@media (max-width: 640px) {}"',
    ].join('\n')

    const violations = checkResponsivePageFile('src/modules/settings/SettingsPage.tsx', page)
    const rules = violations.map((v) => v.rule)
    expect(rules).toContain('responsive-device-name-branch')
    expect(rules).toContain('responsive-viewport-api')
    expect(rules).toContain('responsive-literal-px-width')
    expect(rules).toContain('responsive-page-media-query')
  })

  it('validates manifest views, entry component, and unregistered pages', () => {
    const root = makeTempProject()
    fs.mkdirSync(path.join(root, 'docs/responsive'), { recursive: true })
    fs.mkdirSync(path.join(root, 'src/modules/home'), { recursive: true })
    fs.writeFileSync(
      path.join(root, 'src/modules/home/HomePage.tsx'),
      'export function HomePage() { return <AppResponsivePage>hi</AppResponsivePage> }\n',
    )
    fs.writeFileSync(
      path.join(root, 'src/modules/home/UnlistedPage.tsx'),
      'export function UnlistedPage() { return <div>raw</div> }\n',
    )
    fs.writeFileSync(
      path.join(root, 'docs/responsive/manifest.json'),
      JSON.stringify({
        schemaVersion: 2,
        requiredQaWidths: [360, 768, 1440],
        views: [{ route: '/', name: 'home', path: 'src/modules/home/HomePage.tsx' }],
      }),
    )

    const violations = checkResponsiveGovernance(root, {
      manifestPath: 'docs/responsive/manifest.json',
      requireManifest: true,
      pageGlobs: ['src/modules/**/*Page.tsx'],
      entryComponentName: 'AppResponsivePage',
      expectedQaWidths: [360, 768, 1440],
    })
    expect(violations).toHaveLength(1)
    expect(violations[0]?.rule).toBe('responsive-unregistered-view')
    expect(violations[0]?.file).toBe('src/modules/home/UnlistedPage.tsx')
  })
})

describe('form-validation governance check', () => {
  it('flags silently disabled submit buttons without visible error feedback', () => {
    const badForm = `
      export function MyForm({ name }: { name: string }) {
        const isValid = name.trim().length > 0
        return (
          <form onSubmit={() => {}}>
            <input value={name} />
            <Button type="submit" disabled={!isValid}>Save</Button>
          </form>
        )
      }
    `
    const violations = checkFormValidationFile('src/modules/MyForm.tsx', badForm)
    expect(violations).toHaveLength(1)
    expect(violations[0]?.rule).toBe('form-silent-disabled-submit')
  })

  it('allows disabled submit buttons when AppFormValidationFeedback or FormField error is rendered', () => {
    const goodForm = `
      export function MyForm({ name, err }: { name: string; err: string | null }) {
        const isValid = name.trim().length > 0
        return (
          <form onSubmit={() => {}}>
            <AppFormValidationFeedback error={err} />
            <Button type="submit" disabled={!isValid}>Save</Button>
          </form>
        )
      }
    `
    expect(checkFormValidationFile('src/modules/MyForm.tsx', goodForm)).toHaveLength(0)
  })
})
