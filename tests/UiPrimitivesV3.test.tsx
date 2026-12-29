import { useState } from 'react'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { Sparkles } from 'lucide-react'
import {
  AppAppearanceMenu,
  AppCodeBlock,
  AppCommandPalette,
  AppConnectionStatusBadge,
  AppErrorBoundary,
  AppFormValidationFeedback,
  AppLocaleMenu,
  AppResponsivePage,
  AppSegmentedControl,
  AppStageProgress,
  AppStatCard,
  AppTagInput,
  AppToastBanner,
  CardTitle,
  Dialog,
  DialogContent,
  DialogTitle,
  EmptyState,
  Textarea,
  TooltipProvider,
  WorkbenchUiProvider,
  useCommandPaletteShortcut,
  useMediaQuery,
} from '../src/index.js'

function ThrowBoom({ shouldThrow }: { shouldThrow: boolean }) {
  if (shouldThrow) throw new Error('Simulated crash')
  return <div>Healthy content</div>
}

function ShortcutHarness({ onOpen }: { onOpen: () => void }) {
  useCommandPaletteShortcut(onOpen)
  return <div>Shortcut active</div>
}

function MediaQueryHarness({ query }: { query: string }) {
  const matches = useMediaQuery(query, true)
  return <div data-testid="mq-result">{String(matches)}</div>
}

function TagInputHarness() {
  const [tags, setTags] = useState<string[]>(['head'])
  return (
    <AppTagInput
      label="Occluded by"
      value={tags}
      onChange={setTags}
      suggestions={['head', 'hair_front', 'body']}
      maxTags={3}
    />
  )
}

