import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { checkBoundariesGovernance, checkFileSizeGovernance, checkI18nGovernance } from '../src/checks/index.js'
import { runCli } from '../src/checks/cli.js'
import { createTimeSeriesOption, type BaseChartPalette } from '../src/charts/index.js'
import { AppCodeEditor, AppTextDiff, computeLineDiff, lintJsonSyntax } from '../src/editor/index.js'
import {
  calendarDayBounds,
  calendarRange,
  formatCalendarDate,
  formatTimeOnly,
  shiftCalendarDate,
  wallClockInstant,
} from '../src/format/index.js'
import {
  enterFullscreen,
  exitFullscreen,
  isCancellation,
  isFullscreen,
  resolvePageFailure,
  sanitizeRichHtml,
} from '../src/platform/index.js'
import { WorkbenchUiProvider } from '../src/provider/index.js'
import { createWorkbenchManualChunks } from '../src/vite/index.js'

const tempDirs: string[] = []

function makeTempProject(files: Record<string, string>): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gkit-v9-infra-'))
  tempDirs.push(dir)
  for (const [rel, content] of Object.entries(files)) {
    const abs = path.join(dir, rel)
    fs.mkdirSync(path.dirname(abs), { recursive: true })
    fs.writeFileSync(abs, content, 'utf8')
  }
  return dir
}

const MOCK_PALETTE: BaseChartPalette = {
  fg: 'rgb(27, 32, 48)',
  fgMuted: 'rgb(75, 85, 104)',
  fgFaint: 'rgb(96, 107, 130)',
  border: 'rgb(227, 231, 240)',
  surface: 'rgb(255, 255, 255)',
  surfaceRaised: 'rgb(255, 255, 255)',
  primary: 'rgb(37, 99, 235)',
  success: 'rgb(20, 112, 77)',
  warning: 'rgb(154, 66, 6)',
  danger: 'rgb(200, 35, 51)',
  info: 'rgb(36, 89, 184)',
  secondary: 'rgb(124, 58, 237)',
  fontUi: 'system-ui, sans-serif',
  shadowFloating: 'none',
}

afterEach(() => {
  vi.restoreAllMocks()
  while (tempDirs.length > 0) {
    fs.rmSync(tempDirs.pop()!, { recursive: true, force: true })
  }
})

