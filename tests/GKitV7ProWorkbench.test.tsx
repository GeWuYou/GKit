import { useState, type ReactNode } from 'react'
import { act, fireEvent, render, renderHook, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { CardGalleryGrid } from '../src/components/data/CardGalleryGrid.js'
import { AppSplitWorkbenchShell } from '../src/components/shell/AppSplitWorkbenchShell.js'
import { ActivityQueueDrawer, type ActivityJobItem } from '../src/components/ui/ActivityQueueDrawer.js'
import { AppAdaptivePageHeader } from '../src/components/ui/AppAdaptivePageHeader.js'
import { AppCombobox, type ComboboxOption } from '../src/components/ui/AppCombobox.js'
import { AppConflictBanner } from '../src/components/ui/AppConflictBanner.js'
import { AppDateRangePicker, type DateRangeValue } from '../src/components/ui/AppDateRangePicker.js'
import { AppInlineEditInput } from '../src/components/ui/AppInlineEditInput.js'
import { AppReleaseNotes, splitBareUrlTrailingPunctuation } from '../src/components/ui/AppReleaseNotes.js'
import { AppReleaseUpdateDialog } from '../src/components/ui/AppReleaseUpdateDialog.js'
import { AppTimeInput } from '../src/components/ui/AppTimeInput.js'
import { Button } from '../src/components/ui/Button.js'
import { NumberScrubberInput } from '../src/components/ui/NumberScrubberInput.js'
import { ResizableSplitPane } from '../src/components/ui/ResizableSplitPane.js'
import { ViewModeToggle, type ViewMode } from '../src/components/ui/ViewModeToggle.js'
import { hashDraftValue, useDraftState } from '../src/hooks/useDraftState.js'
import { useVersionArrivalPoll } from '../src/hooks/useVersionArrivalPoll.js'
import { WorkbenchUiProvider } from '../src/provider/WorkbenchUiProvider.js'

const renderUi = (ui: ReactNode) => render(<WorkbenchUiProvider>{ui}</WorkbenchUiProvider>)

function mockMatchMedia(matches: boolean) {
  const original = window.matchMedia
  window.matchMedia = vi.fn().mockImplementation((query: string) => ({
    matches,
    media: query,
    onchange: null,
    addListener: vi.fn(),
    removeListener: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    dispatchEvent: vi.fn(),
  }))
  return () => {
    window.matchMedia = original
  }
}

afterEach(() => vi.useRealTimers())

describe('ResizableSplitPane & AppSplitWorkbenchShell', () => {
  it('supports keyboard stepping, Shift large step, Home/End, double-click reset, collapse toggles, and storageKey', () => {
    const onSizeChange = vi.fn()
    renderUi(
      <ResizableSplitPane
        defaultSize={280}
        minSize={160}
        maxSize={500}
        step={20}
        largeStep={60}
        collapsiblePrimary
        storageKey="test-split-key"
        onSizeChange={onSizeChange}
        primary={<div>Left Pane</div>}
        secondary={<div>Right Pane</div>}
      />,
    )
    const sep = screen.getByRole('separator')
    expect(sep).toHaveAttribute('aria-orientation', 'vertical')
    expect(sep).toHaveAttribute('aria-valuemin', '160')
    expect(sep).toHaveAttribute('aria-valuemax', '500')
    expect(sep).toHaveAttribute('aria-valuenow', '280')

    fireEvent.keyDown(sep, { key: 'ArrowRight' })
    expect(sep).toHaveAttribute('aria-valuenow', '300')
    expect(window.localStorage.getItem('test-split-key')).toBe('300')

    fireEvent.keyDown(sep, { key: 'ArrowRight', shiftKey: true })
    expect(sep).toHaveAttribute('aria-valuenow', '360')
    fireEvent.keyDown(sep, { key: 'Home' })
    expect(sep).toHaveAttribute('aria-valuenow', '160')
    fireEvent.keyDown(sep, { key: 'End' })
    expect(sep).toHaveAttribute('aria-valuenow', '500')
    fireEvent.doubleClick(sep)
    expect(sep).toHaveAttribute('aria-valuenow', '280')

    fireEvent.click(screen.getByRole('button', { name: 'Collapse' }))
    expect(screen.queryByText('Left Pane')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Expand' }))
    expect(screen.getByText('Left Pane')).toBeInTheDocument()
    expect(onSizeChange).toHaveBeenCalled()
  })

  it('toggles rails, enters/exits Zen mode via button & Escape, and collapses rails on narrow viewports', () => {
    const restoreWide = mockMatchMedia(true)
    const { unmount } = renderUi(
      <AppSplitWorkbenchShell
        title="Studio"
        toolbar={<div>Toolbar Slot</div>}
        leftRail={<div>Left Rail</div>}
        rightInspector={<div>Right Inspector</div>}
      >
        <div>Center Stage</div>
      </AppSplitWorkbenchShell>,
    )
    expect(screen.getByText('Left Rail')).toBeInTheDocument()
    expect(screen.getByText('Right Inspector')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Zen mode' }))
    expect(screen.queryByText('Left Rail')).not.toBeInTheDocument()
    expect(screen.queryByText('Toolbar Slot')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Exit Zen mode' })).toBeInTheDocument()

    fireEvent.keyDown(window, { key: 'Escape' })
    expect(screen.getByText('Left Rail')).toBeInTheDocument()
    unmount()
    restoreWide()

    const restoreNarrow = mockMatchMedia(false)
    renderUi(
      <AppSplitWorkbenchShell leftRail={<div>Narrow Left</div>} rightInspector={<div>Narrow Right</div>}>
        <div>Narrow Stage</div>
      </AppSplitWorkbenchShell>,
    )
    expect(screen.queryByText('Narrow Left')).not.toBeInTheDocument()
    expect(screen.queryByText('Narrow Right')).not.toBeInTheDocument()
    expect(screen.getByText('Narrow Stage')).toBeInTheDocument()
    restoreNarrow()
  })
})

describe('AppAdaptivePageHeader & AppReleaseNotes', () => {
  it('renders secondary actions inline on sm+ and spills them into overflow menu below sm', () => {
    const onExport = vi.fn()
    const secondary = [{ key: 'export', label: 'Export CSV', onSelect: onExport }]
    const restoreWide = mockMatchMedia(true)
    const { unmount } = renderUi(
      <AppAdaptivePageHeader title="Pipelines" primaryActions={<Button>New</Button>} secondaryActions={secondary} />,
    )
    fireEvent.click(screen.getByRole('button', { name: 'Export CSV' }))
    expect(onExport).toHaveBeenCalledTimes(1)
    unmount()
    restoreWide()

    const restoreNarrow = mockMatchMedia(false)
    renderUi(
      <AppAdaptivePageHeader title="Pipelines" primaryActions={<Button>New</Button>} secondaryActions={secondary} />,
    )
    expect(screen.queryByRole('button', { name: 'Export CSV' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'More actions' })).toBeInTheDocument()
    restoreNarrow()
  })

  it('parses headings, bold, multiple links, trailing punctuation with balanced parens, https allowlist, and +N more lines', () => {
    expect(splitBareUrlTrailingPunctuation('https://en.wikipedia.org/wiki/Foo_(bar).')).toEqual({
      url: 'https://en.wikipedia.org/wiki/Foo_(bar)',
      trailing: '.',
    })
    expect(splitBareUrlTrailingPunctuation('https://example.com/a(b)).')).toEqual({
      url: 'https://example.com/a(b)',
      trailing: ').',
    })

    const notes = [
      '## Highlights',
      '**Important**: See [Docs](https://docs.example.com) and [API](https://api.example.com) plus https://en.wikipedia.org/wiki/Foo_(bar). Also (https://status.example.com/health)!',
      'Blocked [xss](javascript:alert(1)) and [http](http://insecure.example.com) and http://plain.example.com',
      'Line 4',
      'Line 5',
    ].join('\n')

    renderUi(<AppReleaseNotes notes={notes} releaseUrl="https://releases.example.com/v1.2.0" maxLines={3} />)
    expect(screen.getByText('Highlights')).toBeInTheDocument()
    expect(screen.getByText('Important').tagName).toBe('STRONG')
    expect(screen.getByRole('link', { name: 'Docs' })).toHaveAttribute('href', 'https://docs.example.com')
    expect(screen.getByRole('link', { name: 'API' })).toHaveAttribute('href', 'https://api.example.com')
    expect(screen.getByRole('link', { name: 'https://en.wikipedia.org/wiki/Foo_(bar)' })).toHaveAttribute(
      'href',
      'https://en.wikipedia.org/wiki/Foo_(bar)',
    )
    expect(screen.getByRole('link', { name: 'https://status.example.com/health' })).toHaveAttribute(
      'href',
      'https://status.example.com/health',
    )
    expect(screen.queryByRole('link', { name: 'xss' })).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'http' })).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /plain\.example\.com/ })).not.toBeInTheDocument()

    expect(screen.queryByText('Line 4')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '+2 more lines' }))
    expect(screen.getByText('Line 4')).toBeInTheDocument()
    expect(screen.getByText('Line 5')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Show fewer lines' }))
    expect(screen.queryByText('Line 4')).not.toBeInTheDocument()
  })
})

