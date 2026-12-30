import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { StrictMode, useRef, useState, type ReactNode } from 'react'
import { act, fireEvent, render, renderHook, screen, within } from '@testing-library/react'
import { LayoutDashboard } from 'lucide-react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { checkThemeTokenGovernance } from '../src/checks/index.js'
import {
  AppDateRangePicker,
  AppDraftToolbar,
  AppSplitWorkbenchShell,
  AppWorkbenchShell,
  Button,
  ConfirmDialog,
  ConfirmDialogProvider,
  NumberScrubberInput,
  ShortcutProvider,
  ToastProvider,
  WorkbenchUiProvider,
  auditThemeContrast,
  createShortcutStore,
  createToastChannel,
  isEditableTarget,
  resolveTokenColor,
  useCommandPaletteShortcut,
  useConfirm,
  useDraftState,
  useEscapeCommand,
  useShortcutBoundary,
  useShortcutStore,
  useSubmitShortcut,
  useToastActions,
  useToastQueue,
  type DateRangeValue,
} from '../src/index.js'
import { MediaViewportCanvas } from '../src/media/index.js'

const mockECharts = vi.hoisted(() => {
  const setOption = vi.fn()
  const resize = vi.fn()
  const dispose = vi.fn()
  const on = vi.fn()
  const instance = { setOption, resize, dispose, on }
  const init = vi.fn(() => instance)
  const use = vi.fn()
  return { setOption, resize, dispose, on, instance, init, use }
})

vi.mock('echarts/core', () => ({
  init: mockECharts.init,
  use: mockECharts.use,
}))

import { AppEChart } from '../src/charts/index.js'

const tempDirs: string[] = []

function makeTempDir(files: Record<string, string>): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gkit-v8-'))
  tempDirs.push(dir)
  for (const [rel, content] of Object.entries(files)) {
    const abs = path.join(dir, rel)
    fs.mkdirSync(path.dirname(abs), { recursive: true })
    fs.writeFileSync(abs, content, 'utf8')
  }
  return dir
}