describe('1. Governance checks upgrades (fileSize, i18n, boundaries, cli)', () => {
  it('file-size strictRatchet flags missing and shrunk baseline/override entries while respecting files scope', () => {
    const makeLines = (n: number) => Array.from({ length: n }, (_, i) => `export const v${i} = ${i}`).join('\n') + '\n'
    const root = makeTempProject({
      'src/StillLarge.ts': makeLines(25),
      'src/Shrunk.ts': makeLines(12),
      'src/TooBig.ts': makeLines(28),
      'baseline.json': JSON.stringify({
        'src/StillLarge.ts': 30,
        'src/Shrunk.ts': 26,
        'src/Deleted.ts': 40,
      }),
    })

    // Non-strict mode only reports file-too-large
    const nonStrict = checkFileSizeGovernance(root, {
      defaultMaxLines: 20,
      baselinePath: 'baseline.json',
    })
    expect(nonStrict.map((v) => `${v.rule}:${v.file}`)).toEqual(['file-too-large:src/TooBig.ts'])

    // Strict ratchet flags missing file AND shrunk file <= defaultMaxLines, keeping StillLarge clean
    const strict = checkFileSizeGovernance(root, {
      defaultMaxLines: 20,
      baselinePath: 'baseline.json',
      strictRatchet: true,
    })
    expect(strict.map((v) => `${v.rule}:${v.file}`).sort()).toEqual([
      'file-too-large:src/TooBig.ts',
      'stale-baseline:src/Deleted.ts',
      'stale-baseline:src/Shrunk.ts',
    ])

    // Scoped via options.files only checks stale entries within scope
    const scoped = checkFileSizeGovernance(root, {
      defaultMaxLines: 20,
      baselinePath: 'baseline.json',
      strictRatchet: true,
      files: ['src/Shrunk.ts'],
    })
    expect(scoped.map((v) => `${v.rule}:${v.file}`)).toEqual(['stale-baseline:src/Shrunk.ts'])
  })

  it('i18n preserves placeholder parity and detects unused keys via AST with dynamicKeyPrefixes', () => {
    const root = makeTempProject({
      'src/locales/zh-CN.ts': `
        export const zhCN = {
          nav: { home: '首页', settings: '设置', detail: '详情', orphan: '未用导航' },
          status: { ok: '正常', fail: '失败' },
          errors: { e100: '网络异常', e200: '鉴权失败' },
          greeting: '你好 {name}',
          deadTopLevel: '完全未使用',
        } as const
      `,
      'src/locales/en.ts': `
        export const en = {
          nav: { home: 'Home', settings: 'Settings', detail: 'Detail', orphan: 'Unused nav' },
          status: { ok: 'OK', fail: 'Failed' },
          errors: { e100: 'Network error', e200: 'Auth failed' },
          greeting: 'Hello {user}',
          deadTopLevel: 'Never referenced',
        } as const
      `,
      'src/pages/App.tsx': `
        export function App({ t, messages, state }: { t: any; messages: any; state: string }) {
          const homeKey = 'nav.home'
          const { detail } = t.nav
          const dynamicStatus = \`status.\${state}\`
          return <div>{homeKey}{t.nav.settings}{detail}{messages.greeting}{dynamicStatus}</div>
        }
      `,
      'src/pages/App.test.tsx': `
        // References inside test files MUST NOT hide unused production keys
        export const testRef = 'deadTopLevel'
      `,
    })

    // Default checkUnusedKeys: false preserves placeholder parity and emits no unused-key findings
    const defaultViolations = checkI18nGovernance(root)
    expect(defaultViolations.map((v) => v.rule)).toContain('i18n-placeholder-parity')
    expect(defaultViolations.map((v) => v.rule)).not.toContain('i18n-unused-key')

    // With checkUnusedKeys: true and dynamicKeyPrefixes: ['errors.']
    const unusedViolations = checkI18nGovernance(root, {
      checkUnusedKeys: true,
      dynamicKeyPrefixes: ['errors.'],
    })
    const unusedKeys = unusedViolations.filter((v) => v.rule === 'i18n-unused-key').map((v) => v.message)
    expect(unusedKeys).toHaveLength(2)
    expect(unusedKeys.some((m) => m.includes('"nav.orphan"'))).toBe(true)
    expect(unusedKeys.some((m) => m.includes('"deadTopLevel"'))).toBe(true)
    expect(unusedKeys.some((m) => m.includes('"nav.home"'))).toBe(false)
    expect(unusedKeys.some((m) => m.includes('"nav.settings"'))).toBe(false)
    expect(unusedKeys.some((m) => m.includes('"nav.detail"'))).toBe(false)
    expect(unusedKeys.some((m) => m.includes('"status.ok"'))).toBe(false)
    expect(unusedKeys.some((m) => m.includes('"errors.e100"'))).toBe(false)
  })

  it('boundaries cycleEdges: "static" excludes dynamic import() from cycle graph while preserving layer and generated-dir guards', () => {
    const root = makeTempProject({
      'src/a.ts': `import { b } from './b'\nexport const a = () => b()`,
      'src/b.ts': `export const b = async () => (await import('./a')).a`,
      'src/ui/Widget.tsx': `export const load = () => import('../modules/secret')`,
      'src/modules/secret.ts': `export const secret = 1`,
      'src/pages/Page.tsx': `export const loadApi = () => import('../api/generated/client')`,
      'src/api/generated/client.ts': `// @generated\nexport const client = {}`,
    })

    const allEdges = checkBoundariesGovernance(root, {
      detectCycles: true,
      cycleEdges: 'all',
      rules: [{ name: 'ui-no-modules', from: 'src/ui/', forbidImportsFrom: ['src/modules/'] }],
      generatedDirs: ['src/api/generated'],
      allowedGeneratedImporters: ['src/api/'],
    })
    expect(allEdges.map((v) => v.rule)).toContain('circular-dependency')
    expect(allEdges.map((v) => v.rule)).toContain('forbidden-layer-import')
    expect(allEdges.map((v) => v.rule)).toContain('generated-dir-guard')

    const staticOnly = checkBoundariesGovernance(root, {
      detectCycles: true,
      cycleEdges: 'static',
      rules: [{ name: 'ui-no-modules', from: 'src/ui/', forbidImportsFrom: ['src/modules/'] }],
      generatedDirs: ['src/api/generated'],
      allowedGeneratedImporters: ['src/api/'],
    })
    expect(staticOnly.map((v) => v.rule)).not.toContain('circular-dependency')
    expect(staticOnly.map((v) => v.rule)).toContain('forbidden-layer-import')
    expect(staticOnly.map((v) => v.rule)).toContain('generated-dir-guard')
  })

  it('CLI supports positional --files, merges with --files-json, stops at flags/checks, errors when empty, and prints help', async () => {
    const root = makeTempProject({
      'src/index.css': `@import '@gewuyou/gkit-ui/tokens.css';\n@import '@gewuyou/gkit-ui/styles.css';`,
      'src/Clean.tsx': `export const Clean = () => <div className="bg-[var(--app-surface)]" />`,
      'src/BadScroll.tsx': `export const BadScroll = () => <div className="overflow-y-auto" />`,
      'src/BadColor.tsx': `export const BadColor = () => <div className="bg-slate-500" />`,
      'scope.json': JSON.stringify(['src/BadColor.tsx']),
    })

    const logs: string[] = []
    const errs: string[] = []
    vi.spyOn(console, 'log').mockImplementation((m: unknown) => {
      logs.push(String(m))
    })
    vi.spyOn(console, 'error').mockImplementation((m: unknown) => {
      errs.push(String(m))
    })

    // Positional --files before check name stops cleanly before check token
    const passCode = await runCli(['--files', 'src/Clean.tsx', 'scrollbar', 'design-tokens', '--root', root])
    expect(passCode).toBe(0)

    // Merging --files with --files-json catches violations from both files
    logs.length = 0
    const mergedCode = await runCli([
      'scrollbar',
      'design-tokens',
      '--root',
      root,
      '--files',
      'src/BadScroll.tsx',
      '--files-json',
      path.join(root, 'scope.json'),
      '--json',
    ])
    expect(mergedCode).toBe(1)
    const parsed = JSON.parse(logs.join('')) as { results: Record<string, unknown[]> }
    expect(parsed.results.scrollbar.length).toBeGreaterThan(0)
    expect(parsed.results['design-tokens'].length).toBeGreaterThan(0)

    // Missing paths after --files returns exit code 1 with clear error
    errs.length = 0
    expect(await runCli(['--files', '--json', '--root', root])).toBe(1)
    expect(errs.join('\n')).toContain('--files')

    errs.length = 0
    expect(await runCli(['--files', 'scrollbar', '--root', root])).toBe(1)
    expect(errs.join('\n')).toContain('--files')

    // --help documents --files
    logs.length = 0
    expect(await runCli(['--help'])).toBe(0)
    expect(logs.join('\n')).toContain('--files <paths...>')
  })
})