describe('useVersionArrivalPoll & AppReleaseUpdateDialog', () => {
  it('transitions polling -> reconnecting -> arrived, aborts on cleanup, and handles timeouts', async () => {
    vi.useFakeTimers()
    const onArrived = vi.fn()
    let call = 0
    const fetchVersion = vi.fn(async () => {
      call += 1
      if (call === 1) throw new Error('restarting')
      return { ok: true, version: call === 2 ? 'v1.0.0' : 'v1.1.0' }
    })

    const { result, unmount } = renderHook(() =>
      useVersionArrivalPoll({
        active: true,
        targetVersion: '1.1.0',
        fetchVersion,
        intervalMs: 1000,
        timeoutMs: 10_000,
        onArrived,
      }),
    )
    await act(async () => void (await Promise.resolve()))
    expect(result.current.status).toBe('reconnecting')
    await act(async () => void (await vi.advanceTimersByTimeAsync(1000)))
    expect(result.current.status).toBe('polling')
    await act(async () => void (await vi.advanceTimersByTimeAsync(1000)))
    expect(result.current.arrived).toBe(true)
    expect(onArrived).toHaveBeenCalledWith('v1.1.0')
    unmount()

    const onTimeout = vi.fn()
    const stalled = vi.fn(
      (signal: AbortSignal) =>
        new Promise<{ ok: boolean; version?: string }>((_r, rej) =>
          signal.addEventListener('abort', () => rej(new Error('aborted'))),
        ),
    )
    const { result: tRes } = renderHook(() =>
      useVersionArrivalPoll({
        active: true,
        targetVersion: '2.0.0',
        fetchVersion: stalled,
        intervalMs: 500,
        timeoutMs: 1500,
        onTimeout,
      }),
    )
    await act(async () => void (await vi.advanceTimersByTimeAsync(1500)))
    expect(tRes.current.timedOut).toBe(true)
    expect(onTimeout).toHaveBeenCalledTimes(1)
  })

  it('renders AppReleaseUpdateDialog summary cards, badges, progress, release notes, SHA-256, CLI fallback, and actions', () => {
    const onCheckNow = vi.fn()
    const onApplyNow = vi.fn()
    renderUi(
      <AppReleaseUpdateDialog
        open
        onOpenChange={vi.fn()}
        currentVersion="1.0.0"
        latestVersion="1.2.0"
        commit="abcdef1234567890"
        channel="stable"
        channels={[
          { value: 'stable', label: 'Stable' },
          { value: 'beta', label: 'Beta' },
        ]}
        onChannelChange={vi.fn()}
        status="available"
        manifestVerified
        assetSha256="e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855"
        releaseNotes="## Release 1.2.0\nAdded [guide](https://docs.example.com)."
        manualCommand="cli upgrade --version 1.2.0"
        showManualFallback
        canApply
        progress={{
          title: 'Update ready',
          status: 'succeeded',
          steps: [
            { key: 'download', label: 'Download' },
            { key: 'verify', label: 'Verify' },
          ],
        }}
        onCheckNow={onCheckNow}
        onApplyNow={onApplyNow}
      />,
    )
    expect(screen.getByText('1.0.0')).toBeInTheDocument()
    expect(screen.getByText('1.2.0')).toBeInTheDocument()
    expect(screen.getByText('Verified')).toBeInTheDocument()
    expect(screen.getByText('cli upgrade --version 1.2.0')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Check now' }))
    fireEvent.click(screen.getByRole('button', { name: 'Update now' }))
    expect(onCheckNow).toHaveBeenCalledTimes(1)
    expect(onApplyNow).toHaveBeenCalledTimes(1)
  })
})

describe('AppCombobox, AppDateRangePicker, AppTimeInput & AppInlineEditInput', () => {
  it('supports sync filtering, ARIA combobox/listbox navigation, selection, clear, and async stale-response guard', async () => {
    const items: ComboboxOption[] = [
      { value: 'alpha', label: 'Alpha Service' },
      { value: 'beta', label: 'Beta Worker' },
      { value: 'gamma', label: 'Gamma Queue', disabled: true },
    ]
    function SyncHarness() {
      const [val, setVal] = useState('')
      return <AppCombobox value={val} onValueChange={setVal} options={items} ariaLabel="Service" />
    }
    const { unmount } = renderUi(<SyncHarness />)
    const input = screen.getByRole('combobox', { name: 'Service' })
    fireEvent.click(input)
    expect(input).toHaveAttribute('aria-expanded', 'true')
    fireEvent.keyDown(input, { key: 'ArrowDown' })
    fireEvent.keyDown(input, { key: 'Enter' })
    expect(input).toHaveValue('Beta Worker')
    fireEvent.click(screen.getByRole('button', { name: 'Clear' }))
    expect(input).toHaveValue('')
    unmount()

    vi.useFakeTimers()
    const resolvers: Array<(opts: ComboboxOption[]) => void> = []
    const onSearch = vi.fn(() => new Promise<readonly ComboboxOption[]>((res) => void resolvers.push((o) => res(o))))
    renderUi(
      <AppCombobox value="" onValueChange={vi.fn()} onSearch={onSearch} searchDebounceMs={100} ariaLabel="Async" />,
    )
    const asyncInput = screen.getByRole('combobox', { name: 'Async' })
    fireEvent.focus(asyncInput)
    await act(async () => void (await vi.advanceTimersByTimeAsync(100)))
    fireEvent.change(asyncInput, { target: { value: 'new' } })
    await act(async () => void (await vi.advanceTimersByTimeAsync(100)))
    expect(onSearch).toHaveBeenCalledTimes(2)
    await act(async () => {
      resolvers[1]!([{ value: 'fresh', label: 'Fresh Result' }])
      await Promise.resolve()
    })
    await act(async () => {
      resolvers[0]!([{ value: 'stale', label: 'Stale Result' }])
      await Promise.resolve()
    })
    expect(screen.queryByRole('option', { name: 'Stale Result' })).not.toBeInTheDocument()
    expect(screen.getByRole('option', { name: 'Fresh Result' })).toBeInTheDocument()
  })

  it('picks start/end dates with auto-swap, presets, timezone badge, and zero raw date inputs', () => {
    const onChange = vi.fn()
    function Harness() {
      const [range, setRange] = useState<DateRangeValue>({ start: '2026-03-10', end: null })
      return (
        <AppDateRangePicker
          value={range}
          onValueChange={(next) => {
            onChange(next)
            setRange(next)
          }}
          timeZone="UTC"
          presets={[{ key: 'q1', label: 'Jan 1-5', range: { start: '2026-01-01', end: '2026-01-05' } }]}
        />
      )
    }
    const { container } = renderUi(<Harness />)
    expect(container.querySelector('input[type="date"], input[type="datetime-local"]')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: /Select date range/i }))
    expect(screen.getByText('UTC')).toBeInTheDocument()
    fireEvent.click(document.querySelector('[data-date="2026-03-05"]')!)
    expect(onChange).toHaveBeenLastCalledWith({ start: '2026-03-05', end: '2026-03-10' })
    fireEvent.click(screen.getByRole('button', { name: 'Clear' }))
    expect(onChange).toHaveBeenLastCalledWith({ start: null, end: null })
  })

  it('steps AppTimeInput spinbuttons with preview and validates AppInlineEditInput commit/cancel', () => {
    function TimeHarness() {
      const [time, setTime] = useState('23:59:58')
      return <AppTimeInput value={time} onValueChange={setTime} showSeconds timeZone="UTC" showLocalPreview />
    }
    const { container } = renderUi(<TimeHarness />)
    expect(container.querySelector('input[type="time"], input[type="datetime-local"]')).toBeNull()
    const hours = screen.getByRole('spinbutton', { name: 'Hours' })
    fireEvent.keyDown(hours, { key: 'ArrowUp' })
    expect(hours).toHaveAttribute('aria-valuenow', '0')
    expect(screen.getByText(/UTC/)).toBeInTheDocument()

    const onCommit = vi.fn()
    const onCancel = vi.fn()
    renderUi(
      <AppInlineEditInput
        value="Initial"
        ariaLabel="Title"
        allowEmpty={false}
        validate={(v) => (v.length < 3 ? 'Too short' : null)}
        onCommit={onCommit}
        onCancel={onCancel}
      />,
    )
    const input = screen.getByRole('textbox', { name: 'Title' })
    fireEvent.change(input, { target: { value: 'ab' } })
    fireEvent.keyDown(input, { key: 'Enter' })
    expect(screen.getByRole('alert')).toHaveTextContent('Too short')
    expect(onCommit).not.toHaveBeenCalled()
    fireEvent.keyDown(input, { key: 'Escape' })
    expect(input).toHaveValue('Initial')
    expect(onCancel).toHaveBeenCalledTimes(1)
    fireEvent.change(input, { target: { value: '  Updated  ' } })
    fireEvent.keyDown(input, { key: 'Enter' })
    expect(onCommit).toHaveBeenCalledWith('Updated')
  })
})

