import { expect, test } from '@playwright/test'
import { contrastRatio } from '../src/theme/contrast.js'
import {
  BrowserEvidenceReporter,
  emptyStateGeometryFindings,
  expectNoSeriousAxeViolations,
  overlayInsetAudit,
  skeletonGeometryAudit,
} from '../src/testing/index.js'

function storyUrl(id: string, theme: 'light' | 'dark' = 'light'): string {
  return `/iframe.html?id=${id}&viewMode=story&globals=theme:${theme}`
}

test.describe('GKit v0.7.0 Real-Browser QA Suite', () => {
  test('CSS @layer cascade, WCAG AA contrast, and calibrated neutral surface contract', async ({ page }) => {
    for (const theme of ['light', 'dark'] as const) {
      await page.goto(storyUrl('gkit-foundation--default', theme))
      await page.waitForSelector('[data-testid="qa-layer-override-card"]')

      // 1. Tailwind utility classes override @layer components (.app-surface-card)
      const layerStyles = await page.locator('[data-testid="qa-layer-override-card"]').evaluate((el) => {
        const cs = window.getComputedStyle(el)
        return { borderRadius: cs.borderRadius, paddingTop: cs.paddingTop }
      })
      expect(layerStyles.borderRadius).toBe('0px')
      expect(Number.parseFloat(layerStyles.paddingTop)).toBeGreaterThanOrEqual(30)

      // 2. WCAG AA contrast on dangerSolid button (--app-on-danger on --app-danger)
      const dangerColors = await page.locator('[data-testid="qa-danger-solid"]').evaluate((el) => {
        const cs = window.getComputedStyle(el)
        return { fg: cs.color, bg: cs.backgroundColor }
      })
      expect(contrastRatio(dangerColors.fg, dangerColors.bg)).toBeGreaterThanOrEqual(4.5)

      // 3. Calibrated neutral surface disables radial washes and resolves D65 achromatic grays
      const calibrated = await page.locator('[data-testid="qa-calibrated-scope"]').evaluate((el) => {
        const cs = window.getComputedStyle(el)
        return { bgImage: cs.backgroundImage, bgColor: cs.backgroundColor }
      })
      expect(calibrated.bgImage).toBe('none')
      const rgbMatch = calibrated.bgColor.match(/rgb\((\d+),\s*(\d+),\s*(\d+)\)/)
      expect(rgbMatch).not.toBeNull()
      if (rgbMatch) {
        expect(rgbMatch[1]).toBe(rgbMatch[2])
        expect(rgbMatch[2]).toBe(rgbMatch[3])
      }
    }
  })

  test('360px-1536px zero horizontal overflow and 200% zoom safety', async ({ page }) => {
    for (const width of [360, 480, 768, 1024, 1280, 1536]) {
      await page.setViewportSize({ width, height: 800 })
      await page.goto(storyUrl('gkit-foundation--default', 'light'))
      await page.waitForSelector('[data-testid="qa-layer-override-card"]')
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
      expect(overflow, `overflow at ${width}px`).toBeLessThanOrEqual(1)
    }

    // 200% zoom equivalence (640px CSS viewport at 2x text scale)
    await page.setViewportSize({ width: 640, height: 720 })
    await page.goto(storyUrl('gkit-foundation--default', 'light'))
    await page.waitForSelector('[data-testid="qa-layer-override-card"]')
    const zoomOverflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
    expect(zoomOverflow).toBeLessThanOrEqual(1)
  })

  test('reducedMotion and forcedColors media queries apply cleanly', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce', forcedColors: 'active' })
    await page.goto(storyUrl('gkit-foundation--default', 'dark'))
    await page.waitForSelector('[data-testid="qa-layer-override-card"]')
    const reduced = await page.evaluate(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches)
    expect(reduced).toBe(true)
  })

  test('Axe accessibility audit passes across all v0.6 and v0.7 stories via @gewuyou/gkit-ui/testing', async ({
    page,
  }) => {
    const stories = [
      'gkit-foundation--default',
      'gkit-overlays--default',
      'gkit-dataworkbench--default',
      'gkit-proworkbenchv7--default',
      'gkit-mediaandchartsv7--default',
    ]
    for (const story of stories) {
      for (const theme of ['light', 'dark'] as const) {
        await page.setViewportSize({ width: 1280, height: 900 })
        await page.goto(storyUrl(story, theme))
        await page.waitForLoadState('networkidle')
        await expectNoSeriousAxeViolations(page, { waitForAnimations: true })
      }
    }
  })

  test('skeleton-vs-content audit, empty-state geometry, and evidence reporter via @gewuyou/gkit-ui/testing', async ({
    page,
  }, testInfo) => {
    const reporter = new BrowserEvidenceReporter(testInfo)
    await page.setViewportSize({ width: 1280, height: 900 })
    await page.goto(storyUrl('gkit-dataworkbench--default', 'light'))
    await page.waitForSelector('[data-testid="qa-skeleton-stage"]')

    await page.click('[data-testid="qa-toggle-loading"]')
    await page.waitForSelector('[data-testid="qa-skeleton-stage"] [data-slot="skeleton"]')

    const audit = await skeletonGeometryAudit(page, {
      regionSelector: '[data-testid="qa-skeleton-stage"]',
      contentSelector: '[data-testid="qa-loaded-content"]',
      release: async () => {
        await page.click('[data-testid="qa-toggle-loading"]')
      },
    })
    expect(audit.coexisted).toBe(false)
    expect(audit.after.contentCount).toBeGreaterThan(0)
    await reporter.captureGeometry('skeleton-audit', {
      coexisted: audit.coexisted,
      widthDriftPx: audit.widthDriftPx,
    })

    const rects = await page.locator('[data-testid="qa-empty-container"]').evaluate((container) => {
      const child = container.firstElementChild as HTMLElement
      const c = container.getBoundingClientRect()
      const e = child.getBoundingClientRect()
      return {
        viewport: { left: c.left, top: c.top, width: c.width, height: c.height },
        content: { left: e.left, top: e.top, width: e.width, height: e.height },
      }
    })
    expect(emptyStateGeometryFindings(rects.viewport, rects.content)).toEqual([])
    const summary = await reporter.flushSummary()
    expect(summary.summary?.count).toBe(1)
  })

  test('overlay viewport inset compliance and focus restoration on Escape', async ({ page }) => {
    await page.setViewportSize({ width: 1024, height: 768 })
    await page.goto(storyUrl('gkit-overlays--default', 'light'))

    const dialogTrigger = page.locator('[data-testid="qa-open-dialog"]')
    await dialogTrigger.click()
    const dialog = page.getByRole('dialog')
    await expect(dialog).toBeVisible()

    const insetResult = await overlayInsetAudit(page, {
      containerSelector: '[role="dialog"]',
      minInsetPx: 0,
    })
    expect(insetResult.findings).toEqual([])

    const box = await dialog.boundingBox()
    expect(box).not.toBeNull()
    if (box) {
      expect(box.x).toBeGreaterThanOrEqual(0)
      expect(box.y).toBeGreaterThanOrEqual(0)
      expect(box.x + box.width).toBeLessThanOrEqual(1024)
      expect(box.y + box.height).toBeLessThanOrEqual(768)
    }

    await page.keyboard.press('Escape')
    await expect(dialog).toBeHidden()
    await expect(dialogTrigger).toBeFocused()

    const drawerTrigger = page.locator('[data-testid="qa-open-drawer"]')
    await drawerTrigger.click()
    const drawer = page.getByRole('dialog')
    await expect(drawer).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(drawer).toBeHidden()
    await expect(drawerTrigger).toBeFocused()
  })

  test('v0.7 ProWorkbench: SplitPane resize, AdaptiveFilter overflow editor & chip jump, Combobox, ReleaseUpdateDialog', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1400, height: 900 })
    await page.goto(storyUrl('gkit-proworkbenchv7--default', 'light'))
    await page.waitForSelector('[data-testid="qa-split-stage"]')

    // 1. ResizableSplitPane keyboard resize updates aria-valuenow
    const separator = page.getByRole('separator').first()
    await expect(separator).toBeVisible()
    const beforeVal = Number(await separator.getAttribute('aria-valuenow'))
    await separator.focus()
    await page.keyboard.press('ArrowRight')
    const afterVal = Number(await separator.getAttribute('aria-valuenow'))
    expect(afterVal).not.toBe(beforeVal)

    // 2. AppAdaptiveFilterToolbar: 2-step overflow editor (>=4 overflow) & editable chip jump
    const overflowBtn = page.locator('[data-testid="qa-adaptive-filter-wrap"] button[aria-haspopup="dialog"]').first()
    await expect(overflowBtn).toBeVisible()
    await overflowBtn.click()
    const filterMenu = page.getByRole('menu').first()
    await expect(filterMenu).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(filterMenu).toBeHidden()

    // Click editable applied filter chip ("Region: US East") to jump directly to Step 2 editor
    const regionChipBtn = page.locator('[data-filter-chip="region"] button').first()
    await expect(regionChipBtn).toBeVisible()
    await regionChipBtn.click()
    await expect(page.getByRole('dialog', { name: 'Workbench filters' })).toContainText('Region')
    await page.keyboard.press('Escape')
    await page.keyboard.press('Escape')
    await expect(page.getByRole('dialog', { name: 'Workbench filters' })).toBeHidden()

    // 3. AppCombobox keyboard search and selection
    const combobox = page.getByRole('combobox', { name: 'Pipeline selector' })
    await combobox.click()
    const listbox = page.getByRole('listbox')
    await expect(listbox).toBeVisible()
    await page.getByRole('option', { name: /Beta Pipeline/i }).click()
    await expect(page.locator('[data-testid="qa-right-inspector"]')).toContainText('Pipeline: beta')

    // 4. AppReleaseUpdateDialog with multi-link AppReleaseNotes and "+N more lines" disclosure
    await page.click('[data-testid="qa-open-release-dialog"]')
    const updateDialog = page.getByRole('dialog')
    await expect(updateDialog).toBeVisible()
    await expect(updateDialog.getByRole('link', { name: 'Pro Workbench Docs' })).toBeVisible()
    await expect(updateDialog.getByRole('link', { name: 'API Guide' })).toBeVisible()
    const bareLink = updateDialog.getByRole('link', { name: 'https://example.com/migration/v07' })
    await expect(bareLink).toBeVisible()
    await expect(bareLink).toHaveAttribute('href', 'https://example.com/migration/v07')
    const moreBtn = updateDialog.getByRole('button', { name: /\+\d+ more lines/i })
    await expect(moreBtn).toBeVisible()
    await moreBtn.click()
    await expect(updateDialog).toContainText('Improvement #14')
    await page.keyboard.press('Escape')
    await expect(updateDialog).toBeHidden()
  })

  test('v0.7 Media & Charts: MediaViewportCanvas zoom, SplitCurtainCompare, CompareLightbox, AppEChart', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 900 })
    await page.goto(storyUrl('gkit-mediaandchartsv7--default', 'light'))
    await page.waitForSelector('[data-testid="qa-media-viewport-card"]')

    // 1. MediaViewportCanvas zoom button updates zoom readout
    const viewportCard = page.locator('[data-testid="qa-media-viewport-card"]')
    await expect(viewportCard).toContainText('100%')
    await viewportCard.getByRole('button', { name: 'Zoom in' }).click()
    await expect(viewportCard).toContainText('125%')
    await viewportCard.getByRole('button', { name: 'Fit' }).click()

    // 2. SplitCurtainCompare keyboard slider adjustment
    const curtainSlider = page.locator('[data-testid="qa-split-curtain-card"] [role="slider"]')
    await expect(curtainSlider).toHaveAttribute('aria-valuenow', '50')
    await curtainSlider.focus()
    await page.keyboard.press('ArrowRight')
    const nextPct = Number(await curtainSlider.getAttribute('aria-valuenow'))
    expect(nextPct).toBeGreaterThan(50)

    // 3. AppEChart renders SVG
    await expect(page.locator('[data-testid="qa-echart-card"] svg').first()).toBeVisible()

    // 4. AppCompareLightbox modes & consumer footerActions
    await page.click('[data-testid="qa-open-compare-lightbox"]')
    const lightbox = page.getByRole('dialog')
    await expect(lightbox).toBeVisible()
    await lightbox.getByRole('button', { name: 'Split' }).click()
    await expect(lightbox.locator('[role="slider"]')).toBeVisible()
    await lightbox.getByRole('button', { name: 'Onion skin' }).click()
    await expect(lightbox.getByRole('button', { name: 'Mark Reviewed' })).toBeVisible()
    await lightbox.getByRole('button', { name: 'Mark Reviewed' }).click()
    await expect(lightbox).toBeHidden()
  })
})