describe('2. DST-safe calendar dateTime helpers (src/format)', () => {
  it('shifts calendar dates in UTC without DST drift and rejects invalid dates', () => {
    expect(shiftCalendarDate('2024-02-28', 1)).toBe('2024-02-29')
    expect(shiftCalendarDate('2025-02-28', 1)).toBe('2025-03-01')
    expect(shiftCalendarDate('2025-12-31', 1)).toBe('2026-01-01')
    expect(shiftCalendarDate('2026-03-08', -1)).toBe('2026-03-07')
    expect(() => shiftCalendarDate('2026-02-30', 1)).toThrow(RangeError)
    expect(() => shiftCalendarDate('2026-03-08', 1.5)).toThrow(RangeError)
  })

  it('formats calendar dates accurately across IANA timezones', () => {
    expect(formatCalendarDate('2026-07-15T01:30:00Z', 'UTC')).toBe('2026-07-15')
    expect(formatCalendarDate('2026-07-15T01:30:00Z', 'America/New_York')).toBe('2026-07-14')
    expect(formatCalendarDate('2026-07-15T23:30:00Z', 'Pacific/Auckland')).toBe('2026-07-16')
    expect(formatCalendarDate(null, 'UTC')).toBe('')
    expect(formatCalendarDate('not-a-date', 'UTC')).toBe('')
  })

  it('resolves wallClockInstant across normal, spring-forward DST gap, fall-back ambiguous, and midnight-DST zones', () => {
    // Normal wall clock formats: date-only, space-separated, T-separated
    expect(wallClockInstant('2026-07-15', 'UTC')).toBe(Date.UTC(2026, 6, 15, 0, 0, 0))
    expect(wallClockInstant('2026-07-15 10:30:45', 'America/New_York')).toBe(Date.UTC(2026, 6, 15, 14, 30, 45))
    expect(wallClockInstant('2026-07-15T10:30:45', 'America/New_York')).toBe(Date.UTC(2026, 6, 15, 14, 30, 45))

    // Spring-forward gap in America/New_York (2026-03-08 02:00 -> 03:00)
    expect(() => wallClockInstant('2026-03-08 02:30:00', 'America/New_York')).toThrow(RangeError)
    const shifted = wallClockInstant('2026-03-08 02:30:00', 'America/New_York', { nonExistent: 'next' })
    expect(formatCalendarDate(shifted, 'America/New_York')).toBe('2026-03-08')
    expect(formatTimeOnly(shifted, { locale: 'en-GB', timeZone: 'America/New_York' })).toBe('03:30:00')

    // Fall-back ambiguous time picks earlier occurrence in both negative and positive offset zones
    // America/New_York: 2026-11-01 01:30 occurs at 05:30Z (EDT) and 06:30Z (EST)
    expect(wallClockInstant('2026-11-01 01:30:00', 'America/New_York')).toBe(Date.UTC(2026, 10, 1, 5, 30, 0))
    // Europe/Berlin: 2026-10-25 02:30 occurs at 00:30Z (CEST +2) and 01:30Z (CET +1)
    expect(wallClockInstant('2026-10-25 02:30:00', 'Europe/Berlin')).toBe(Date.UTC(2026, 9, 25, 0, 30, 0))

    // Midnight-DST zone (America/Havana spring-forward on 2026-03-08 skips 00:00 -> 01:00)
    const havanaStart = wallClockInstant('2026-03-08', 'America/Havana', { nonExistent: 'next' })
    expect(formatCalendarDate(havanaStart, 'America/Havana')).toBe('2026-03-08')
    expect(formatTimeOnly(havanaStart, { locale: 'en-GB', timeZone: 'America/Havana' })).toBe('01:00:00')
  })

  it('computes 23h spring-forward, 25h fall-back, and inclusive calendarRange bounds with single-day timezone ergonomics', () => {
    const springNy = calendarDayBounds('2026-03-08', 'America/New_York')
    expect((springNy.end - springNy.start) / 3_600_000).toBe(23)

    const fallNy = calendarDayBounds('2026-11-01', 'America/New_York')
    expect((fallNy.end - fallNy.start) / 3_600_000).toBe(25)

    const springHavana = calendarDayBounds('2026-03-08', 'America/Havana')
    expect((springHavana.end - springHavana.start) / 3_600_000).toBe(23)

    const normalUtc = calendarDayBounds('2026-07-15', 'UTC')
    expect((normalUtc.end - normalUtc.start) / 3_600_000).toBe(24)

    // Multi-day inclusive range covering spring-forward day (24 + 23 + 24 = 71 hours)
    const range = calendarRange('2026-03-07', '2026-03-09', 'America/New_York')
    expect((range.end - range.start) / 3_600_000).toBe(71)

    // Single-day ergonomics: 2nd arg is valid IANA timezone
    const singleDayShorthand = calendarRange('2026-03-08', 'America/New_York')
    expect(singleDayShorthand).toEqual(springNy)

    expect(() => calendarRange('2026-03-10', '2026-03-08', 'UTC')).toThrow(RangeError)
  })
})