describe('GKit v0.3.0 UI Primitives & Aruhaia Ports', () => {
  it('supports semantic DialogContent size variants without width-locking', () => {
    render(
      <Dialog open onOpenChange={() => {}}>
        <DialogContent size="5xl">
          <DialogTitle>Wide Modal</DialogTitle>
          <div>Modal content</div>
        </DialogContent>
      </Dialog>,
    )
    const dialog = screen.getByRole('dialog')
    expect(dialog.className).toContain('sm:max-w-5xl')
    expect(dialog.className).not.toContain('34rem')
  })

  it('renders upgraded EmptyState variants and CardTitle heading levels', () => {
    const { rerender } = render(
      <div>
        <CardTitle as="h2">Section H2</CardTitle>
        <EmptyState
          size="lg"
          tone="primary"
          reserve
          icon={Sparkles}
          title="No manifests yet"
          description="Create a starter manifest to run automated QA."
          action={<button type="button">Create sample</button>}
          secondaryAction={<button type="button">View observed</button>}
          hint={<code>gforge observe</code>}
        />
        <Textarea aria-label="Review notes" placeholder="Enter notes" />
      </div>,
    )

    expect(screen.getByRole('heading', { level: 2, name: 'Section H2' })).toBeInTheDocument()
    expect(screen.getByText('No manifests yet')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Create sample' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'View observed' })).toBeInTheDocument()
    expect(screen.getByText('gforge observe')).toBeInTheDocument()
    expect(screen.getByRole('textbox', { name: 'Review notes' })).toBeInTheDocument()

    rerender(<EmptyState minimal title="Nothing here" />)
    expect(screen.getByText('Nothing here')).toBeInTheDocument()
  })

  it('renders AppToastBanner and dismisses on click or Escape', () => {
    const onDismiss = vi.fn()
    render(<AppToastBanner toast={{ id: 1, kind: 'success', text: 'Saved!' }} onDismiss={onDismiss} />)
    const status = screen.getByRole('status')
    expect(status).toHaveTextContent('Saved!')
    fireEvent.keyDown(status, { key: 'Escape' })
    expect(onDismiss).toHaveBeenCalledTimes(1)
  })

  it('renders AppAppearanceMenu, AppLocaleMenu, and AppConnectionStatusBadge', async () => {
    const onTheme = vi.fn()
    const onAccent = vi.fn()
    const onLocale = vi.fn()
    const onReconnect = vi.fn()

    render(
      <WorkbenchUiProvider locale="en">
        <TooltipProvider>
          <AppAppearanceMenu theme="light" onThemeChange={onTheme} accent="cobalt" onAccentChange={onAccent} />
          <AppLocaleMenu
            locale="en"
            options={[
              { value: 'en', label: 'English' },
              { value: 'zh-CN', label: '简体中文' },
            ]}
            onLocaleChange={onLocale}
            label="Language"
          />
          <AppConnectionStatusBadge
            status="disconnected"
            label="Offline"
            tooltip="Click to reconnect"
            reconnectAriaLabel="Reconnect"
            onReconnect={onReconnect}
          />
        </TooltipProvider>
      </WorkbenchUiProvider>,
    )

    fireEvent.click(screen.getByRole('button', { name: 'Appearance' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Dark' }))
    expect(onTheme).toHaveBeenCalledWith('dark')
    fireEvent.click(screen.getByRole('button', { name: 'Sakura' }))
    expect(onAccent).toHaveBeenCalledWith('sakura')

    fireEvent.click(screen.getByTestId('realtime-status-badge'))
    expect(onReconnect).toHaveBeenCalledTimes(1)
  })

  it('supports keyboard navigation in AppCommandPalette and Cmd/Ctrl+K shortcut', () => {
    const onOpen = vi.fn()
    const onSelectFirst = vi.fn()
    const onSelectSecond = vi.fn()

    render(
      <div>
        <ShortcutHarness onOpen={onOpen} />
        <AppCommandPalette
          open
          onOpenChange={() => {}}
          items={[
            { id: '1', group: 'Nav', label: 'Palette Lab', onSelect: onSelectFirst },
            { id: '2', group: 'Nav', label: 'Doctor', onSelect: onSelectSecond },
          ]}
        />
      </div>,
    )

    fireEvent.keyDown(window, { ctrlKey: true, key: 'k' })
    expect(onOpen).toHaveBeenCalledTimes(1)

    const search = screen.getByRole('combobox')
    fireEvent.keyDown(search, { key: 'ArrowDown' })
    fireEvent.keyDown(search, { key: 'Enter' })
    expect(onSelectSecond).toHaveBeenCalledTimes(1)
  })

  it('renders AppSegmentedControl, AppStageProgress, AppStatCard, and AppErrorBoundary', () => {
    const onMode = vi.fn()
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {})

    render(
      <div>
        <AppSegmentedControl
          value="vfx"
          onValueChange={onMode}
          scrollable
          options={[
            { value: 'vfx', label: 'VFX' },
            { value: 'observed', label: 'Observed', count: 12 },
          ]}
        />
        <AppStageProgress
          title="Updating"
          badge="v0.3.0"
          status="running"
          activeStepKey="apply"
          steps={[
            { key: 'apply', label: 'Applying' },
            { key: 'restart', label: 'Restarting' },
          ]}
          description="Downloading release..."
        />
        <AppStatCard label="Daemon PID" value="4201" mono />
        <AppErrorBoundary>
          <ThrowBoom shouldThrow />
        </AppErrorBoundary>
      </div>,
    )

    fireEvent.click(screen.getByRole('button', { name: /Observed/ }))
    expect(onMode).toHaveBeenCalledWith('observed')
    expect(screen.getByText('Updating')).toBeInTheDocument()
    expect(screen.getByText('4201')).toBeInTheDocument()
    expect(screen.getByText('Simulated crash')).toBeInTheDocument()

    errSpy.mockRestore()
  })

  it('renders Aruhaia-ported AppCodeBlock, AppFormValidationFeedback, AppResponsivePage, AppTagInput, and useMediaQuery', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText },
      configurable: true,
    })

    render(
      <WorkbenchUiProvider locale="en">
        <TooltipProvider>
          <AppResponsivePage measure="content" header={<h1>Page Title</h1>}>
            <AppCodeBlock code="gforge observe --json" scrollable />
            <div>
              <input id="target-field" />
              <AppFormValidationFeedback error="Workspace path is required" fieldId="target-field" />
            </div>
            <TagInputHarness />
            <MediaQueryHarness query="(min-width: 1024px)" />
          </AppResponsivePage>
        </TooltipProvider>
      </WorkbenchUiProvider>,
    )

    fireEvent.click(screen.getByRole('button', { name: 'Copy code' }))
    await waitFor(() => expect(writeText).toHaveBeenCalledWith('gforge observe --json'))

    // Click validation link focuses target field
    fireEvent.click(screen.getByRole('link', { name: 'Workspace path is required' }))
    expect(document.activeElement).toBe(document.getElementById('target-field'))

    // Tag input: add via suggestion, block duplicate, add via Enter, remove
    fireEvent.click(screen.getByRole('button', { name: 'hair_front' }))
    expect(screen.getByRole('button', { name: 'Remove hair_front' })).toBeInTheDocument()

    const tagBox = screen.getByRole('textbox', { name: 'Occluded by' })
    fireEvent.change(tagBox, { target: { value: 'head' } })
    fireEvent.keyDown(tagBox, { key: 'Enter' })
    expect(screen.getByText('Tag already exists')).toHaveAttribute('role', 'alert')

    fireEvent.change(tagBox, { target: { value: 'cloak' } })
    fireEvent.keyDown(tagBox, { key: 'Enter' })
    expect(screen.getByRole('button', { name: 'Remove cloak' })).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Remove head' }))
    expect(screen.queryByRole('button', { name: 'Remove head' })).toBeNull()

    expect(screen.getByTestId('mq-result')).toBeInTheDocument()
  })
})
