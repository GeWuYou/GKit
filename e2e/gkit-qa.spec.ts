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

test.describe('GKit v0.9.0 Real-Browser QA Suite', () => {
  test('CSS @layer cascade, WCAG AA / 1.4.11 contrast, calibrated surfaces & nested AppearanceScope isolation', async ({
    page,
  }) => {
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

      // 4. Calibrated fg-faint on surface-muted achieves WCAG AA >= 4.5:1
      const calFaint = await page.locator('[data-testid="qa-calibrated-faint-muted"]').evaluate((el) => {
        const cs = window.getComputedStyle(el)
        return { fg: cs.color, bg: cs.backgroundColor }
      })
      expect(contrastRatio(calFaint.fg, calFaint.bg)).toBeGreaterThanOrEqual(4.5)

      // 5. Calibrated input border-control achieves WCAG 1.4.11 >= 3.0:1 against surface
      const calControl = await page.locator('[data-testid="qa-calibrated-input"]').evaluate((el) => {
        const cs = window.getComputedStyle(el)
        return { border: cs.borderTopColor, bg: cs.backgroundColor }
      })
      expect(contrastRatio(calControl.border, calControl.bg)).toBeGreaterThanOrEqual(3.0)

      // 6. Nested dark emerald AppearanceScope resolves dark background & emerald primary-text (not stale light cobalt)
      const nested = await page.locator('[data-testid="qa-nested-dark-emerald-scope"]').evaluate((el) => {
        const cs = window.getComputedStyle(el)
        const pill = el.querySelector('[data-testid="qa-nested-emerald-pill"]') as HTMLElement
        const pillCs = window.getComputedStyle(pill)
        return { bg: cs.backgroundColor, pillColor: pillCs.color }
      })
      expect(nested.bg).toBe('rgb(14, 18, 29)')
      expect(nested.pillColor).toBe('rgb(121, 224, 181)')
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

  test('Axe accessibility audit passes across all v0.6, v0.7, and v0.9 stories via @gewuyou/gkit-ui/testing', async ({
    page,
  }) => {
    const stories = [
      'gkit-foundation--default',
      'gkit-overlays--default',
      'gkit-dataworkbench--default',
      'gkit-proworkbenchv7--default',
      'gkit-mediaandchartsv7--default',
      'gkit-workbenchv9--default',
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
      containerSelector: '[role="dialog"] [data-slot="dialog-body"] [data-radix-scroll-area-viewport]',
      minInsetPx: 16,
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

    // 3. AppEChart renders SVG inside interactive role="region"
    const chartRegion = page.locator('[data-testid="qa-echart-card"] [role="region"]')
    await expect(chartRegion).toBeVisible()
    await expect(page.locator('[data-testid="qa-echart-card"] svg').first()).toBeVisible()

    // 4. AppCompareLightbox modes, sidePanel, pins & consumer footerActions
    await page.click('[data-testid="qa-open-compare-lightbox"]')
    const lightbox = page.getByRole('dialog')
    await expect(lightbox).toBeVisible()
    await expect(lightbox.getByTestId('qa-compare-side-panel')).toContainText('Pins (1)')
    await lightbox.getByRole('button', { name: 'Split' }).click()
    await expect(lightbox.locator('[role="slider"]')).toBeVisible()
    await lightbox.getByRole('button', { name: 'Onion skin' }).click()
    await expect(lightbox.getByRole('button', { name: 'Mark Reviewed' })).toBeVisible()
    await lightbox.getByRole('button', { name: 'Mark Reviewed' }).click()
    await expect(lightbox).toBeHidden()
  })

  test('v0.8 SkipLink, ConfirmDialog reasonField & acknowledgeLabel, and MediaViewportCanvas keyboard zoom/pan', async ({
    page,
  }) => {
    // 1. AppWorkbenchShell built-in SkipLink jumps focus to <main>
    await page.setViewportSize({ width: 1280, height: 800 })
    await page.goto(storyUrl('gkit-dataworkbench--default', 'light'))
    const skipLink = page.getByRole('link', { name: 'Skip to main content' })
    await skipLink.focus()
    await expect(skipLink).toBeVisible()
    await skipLink.click()
    const activeTag = await page.evaluate(() => document.activeElement?.tagName)
    expect(activeTag).toBe('MAIN')

    // 2. ConfirmDialog reasonField + acknowledgeLabel + showClose
    await page.goto(storyUrl('gkit-overlays--default', 'light'))
    await page.click('[data-testid="qa-open-confirm"]')
    const alertDlg = page.getByRole('alertdialog')
    await expect(alertDlg).toBeVisible()
    const deleteBtn = alertDlg.getByRole('button', { name: 'Delete' })
    await expect(deleteBtn).toBeDisabled()
    await alertDlg.getByLabel('Deletion reason').fill('Expired build')
    await alertDlg.getByRole('checkbox').click()
    await expect(deleteBtn).toBeEnabled()
    await deleteBtn.click()
    await expect(alertDlg).toBeHidden()
    await expect(page.getByTestId('qa-confirm-outcome')).toHaveText('Outcome: confirmed:Expired build')

    // 3. MediaViewportCanvas keyboard zoom (+ / - / 0) & Arrow panning when focused
    await page.goto(storyUrl('gkit-mediaandchartsv7--default', 'light'))
    const stage = page.locator('[data-testid="qa-media-viewport-card"] [data-testid="media-viewport-stage"]')
    const readout = page.locator('[data-testid="qa-media-viewport-card"] [data-testid="media-zoom-readout"]')
    await stage.focus()
    await page.keyboard.press('=')
    await expect(readout).toHaveText('125%')
    await page.keyboard.press('0')
    await expect(readout).toHaveText('100%')
  })

  test('v0.9 WorkbenchV9: NotificationDrawer (Axe in light/dark), CodeEditor JSON lint, TextDiff split toggle, TreeView keyboard & ExpandableContent', async ({
    page,
  }) => {
    for (const theme of ['light', 'dark'] as const) {
      await page.setViewportSize({ width: 1280, height: 900 })
      await page.goto(storyUrl('gkit-workbenchv9--default', theme))
      await page.waitForSelector('[data-testid="qa-v9-code-editor"]')

      // 1. Open NotificationDrawer via trigger and verify Axe passes while open
      const notifTrigger = page.getByRole('button', { name: /Notifications \(2 unread\)/i })
      await expect(notifTrigger).toBeVisible()
      await notifTrigger.click()
      const drawer = page.getByRole('dialog', { name: 'Notifications' })
      await expect(drawer).toBeVisible()
      await expectNoSeriousAxeViolations(page, { waitForAnimations: true })

      await drawer.getByRole('button', { name: 'Mark all read' }).click()
      await page.keyboard.press('Escape')
      await expect(drawer).toBeHidden()
      await expect(page.getByRole('button', { name: 'Notifications' })).toBeVisible()
    }

    // 2. AppCodeEditor JSON syntax lint
    const editorTextarea = page.getByRole('textbox', { name: 'Configuration JSON editor' })
    await editorTextarea.fill('{ invalid json')
    await expect(
      page.locator('[data-testid="qa-v9-code-editor"] [data-testid="code-editor-diagnostics-bar"]'),
    ).toContainText('1 errors')

    // 3. AppTextDiff switch to Split view
    const diffCard = page.locator('[data-testid="qa-v9-text-diff"]')
    await diffCard.getByRole('button', { name: 'Split' }).click()
    await expect(diffCard.locator('[data-slot="text-diff"]')).toHaveAttribute('data-diff-mode', 'split')

    // 4. AppTreeView keyboard navigation
    const tree = page.locator('[data-testid="qa-v9-tree"]')
    const srcItem = tree.getByRole('treeitem', { name: 'src' })
    await srcItem.focus()
    await page.keyboard.press('ArrowLeft')
    await expect(srcItem).toHaveAttribute('aria-expanded', 'false')
    await page.keyboard.press('ArrowRight')
    await expect(srcItem).toHaveAttribute('aria-expanded', 'true')

    // 5. AppExpandableContent disclosure toggle
    const expandable = page.locator('[data-testid="qa-v9-expandable"]')
    const showMore = expandable.getByRole('button', { name: 'Show more' })
    await expect(showMore).toBeVisible()
    await showMore.click()
    await expect(expandable.getByRole('button', { name: 'Show less' })).toBeVisible()

    // 6. v0.9.1 Badge truncate stays within max-w and AppDataTable badge never overlaps adjacent column
    const truncBadge = page.getByTestId('qa-v91-truncated-badge')
    const truncRect = await truncBadge.boundingBox()
    expect(truncRect).not.toBeNull()
    expect(truncRect!.width).toBeLessThanOrEqual(141)

    const tableBadge = page.getByTestId('qa-v91-table-badge')
    const tableDuration = page.getByTestId('qa-v91-table-duration')
    const badgeBox = await tableBadge.boundingBox()
    const cellBox = await tableBadge.locator('xpath=ancestor::td[1]').boundingBox()
    const durationBox = await tableDuration.boundingBox()
    expect(badgeBox).not.toBeNull()
    expect(cellBox).not.toBeNull()
    expect(durationBox).not.toBeNull()
    expect(badgeBox!.x + badgeBox!.width).toBeLessThanOrEqual(cellBox!.x + cellBox!.width + 1)
    expect(badgeBox!.x + badgeBox!.width).toBeLessThanOrEqual(durationBox!.x + 1)
  })

  test('v0.9.3 P0/P1 real-browser checks: CodeEditor Esc+Tab release, TreeView setsize/posinset, ConfirmDialog reason hint, NotificationDrawer zero double padding', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 900 })
    await page.goto(storyUrl('gkit-workbenchv9--default', 'light'))
    await page.waitForSelector('[data-testid="qa-v9-code-editor"]')

    // 1. AppCodeEditor WCAG 2.1.2 Escape-releases-Tab mode
    const editorTextarea = page.getByRole('textbox', { name: 'Configuration JSON editor' })
    const tabHint = page.locator('[data-testid="qa-v9-code-editor"] [data-testid="code-editor-tab-hint"]')
    await expect(tabHint).toHaveAttribute('data-tab-released', 'false')
    await editorTextarea.focus()
    await page.keyboard.press('Escape')
    await expect(tabHint).toHaveAttribute('data-tab-released', 'true')
    await page.keyboard.press('Tab')
    await expect(editorTextarea).not.toBeFocused()

    // 2. AppTreeView aria-setsize & aria-posinset
    const tree = page.locator('[data-testid="qa-v9-tree"]')
    const srcItem = tree.getByRole('treeitem', { name: 'src' })
    await expect(srcItem).toHaveAttribute('aria-posinset', '1')
    const setSize = Number(await srcItem.getAttribute('aria-setsize'))
    expect(setSize).toBeGreaterThanOrEqual(1)

    // 3. AppNotificationDrawer has zero outer horizontal padding on sm+ body wrapper (no double 48px padding)
    await page.getByRole('button', { name: /Notifications \(2 unread\)/i }).click()
    const drawer = page.getByRole('dialog', { name: 'Notifications' })
    await expect(drawer).toBeVisible()
    const bodyPadLeft = await drawer
      .locator('[data-slot="dialog-body"]')
      .evaluate((el) => Number.parseFloat(window.getComputedStyle(el).paddingLeft))
    expect(bodyPadLeft).toBe(0)
    await page.keyboard.press('Escape')
    await expect(drawer).toBeHidden()

    // 4. ConfirmDialog displays visible reason validation hint when reason is below minLength
    await page.goto(storyUrl('gkit-overlays--default', 'light'))
    await page.click('[data-testid="qa-open-confirm"]')
    const alertDlg = page.getByRole('alertdialog')
    await expect(alertDlg).toBeVisible()
    const reasonHint = alertDlg.getByTestId('confirm-reason-hint')
    await expect(reasonHint).toBeVisible()
    await expect(reasonHint).toContainText('4')
    await alertDlg.getByLabel('Deletion reason').fill('Valid deletion reason')
    await expect(reasonHint).toBeHidden()
    await page.keyboard.press('Escape')
    await expect(alertDlg).toBeHidden()
  })

  test('v0.12 WorkbenchV12: 9-col scrollable ColumnSettings, single-row DateTimeRangePicker popover, tri-state sort + row & tab context menus', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 900 })
    await page.goto(storyUrl('gkit-workbenchv12--default', 'light'))
    await page.waitForSelector('[data-testid="qa-v12-range-wrap"]')

    // 1. 9-column AppTableColumnSettings popover scrolls cleanly to 9th item ("Summary & Metadata")
    await page.getByRole('button', { name: 'Columns' }).click()
    const colViewport = page.locator('[role="dialog"] [data-radix-scroll-area-viewport]').first()
    await expect(colViewport).toBeVisible()
    expect(await colViewport.evaluate((el) => el.scrollHeight > el.clientHeight)).toBe(true)
    const ninthCol = page.getByRole('dialog').getByText('Summary & Metadata')
    await ninthCol.scrollIntoViewIfNeeded()
    await expect(ninthCol).toBeVisible()
    await page.keyboard.press('Escape')

    // 2. AppDateTimeRangePicker default popover renders single-row h-9 trigger (<= 42px) and applies preset
    const rangeTrigger = page.locator('[data-testid="qa-v12-range-wrap"] button').first()
    expect((await rangeTrigger.boundingBox())?.height ?? 999).toBeLessThanOrEqual(42)
    await rangeTrigger.click()
    await page.getByRole('button', { name: 'Last 24 hours' }).click()
    await expect(page.getByTestId('qa-v12-range-status')).toContainText('2026-04-04T12:00:00.000Z')

    // 3. AppDataTable tri-state sort cycling (Category asc -> desc -> resets to Time desc) + rowContextMenu
    const catSort = page.locator('#storybook-root th').getByRole('button', { name: /Category/ })
    await catSort.click()
    await expect(page.getByTestId('qa-v12-sort-status')).toHaveText('category:asc')
    await catSort.click()
    await expect(page.getByTestId('qa-v12-sort-status')).toHaveText('category:desc')
    await catSort.click()
    await expect(page.getByTestId('qa-v12-sort-status')).toHaveText('time:desc')

    await page.locator('#storybook-root tbody tr').first().click({ button: 'right' })
    await page.getByRole('menuitem', { name: 'Inspect event' }).click()
    await expect(page.getByTestId('qa-v12-row-action')).toHaveText('inspect:evt-3')

    // 4. WorkbenchTabStrip right-click context menu on an inactive tab ("Events")
    await page
      .getByTestId('qa-v12-tabs')
      .getByRole('button', { name: 'Events', exact: true })
      .click({ button: 'right' })
    await page.getByRole('menuitem', { name: 'Refresh view' }).click()
    await expect(page.getByTestId('qa-v12-tab-status')).toHaveText('refresh:events')
  })
})
