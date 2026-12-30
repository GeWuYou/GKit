import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { checkAiSyncGovernance } from '../src/checks/aiSync.js'
import { checkButtonLayoutFile } from '../src/checks/buttonLayout.js'
import { checkComponentAdoptionFile } from '../src/checks/componentAdoption.js'
import { checkResponsivePageFile } from '../src/checks/responsive.js'
import { auditSelectLayoutSource } from '../src/checks/selectLayout.js'
import { checkSkeletonGovernance } from '../src/checks/skeleton.js'
import { evaluateSkeletonCoverageFindings } from '../src/testing/geometry.js'

const tempDirs: string[] = []

function makeTempDir(prefix: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix))
  tempDirs.push(dir)
  return dir
}

afterEach(() => {
  while (tempDirs.length > 0) {
    fs.rmSync(tempDirs.pop()!, { recursive: true, force: true })
  }
})

describe('Wave 2 Governance Checks & Geometry Audits', () => {
  it('detects direct @radix-ui imports, hand-rolled overlays, duplicate helpers, overlay inset issues, and opt-in raw form elements', () => {
    const badSource = `
      import * as DialogPrimitive from '@radix-ui/react-dialog'
      export function formatBytes(n: number) { return String(n) }
      export function BrokenView() {
        return (
          <div>
            <div className="fixed inset-0 z-50 bg-black/50" />
            <AppScrollArea className="max-h-60"><div /></AppScrollArea>
            <DialogBody className="p-0"><div /></DialogBody>
            <button type="button">Raw</button>
          </div>
        )
      }
    `
    const findings = checkComponentAdoptionFile('src/modules/orders/BrokenView.tsx', badSource, {
      forbidRawFormElements: true,
    })
    const rules = findings.map((f) => f.rule)
    expect(rules).toContain('no-direct-radix-import')
    expect(rules).toContain('no-handrolled-overlay')
    expect(rules).toContain('no-duplicate-gkit-helper')
    expect(rules).toContain('overlay-inset-required')
    expect(rules).toContain('no-raw-form-elements')
    expect(findings.filter((f) => f.rule === 'overlay-inset-required').length).toBe(2)

    const cleanSource = `
      import { AppScrollArea, DialogBody, Button } from '@gewuyou/gkit-ui'
      export function CleanView() {
        return (
          <DialogBody className="p-0">
            <div className="px-4">
              <AppScrollArea viewportClassName="max-h-60"><Button>Ok</Button></AppScrollArea>
            </div>
          </DialogBody>
        )
      }
    `
    expect(
      checkComponentAdoptionFile('src/modules/orders/CleanView.tsx', cleanSource, {
        forbidRawFormElements: true,
      }),
    ).toEqual([])
  })

  it('enforces ai-sync governance when opted in and stays silent when disabled', () => {
    const dir = makeTempDir('gkit-aisync-check-')
    expect(checkAiSyncGovernance(dir)).toEqual([])

    fs.writeFileSync(
      path.join(dir, 'package.json'),
      JSON.stringify({ dependencies: { '@gewuyou/gkit-ui': '0.12.0' } }),
      'utf8',
    )
    const drifts = checkAiSyncGovernance(dir, {
      enabled: true,
      offline: true,
      agentsFile: 'AGENTS.md',
      skillsDir: '.agents/skills',
      aiDir: undefined,
    })
    expect(drifts.length).toBeGreaterThan(0)
    expect(drifts[0]!.rule).toBe('ai-sync-drift')
  })

  it('catches inlineSize min(100%, ...) intrinsic collapse in selectLayout', () => {
    const src = `
      export function Filter() {
        return <AppSelect layout="compact" style={{ inlineSize: 'min(100%, 220px)' }} options={[]} value="" onValueChange={() => {}} />
      }
    `
    const findings = auditSelectLayoutSource(src, 'src/modules/demo/Filter.tsx')
    expect(findings.some((f) => f.rule === 'unbounded-inline-style')).toBe(true)
  })

  it('catches nested AppResponsivePage containers and forbidden sub-route mounts', () => {
    const nested = `
      export function NestedPage() {
        return (
          <AppResponsivePage measure="wide">
            <AppResponsivePage measure="content"><div /></AppResponsivePage>
          </AppResponsivePage>
        )
      }
    `
    const findings = checkResponsivePageFile('src/modules/demo/NestedPage.tsx', nested)
    expect(findings.some((f) => f.rule === 'responsive-nested-page-container')).toBe(true)

    const subRoute = `export function SubTab() { return <AppResponsivePage measure="content"><div /></AppResponsivePage> }`
    const subFindings = checkResponsivePageFile('src/modules/account/SubTab.tsx', subRoute, {
      forbidEntryInPaths: ['src/modules/account/SubTab.tsx'],
    })
    expect(subFindings.some((f) => f.rule === 'responsive-nested-page-container')).toBe(true)
  })

  it('flags contradictory data-action-layout="content" with w-full stretch in buttonLayout', () => {
    const src = `export function Actions() { return <Button data-action-layout="content" className="w-full">Save</Button> }`
    const findings = checkButtonLayoutFile('src/modules/demo/Actions.tsx', src)
    expect(findings.length).toBe(1)
    expect(findings[0]!.message).toContain('data-action-layout="content"')
  })

  it('validates expected loading regions and paired skeleton/content phases in skeleton governance', () => {
    const dir = makeTempDir('gkit-skel-region-')
    fs.mkdirSync(path.join(dir, 'src', 'modules', 'feed'), { recursive: true })
    fs.writeFileSync(
      path.join(dir, 'src', 'modules', 'feed', 'Feed.tsx'),
      `export function Feed({ loading }: { loading: boolean }) {
        return loading
          ? <div data-loading-region="feed-list" data-loading-phase="skeleton"><Skeleton /></div>
          : <div>done</div>
      }`,
      'utf8',
    )
    const findings = checkSkeletonGovernance(dir, {
      expectedRegions: ['feed-list', 'sidebar-summary'],
      checkPhasePairing: true,
    })
    expect(findings.some((f) => f.rule === 'skeleton-region-unpaired')).toBe(true)
    expect(findings.some((f) => f.rule === 'skeleton-region-missing')).toBe(true)
  })

  it('evaluates skeleton vertical coverage ratio and space-between fake fill', () => {
    const lowCoverage = evaluateSkeletonCoverageFindings({
      containerHeight: 400,
      skeletonCount: 2,
      skeletonSpanHeight: 160,
      usesSpaceBetween: true,
      minVerticalCoverageRatio: 0.8,
      forbidSpaceBetweenFakeFill: true,
    })
    expect(lowCoverage.length).toBe(2)

    const goodCoverage = evaluateSkeletonCoverageFindings({
      containerHeight: 400,
      skeletonCount: 6,
      skeletonSpanHeight: 360,
      usesSpaceBetween: false,
      minVerticalCoverageRatio: 0.8,
      forbidSpaceBetweenFakeFill: true,
    })
    expect(goodCoverage).toEqual([])
  })
})
