import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { checkI18nGovernance, collectReferencedI18nKeys } from '../src/checks/index.js'

const tempDirs: string[] = []

function makeTempProject(files: Record<string, string>): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gkit-i18n-unused-'))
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

describe('i18nUnused: method-call receiver chains', () => {
  it('records both callee and receiver chains for single and chained string methods', () => {
    const { keys } = collectReferencedI18nKeys(
      'src/Settings.tsx',
      `
        export function Settings({ t, v }: { t: any; v: string }) {
          const single = t.settings.updates.sidecarDriftDesc.replace('{x}', v)
          const chained = t.a.b.replace('{x}', v).replace('{y}', v).trim().toLowerCase()
          const splitCall = t.a.csvList.split(',')[0].trim()
          const optionalCall = t.a.optionalDesc?.replace('{x}', v)
          const bracketCall = t['a']['bracketDesc']['replace']('{x}', v)
          const fnEntry = t.formatters.count(3)
          const fnEntryChained = t.formatters.banner(3).trim()
          const inlineCond = (v ? t.inline.first : t.inline.second).replace('{x}', v)
          const inlineNullish = (t.inline.fallback ?? '').trim()
          return { single, chained, splitCall, optionalCall, bracketCall, fnEntry, fnEntryChained, inlineCond, inlineNullish }
        }
      `,
    )

    expect(keys.has('settings.updates.sidecarDriftDesc')).toBe(true)
    expect(keys.has('settings.updates.sidecarDriftDesc.replace')).toBe(true)
    expect(keys.has('a.b')).toBe(true)
    expect(keys.has('a.csvList')).toBe(true)
    expect(keys.has('a.optionalDesc')).toBe(true)
    expect(keys.has('a.bracketDesc')).toBe(true)
    expect(keys.has('formatters.count')).toBe(true)
    expect(keys.has('formatters.banner')).toBe(true)
    expect(keys.has('inline.first')).toBe(true)
    expect(keys.has('inline.second')).toBe(true)
    expect(keys.has('inline.fallback')).toBe(true)
  })
})

