import fs from 'node:fs'
import path from 'node:path'
import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { checkA11yFile } from '../src/checks/index.js'
import {
  AppStageProgress,
  AppStatCard,
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  TooltipProvider,
} from '../src/index.js'

const FOUR_STAGE_STEPS = [
  { key: 'prepare', label: 'Preparing release' },
  { key: 'download', label: 'Downloading package' },
  { key: 'verify', label: 'Verifying checksum' },
  { key: 'restart', label: 'Restarting service' },
] as const

describe('GKit v0.5.0 Gold Shimmer, AppStatCard, AppStageProgress, and Sticky Dialog', () => {
  it('defines light/dark gold shimmer tokens and reduced-motion static fallback in stylesheets', () => {
    const root = path.resolve(import.meta.dirname, '..')
    const tokensCss = fs.readFileSync(path.join(root, 'src/styles/tokens.css'), 'utf8')
    const stylesCss = fs.readFileSync(path.join(root, 'src/styles/styles.css'), 'utf8')
    const keyframesCss = fs.readFileSync(path.join(root, 'src/styles/keyframes.css'), 'utf8')

    for (const token of ['--app-gold-start', '--app-gold-mid', '--app-gold-end', '--app-gold-text']) {
      expect(tokensCss.match(new RegExp(token, 'g'))?.length).toBeGreaterThanOrEqual(2)
    }

    expect(stylesCss).toContain("@import './keyframes.css';")
    expect(keyframesCss).toContain('@keyframes app-gold-sheen')
    expect(stylesCss).toContain('.app-text-gold-shimmer')
    expect(stylesCss).toContain('color: var(--app-gold-text);')
    expect(stylesCss.split('\n').length).toBeLessThanOrEqual(500)
  })

  it('guards overflow and supports gold-shimmer emphasis, valueClassName, and valueTooltip in AppStatCard', () => {
    const { container } = render(
      <TooltipProvider>
        <AppStatCard
          label="Release"
          value="v0.5.0"
          valueEmphasis="gold-shimmer"
          valueClassName="tracking-wide"
          valueTooltip="Latest available build"
          mono
        />
        <AppStatCard
          layout="inline"
          label="Build"
          value="2026.12"
          valueEmphasis="gold-shimmer"
          valueClassName="uppercase"
        />
      </TooltipProvider>,
    )

    const cards = Array.from(container.children)
    expect(cards).toHaveLength(2)
    for (const card of cards) {
      expect(card.className).toContain('overflow-hidden')
    }

    const releaseValue = screen.getByText('v0.5.0')
    expect(releaseValue).toHaveAttribute('data-emphasis', 'gold-shimmer')
    expect(releaseValue.className).toContain('app-text-gold-shimmer')
    expect(releaseValue.className).toContain('tracking-wide')
    expect(releaseValue.className).toContain('font-mono')
    expect(releaseValue.parentElement).toHaveAttribute('tabindex', '0')

    const inlineValue = screen.getByText('2026.12')
    expect(inlineValue).toHaveAttribute('data-emphasis', 'gold-shimmer')
    expect(inlineValue.className).toContain('app-text-gold-shimmer')
    expect(inlineValue.className).toContain('uppercase')

    // Ensure AppStatCard never mounts a nested TooltipProvider
    const statCardSrc = fs.readFileSync(
      path.resolve(import.meta.dirname, '..', 'src/components/ui/AppStatCard.tsx'),
      'utf8',
    )
    expect(
      checkA11yFile('src/components/ui/AppStatCard.tsx', statCardSrc, { forbidNestedTooltipProvider: true }),
    ).toEqual([])
  })

  it('renders AppStageProgress semantic surface tones, failed/warning steps, 2-col 4-step grid, and break-words description', () => {
    const { container, rerender } = render(
      <AppStageProgress
        title="Self-update"
        status="running"
        steps={FOUR_STAGE_STEPS}
        activeStepKey="download"
        description="https://example.invalid/very-long-unbroken-release-artifact-url-segment"
      />,
    )

    const root = container.firstElementChild as HTMLElement
    expect(root).toHaveAttribute('data-status', 'running')
    expect(root.className).toContain('border-[var(--app-primary-border)]')
    expect(root.className).toContain('bg-[var(--app-primary-soft)]/70')

    const grid = container.querySelector('.grid') as HTMLElement
    expect(grid.className).toContain('grid-cols-1')
    expect(grid.className).toContain('sm:grid-cols-2')
    expect(grid.className).not.toContain('sm:grid-cols-4')

    const stepNodes = Array.from(container.querySelectorAll('[data-step-state]'))
    expect(stepNodes.map((n) => n.getAttribute('data-step-state'))).toEqual(['done', 'active', 'pending', 'pending'])

    const desc = screen.getByText('https://example.invalid/very-long-unbroken-release-artifact-url-segment')
    expect(desc.className).toContain('break-words')

    rerender(<AppStageProgress title="Self-update" status="succeeded" steps={FOUR_STAGE_STEPS} />)
    expect(container.firstElementChild).toHaveAttribute('data-status', 'succeeded')
    expect(container.firstElementChild?.className).toContain('border-[var(--app-success-border)]')
    expect(
      Array.from(container.querySelectorAll('[data-step-state]')).map((n) => n.getAttribute('data-step-state')),
    ).toEqual(['done', 'done', 'done', 'done'])

    rerender(
      <AppStageProgress
        title="Self-update"
        status="warning"
        steps={FOUR_STAGE_STEPS}
        failedStepKey="verify"
        completedStepKeys={['prepare']}
      />,
    )
    expect(container.firstElementChild).toHaveAttribute('data-status', 'warning')
    expect(container.firstElementChild?.className).toContain('border-[var(--app-warning-border)]')
    expect(
      Array.from(container.querySelectorAll('[data-step-state]')).map((n) => n.getAttribute('data-step-state')),
    ).toEqual(['done', 'done', 'warning', 'pending'])

    rerender(<AppStageProgress title="Self-update" status="failed" steps={FOUR_STAGE_STEPS} failedStepKey="download" />)
    expect(container.firstElementChild).toHaveAttribute('data-status', 'failed')
    expect(container.firstElementChild?.className).toContain('border-[var(--app-danger-border)]')
    const failedSteps = Array.from(container.querySelectorAll('[data-step-state]'))
    expect(failedSteps.map((n) => n.getAttribute('data-step-state'))).toEqual(['done', 'failed', 'pending', 'pending'])
    expect(failedSteps[1]?.className).toContain('border-[var(--app-danger-border)]')
    expect(failedSteps[1]?.className).toContain('text-[var(--app-danger)]')
  })

  it('supports sticky DialogHeader, DialogBody scroll region, and sticky DialogFooter while keeping scrollable default', () => {
    const { rerender } = render(
      <Dialog open onOpenChange={() => {}}>
        <DialogContent scrollable={false} size="xl">
          <DialogHeader sticky>
            <DialogTitle>Sticky Dialog</DialogTitle>
            <DialogDescription>Pinned header and footer</DialogDescription>
          </DialogHeader>
          <DialogBody viewportClassName="space-y-4">
            <div data-testid="sticky-body-content">Scrollable body content</div>
          </DialogBody>
          <DialogFooter sticky>
            <button type="button">Close</button>
          </DialogFooter>
        </DialogContent>
      </Dialog>,
    )

    const dialog = screen.getByRole('dialog')
    const header = dialog.querySelector('[data-sticky="true"]') as HTMLElement
    expect(header.className).toContain('shrink-0')
    expect(header.className).toContain('border-b')
    expect(header.className).toContain('pr-14')

    const body = dialog.querySelector('[data-slot="dialog-body"]') as HTMLElement
    expect(body.className).toContain('flex-1')
    expect(body.className).toContain('min-h-0')
    expect(screen.getByTestId('sticky-body-content')).toBeInTheDocument()

    const stickyRegions = dialog.querySelectorAll('[data-sticky="true"]')
    expect(stickyRegions).toHaveLength(2)
    const footer = stickyRegions[1] as HTMLElement
    expect(footer.className).toContain('shrink-0')
    expect(footer.className).toContain('border-t')
    expect(footer.className).toContain('mt-0')

    // Backward-compatible default scrollable={true}
    rerender(
      <Dialog open onOpenChange={() => {}}>
        <DialogContent size="md">
          <DialogHeader>
            <DialogTitle>Classic Dialog</DialogTitle>
          </DialogHeader>
          <DialogFooter>
            <button type="button">OK</button>
          </DialogFooter>
        </DialogContent>
      </Dialog>,
    )

    const classicDialog = screen.getByRole('dialog')
    expect(classicDialog.querySelectorAll('[data-sticky="true"]')).toHaveLength(0)
    expect(classicDialog.querySelector('[data-radix-scroll-area-viewport]')).toBeInTheDocument()
  })
})
