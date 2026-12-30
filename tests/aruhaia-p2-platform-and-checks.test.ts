import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import {
  ALL_CHECK_NAMES,
  GOVERNANCE_PRESETS,
  checkAutoLoadFile,
  checkAutoLoadGovernance,
  checkUnusedI18nKeys,
} from '../src/checks/index.js'
import { localFontAvailability, normalizeLocalFontFamily, readLocalFontFamilies } from '../src/platform/index.js'
import { browserSelection, resolveBrowserMatrixTier, selectedBrowserEngines } from '../src/testing/index.js'

const tempDirs: string[] = []

function makeTempProject(files: Record<string, string>): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gkit-p2-test-'))
  tempDirs.push(dir)
  for (const [rel, content] of Object.entries(files)) {
    const abs = path.join(dir, rel)
    fs.mkdirSync(path.dirname(abs), { recursive: true })
    fs.writeFileSync(abs, content, 'utf8')
  }
  return dir
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

describe('browserSelection & browserMatrix', () => {
  it('selects chromium-only for ci/undefined and all engines for full', () => {
    expect(resolveBrowserMatrixTier(undefined)).toBe('ci')
    expect(resolveBrowserMatrixTier('full')).toBe('full')
    expect(selectedBrowserEngines(undefined)).toEqual(['chromium'])
    expect(selectedBrowserEngines('ci')).toEqual(['chromium'])
    expect(selectedBrowserEngines('full')).toEqual(['chromium', 'firefox', 'webkit'])

    expect(browserSelection('ci', 'chromium')).toBe(true)
    expect(browserSelection('ci', 'firefox')).toBe(false)
    expect(browserSelection('full', 'webkit')).toBe(true)
  })

  it('supports explicit comma-separated engine overrides', () => {
    expect(selectedBrowserEngines('chromium, webkit')).toEqual(['chromium', 'webkit'])
    expect(browserSelection('chromium,webkit', 'webkit')).toBe(true)
    expect(browserSelection('chromium,webkit', 'firefox')).toBe(false)
  })
})

describe('localFonts browser adapter', () => {
  it('normalizes quoted and spaced font family names', () => {
    expect(normalizeLocalFontFamily('  "Noto   Sans  SC"  ')).toBe('Noto Sans SC')
    expect(normalizeLocalFontFamily("'Inter'")).toBe('Inter')
    expect(normalizeLocalFontFamily('   ')).toBe('')
  })

  it('detects unsupported and insecure contexts', async () => {
    expect(localFontAvailability({})).toBe('unsupported')
    expect(await readLocalFontFamilies({})).toEqual({ status: 'unsupported' })

    const insecureTarget = {
      isSecureContext: false,
      queryLocalFonts: async () => [],
    }
    expect(localFontAvailability(insecureTarget)).toBe('insecure')
    expect(await readLocalFontFamilies(insecureTarget)).toEqual({ status: 'insecure' })
  })

  it('deduplicates, sorts, and classifies empty/denied/failed results', async () => {
    const okResult = await readLocalFontFamilies({
      isSecureContext: true,
      queryLocalFonts: async () => [
        { family: '"Source Han Sans"' },
        { family: 'Inter' },
        { family: '  Inter  ' },
        { family: '' },
      ],
    })
    expect(okResult).toEqual({ status: 'ok', families: ['Inter', 'Source Han Sans'] })

    const emptyResult = await readLocalFontFamilies({
      isSecureContext: true,
      queryLocalFonts: async () => [{ family: '  ' }],
    })
    expect(emptyResult).toEqual({ status: 'empty' })

    const deniedResult = await readLocalFontFamilies({
      isSecureContext: true,
      queryLocalFonts: async () => {
        const err = new Error('denied')
        err.name = 'NotAllowedError'
        throw err
      },
    })
    expect(deniedResult).toEqual({ status: 'denied' })

    const failedResult = await readLocalFontFamilies({
      isSecureContext: true,
      queryLocalFonts: async () => {
        throw new Error('font service crashed')
      },
    })
    expect(failedResult).toEqual({ status: 'failed', reason: 'font service crashed' })
  })
})

describe('auto-load governance check', () => {
  it('is registered in ALL_CHECK_NAMES and pre-build preset, and is a no-op when patterns are omitted', () => {
    expect(ALL_CHECK_NAMES).toContain('auto-load')
    expect(GOVERNANCE_PRESETS['pre-build']).toContain('auto-load')
    expect(checkAutoLoadFile('src/Feed.tsx', '<Button onClick={loadMore}>Load more</Button>')).toEqual([])
  })

  it('flags configured manual load-more triggers unless an approved auto-load primitive is present', () => {
    const dir = makeTempProject({
      'src/ManualFeed.tsx': `export function ManualFeed() { return <button onClick={loadMore}>Load more</button> }`,
      'src/AutoFeed.tsx': `import { AppInfiniteScroll } from '@gewuyou/gkit-ui'\nexport function AutoFeed() { return <AppInfiniteScroll onLoadMore={loadMore} /> }`,
      'src/ExemptFeed.tsx': `export function ExemptFeed() { return <button onClick={loadMore}>Load more</button> }`,
    })

    const violations = checkAutoLoadGovernance(dir, {
      patterns: ['\\bloadMore\\b'],
      exemptFiles: ['src/ExemptFeed.tsx'],
    })

    expect(violations).toHaveLength(1)
    expect(violations[0]).toMatchObject({
      rule: 'auto-load-manual-trigger',
      file: 'src/ManualFeed.tsx',
      line: 1,
    })
  })
})

describe('i18nUnused cross-file JSX prop tracking', () => {
  it('marks nested keys used via 1-hop child JSX prop passing while still flagging genuinely unused keys', () => {
    const dir = makeTempProject({
      'src/locales/en.ts': `export const en = { settings: { updates: { title: 'Updates', desc: 'Desc', status: { ok: 'OK' }, orphan: 'Unused' } } }`,
      'src/components/UpdatesCard.tsx': `
        export function UpdatesCard({ section }: { section: any }) {
          const stateKey = 'ok'
          return <div><h1>{section.title}</h1><span>{section.status[stateKey]}</span></div>
        }
      `,
      'src/components/LegacyCard.tsx': `
        export const LegacyCard = (props: { copy: any }) => <p>{props.copy.desc}</p>
      `,
      'src/pages/SettingsPage.tsx': `
        import { UpdatesCard } from '../components/UpdatesCard.js'
        import { LegacyCard } from '../components/LegacyCard'
        export function SettingsPage({ t }: { t: any }) {
          const updatesCopy = t.settings.updates
          return (
            <div>
              <UpdatesCard section={updatesCopy} />
              <LegacyCard copy={t.settings.updates} />
            </div>
          )
        }
      `,
    })

    const catalog = {
      settings: {
        updates: {
          title: 'Updates',
          desc: 'Desc',
          status: { ok: 'OK' },
          orphan: 'Unused',
        },
      },
    }

    const violations = checkUnusedI18nKeys(
      dir,
      [{ spec: { locale: 'en', path: 'src/locales/en.ts' }, obj: catalog }],
      {},
    )

    expect(violations.map((v) => v.message)).toEqual([
      'Unused i18n key "settings.updates.orphan" is never referenced in non-locale src/ files',
    ])
  })
})