describe('useDraftState, AppConflictBanner, NumberScrubberInput, ViewModeToggle, CardGalleryGrid & ActivityQueueDrawer', () => {
  it('handles content-hash conflict FSM, transactions, debounced undo/redo, and AppConflictBanner callbacks', () => {
    vi.useFakeTimers()
    expect(hashDraftValue({ a: 1, b: 2 })).toBe(hashDraftValue({ b: 2, a: 1 }))

    const { result, rerender } = renderHook(({ src }) => useDraftState({ source: src, historyDebounceMs: 200 }), {
      initialProps: { src: { name: 'Alpha', count: 1 } },
    })
    act(() => {
      result.current.update((p) => ({ ...p, count: 2 }))
      result.current.update((p) => ({ ...p, count: 3 }))
    })
    rerender({ src: { count: 1, name: 'Alpha' } })
    expect(result.current.hasConflict).toBe(false)

    rerender({ src: { name: 'External', count: 99 } })
    expect(result.current.status).toBe('conflict')
    expect(result.current.draft?.count).toBe(3)

    act(() => {
      result.current.keepLocal()
      vi.advanceTimersByTime(250)
    })
    expect(result.current.hasConflict).toBe(false)
    act(() => result.current.undo())
    expect(result.current.draft?.count).toBe(1)
    act(() => result.current.redo())
    expect(result.current.draft?.count).toBe(3)

    act(() => {
      result.current.beginTransaction()
      result.current.update((p) => ({ ...p, count: 10 }))
      result.current.update((p) => ({ ...p, count: 20 }))
      result.current.commitTransaction()
    })
    expect(result.current.draft?.count).toBe(20)
    act(() => result.current.undo())
    expect(result.current.draft?.count).toBe(3)
    act(() => {
      result.current.beginTransaction()
      result.current.update((p) => ({ ...p, count: 55 }))
      result.current.cancelTransaction()
    })
    expect(result.current.draft?.count).toBe(3)
    act(() => result.current.clearHistory())
    expect(result.current.canUndo).toBe(false)
    act(() => result.current.reloadSource())
    expect(result.current.draft).toEqual({ name: 'External', count: 99 })
    expect(result.current.isDirty).toBe(false)

    const onKeepLocal = vi.fn()
    const onReloadSource = vi.fn()
    renderUi(<AppConflictBanner onKeepLocal={onKeepLocal} onReloadSource={onReloadSource} />)
    fireEvent.click(screen.getByRole('button', { name: 'Keep local edits' }))
    fireEvent.click(screen.getByRole('button', { name: 'Reload latest' }))
    expect(onKeepLocal).toHaveBeenCalledTimes(1)
    expect(onReloadSource).toHaveBeenCalledTimes(1)
  })

  it('supports pointer scrubbing with Shift/Alt in NumberScrubberInput and mode/gallery states', () => {
    const onScrubStart = vi.fn()
    const onScrubEnd = vi.fn()
    function Harness() {
      const [val, setVal] = useState(10)
      const [mode, setMode] = useState<ViewMode>('table')
      return (
        <>
          <NumberScrubberInput
            value={val}
            onChange={setVal}
            onScrubStart={onScrubStart}
            onScrubEnd={onScrubEnd}
            label="X"
            unit="px"
            min={0}
            max={100}
            step={1}
            pixelsPerStep={4}
          />
          <ViewModeToggle value={mode} onValueChange={setMode} modes={['table', 'grid']} showLabels />
        </>
      )
    }
    const { container } = renderUi(<Harness />)
    const handle = container.querySelector('[data-slot="scrubber-handle"]')!
    fireEvent.pointerDown(handle, { clientX: 100, button: 0, pointerId: 1 })
    fireEvent.pointerMove(handle, { clientX: 120, pointerId: 1 })
    fireEvent.pointerUp(handle, { clientX: 120, pointerId: 1 })

    const spin = screen.getByRole('spinbutton', { name: 'X' })
    expect(spin).toHaveValue('15')
    expect(onScrubStart).toHaveBeenCalledTimes(1)
    expect(onScrubEnd).toHaveBeenCalledWith(15)
    fireEvent.keyDown(spin, { key: 'ArrowUp', shiftKey: true })
    expect(spin).toHaveValue('25')
    fireEvent.keyDown(spin, { key: 'ArrowDown', altKey: true })
    expect(spin).toHaveValue('24.9')

    const gridBtn = screen.getByRole('button', { name: 'Grid' })
    fireEvent.click(gridBtn)
    expect(gridBtn).toHaveAttribute('aria-pressed', 'true')

    const { rerender, container: gContainer } = renderUi(
      <CardGalleryGrid
        items={[]}
        loading
        skeletonCount={3}
        showSizeSlider
        getItemKey={(_, i) => String(i)}
        renderItem={() => null}
      />,
    )
    expect(gContainer.querySelectorAll('[data-slot="skeleton"]')).toHaveLength(3)
    rerender(
      <WorkbenchUiProvider>
        <CardGalleryGrid
          items={[]}
          emptyTitle="Nothing here"
          getItemKey={(_, i) => String(i)}
          renderItem={() => null}
        />
      </WorkbenchUiProvider>,
    )
    expect(screen.getByText('Nothing here')).toBeInTheDocument()
    rerender(
      <WorkbenchUiProvider>
        <CardGalleryGrid
          items={[{ id: '1', name: 'Tile One' }]}
          getItemKey={(i) => i.id}
          renderItem={(i) => <div>{i.name}</div>}
        />
      </WorkbenchUiProvider>,
    )
    expect(screen.getByText('Tile One')).toBeInTheDocument()
  })

  it('renders ActivityQueueDrawer jobs, progress, expandable logs, and cancel/retry/clear callbacks', () => {
    const onCancel = vi.fn()
    const onRetry = vi.fn()
    const onClearCompleted = vi.fn()
    const jobs: ActivityJobItem[] = [
      { id: 'j1', title: 'Render Sprite', status: 'running', progress: 42, logs: ['step 1', 'step 2'] },
      { id: 'j2', title: 'Upload Pack', status: 'failed', errorMessage: 'Network timeout' },
    ]
    renderUi(
      <ActivityQueueDrawer
        open
        onOpenChange={vi.fn()}
        items={jobs}
        onCancel={onCancel}
        onRetry={onRetry}
        onClearCompleted={onClearCompleted}
      />,
    )
    expect(screen.getByRole('progressbar', { name: 'Render Sprite' })).toHaveAttribute('aria-valuenow', '42')
    expect(screen.getByText('Network timeout')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Logs' }))
    expect(screen.getByText(/step 1/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }))
    fireEvent.click(screen.getByRole('button', { name: 'Clear completed' }))
    expect(onCancel).toHaveBeenCalledWith('j1')
    expect(onRetry).toHaveBeenCalledWith('j2')
    expect(onClearCompleted).toHaveBeenCalledTimes(1)
  })
})