function mockMatchMedia(predicate: (query: string) => boolean) {
  const original = window.matchMedia
  window.matchMedia = vi.fn().mockImplementation((query: string) => ({
    matches: predicate(query),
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

afterEach(() => {
  vi.useRealTimers()
  vi.clearAllMocks()
  window.localStorage.clear()
  while (tempDirs.length > 0) {
    fs.rmSync(tempDirs.pop()!, { recursive: true, force: true })
  }
})

describe('Group 1: StrictMode state-updater & event bug fixes', () => {
  it('useDraftState avoids duplicate undo/redo entries in React StrictMode, supports history/restoreEntry/bindShortcuts, and pairs with AppDraftToolbar', () => {
    const strictWrapper = ({ children }: { children: ReactNode }) => (
      <StrictMode>
        <WorkbenchUiProvider>
          <ShortcutProvider platform="linux">{children}</ShortcutProvider>
        </WorkbenchUiProvider>
      </StrictMode>
    )

    const { result } = renderHook(
      () =>
        useDraftState({
          source: { title: 'v0', count: 0 },
          historyDebounceMs: 0,
          bindShortcuts: true,
        }),
      { wrapper: strictWrapper },
    )

    act(() => {
      result.current.update({ title: 'v1', count: 1 }, { immediate: true, label: 'Edit 1' })
    })
    act(() => {
      result.current.update({ title: 'v2', count: 2 }, { immediate: true, label: 'Edit 2' })
    })
    expect(result.current.draft?.count).toBe(2)
    expect(result.current.history).toHaveLength(2)
    expect(result.current.history[0]?.label).toBe('Edit 1')
    expect(result.current.history[0]?.timestamp).toBeGreaterThan(0)
    expect(result.current.history[0]?.snapshot).toEqual({ title: 'v0', count: 0 })

    // StrictMode invokes reducers twice — undo/redo must produce ZERO duplicate entries
    act(() => result.current.undo())
    expect(result.current.draft?.count).toBe(1)
    expect(result.current.history).toHaveLength(1)
    expect(result.current.futureHistory).toHaveLength(1)

    act(() => result.current.redo())
    expect(result.current.draft?.count).toBe(2)
    expect(result.current.history).toHaveLength(2)
    expect(result.current.futureHistory).toHaveLength(0)

    // restoreEntry jumps directly to initial snapshot entry
    const firstId = result.current.history[0]!.id
    act(() => result.current.restoreEntry(firstId))
    expect(result.current.draft?.count).toBe(0)
    expect(result.current.history).toHaveLength(0)
    expect(result.current.futureHistory).toHaveLength(2)

    // Keyboard Mod+Shift+Z triggers redo via bound shortcuts
    act(() => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, shiftKey: true, bubbles: true }))
    })
    expect(result.current.draft?.count).toBe(1)

    act(() => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true }))
    })
    expect(result.current.draft?.count).toBe(0)

    const onUndo = vi.fn()
    const onRedo = vi.fn()
    const onDiscard = vi.fn()
    const onSave = vi.fn()
    render(
      <WorkbenchUiProvider>
        <AppDraftToolbar
          isDirty
          canUndo
          canRedo
          onUndo={onUndo}
          onRedo={onRedo}
          onDiscard={onDiscard}
          onSave={onSave}
          undoShortcut="Ctrl+Z"
          redoShortcut="Ctrl+Shift+Z"
        />
      </WorkbenchUiProvider>,
    )
    expect(screen.getByRole('toolbar', { name: 'Draft actions' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }))
    fireEvent.click(screen.getByRole('button', { name: 'Redo' }))
    fireEvent.click(screen.getByRole('button', { name: 'Discard' }))
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    expect(onUndo).toHaveBeenCalledTimes(1)
    expect(onRedo).toHaveBeenCalledTimes(1)
    expect(onDiscard).toHaveBeenCalledTimes(1)
    expect(onSave).toHaveBeenCalledTimes(1)
  })

  it('ConfirmDialog settles cleanly in StrictMode & on unmount, fires onCancel once on close, supports block descriptions, reasonField, and acknowledgeLabel', async () => {
    const onCancel = vi.fn()
    const onConfirm = vi.fn()
    const onOpenChange = vi.fn()

    const { rerender } = render(
      <StrictMode>
        <WorkbenchUiProvider>
          <ConfirmDialog
            open
            showClose
            onOpenChange={onOpenChange}
            title="Purge archive"
            description={
              <div>
                <p>Block paragraph inside description</p>
              </div>
            }
            reasonField={{ label: 'Audit reason', placeholder: 'Why?', required: true, minLength: 5 }}
            acknowledgeLabel="I understand this cannot be undone"
            onConfirm={onConfirm}
            onCancel={onCancel}
          >
            <div data-testid="confirm-extra-child">Extra details</div>
          </ConfirmDialog>
        </WorkbenchUiProvider>
      </StrictMode>,
    )

    expect(screen.getByTestId('confirm-extra-child')).toBeInTheDocument()
    const confirmBtn = screen.getByRole('button', { name: 'Confirm' })
    expect(confirmBtn).toBeDisabled()

    // Too short reason keeps button disabled
    const reasonInput = screen.getByLabelText('Audit reason')
    fireEvent.change(reasonInput, { target: { value: 'abc' } })
    fireEvent.click(screen.getByRole('checkbox', { name: /I understand/ }))
    expect(confirmBtn).toBeDisabled()

    // Valid reason + acknowledgement enables confirm and passes trimmed reason
    fireEvent.change(reasonInput, { target: { value: '  Cleanup old snapshots  ' } })
    expect(confirmBtn).not.toBeDisabled()
    fireEvent.click(confirmBtn)
    expect(onConfirm).toHaveBeenCalledWith('Cleanup old snapshots')

    // Top-right Close button must fire onCancel strictly ONCE
    fireEvent.click(screen.getByRole('button', { name: 'Close' }))
    expect(onCancel).toHaveBeenCalledTimes(1)

    // useConfirm resolves pending promises as false on unmount and wires reasonField/onConfirm
    let capturedReason: string | undefined
    const pendingPromises: Promise<boolean>[] = []

    function ConfirmUnmountHarness() {
      const confirm = useConfirm()
      return (
        <Button
          onClick={() => {
            pendingPromises.push(
              confirm({
                title: 'Queued 1',
                description: 'First prompt',
                reasonField: { label: 'Reason', required: true },
                onConfirm: (r) => {
                  capturedReason = r
                },
              }),
            )
            pendingPromises.push(confirm({ title: 'Queued 2', description: 'Will unmount pending' }))
          }}
        >
          Enqueue
        </Button>
      )
    }

    const mounted = render(
      <StrictMode>
        <WorkbenchUiProvider>
          <ConfirmDialogProvider>
            <ConfirmUnmountHarness />
          </ConfirmDialogProvider>
        </WorkbenchUiProvider>
      </StrictMode>,
    )
    fireEvent.click(screen.getByRole('button', { name: 'Enqueue' }))
    fireEvent.change(screen.getByLabelText('Reason'), { target: { value: 'Approved' } })
    fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Confirm' }))
    expect(capturedReason).toBe('Approved')

    // Second queued dialog is now open — unmount provider and verify pending promise settles as false
    expect(screen.getByRole('alertdialog')).toHaveTextContent('Queued 2')
    mounted.unmount()
    await expect(Promise.all(pendingPromises)).resolves.toEqual([true, false])
    rerender(<div />)
  })

  it('AppDateRangePicker updates year/month atomically in StrictMode, syncs focusedIso on PageUp/PageDown, and localizes defaults', () => {
    function PickerHarness() {
      const [range, setRange] = useState<DateRangeValue>({ start: '2026-01-31', end: null })
      return <AppDateRangePicker value={range} onValueChange={setRange} />
    }

    render(
      <StrictMode>
        <WorkbenchUiProvider locale="zh-CN">
          <PickerHarness />
        </WorkbenchUiProvider>
      </StrictMode>,
    )

    // Localized placeholder in aria-label
    const trigger = screen.getByRole('button', { name: /选择日期范围/ })
    fireEvent.click(trigger)
    expect(screen.getByRole('grid', { name: '2026-01' })).toBeInTheDocument()

    // PageDown from 2026-01-31 clamps cleanly to 2026-02-28 and updates focusedIso tabIndex=0
    const jan31 = document.querySelector('[data-date="2026-01-31"]') as HTMLElement
    fireEvent.keyDown(jan31, { key: 'PageDown' })
    expect(screen.getByRole('grid', { name: '2026-02' })).toBeInTheDocument()
    expect(document.querySelector('[data-date="2026-02-28"]')).toHaveAttribute('tabindex', '0')

    // PageUp twice crosses year boundary to 2025-12 cleanly in StrictMode
    fireEvent.keyDown(document.querySelector('[data-date="2026-02-28"]')!, { key: 'PageUp' })
    fireEvent.keyDown(document.querySelector('[data-date="2026-01-28"]')!, { key: 'PageUp' })
    expect(screen.getByRole('grid', { name: '2025-12' })).toBeInTheDocument()
    expect(document.querySelector('[data-date="2025-12-28"]')).toHaveAttribute('tabindex', '0')
  })

  it('MediaViewportCanvas blocks scroll with non-passive wheel listener and supports keyboard zoom & pan', () => {
    render(
      <WorkbenchUiProvider>
        <MediaViewportCanvas ariaLabel="Inspection viewport">
          <img src="data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7" alt="Asset" />
        </MediaViewportCanvas>
      </WorkbenchUiProvider>,
    )

    const stage = screen.getByTestId('media-viewport-stage')
    const readout = screen.getByTestId('media-zoom-readout')
    const transform = screen.getByTestId('media-viewport-transform')

    const wheelEvt = new WheelEvent('wheel', { deltaY: -120, cancelable: true, bubbles: true })
    act(() => {
      stage.dispatchEvent(wheelEvt)
    })
    expect(wheelEvt.defaultPrevented).toBe(true)
    expect(Number.parseInt(readout.textContent ?? '0', 10)).toBeGreaterThan(100)

    fireEvent.keyDown(stage, { key: '0' })
    expect(readout).toHaveTextContent('100%')

    fireEvent.keyDown(stage, { key: '+' })
    expect(readout).toHaveTextContent('125%')

    fireEvent.keyDown(stage, { key: '-' })
    expect(readout).toHaveTextContent('100%')

    fireEvent.keyDown(stage, { key: 'ArrowRight' })
    fireEvent.keyDown(stage, { key: 'ArrowDown', shiftKey: true })
    expect(transform.style.transform).toContain('translate3d(24px, 80px, 0)')
  })

  it('NumberScrubberInput accumulates incremental deltas without jumping on mid-drag Shift/Alt toggle and supports PageUp/PageDown/Home/End & aria-valuetext', () => {
    function ScrubberHarness() {
      const [val, setVal] = useState(10)
      return (
        <NumberScrubberInput
          value={val}
          onChange={setVal}
          label="Offset"
          unit="px"
          min={0}
          max={200}
          step={1}
          pixelsPerStep={4}
        />
      )
    }

    const { container } = render(
      <WorkbenchUiProvider locale="zh-CN">
        <ScrubberHarness />
        <NumberScrubberInput value={5} onChange={() => {}} />
      </WorkbenchUiProvider>,
    )

    const handle = container.querySelector('[data-slot="scrubber-handle"]')!
    fireEvent.pointerDown(handle, { clientX: 100, button: 0, pointerId: 1 })
    // Move +20px (5 normal steps) -> 10 + 5 = 15
    fireEvent.pointerMove(handle, { clientX: 120, pointerId: 1 })
    // Toggle Shift mid-drag and move +4px (1 coarse step of 10) -> 15 + 10 = 25 (NOT 70!)
    fireEvent.pointerMove(handle, { clientX: 124, pointerId: 1, shiftKey: true })
    // Toggle Alt mid-drag and move +4px (1 fine step of 0.1) -> 25 + 0.1 = 25.1
    fireEvent.pointerMove(handle, { clientX: 128, pointerId: 1, altKey: true })
    fireEvent.pointerUp(handle, { clientX: 128, pointerId: 1 })

    const spin = screen.getByRole('spinbutton', { name: 'Offset' })
    expect(spin).toHaveValue('25.1')
    expect(spin).toHaveAttribute('aria-valuetext', '25.1 px')

    fireEvent.keyDown(spin, { key: 'PageUp' })
    expect(spin).toHaveValue('35.1')
    fireEvent.keyDown(spin, { key: 'PageDown' })
    expect(spin).toHaveValue('25.1')
    fireEvent.keyDown(spin, { key: 'Home' })
    expect(spin).toHaveValue('0')
    fireEvent.keyDown(spin, { key: 'End' })
    expect(spin).toHaveValue('200')

    // Localized fallback aria-label (no hardcoded English)
    expect(screen.getByRole('spinbutton', { name: '数值' })).toBeInTheDocument()
  })
})

