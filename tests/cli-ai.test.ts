import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import { buildAiArtifacts } from '../scripts/build-ai-artifacts.js'
import { discoverAiLocations, loadAiAssets } from '../src/cli/discovery.js'
import {
  formatListMarkdown,
  formatRecipeMarkdown,
  formatSearchMarkdown,
  formatShowMarkdown,
  formatTokensMarkdown,
  listGKitApi,
  searchGKitApi,
  searchGKitTokens,
  showGKitRecipe,
  showGKitSymbol,
} from '../src/cli/query.js'
import { AI_INDEX_END, AI_INDEX_MAX_BYTES, AI_INDEX_START, renderAiIndexBlock, syncAiContext } from '../src/cli/sync.js'

const REPO_ROOT = path.resolve(import.meta.dirname, '..')
const tempDirs: string[] = []
let fixtureOutDir = ''

function makeTempDir(prefix: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix))
  tempDirs.push(dir)
  return dir
}

beforeAll(() => {
  fixtureOutDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gkit-ai-fixture-'))
  buildAiArtifacts(REPO_ROOT, fixtureOutDir)
}, 30_000)

afterAll(() => {
  if (fixtureOutDir) {
    fs.rmSync(fixtureOutDir, { recursive: true, force: true })
  }
})

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

describe('GKit AI Discovery, Query, and Sync CLI', () => {
  it('discovers built AI artifacts and searches capabilities, symbols, recipes, and tokens', () => {
    const assets = loadAiAssets({
      root: REPO_ROOT,
      aiDir: path.join(fixtureOutDir, 'ai'),
      skillsDir: path.join(fixtureOutDir, 'skills'),
    })
    expect(assets.locations.aiDir).toBeTruthy()
    expect(assets.capabilityMap?.capabilities.length).toBeGreaterThanOrEqual(14)
    expect(assets.apiIndex?.symbols.length).toBeGreaterThan(100)
    expect(assets.tokensIndex?.tokens.length).toBeGreaterThan(40)
    expect(assets.recipesIndex?.recipes.length).toBeGreaterThanOrEqual(6)

    const search = searchGKitApi(assets, 'AppDataTable')
    expect(search.totalMatches).toBeGreaterThan(0)
    expect(search.results.some((r) => r.id === 'AppDataTable')).toBe(true)
    expect(formatSearchMarkdown(search)).toContain('AppDataTable')

    const shown = showGKitSymbol(assets, 'AppDataTable')
    expect(shown.found).toBe(true)
    expect(shown.symbol?.props?.length).toBeGreaterThan(5)
    expect(shown.capabilities.some((c) => c.id === 'data-table-workbench')).toBe(true)
    const shownMd = formatShowMarkdown(shown)
    expect(shownMd).toContain("import { AppDataTable } from '@gewuyou/gkit-ui/data'")
    expect(shownMd).toContain('Never hand-roll')

    const missing = showGKitSymbol(assets, 'NonExistentWidget999')
    expect(missing.found).toBe(false)
    expect(formatShowMarkdown(missing)).toContain('ERROR:')

    const listed = listGKitApi(assets, { subpath: 'data' })
    expect(listed.symbols.some((s) => s.name === 'AppDataTable')).toBe(true)
    expect(formatListMarkdown(listed)).toContain('AppDataTable')

    const recipe = showGKitRecipe(assets, 'workbench-table-page')
    expect(recipe.found).toBe(true)
    expect(recipe.source).toContain('AppDataTable')
    expect(formatRecipeMarkdown(recipe)).toContain('workbench-table-page')

    const tokens = searchGKitTokens(assets, 'surface|border', { layer: 'semantic' })
    expect(tokens.tokens.some((t) => t.name === '--app-surface')).toBe(true)
    expect(formatTokensMarkdown(tokens)).toContain('--app-surface')
  })

  it('syncs bounded <= 4096 B AGENTS.md block and gkit-* skills idempotently without touching unrelated skills', () => {
    const consumer = makeTempDir('gkit-sync-')
    const aiDir = path.join(fixtureOutDir, 'ai')
    const skillsSource = path.join(fixtureOutDir, 'skills')

    // Pre-existing AGENTS.md and unrelated personal skill
    fs.writeFileSync(path.join(consumer, 'AGENTS.md'), '# Consumer Repo\n\nExisting rules.\n', 'utf8')
    const unrelatedSkill = path.join(consumer, '.agents', 'skills', 'custom-team-skill')
    fs.mkdirSync(unrelatedSkill, { recursive: true })
    fs.writeFileSync(path.join(unrelatedSkill, 'SKILL.md'), '---\nname: custom-team-skill\n---\n', 'utf8')

    // Also place a stale gkit-* directory that should be pruned
    const staleGKitSkill = path.join(consumer, '.agents', 'skills', 'gkit-deprecated-old')
    fs.mkdirSync(staleGKitSkill, { recursive: true })
    fs.writeFileSync(path.join(staleGKitSkill, 'SKILL.md'), 'old', 'utf8')

    // Pre-sync check must report drift
    const preCheck = syncAiContext({ root: consumer, aiDir, skillsSource, checkOnly: true })
    expect(preCheck.inSync).toBe(false)
    expect(preCheck.drifts.length).toBeGreaterThan(0)

    // Execute sync
    const synced = syncAiContext({ root: consumer, aiDir, skillsSource })
    expect(synced.inSync).toBe(true)
    expect(synced.blockBytes).toBeLessThanOrEqual(AI_INDEX_MAX_BYTES)
    expect(synced.skillsAdded.length).toBe(4)
    expect(synced.skillsRemoved).toEqual(['gkit-deprecated-old'])

    const agentsText = fs.readFileSync(path.join(consumer, 'AGENTS.md'), 'utf8')
    expect(agentsText).toContain('# Consumer Repo')
    expect(agentsText).toContain(AI_INDEX_START)
    expect(agentsText).toContain(AI_INDEX_END)
    expect(fs.existsSync(path.join(unrelatedSkill, 'SKILL.md'))).toBe(true)
    expect(fs.existsSync(staleGKitSkill)).toBe(false)

    // Re-running check must pass cleanly
    const postCheck = syncAiContext({ root: consumer, aiDir, skillsSource, checkOnly: true })
    expect(postCheck.inSync).toBe(true)
    expect(postCheck.drifts).toEqual([])
    expect(postCheck.skillsUnchanged.length).toBe(4)

    // Offline lockfile check without node_modules passes when version matches package.json
    const pkgVersion = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, 'package.json'), 'utf8')).version as string
    fs.writeFileSync(
      path.join(consumer, 'package.json'),
      JSON.stringify({
        dependencies: { '@gewuyou/gkit-ui': `https://example.invalid/gewuyou-gkit-ui-${pkgVersion}.tgz` },
      }),
      'utf8',
    )
    const assets = loadAiAssets({ root: consumer, aiDir, skillsDir: skillsSource })
    const rendered = renderAiIndexBlock(assets, ['gkit-data-workbench'])
    expect(Buffer.byteLength(rendered, 'utf8')).toBeLessThanOrEqual(AI_INDEX_MAX_BYTES)
  })

  it('rejects symlink targets in AGENTS.md and managed skills directory', () => {
    const consumer = makeTempDir('gkit-symlink-')
    const outside = makeTempDir('gkit-outside-')
    const outsideFile = path.join(outside, 'secret.md')
    fs.writeFileSync(outsideFile, 'do not touch', 'utf8')
    fs.symlinkSync(outsideFile, path.join(consumer, 'AGENTS.md'))

    expect(() =>
      syncAiContext({
        root: consumer,
        aiDir: path.join(fixtureOutDir, 'ai'),
        skillsSource: path.join(fixtureOutDir, 'skills'),
      }),
    ).toThrow(/symlink/i)
  })

  it('warns when installed node_modules version differs from declared package.json spec', () => {
    const consumer = makeTempDir('gkit-mismatch-')
    fs.writeFileSync(
      path.join(consumer, 'package.json'),
      JSON.stringify({ dependencies: { '@gewuyou/gkit-ui': 'https://example.invalid/gewuyou-gkit-ui-0.99.0.tgz' } }),
      'utf8',
    )
    const nmPkg = path.join(consumer, 'node_modules', '@gewuyou', 'gkit-ui')
    fs.mkdirSync(path.join(nmPkg, 'dist', 'ai'), { recursive: true })
    fs.writeFileSync(path.join(nmPkg, 'package.json'), JSON.stringify({ name: '@gewuyou/gkit-ui', version: '0.12.0' }))
    fs.writeFileSync(
      path.join(nmPkg, 'dist', 'ai', 'capability-map.json'),
      JSON.stringify({ schemaVersion: 1, capabilities: [] }),
    )

    const loc = discoverAiLocations({ root: consumer })
    expect(loc.source).toBe('consumer-node-modules')
    expect(loc.packageVersion).toBe('0.12.0')
    expect(loc.warnings.length).toBe(1)
    expect(loc.warnings[0]).toContain('0.12.0')
  })

  it('emits portable AGENTS-relative skill paths when invoked from a frontend subdirectory', () => {
    const repoA = makeTempDir('gkit-monorepo-a-')
    const repoB = makeTempDir('gkit-monorepo-b-')
    const frontendA = path.join(repoA, 'frontend')
    const frontendB = path.join(repoB, 'frontend')
    fs.mkdirSync(frontendA, { recursive: true })
    fs.mkdirSync(frontendB, { recursive: true })
    fs.writeFileSync(path.join(repoA, 'AGENTS.md'), '# Monorepo\n', 'utf8')

    const aiDir = path.join(fixtureOutDir, 'ai')
    const skillsSource = path.join(fixtureOutDir, 'skills')

    const synced = syncAiContext({
      root: frontendA,
      agentsFile: '../AGENTS.md',
      skillsDir: '../.agents/skills',
      aiDir,
      skillsSource,
    })
    expect(synced.inSync).toBe(true)

    const agentsContent = fs.readFileSync(path.join(repoA, 'AGENTS.md'), 'utf8')
    expect(agentsContent).toContain('`.agents/skills/gkit-data-workbench/SKILL.md`')
    expect(agentsContent).not.toContain(repoA)
    expect(agentsContent).not.toMatch(/`\/[^`]*SKILL\.md`/)

    // Copy synced AGENTS.md and .agents/ into a completely different root path (simulating CI runner)
    fs.cpSync(path.join(repoA, 'AGENTS.md'), path.join(repoB, 'AGENTS.md'))
    fs.cpSync(path.join(repoA, '.agents'), path.join(repoB, '.agents'), { recursive: true })

    const ciCheck = syncAiContext({
      root: frontendB,
      agentsFile: '../AGENTS.md',
      skillsDir: '../.agents/skills',
      aiDir,
      skillsSource,
      checkOnly: true,
    })
    expect(ciCheck.inSync).toBe(true)
    expect(ciCheck.drifts).toEqual([])
  })
})