describe('i18nUnused: intra-file sub-object alias tracking', () => {
  it('resolves direct, let-reassigned, transitive (up to depth 8), destructured, dynamic, and conditional/logical aliases', () => {
    const { keys, prefixes } = collectReferencedI18nKeys(
      'src/UpdatesPanel.tsx',
      `
        export function UpdatesPanel({ t, cond, keyName }: { t: any; cond: boolean; keyName: string }) {
          // Direct const & let aliases + method calls on alias
          const u = t.settings.updates
          const ver = u.sidecarVersion
          const desc = u.sidecarDriftDesc.replace('{x}', '1').replace('{y}', '2')
          let m = t.settings.maintenance
          const maintTitle = m.title

          // Let reassignment across branches
          let branch
          if (cond) {
            branch = t.branchA
          } else {
            branch = t.branchB
          }
          const branchTitle = branch.heading

          // Transitive re-aliasing (2-step and full 8-step depth)
          const a = t.settings
          const b = a.updates
          const transitive = b.sidecarChannel

          const d0 = t.deep
          const d1 = d0.s1
          const d2 = d1.s2
          const d3 = d2.s3
          const d4 = d3.s4
          const d5 = d4.s5
          const d6 = d5.s6
          const d7 = d6.s7
          const deepLeaf = d7.leaf

          // Destructuring from alias (shorthand, renamed, nested, destructured sub-object alias, rest)
          const { sidecarSynced, sidecarRenamed: localRenamed, ...rest } = u
          const fromRest = rest.sidecarRest
          const { updates: { nestedLeaf } } = a
          const { updates: updatesSub } = a
          const fromDestructuredSub = updatesSub.fromSub

          // Dynamic element access on alias
          const dynDirect = u[keyName]
          const dynTransitive = b[keyName]

          // Conditional & logical initializers
          const condSub = cond ? t.condA : t.condB
          const condLabel = condSub.label
          const condDyn = condSub[keyName]
          const orSub = t.orA || t.orB
          const orLabel = orSub.label
          const nullishSub = t.nullA ?? t.nullB
          const nullishLabel = nullishSub.label
          const andSub = cond && t.andTarget
          const andLabel = andSub ? andSub.label : ''
          const maybeSub = cond ? t.maybeTarget : undefined
          const maybeLabel = maybeSub?.label

          return {
            ver, desc, maintTitle, branchTitle, transitive, deepLeaf,
            sidecarSynced, localRenamed, fromRest, nestedLeaf, fromDestructuredSub,
            dynDirect, dynTransitive, condLabel, condDyn, orLabel, nullishLabel, andLabel, maybeLabel,
          }
        }
      `,
    )

    expect(keys.has('settings.updates.sidecarVersion')).toBe(true)
    expect(keys.has('settings.updates.sidecarDriftDesc')).toBe(true)
    expect(keys.has('settings.maintenance.title')).toBe(true)
    expect(keys.has('branchA.heading')).toBe(true)
    expect(keys.has('branchB.heading')).toBe(true)
    expect(keys.has('settings.updates.sidecarChannel')).toBe(true)
    expect(keys.has('deep.s1.s2.s3.s4.s5.s6.s7.leaf')).toBe(true)
    expect(keys.has('settings.updates.sidecarSynced')).toBe(true)
    expect(keys.has('settings.updates.sidecarRenamed')).toBe(true)
    expect(keys.has('settings.updates.sidecarRest')).toBe(true)
    expect(keys.has('settings.updates.nestedLeaf')).toBe(true)
    expect(keys.has('settings.updates.fromSub')).toBe(true)
    expect(keys.has('condA.label')).toBe(true)
    expect(keys.has('condB.label')).toBe(true)
    expect(keys.has('orA.label')).toBe(true)
    expect(keys.has('orB.label')).toBe(true)
    expect(keys.has('nullA.label')).toBe(true)
    expect(keys.has('nullB.label')).toBe(true)
    expect(keys.has('andTarget.label')).toBe(true)
    expect(keys.has('maybeTarget.label')).toBe(true)

    expect(prefixes.has('settings.updates.')).toBe(true)
    expect(prefixes.has('condA.')).toBe(true)
    expect(prefixes.has('condB.')).toBe(true)
  })

  it('handles cyclic aliases safely without infinite recursion', () => {
    const { keys } = collectReferencedI18nKeys(
      'src/Cyclic.tsx',
      `
        export function Cyclic() {
          const a = b.x
          const b = a.y
          return a.leaf
        }
      `,
    )
    expect(keys.has('leaf')).toBe(true)
  })

  it('preserves BUILT_IN_GLOBAL_ROOTS exclusion across calls, aliases, destructuring, and dynamic access', () => {
    const { keys, prefixes } = collectReferencedI18nKeys(
      'src/Globals.tsx',
      `
        export function Globals(key: string) {
          const href1 = window.location.href.replace('http', 'https').trim()
          const loc = window.location
          const href2 = loc.href.replace('a', 'b')
          const { pathname } = loc
          const ls = window.localStorage
          const raw = ls[key]
          const max = Math.max(1, 2)
          return { href1, href2, pathname, raw, max }
        }
      `,
    )

    expect(keys.has('location.href')).toBe(false)
    expect(keys.has('location.pathname')).toBe(false)
    expect(keys.has('Math.max')).toBe(false)
    expect(prefixes.has('localStorage.')).toBe(false)
  })

  it('isolates aliases per lexical scope and still flags genuinely unused keys in checkI18nGovernance', () => {
    const root = makeTempProject({
      'src/locales/zh-CN.ts': `
        export const zhCN = {
          settings: {
            updates: {
              sidecarVersion: '版本',
              sidecarSynced: '已同步',
              sidecarDriftDesc: '偏移 {current} -> {expected}',
              genuinelyUnused: '未使用更新文案',
            },
            profile: {
              displayName: '显示名称',
              unusedProfile: '未使用资料文案',
            },
          },
          condA: { label: '选项甲', deadA: '未用甲' },
          condB: { label: '选项乙', deadB: '未用乙' },
          dynMap: { alpha: '阿尔法', beta: '贝塔' },
          location: { href: '链接' },
          orphanTopLevel: '完全孤立',
        } as const
      `,
      'src/locales/en.ts': `
        export const en = {
          settings: {
            updates: {
              sidecarVersion: 'Version',
              sidecarSynced: 'Synced',
              sidecarDriftDesc: 'Drift {current} -> {expected}',
              genuinelyUnused: 'Unused update copy',
            },
            profile: {
              displayName: 'Display name',
              unusedProfile: 'Unused profile copy',
            },
          },
          condA: { label: 'Option A', deadA: 'Unused A' },
          condB: { label: 'Option B', deadB: 'Unused B' },
          dynMap: { alpha: 'Alpha', beta: 'Beta' },
          location: { href: 'Link' },
          orphanTopLevel: 'Completely orphaned',
        } as const
      `,
      'src/pages/SettingsPage.tsx': `
        export function UpdatesCard({ t, cond, dynKey }: { t: any; cond: boolean; dynKey: string }) {
          const s = t.settings
          const u = s.updates
          const { sidecarSynced } = u
          const drift = u.sidecarDriftDesc.replace('{current}', '1').replace('{expected}', '2')
          const chosen = cond ? t.condA : t.condB
          const d = t.dynMap
          const dynVal = d[dynKey]
          const loc = window.location
          const _ignoreGlobal = loc.href.replace('a', 'b')
          return <div>{u.sidecarVersion}{sidecarSynced}{drift}{chosen.label}{dynVal}{_ignoreGlobal}</div>
        }

        export function ProfileCard({ t }: { t: any }) {
          const u = t.settings.profile
          return <div>{u.displayName}</div>
        }

        export function ShadowedParam(u: { genuinelyUnused: string }) {
          return <span>{u.genuinelyUnused}</span>
        }
      `,
    })

    const violations = checkI18nGovernance(root, { checkUnusedKeys: true })
    const unusedMessages = violations.filter((v) => v.rule === 'i18n-unused-key').map((v) => v.message)

    // Zero false positives for used keys (calls, aliases, transitive, destructured, conditional, dynamic)
    expect(unusedMessages.some((m) => m.includes('"settings.updates.sidecarVersion"'))).toBe(false)
    expect(unusedMessages.some((m) => m.includes('"settings.updates.sidecarSynced"'))).toBe(false)
    expect(unusedMessages.some((m) => m.includes('"settings.updates.sidecarDriftDesc"'))).toBe(false)
    expect(unusedMessages.some((m) => m.includes('"settings.profile.displayName"'))).toBe(false)
    expect(unusedMessages.some((m) => m.includes('"condA.label"'))).toBe(false)
    expect(unusedMessages.some((m) => m.includes('"condB.label"'))).toBe(false)
    expect(unusedMessages.some((m) => m.includes('"dynMap.alpha"'))).toBe(false)
    expect(unusedMessages.some((m) => m.includes('"dynMap.beta"'))).toBe(false)

    // Genuinely unused keys MUST still be flagged (including shadowed param & built-in global lookalike)
    expect(unusedMessages.some((m) => m.includes('"settings.updates.genuinelyUnused"'))).toBe(true)
    expect(unusedMessages.some((m) => m.includes('"settings.profile.unusedProfile"'))).toBe(true)
    expect(unusedMessages.some((m) => m.includes('"condA.deadA"'))).toBe(true)
    expect(unusedMessages.some((m) => m.includes('"condB.deadB"'))).toBe(true)
    expect(unusedMessages.some((m) => m.includes('"location.href"'))).toBe(true)
    expect(unusedMessages.some((m) => m.includes('"orphanTopLevel"'))).toBe(true)
    expect(unusedMessages).toHaveLength(6)
  })
})