describe('3. Platform utilities (fullscreen, cancellation/pageFailure, sanitizeRichHtml)', () => {
  it('handles standard and webkit fullscreen detection, entry, and exit safely', async () => {
    const elA = document.createElement('div')
    const elB = document.createElement('div')
    const requestFullscreen = vi.fn().mockResolvedValue(undefined)
    const webkitRequestFullscreen = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(elA, 'requestFullscreen', { value: requestFullscreen, configurable: true })
    Object.defineProperty(elB, 'webkitRequestFullscreen', { value: webkitRequestFullscreen, configurable: true })

    expect(await enterFullscreen(null)).toBe(false)
    expect(await enterFullscreen(elA)).toBe(true)
    expect(requestFullscreen).toHaveBeenCalledTimes(1)
    expect(await enterFullscreen(elB)).toBe(true)
    expect(webkitRequestFullscreen).toHaveBeenCalledTimes(1)

    const exitSpy = vi.fn().mockResolvedValue(undefined)
    const mockDoc = {
      fullscreenElement: elA,
      exitFullscreen: exitSpy,
    } as unknown as Document

    expect(isFullscreen(undefined, mockDoc)).toBe(true)
    expect(isFullscreen(elA, mockDoc)).toBe(true)
    expect(isFullscreen(elB, mockDoc)).toBe(false)
    expect(isFullscreen(null, mockDoc)).toBe(false)

    expect(await exitFullscreen(mockDoc)).toBe(true)
    expect(exitSpy).toHaveBeenCalledTimes(1)

    const inactiveDoc = { fullscreenElement: null, exitFullscreen: exitSpy } as unknown as Document
    expect(isFullscreen(undefined, inactiveDoc)).toBe(false)
    expect(await exitFullscreen(inactiveDoc)).toBe(false)

    // Rejection is caught safely
    const failingEl = document.createElement('div')
    Object.defineProperty(failingEl, 'requestFullscreen', {
      value: vi.fn().mockRejectedValue(new Error('denied')),
      configurable: true,
    })
    expect(await enterFullscreen(failingEl)).toBe(false)
  })

  it('classifies cancellations and page failures including network/timeout and region-restricted errors', () => {
    expect(isCancellation(new DOMException('Aborted', 'AbortError'))).toBe(true)
    expect(isCancellation(Object.assign(new Error('cancelled'), { name: 'CancelledError' }))).toBe(true)
    expect(isCancellation(Object.assign(new Error('canceled'), { name: 'CanceledError' }))).toBe(true)
    expect(isCancellation({ code: 'ERR_CANCELED' })).toBe(true)
    expect(isCancellation(new Error('boom'))).toBe(false)
    expect(isCancellation(null)).toBe(false)

    // Cancellations and non-blocking inline errors return null
    expect(resolvePageFailure(new DOMException('Aborted', 'AbortError'))).toBeNull()
    expect(resolvePageFailure({ status: 400, message: 'Bad Request' })).toBeNull()
    expect(resolvePageFailure({ status: 422, message: 'Validation failed' })).toBeNull()
    expect(resolvePageFailure(new Error('Ordinary client error'))).toBeNull()

    // HTTP page-blocking statuses
    expect(resolvePageFailure({ status: 401 })).toEqual({ status: 401 })
    expect(resolvePageFailure({ status: 403 })).toEqual({ status: 403 })
    expect(resolvePageFailure({ status: 404 })).toEqual({ status: 404 })
    expect(resolvePageFailure({ status: 429 })).toEqual({ status: 429 })
    expect(resolvePageFailure({ status: 500 })).toEqual({ status: 500 })
    expect(resolvePageFailure({ response: { status: 503 } })).toEqual({ status: 503 })
    expect(resolvePageFailure({ status: 502 })).toEqual({ status: 503 })

    // Region-restricted codes
    expect(resolvePageFailure({ status: 403, code: 'COMMON_REGION_RESTRICTED' })).toEqual({
      status: 403,
      reason: 'region-restricted',
    })
    expect(resolvePageFailure({ response: { status: 403, data: { code: 'REGION_RESTRICTED' } } })).toEqual({
      status: 403,
      reason: 'region-restricted',
    })

    // Duck-typed network & timeout errors -> 503
    expect(resolvePageFailure(new TypeError('Failed to fetch'))).toEqual({ status: 503 })
    expect(resolvePageFailure({ code: 'ERR_NETWORK' })).toEqual({ status: 503 })
    expect(resolvePageFailure({ code: 'ETIMEDOUT' })).toEqual({ status: 503 })
    expect(resolvePageFailure({ name: 'TimeoutError' })).toEqual({ status: 503 })
    expect(resolvePageFailure({ isNetworkError: true })).toEqual({ status: 503 })
  })

  it('sanitizeRichHtml strips XSS vectors, dangerous subtrees, entity-obfuscated URLs, and secures target=_blank', () => {
    // Safe markup preserved & target="_blank" enriched with rel="noopener noreferrer"
    const safe = sanitizeRichHtml(
      '<p>Hello <strong>world</strong> <a href="https://example.com/docs" target="_blank" onclick="alert(1)">docs</a></p>',
    )
    expect(safe).toBe(
      '<p>Hello <strong>world</strong> <a href="https://example.com/docs" target="_blank" rel="noopener noreferrer">docs</a></p>',
    )

    // Dangerous subtrees removed along with their contents
    const stripped = sanitizeRichHtml(
      '<p>Keep</p><script>alert(1)</script><style>body{display:none}</style>' +
        '<iframe srcdoc="<script>x</script>">inner</iframe>' +
        '<object data="x.swf">obj</object><embed src="x.swf">' +
        '<svg/onload=alert(1)><circle/></svg><math><mtext>m</mtext></math>' +
        '<template><script>t()</script></template>',
    )
    expect(stripped).toBe('<p>Keep</p>')

    // Protocol & HTML entity obfuscation attacks
    expect(sanitizeRichHtml('<a href="javascript:alert(1)">x</a>')).toBe('<a>x</a>')
    expect(sanitizeRichHtml('<a href="  \t\n JaVaScRiPt:alert(1)">x</a>')).toBe('<a>x</a>')
    expect(sanitizeRichHtml('<a href="java&#x09;script&#58;alert(1)">x</a>')).toBe('<a>x</a>')
    expect(
      sanitizeRichHtml('<a href="&#106;&#97;&#118;&#97;&#115;&#99;&#114;&#105;&#112;&#116;&colon;x()">x</a>'),
    ).toBe('<a>x</a>')
    expect(sanitizeRichHtml('<a href="vbscript:msgbox(1)">x</a>')).toBe('<a>x</a>')
    expect(sanitizeRichHtml('<img src="data:text/html,<script>alert(1)</script>" alt="pic" onerror="evil()">')).toBe(
      '<img alt="pic">',
    )

    // formaction and srcdoc always stripped even if tag/attr custom-allowed
    expect(
      sanitizeRichHtml('<button formaction="javascript:alert(1)" onclick="x()">Go</button>', {
        allowTags: ['button'],
        allowAttrs: ['formaction', 'onclick'],
      }),
    ).toBe('<button>Go</button>')

    // Nested tag mXSS attempt cannot reconstruct <script>
    const mxss = sanitizeRichHtml('<scr<script>ipt>alert(1)</script>')
    expect(mxss).not.toContain('<script')
    expect(mxss).not.toContain('alert(1)')

    // Custom allowTags / allowProtocols
    const custom = sanitizeRichHtml('<p><a href="custom://ok">ok</a><a href="https://blocked.test">no</a></p>', {
      allowTags: ['a'],
      allowAttrs: ['href'],
      allowProtocols: ['custom'],
    })
    expect(custom).toBe('<a href="custom://ok">ok</a><a>no</a>')
  })
})