describe('Group 2: WCAG AA / 1.4.11 contrast, token scoping & calibrated audit', () => {
  it('resolves color-mix() in auditThemeContrast and enforces default & calibrated surfaces in theme-tokens governance', () => {
    const mixed = resolveTokenColor('color-mix(in srgb, var(--app-danger) 11%, var(--app-surface))', {
      '--app-danger': '#b91c2c',
      '--app-surface': '#f7f7f7',
    })
    expect(mixed).not.toBeNull()

    const report = auditThemeContrast({
      '--app-fg': '#1b2030',
      '--app-fg-muted': '#4b5568',
      '--app-fg-faint': '#525c70',
      '--app-bg': '#ececec',
      '--app-surface': '#f7f7f7',
      '--app-surface-raised': '#ffffff',
      '--app-surface-muted': '#e3e3e3',
      '--app-surface-hover': '#eaeaea',
      '--app-danger': '#b91c2c',
      '--app-on-danger': '#ffffff',
      '--app-danger-soft': 'color-mix(in srgb, var(--app-danger) 11%, var(--app-surface))',
      '--app-border-control': '#767676',
      '--app-border-strong': '#7d7d7d',
    })
    expect(report.passed).toBe(true)
    expect(report.results.some((r) => r.name === 'danger on danger-soft')).toBe(true)
    expect(report.results.some((r) => r.name === 'border-control on surface' && r.minRatio === 3)).toBe(true)

    // GKit's own tokens.css passes all 4 surfaces (light, dark, light-calibrated, dark-calibrated)
    const repoRoot = path.resolve(import.meta.dirname, '..')
    expect(
      checkThemeTokenGovernance(repoRoot, {
        tokensPath: 'src/styles/tokens.css',
        checkContrast: true,
        exemptFiles: ['src/checks/'],
      }),
    ).toEqual([])

    // Deliberate calibrated regression is caught
    const badCalibrated = makeTempDir({
      'src/styles/tokens.css': `
        :root[data-surface='calibrated'] {
          --app-fg-faint: #999999;
          --app-surface-muted: #e3e3e3;
          --app-border-control: #dcdcdc;
          --app-surface: #f7f7f7;
        }
      `,
    })
    const violations = checkThemeTokenGovernance(badCalibrated, { checkContrast: true })
    expect(violations.some((v) => v.rule === 'contrast-aa-violation' && v.message.includes('light-calibrated'))).toBe(
      true,
    )

    const tokensCss = fs.readFileSync(path.join(repoRoot, 'src/styles/tokens.css'), 'utf8')
    const stylesCss = fs.readFileSync(path.join(repoRoot, 'src/styles/styles.css'), 'utf8')
    expect(tokensCss).toContain('(v0.13.0)')
    expect(stylesCss).toContain('(v0.10.0)')
    expect(stylesCss).toContain('@media (prefers-contrast: more)')
    expect(stylesCss).toContain("[role='switch']")
    expect(stylesCss).toContain("[role='checkbox']")
    expect(stylesCss).toContain("[role='slider']")
    expect(stylesCss).toContain("[data-slot='badge']")
  })
})

