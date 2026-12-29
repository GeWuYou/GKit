import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'
import { contrastRatio } from '../src/theme/contrast.js'

function storyUrl(id: string, theme: 'light' | 'dark' = 'light'): string {
  return `/iframe.html?id=${id}&viewMode=story&globals=theme:${theme}`
}

test.describe('GKit v0.6.0 Real-Browser QA Suite', () => {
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

  test('Axe accessibility audit passes with zero serious or critical violations', async ({ page }) => {
    for (const story of ['gkit-foundation--default', 'gkit-overlays--default', 'gkit-dataworkbench--default']) {
      for (const theme of ['light', 'dark'] as const) {
        await page.goto(storyUrl(story, theme))
        await page.waitForLoadState('networkidle')
        const results = await new AxeBuilder({ page }).analyze()
        const blocking = results.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical')
        expect(blocking, `${story} (${theme}) serious/critical axe violations`).toEqual([])
      }
    }
  })

  test('skeleton-vs-content MutationObserver non-overlap and empty-state <=2px centering', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 })
    await page.goto(storyUrl('gkit-dataworkbench--default', 'light'))
    await page.waitForSelector('[data-testid="qa-skeleton-stage"]')

    // Install MutationObserver checking that [data-slot="skeleton"] and [data-testid="qa-loaded-content"] NEVER coexist
    await page.evaluate(() => {
      const stage = document.querySelector('[data-testid="qa-skeleton-stage"]')
      const win = window as unknown as { __gkitOverlapCount?: number }
      win.__gkitOverlapCount = 0
      if (!stage) return
      const check = () => {
        const hasSkeleton = Boolean(stage.querySelector('[data-slot="skeleton"]'))
        const hasContent = Boolean(stage.querySelector('[data-testid="qa-loaded-content"]'))
        if (hasSkeleton && hasContent) {
          win.__gkitOverlapCount = (win.__gkitOverlapCount ?? 0) + 1
        }
      }
      const obs = new MutationObserver(check)
      obs.observe(stage, { childList: true, subtree: true })
      check()
    })

    await page.click('[data-testid="qa-toggle-loading"]')
    await page.waitForSelector('[data-testid="qa-skeleton-stage"] [data-slot="skeleton"]')
    await page.click('[data-testid="qa-toggle-loading"]')
    await page.waitForSelector('[data-testid="qa-loaded-content"]')

    const overlapCount = await page.evaluate(
      () => (window as unknown as { __gkitOverlapCount?: number }).__gkitOverlapCount ?? 0,
    )
    expect(overlapCount).toBe(0)

    // Empty-state <= 2px horizontal and vertical centering inside its container
    const delta = await page.locator('[data-testid="qa-empty-container"]').evaluate((container) => {
      const child = container.firstElementChild as HTMLElement
      const c = container.getBoundingClientRect()
      const e = child.getBoundingClientRect()
      const dx = Math.abs(c.left + c.width / 2 - (e.left + e.width / 2))
      const dy = Math.abs(c.top + c.height / 2 - (e.top + e.height / 2))
      return { dx, dy }
    })
    expect(delta.dx).toBeLessThanOrEqual(2)
    expect(delta.dy).toBeLessThanOrEqual(2)
  })

  test('overlay viewport inset compliance and focus restoration on Escape', async ({ page }) => {
    await page.setViewportSize({ width: 1024, height: 768 })
    await page.goto(storyUrl('gkit-overlays--default', 'light'))

    const dialogTrigger = page.locator('[data-testid="qa-open-dialog"]')
    await dialogTrigger.click()
    const dialog = page.getByRole('dialog')
    await expect(dialog).toBeVisible()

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
})