describe('4. Charts timeSeries helper & 5. Vite manualChunks editor split', () => {
  it('createTimeSeriesOption builds semantic ECharts option with palette tokens, area opacity, and formatters', () => {
    const option = createTimeSeriesOption({
      series: [
        {
          name: 'P95 Latency',
          data: [
            [1_700_000_000_000, 120],
            [1_700_000_060_000, 145],
          ],
        },
        {
          name: 'SLO Budget',
          dashed: true,
          data: [
            { timestamp: new Date(1_700_000_000_000), value: 200 },
            { timestamp: new Date(1_700_000_060_000), value: 200 },
          ],
        },
      ],
      unit: 'ms',
      palette: MOCK_PALETTE,
      showArea: true,
      smooth: 0.25,
      yAxisMin: 0,
      yAxisMax: 250,
    })

    const opt = option as Record<string, unknown>
    expect((opt.xAxis as { type: string }).type).toBe('time')
    expect((opt.legend as { show: boolean }).show).toBe(true)

    const yAxis = opt.yAxis as { min: number; max: number; axisLabel: { formatter: (v: number) => string } }
    expect(yAxis.min).toBe(0)
    expect(yAxis.max).toBe(250)
    expect(yAxis.axisLabel.formatter(120)).toBe('120 ms')

    const tooltip = opt.tooltip as { valueFormatter: (v: unknown) => string; backgroundColor: string }
    expect(tooltip.backgroundColor).toBe(MOCK_PALETTE.surfaceRaised)
    expect(tooltip.valueFormatter(145)).toBe('145 ms')

    const series = opt.series as Array<{
      name: string
      smooth: number
      lineStyle: { color: string; type?: string }
      areaStyle?: { color: string; opacity: number }
    }>
    expect(series).toHaveLength(2)
    expect(series[0]!.lineStyle.color).toBe(MOCK_PALETTE.primary)
    expect(series[0]!.areaStyle).toEqual({ color: MOCK_PALETTE.primary, opacity: 0.14 })
    expect(series[0]!.smooth).toBe(0.25)
    expect(series[1]!.lineStyle.color).toBe(MOCK_PALETTE.info)
    expect(series[1]!.lineStyle.type).toBe('dashed')

    // Custom formatValue overrides unit formatting
    const customOpt = createTimeSeriesOption({
      series: [{ name: 'CPU', data: [['10:00', 42.5]] }],
      palette: MOCK_PALETTE,
      formatValue: (v) => `${v.toFixed(1)}%`,
      showLegend: false,
    }) as {
      xAxis: { type: string }
      legend: { show: boolean }
      yAxis: { axisLabel: { formatter: (v: number) => string } }
    }
    expect(customOpt.xAxis.type).toBe('category')
    expect(customOpt.legend.show).toBe(false)
    expect(customOpt.yAxis.axisLabel.formatter(42.5)).toBe('42.5%')
  })

  it('maps /dist/editor/ to vendor-gkit-editor when splitGKitSubpaths is enabled', () => {
    const manualChunks = createWorkbenchManualChunks({ splitGKitSubpaths: true })
    expect(manualChunks('/app/node_modules/@gewuyou/gkit-ui/dist/editor/AppCodeEditor.js')).toBe('vendor-gkit-editor')
    expect(manualChunks('/app/node_modules/@gewuyou/gkit-ui/dist/editor/AppTextDiff.js')).toBe('vendor-gkit-editor')
  })
})