describe('Group 3: Shell landmarks, SkipLink, ToastProvider split/channel, Shortcuts & AppEChart', () => {
  it('AppSplitWorkbenchShell supports renderHeader, controlled rails across narrow breakpoints, mainElement="div", unique aside labels, and ShortcutRuntime Zen Escape', () => {
    const restoreNarrow = mockMatchMedia(() => false)
    const onLeftOpenChange = vi.fn()

    render(
      <WorkbenchUiProvider>
        <ShortcutProvider platform="linux">
          <AppSplitWorkbenchShell
            mainElement="div"
            leftOpen
            onLeftOpenChange={onLeftOpenChange}
            leftLabel="Scene tree"
            rightLabel="Node properties"
            renderHeader={({ leftOpen, zen, toggleLeft, toggleZen }) => (
              <header>
                <button type="button" onClick={toggleLeft}>
                  Left:{String(leftOpen)}
                </button>
                <button type="button" onClick={toggleZen}>
                  Zen:{String(zen)}
                </button>
              </header>
            )}
            leftRail={<div>Tree Panel</div>}
            rightInspector={<div>Props Panel</div>}
          >
            <div>Canvas Stage</div>
          </AppSplitWorkbenchShell>
        </ShortcutProvider>
      </WorkbenchUiProvider>,
    )

    // Controlled leftOpen=true works even on narrow viewport!
    expect(screen.getByText('Tree Panel')).toBeInTheDocument()
    expect(screen.getByRole('complementary', { name: 'Scene tree' })).toBeInTheDocument()
    expect(document.querySelector('main')).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'Left:true' }))
    expect(onLeftOpenChange).toHaveBeenCalledWith(false)

    fireEvent.click(screen.getByRole('button', { name: 'Zen:false' }))
    expect(screen.queryByText('Tree Panel')).not.toBeInTheDocument()
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.getByText('Tree Panel')).toBeInTheDocument()

    restoreNarrow()
  })

  it('AppWorkbenchShell renders built-in SkipLink targeting main landmark', () => {
    render(
      <WorkbenchUiProvider>
        <AppWorkbenchShell
          pathname="/"
          pageTitle="Home"
          mainId="custom-main"
          navGroups={[{ items: [{ id: 'home', to: '/', label: 'Home', icon: LayoutDashboard }] }]}
        >
          <div>Main Body</div>
        </AppWorkbenchShell>
      </WorkbenchUiProvider>,
    )

    const skip = screen.getByRole('link', { name: 'Skip to main content' })
    expect(skip).toHaveAttribute('href', '#custom-main')
    expect(skip.className).toContain('z-[var(--app-z-skip-link)]')
    fireEvent.click(skip)
    expect(document.activeElement).toBe(document.getElementById('custom-main'))
  })

  it('ToastProvider splits actions vs state contexts, keeps action toasts persistent by default, and supports createToastChannel', () => {
    vi.useFakeTimers()
    const channel = createToastChannel()
    let actionConsumerRenders = 0

    function ActionOnlyButton() {
      actionConsumerRenders += 1
      const actions = useToastActions()
      return (
        <Button onClick={() => actions.info('Undoable change', { action: { label: 'Undo', onClick: () => {} } })}>
          Push Action Toast
        </Button>
      )
    }

    function QueueProbe() {
      const { toasts } = useToastQueue()
      return <span data-testid="toast-count">{toasts.length}</span>
    }

    render(
      <WorkbenchUiProvider>
        <ToastProvider channel={channel} renderToaster>
          <ActionOnlyButton />
          <QueueProbe />
        </ToastProvider>
      </WorkbenchUiProvider>,
    )

    expect(actionConsumerRenders).toBe(1)
    expect(screen.getByTestId('app-toaster')).not.toHaveAttribute('aria-live')

    fireEvent.click(screen.getByRole('button', { name: 'Push Action Toast' }))
    expect(screen.getByTestId('toast-count')).toHaveTextContent('1')
    // Action-only consumer did NOT re-render when toast queue changed!
    expect(actionConsumerRenders).toBe(1)

    // Action toast remains persistent by default (durationMs: 0)
    act(() => {
      vi.advanceTimersByTime(60_000)
    })
    expect(screen.getByRole('status')).toHaveTextContent('Undoable change')

    // Imperative channel pushes and dismisses from outside React
    let channelId = 0
    act(() => {
      channelId = channel.error('Channel alert')
    })
    expect(screen.getByRole('alert')).toHaveTextContent('Channel alert')
    expect(actionConsumerRenders).toBe(1)

    act(() => {
      channel.dismiss(channelId)
    })
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('exports isEditableTarget, createShortcutStore, useEscapeCommand, standalone useSubmitShortcut, and ShortcutRuntime-backed useCommandPaletteShortcut', () => {
    const input = document.createElement('input')
    const combo = document.createElement('div')
    combo.setAttribute('role', 'combobox')
    const plain = document.createElement('button')
    expect(isEditableTarget(input)).toBe(true)
    expect(isEditableTarget(combo)).toBe(true)
    expect(isEditableTarget(plain)).toBe(false)

    // Persistent shortcut store + cross-tab sync
    const store = createShortcutStore({ storageKey: 'test_shortcuts' })
    store.setCommandKeys('save', ['Mod+Alt+S'])
    expect(store.getSnapshot().overrides).toEqual({ save: ['Mod+Alt+S'] })
    expect(JSON.parse(window.localStorage.getItem('test_shortcuts')!)).toEqual({
      enabled: true,
      overrides: { save: ['Mod+Alt+S'] },
    })

    window.localStorage.setItem('test_shortcuts', JSON.stringify({ enabled: false, overrides: { open: ['Mod+O'] } }))
    window.dispatchEvent(new StorageEvent('storage', { key: 'test_shortcuts', storageArea: window.localStorage }))
    expect(store.getSnapshot()).toEqual({ enabled: false, overrides: { open: ['Mod+O'] } })

    const { result: storeSnap } = renderHook(() => useShortcutStore(store))
    expect(storeSnap.current.enabled).toBe(false)
    act(() => store.resetAll())
    expect(storeSnap.current).toEqual({ enabled: true, overrides: {} })
    store.dispose()

    // Standalone useSubmitShortcut & useEscapeCommand (without ShortcutProvider)
    const onSubmit = vi.fn()
    const onEscape = vi.fn()
    function StandaloneForm() {
      const formRef = useRef<HTMLFormElement | null>(null)
      useSubmitShortcut({ ref: formRef, onSubmit })
      useEscapeCommand({ onEscape })
      return (
        <form ref={formRef}>
          <input aria-label="solo-input" />
        </form>
      )
    }
    const solo = render(<StandaloneForm />)
    fireEvent.keyDown(screen.getByLabelText('solo-input'), { key: 'Enter', ctrlKey: true })
    expect(onSubmit).toHaveBeenCalledTimes(1)
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(onEscape).toHaveBeenCalledTimes(1)
    solo.unmount()

    // useCommandPaletteShortcut respects blocking overlay when inside ShortcutProvider
    const onPaletteOpen = vi.fn()
    function PaletteWithModal({ blocked }: { blocked: boolean }) {
      useCommandPaletteShortcut(onPaletteOpen)
      useShortcutBoundary({ id: 'blocking-modal', active: blocked, blocking: true })
      return null
    }
    const { rerender } = render(
      <WorkbenchUiProvider>
        <ShortcutProvider platform="linux">
          <PaletteWithModal blocked={false} />
        </ShortcutProvider>
      </WorkbenchUiProvider>,
    )
    fireEvent.keyDown(document, { key: 'k', ctrlKey: true })
    expect(onPaletteOpen).toHaveBeenCalledTimes(1)

    rerender(
      <WorkbenchUiProvider>
        <ShortcutProvider platform="linux">
          <PaletteWithModal blocked />
        </ShortcutProvider>
      </WorkbenchUiProvider>,
    )
    fireEvent.keyDown(document, { key: 'k', ctrlKey: true })
    expect(onPaletteOpen).toHaveBeenCalledTimes(1)
  })

  it('AppEChart disables JS animation on prefers-reduced-motion and uses role="region" for interactive charts', () => {
    const restoreReduced = mockMatchMedia((q) => q.includes('prefers-reduced-motion'))
    const { rerender } = render(
      <AppEChart
        ariaLabel="Interactive metrics"
        option={{ tooltip: { trigger: 'axis' }, series: [{ type: 'line', data: [1, 2] }] }}
      />,
    )

    expect(screen.getByRole('region', { name: 'Interactive metrics' })).toBeInTheDocument()
    expect(mockECharts.setOption).toHaveBeenCalledWith(
      expect.objectContaining({ animation: false, aria: { enabled: true } }),
      expect.anything(),
    )

    rerender(
      <AppEChart
        ariaLabel="Static sparkline"
        interactive={false}
        option={{ series: [{ type: 'line', data: [1, 2] }] }}
      />,
    )
    expect(screen.getByRole('img', { name: 'Static sparkline' })).toBeInTheDocument()
    restoreReduced()
  })

  it('AppEChart converts interactive ECharts-generated aria-label to role="region" when ariaLabel is omitted and strips orphan role/aria-label when empty', () => {
    const { container, unmount } = render(
      <AppEChart option={{ tooltip: { trigger: 'axis' }, series: [{ type: 'line', data: [1, 2] }] }} />,
    )

    const el = container.firstElementChild as HTMLElement
    const renderedHandler = mockECharts.on.mock.calls.find(([event]) => event === 'rendered')?.[1] as
      (() => void) | undefined
    expect(renderedHandler).toBeTypeOf('function')

    // Simulate ECharts AriaComponent assigning role="img" + generated aria-label
    el.setAttribute('role', 'img')
    el.setAttribute('aria-label', 'This is a line chart.')
    renderedHandler!()
    expect(el).toHaveAttribute('role', 'region')
    expect(el).toHaveAttribute('aria-label', 'This is a line chart.')
    expect(el).not.toHaveAttribute('aria-description')

    // When neither ariaLabel nor ECharts-generated aria-label exists, strip role and aria-label cleanly
    el.removeAttribute('aria-label')
    el.setAttribute('role', 'img')
    renderedHandler!()
    expect(el).not.toHaveAttribute('role')
    expect(el).not.toHaveAttribute('aria-label')

    unmount()
  })
})
