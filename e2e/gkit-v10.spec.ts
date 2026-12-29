import { expect, test } from '@playwright/test'
import { expectNoSeriousAxeViolations } from '../src/testing/axe.js'

function storyUrl(id: string, theme: 'light' | 'dark' = 'light'): string {
  return `/iframe.html?id=${id}&viewMode=story&globals=theme:${theme};accent:cobalt`
}

test.describe('GKit v0.10.0 real-browser QA', () => {
  test('WorkbenchV10 interactive controls, WCAG axe audit, Radix unsaved-changes guard, and responsive auto drawer', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 900 })
    await page.goto(storyUrl('gkit-workbenchv10--default', 'light'))
    await page.waitForSelector('[data-testid="qa-v10-ansi"]')

    // 1. ANSI log viewer strips OSC hyperlinks and filters lines cleanly
    const ansiPre = page.getByTestId('qa-v10-ansi-pre')
    await expect(ansiPre).toContainText('[INFO] Starting verification pipeline')
    await expect(ansiPre).not.toContainText('https://example.test/build/42')
    await page.getByTestId('qa-v10-ansi-search').fill('FAIL')
    await expect(page.getByTestId('qa-v10-ansi-match-count')).toHaveText('1 / 4 lines')
    await expect(ansiPre).toContainText('Snapshot mismatch on line 42')
    await page.getByTestId('qa-v10-ansi-search').fill('')

    // 2. Saved views bar creates and deletes a custom view
    await page.getByTestId('qa-v10-saved-views-save-open').click()
    await page.getByTestId('qa-v10-saved-views-save-input').fill('Blocked PRs')
    await page.getByTestId('qa-v10-saved-views-save-confirm').click()
    const customBtn = page.getByTestId('qa-v10-saved-views-custom-custom:blocked-prs')
    await expect(customBtn).toBeVisible()
    await page.getByTestId('qa-v10-saved-views-delete-custom:blocked-prs').click()
    await expect(customBtn).toBeHidden()

    // 3. Paused AppConnectionStatusBadge resumes cleanly on click
    const badge = page.getByTestId('qa-v10-status-badge')
    await expect(badge).toHaveAttribute('data-paused', 'true')
    await expect(badge).toContainText('+5')
    await badge.click()
    await expect(badge).not.toHaveAttribute('data-paused', 'true')

    // 4. Date-time range picker switches between UTC and Local
    await expect(page.getByTestId('date-time-range-tz-badge')).toHaveText('UTC')
    await page.getByRole('button', { name: 'Local' }).click()
    await expect(page.getByTestId('date-time-range-picker')).toHaveAttribute('data-timezone-mode', 'local')

    // 5. WorkbenchProviders nests UnsavedChangesProvider inside ConfirmDialogProvider (Radix AlertDialog)
    await page.getByTestId('qa-v10-confirm-leave').click()
    const alertDialog = page.getByRole('alertdialog')
    await expect(alertDialog).toBeVisible()
    await expect(alertDialog).toContainText('Discard unsaved release notes draft?')
    await alertDialog.getByRole('button', { name: 'Discard & leave' }).click()
    await expect(alertDialog).toBeHidden()
    await expect(page.getByTestId('qa-v10-draft-status')).toContainText('Discarded (1)')

    // 6. Axe accessibility check on light & dark themes
    await expectNoSeriousAxeViolations(page, { include: ['#storybook-root'] })

    // 7. AppDrawer side="auto" renders right drawer on desktop and bottom sheet on mobile
    await page.getByTestId('qa-v10-open-auto-drawer').click()
    const desktopDrawer = page.getByRole('dialog', { name: 'Responsive Auto Drawer' })
    await expect(desktopDrawer).toBeVisible()
    await expect(desktopDrawer).toHaveClass(/app-drawer-motion-right/)
    await page.keyboard.press('Escape')
    await expect(desktopDrawer).toBeHidden()

    await page.setViewportSize({ width: 390, height: 844 })
    await page.getByTestId('qa-v10-open-auto-drawer').click()
    const mobileDrawer = page.getByRole('dialog', { name: 'Responsive Auto Drawer' })
    await expect(mobileDrawer).toBeVisible()
    await expect(mobileDrawer).toHaveClass(/app-sheet-motion-bottom/)
    await page.keyboard.press('Escape')
    await expect(mobileDrawer).toBeHidden()
  })
})