describe('6. Editor subpath (AppCodeEditor, computeLineDiff, AppTextDiff)', () => {
  it('AppCodeEditor renders synchronized gutter, built-in JSON lint, external diagnostics, Tab 2-space insert, and Mod+S save', () => {
    expect(lintJsonSyntax('{"ok": true}')).toEqual([])
    const badLint = lintJsonSyntax('{\n  "a": 1,\n  "b": \n}')
    expect(badLint).toHaveLength(1)
    expect(badLint[0]!.severity).toBe('error')

    const onChange = vi.fn()
    const onSave = vi.fn()
    const invalidJson = '{\n  "a": 1,\n  "b":\n}'

    const { rerender } = render(
      <WorkbenchUiProvider locale="en">
        <AppCodeEditor
          value={invalidJson}
          onChange={onChange}
          language="json"
          diagnostics={[{ severity: 'warning', line: 2, message: 'Deprecated key' }]}
          onSave={onSave}
          minRows={4}
        />
      </WorkbenchUiProvider>,
    )

    const textarea = screen.getByRole('textbox', { name: 'Code editor' }) as HTMLTextAreaElement
    expect(textarea).toHaveAttribute('aria-invalid', 'true')
    expect(screen.getByTestId('code-editor-gutter').children).toHaveLength(4)
    expect(screen.getByTestId('code-editor-diagnostics-bar')).toHaveTextContent('1 errors, 1 warnings')
    expect(screen.getByTestId('code-editor-diagnostics-list')).toHaveTextContent('Line 2:')
    expect(screen.getByTestId('code-editor-diagnostics-list')).toHaveTextContent('Deprecated key')

    // Tab inserts 2 spaces at cursor position
    textarea.selectionStart = 2
    textarea.selectionEnd = 2
    fireEvent.keyDown(textarea, { key: 'Tab' })
    expect(onChange).toHaveBeenCalledWith('{\n    "a": 1,\n  "b":\n}')

    // Mod+S prevents default and calls onSave with current value
    const saveEvent = new KeyboardEvent('keydown', { key: 's', ctrlKey: true, bubbles: true, cancelable: true })
    textarea.dispatchEvent(saveEvent)
    expect(saveEvent.defaultPrevented).toBe(true)
    expect(onSave).toHaveBeenCalledWith(invalidJson)

    // Valid JSON in zh-CN shows localized no-issues summary and readOnly ignores Tab
    onChange.mockClear()
    rerender(
      <WorkbenchUiProvider locale="zh-CN">
        <AppCodeEditor value='{"ok":true}' onChange={onChange} language="json" readOnly lineNumbers={false} />
      </WorkbenchUiProvider>,
    )
    expect(screen.queryByTestId('code-editor-gutter')).toBeNull()
    expect(screen.getByTestId('code-editor-diagnostics-bar')).toHaveTextContent('无问题')
    const roTextarea = screen.getByRole('textbox', { name: '代码编辑器' })
    fireEvent.keyDown(roTextarea, { key: 'Tab' })
    expect(onChange).not.toHaveBeenCalled()
  })

  it('computeLineDiff computes accurate LCS diffs and context hunk collapsing', () => {
    const before = ['line 1', 'line 2', 'line 3', 'line 4', 'line 5', 'line 6', 'line 7'].join('\n')
    const after = ['line 1', 'line 2', 'line 3', 'line 4 modified', 'line 5', 'line 6', 'line 7'].join('\n')

    const full = computeLineDiff(before, after)
    expect(full.hasChanges).toBe(true)
    expect(full.addedCount).toBe(1)
    expect(full.removedCount).toBe(1)
    expect(full.unchangedCount).toBe(6)

    const collapsed = computeLineDiff(before, after, 1)
    const collapsedBlocks = collapsed.entries.filter((e) => e.type === 'collapsed')
    expect(collapsedBlocks).toHaveLength(2)
    expect(collapsedBlocks[0]).toMatchObject({ type: 'collapsed', count: 2 })
    expect(collapsedBlocks[1]).toMatchObject({ type: 'collapsed', count: 2 })

    const identical = computeLineDiff('same\nlines', 'same\nlines')
    expect(identical.hasChanges).toBe(false)
    expect(identical.unchangedCount).toBe(2)
  })

  it('AppTextDiff renders unified & split views, collapsed hunk dividers, summary badges, and no-changes state', () => {
    const before = ['a', 'b', 'c', 'old', 'e', 'f', 'g'].join('\n')
    const after = ['a', 'b', 'c', 'new', 'e', 'f', 'g'].join('\n')

    const { rerender } = render(
      <WorkbenchUiProvider locale="en">
        <AppTextDiff before={before} after={after} contextLines={1} beforeLabel="v1" afterLabel="v2" maxHeight={320} />
      </WorkbenchUiProvider>,
    )

    expect(screen.getByTestId('text-diff-summary')).toHaveTextContent('+1 added')
    expect(screen.getByTestId('text-diff-summary')).toHaveTextContent('-1 removed')
    expect(screen.getByTestId('text-diff-summary')).toHaveTextContent('6 unchanged')
    expect(screen.getAllByTestId('text-diff-collapsed')).toHaveLength(2)
    expect(screen.getAllByTestId('text-diff-collapsed')[0]).toHaveTextContent('2 unchanged lines hidden')

    // Switch interactively to Split view
    fireEvent.click(screen.getByRole('button', { name: 'Split' }))
    expect(document.querySelector('[data-slot="text-diff"]')).toHaveAttribute('data-diff-mode', 'split')
    expect(screen.getByText('v1')).toBeInTheDocument()
    expect(screen.getByText('v2')).toBeInTheDocument()

    // Identical input shows localized no-differences state
    rerender(
      <WorkbenchUiProvider locale="zh-CN">
        <AppTextDiff before="hello" after="hello" mode="unified" />
      </WorkbenchUiProvider>,
    )
    expect(screen.getByTestId('text-diff-no-changes')).toHaveTextContent('无差异')
  })
})
