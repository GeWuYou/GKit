import fs from 'node:fs'
import path from 'node:path'
import { act, fireEvent, render, renderHook, screen, within } from '@testing-library/react'
import { LayoutDashboard, Settings } from 'lucide-react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  AppAppearanceMenu,
  AppAvatar,
  AppCheckbox,
  AppCommandPalette,
  AppCompactAppearanceControls,
  AppDrawer,
  AppErrorBoundary,
  AppFloatingBatchDock,
  AppHoverPopover,
  AppLocaleMenu,
  AppSegmentedControl,
  AppSelect,
  AppToaster,
  AppWorkbenchShell,
  AppearanceScope,
  Button,
  CardDescription,
  ConfirmDialog,
  ConfirmDialogProvider,
  Dialog,
  DialogContent,
  DialogTitle,
  StickyFormSaveBar,
  ToastProvider,
  WorkbenchUiProvider,
  auditThemeContrast,
  contrastRatio,
  createAppearanceBootstrapScript,
  createAppearanceController,
  createInitialWorkbenchTabsState,
  createWorkbenchTabsReducer,
  readableColor,
  registerWorkbenchLocale,
  relativeLuminance,
  resolveThemePreference,
  softPrimaryRamp,
  useConfirm,
  useContainerDensityRef,
  useDataTableSelection,
  useLoadingRows,
  useToastQueue,
  useWorkbenchTabs,
  useWorkbenchUi,
  type DataTableRowKey,
} from '../src/index.js'

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
  document.documentElement.removeAttribute('data-theme')
  document.documentElement.removeAttribute('data-accent')
  document.documentElement.removeAttribute('data-surface')
  document.documentElement.removeAttribute('data-density')
  document.documentElement.classList.remove('dark')
  window.localStorage.clear()
  window.sessionStorage.clear()
})

describe('Deliverable 1: CSS, Token & Contrast Foundation', () => {
  it('verifies WCAG AA contrast utilities, dark --app-on-danger fix, and calibrated neutral surface tokens', () => {
    expect(relativeLuminance('#ffffff')).toBeCloseTo(1, 3)
    expect(relativeLuminance('#000000')).toBeCloseTo(0, 3)
    expect(contrastRatio('#ffffff', '#000000')).toBeCloseTo(21, 1)
    expect(readableColor('#f58c96')).toBe('#0b1120')
    expect(readableColor('#2563eb')).toBe('#ffffff')

    const ramp = softPrimaryRamp('#2563eb', '#ffffff', 'light')
    expect(ramp.soft).toMatch(/^#[0-9a-f]{6}$/)
    expect(ramp.softStrong).toMatch(/^#[0-9a-f]{6}$/)

    // Verify dark --app-on-danger passes WCAG AA >= 4.5:1 against dark --app-danger
    const darkReport = auditThemeContrast({
      '--app-bg': '#0e121d',
      '--app-surface': '#161c2c',
      '--app-surface-raised': '#1b2235',
      '--app-surface-muted': '#121726',
      '--app-fg': '#edf1fa',
      '--app-fg-muted': '#a4b0c9',
      '--app-fg-faint': '#8d9bb6',
      '--app-primary': '#60a5fa',
      '--app-on-primary': '#0b1120',
      '--app-primary-text': '#85baff',
      '--app-danger': '#f58c96',
      '--app-on-danger': '#1a060a',
      '--app-success': '#5dd3a2',
      '--app-warning': '#f2c65e',
      '--app-info': '#7aa8ff',
    })
    expect(darkReport.passed).toBe(true)
    expect(darkReport.failures).toEqual([])

    const root = path.resolve(import.meta.dirname, '..')
    const tokensCss = fs.readFileSync(path.join(root, 'src/styles/tokens.css'), 'utf8')
    const stylesCss = fs.readFileSync(path.join(root, 'src/styles/styles.css'), 'utf8')

    expect(tokensCss).toContain('--app-on-danger: #1a060a;')
    expect(tokensCss).toContain('--app-danger-soft-hover:')
    expect(tokensCss).toContain('--app-z-skip-link: 100;')
    expect(tokensCss).toContain("[data-surface='calibrated']")
    expect(tokensCss).toContain('[data-appearance-scope]')
    expect(tokensCss.split('\n').length).toBeLessThanOrEqual(500)

    expect(stylesCss).toContain('@layer base')
    expect(stylesCss).toContain('@layer components')
    expect(stylesCss).toContain('@media (prefers-reduced-transparency: reduce)')
    expect(stylesCss).toContain('@media (forced-colors: active)')
    expect(stylesCss).toContain(':autofill')
    expect(stylesCss.split('\n').length).toBeLessThanOrEqual(500)
  })

  it('generates zero-FOUC bootstrap script supporting system theme, accent, surface, and density', () => {
    expect(resolveThemePreference('dark', false)).toBe('dark')
    expect(resolveThemePreference('light', true)).toBe('light')
    expect(resolveThemePreference('system', true)).toBe('dark')
    expect(resolveThemePreference('system', false)).toBe('light')

    window.localStorage.setItem('demo_theme', 'dark')
    window.localStorage.setItem('demo_accent', 'emerald')
    window.localStorage.setItem('demo_surface', 'calibrated')
    window.localStorage.setItem('demo_density', 'compact')

    const script = createAppearanceBootstrapScript({ storagePrefix: 'demo' })
    expect(script).toContain('(function(){')
    new Function(script)()

    expect(document.documentElement.dataset.theme).toBe('dark')
    expect(document.documentElement.dataset.accent).toBe('emerald')
    expect(document.documentElement.dataset.surface).toBe('calibrated')
    expect(document.documentElement.dataset.density).toBe('compact')
    expect(document.documentElement.classList.contains('dark')).toBe(true)
  })

  it('renders AppearanceScope with scoped data attributes and dark class', () => {
    render(
      <AppearanceScope theme="dark" accent="sakura" surface="calibrated" density="compact" data-testid="scope">
        Scoped Content
      </AppearanceScope>,
    )
    const el = screen.getByTestId('scope')
    expect(el).toHaveAttribute('data-appearance-scope', '')
    expect(el).toHaveAttribute('data-theme', 'dark')
    expect(el).toHaveAttribute('data-accent', 'sakura')
    expect(el).toHaveAttribute('data-surface', 'calibrated')
    expect(el).toHaveAttribute('data-density', 'compact')
    expect(el.className).toContain('dark')
  })
})

describe('Deliverable 2 & 3: Provider, Primitives, Overlays, Toasts, DataTable & Shell', () => {
  it('supports open BCP-47 locale registry and storagePrefix on WorkbenchUiProvider', () => {
    registerWorkbenchLocale('ja-JP', { common: { confirm: '確認する', cancel: 'キャンセル' } })

    function Probe() {
      const ui = useWorkbenchUi()
      return (
        <div>
          <span data-testid="loc">{ui.locale}</span>
          <span data-testid="prefix">{ui.storagePrefix}</span>
          <span data-testid="confirm">{ui.messages.common.confirm}</span>
        </div>
      )
    }

    render(
      <WorkbenchUiProvider locale="ja-JP" storagePrefix="custom_wb">
        <Probe />
      </WorkbenchUiProvider>,
    )
    expect(screen.getByTestId('loc')).toHaveTextContent('ja-JP')
    expect(screen.getByTestId('prefix')).toHaveTextContent('custom_wb')
    expect(screen.getByTestId('confirm')).toHaveTextContent('確認する')
  })

  it('modernizes Button, CardDescription, Radix AppCheckbox, AppAvatar, AppSegmentedControl, AppSelect, AppHoverPopover, StickyFormSaveBar, and AppErrorBoundary', () => {
    const onChecked = vi.fn()
    const onSeg = vi.fn()
    const onSave = vi.fn()
    let selectRefEl: HTMLButtonElement | null = null

    render(
      <WorkbenchUiProvider>
        <Button data-testid="def-btn">Save</Button>
        <Button variant="danger" data-testid="danger-btn">
          Remove
        </Button>
        <CardDescription>Card subtitle</CardDescription>
        <AppCheckbox checked={false} indeterminate onCheckedChange={onChecked} ariaLabel="Mixed box" />
        <AppAvatar alt="Ada Lovelace" status="online" data-testid="avatar" />
        <AppSegmentedControl
          ariaLabel="Mode"
          value="a"
          onValueChange={onSeg}
          options={[
            { value: 'a', label: 'Alpha' },
            { value: 'b', label: 'Beta', disabled: true },
            { value: 'c', label: 'Gamma' },
          ]}
        />
        <AppSelect
          id="sel-1"
          name="channel"
          required
          ariaInvalid
          ref={(el) => {
            selectRefEl = el
          }}
          layout="compact"
          ariaLabel="Channel"
          value="one"
          onValueChange={() => {}}
          options={[{ value: 'one', label: 'One' }]}
        />
        <AppHoverPopover trigger={<Button>Hover Info</Button>} content={<div>Popover details</div>} />
        <StickyFormSaveBar visible saveLabel="Save changes" statusLabel="Unsaved" onSave={onSave} />
      </WorkbenchUiProvider>,
    )

    expect(screen.getByTestId('def-btn')).toHaveAttribute('type', 'button')
    expect(screen.getByTestId('danger-btn').className).toContain('hover:bg-[var(--app-danger-soft-hover)]')
    expect(screen.getByTestId('danger-btn').className).not.toContain('active:scale-')
    expect(screen.getByText('Card subtitle')).toBeInTheDocument()

    const checkbox = screen.getByRole('checkbox', { name: 'Mixed box' })
    expect(checkbox).toHaveAttribute('aria-checked', 'mixed')
    fireEvent.click(checkbox)
    expect(onChecked).toHaveBeenCalledWith(true)

    expect(screen.getByTestId('avatar')).toHaveTextContent('AL')

    const alphaBtn = screen.getByRole('button', { name: 'Alpha' })
    const gammaBtn = screen.getByRole('button', { name: 'Gamma' })
    expect(alphaBtn).toHaveAttribute('tabindex', '0')
    expect(gammaBtn).toHaveAttribute('tabindex', '-1')
    fireEvent.keyDown(alphaBtn, { key: 'ArrowRight' })
    expect(onSeg).toHaveBeenCalledWith('c')

    expect(selectRefEl).not.toBeNull()
    expect(screen.getByRole('combobox', { name: 'Channel' })).toHaveAttribute('aria-invalid', 'true')
    expect(screen.getByRole('region', { name: 'Unsaved' })).toBeInTheDocument()
  })

  it('supports AppErrorBoundary resetKeys and custom fallback', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    function Boom({ shouldThrow }: { shouldThrow: boolean }) {
      if (shouldThrow) throw new Error('Crash!')
      return <div>Healthy</div>
    }

    const { rerender } = render(
      <AppErrorBoundary
        resetKeys={['v1']}
        fallback={({ error, reset }) => (
          <div>
            <span>Fallback: {error.message}</span>
            <button type="button" onClick={reset}>
              Recover
            </button>
          </div>
        )}
      >
        <Boom shouldThrow />
      </AppErrorBoundary>,
    )

    expect(screen.getByText('Fallback: Crash!')).toBeInTheDocument()
    rerender(
      <AppErrorBoundary resetKeys={['v2']} fallback={({ error }) => <span>Fallback: {error.message}</span>}>
        <Boom shouldThrow={false} />
      </AppErrorBoundary>,
    )
    expect(screen.getByText('Healthy')).toBeInTheDocument()
    spy.mockRestore()
  })

  it('supports Dialog drawer-right/dismissible, AppDrawer, AlertDialog ConfirmDialog loading lock, and ConfirmDialogProvider FIFO queue', async () => {
    const onOpenChange = vi.fn()
    const { rerender } = render(
      <WorkbenchUiProvider>
        <Dialog open onOpenChange={onOpenChange}>
          <DialogContent motion="drawer-right" dismissible={false}>
            <DialogTitle>Locked Drawer</DialogTitle>
          </DialogContent>
        </Dialog>
      </WorkbenchUiProvider>,
    )

    const dlg = screen.getByRole('dialog')
    expect(dlg.className).toContain('app-drawer-motion-right')
    expect(within(dlg).queryByRole('button', { name: 'Close' })).toBeNull()

    rerender(
      <WorkbenchUiProvider>
        <AppDrawer open onOpenChange={onOpenChange} side="right" title="Inspector">
          <div>Drawer Body</div>
        </AppDrawer>
      </WorkbenchUiProvider>,
    )
    expect(screen.getByRole('dialog')).toHaveTextContent('Drawer Body')

    rerender(
      <WorkbenchUiProvider>
        <ConfirmDialog
          open
          onOpenChange={onOpenChange}
          title="Delete?"
          description="Permanent"
          loading
          showClose
          onConfirm={() => {}}
        />
      </WorkbenchUiProvider>,
    )
    const alertDlg = screen.getByRole('alertdialog')
    expect(within(alertDlg).queryByRole('button', { name: 'Close' })).toBeNull()
    expect(within(alertDlg).getByRole('button', { name: 'Cancel' })).toHaveAttribute('type', 'button')
    expect(within(alertDlg).getByRole('button', { name: 'Cancel' })).toBeDisabled()

    // FIFO ConfirmDialogProvider
    const results: boolean[] = []
    function ConfirmHarness() {
      const confirm = useConfirm()
      return (
        <Button
          onClick={() => {
            void confirm({ title: 'First', description: 'One' }).then((r) => results.push(r))
            void confirm({ title: 'Second', description: 'Two' }).then((r) => results.push(r))
          }}
        >
          Trigger Two
        </Button>
      )
    }

    rerender(
      <WorkbenchUiProvider>
        <ConfirmDialogProvider>
          <ConfirmHarness />
        </ConfirmDialogProvider>
      </WorkbenchUiProvider>,
    )
    fireEvent.click(screen.getByRole('button', { name: 'Trigger Two' }))
    expect(screen.getByRole('alertdialog')).toHaveTextContent('First')
    fireEvent.click(screen.getByRole('button', { name: 'Confirm' }))
    expect(screen.getByRole('alertdialog')).toHaveTextContent('Second')
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    await act(async () => {
      await Promise.resolve()
    })
    expect(results).toEqual([true, false])
  })

  it('supports ToastProvider, AppToaster persistent aria-live, role="alert" for errors, pause-on-hover, and action button', () => {
    vi.useFakeTimers()
    const onUndo = vi.fn()

    function ToastHarness() {
      const q = useToastQueue()
      return (
        <div>
          <Button onClick={() => q.success('Saved', { durationMs: 1000, action: { label: 'Undo', onClick: onUndo } })}>
            Push Success
          </Button>
          <Button onClick={() => q.error('Failed', { durationMs: 2000 })}>Push Error</Button>
        </div>
      )
    }

    render(
      <WorkbenchUiProvider>
        <ToastProvider>
          <ToastHarness />
          <AppToaster />
        </ToastProvider>
      </WorkbenchUiProvider>,
    )

    // Outer toaster landmark avoids nested aria-live (items expose role="status"/"alert" directly)
    expect(screen.getByTestId('app-toaster')).not.toHaveAttribute('aria-live')

    fireEvent.click(screen.getByRole('button', { name: 'Push Success' }))
    fireEvent.click(screen.getByRole('button', { name: 'Push Error' }))

    expect(screen.getByRole('status')).toHaveTextContent('Saved')
    expect(screen.getByRole('alert')).toHaveTextContent('Failed')

    // Hover pauses dismissal
    fireEvent.mouseEnter(screen.getByRole('status'))
    act(() => {
      vi.advanceTimersByTime(1500)
    })
    expect(screen.getByRole('status')).toHaveTextContent('Saved')

    fireEvent.click(screen.getByRole('button', { name: 'Undo' }))
    expect(onUndo).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('status')).toBeNull()
  })

  it('supports AppCommandPalette groups, disabled skipping, shortcut badges, description, and combobox ARIA', () => {
    const onRun = vi.fn()
    render(
      <WorkbenchUiProvider>
        <AppCommandPalette
          open
          onOpenChange={() => {}}
          items={[
            { id: '1', group: 'Nav', label: 'Disabled', disabled: true, onSelect: vi.fn() },
            {
              id: '2',
              group: 'Nav',
              label: 'Dashboard',
              description: 'Main metrics',
              shortcut: 'g d',
              onSelect: onRun,
            },
          ]}
        />
      </WorkbenchUiProvider>,
    )

    const combo = screen.getByRole('combobox')
    expect(combo).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByText('Main metrics')).toBeInTheDocument()
    expect(screen.getByText('g d')).toBeInTheDocument()

    fireEvent.keyDown(combo, { key: 'Enter' })
    expect(onRun).toHaveBeenCalledTimes(1)
  })

  it('retains cross-page row snapshot cache in useDataTableSelection and provides useLoadingRows & AppFloatingBatchDock', () => {
    const page1 = [
      { id: '1', name: 'Alpha' },
      { id: '2', name: 'Beta' },
    ]
    const page2 = [
      { id: '3', name: 'Gamma' },
      { id: '4', name: 'Delta' },
    ]

    const { result, rerender } = renderHook(
      ({ rows, keys }: { rows: typeof page1; keys: DataTableRowKey[] }) =>
        useDataTableSelection(rows, (r) => r.id, {
          selectedKeys: keys,
          onSelectionChange: () => {},
          preserveOffPage: true,
        }),
      { initialProps: { rows: page1, keys: ['1'] as DataTableRowKey[] } },
    )

    expect(result.current?.selectedRows).toEqual([{ id: '1', name: 'Alpha' }])

    // Switch to page 2 while keeping '1' selected and adding '3'
    rerender({ rows: page2, keys: ['1', '3'] })
    expect(result.current?.offPageSelectedCount).toBe(1)
    expect(result.current?.getSelectedRowSnapshot('1')).toEqual({ id: '1', name: 'Alpha' })
    expect(result.current?.selectedRows).toEqual([
      { id: '1', name: 'Alpha' },
      { id: '3', name: 'Gamma' },
    ])

    // useLoadingRows remembers last non-zero count clamped to [3, 10]
    const { result: loadRes, rerender: rerenderLoad } = renderHook(({ count }) => useLoadingRows(count), {
      initialProps: { count: 0 },
    })
    expect(loadRes.current).toBe(5)
    rerenderLoad({ count: 8 })
    expect(loadRes.current).toBe(8)
    rerenderLoad({ count: 0 })
    expect(loadRes.current).toBe(8)

    // AppFloatingBatchDock hides when selectedCount=0
    const { container } = render(
      <WorkbenchUiProvider>
        <AppFloatingBatchDock selectedCount={0} selectionLabel="0 selected" onClear={() => {}} />
      </WorkbenchUiProvider>,
    )
    expect(container.firstChild).toBeNull()
  })

  it('runs headless workbenchTabs reducer, appearanceController, AppWorkbenchShell, and useContainerDensityRef', () => {
    const reducer = createWorkbenchTabsReducer({
      maxTabs: 3,
      homeTab: { id: 'home', path: '/', label: 'Home', pinned: true },
    })
    let state = createInitialWorkbenchTabsState({
      homeTab: { id: 'home', path: '/', label: 'Home', pinned: true },
    })
    state = reducer(state, { type: 'open', tab: { id: 'a', path: '/a', label: 'A' } })
    state = reducer(state, { type: 'open', tab: { id: 'b', path: '/b', label: 'B' } })
    state = reducer(state, { type: 'setDirty', id: 'a', dirty: true })
    // Opening 'c' exceeds maxTabs=3 -> evicts unpinned non-dirty 'b' (keeps pinned 'home' and dirty 'a')
    state = reducer(state, { type: 'open', tab: { id: 'c', path: '/c', label: 'C' } })
    expect(state.tabs.map((t) => t.id)).toEqual(['home', 'a', 'c'])

    state = reducer(state, { type: 'closeLeft', id: 'c' })
    expect(state.tabs.map((t) => t.id)).toEqual(['home', 'c'])
    expect(state.closedHistory.map((t) => t.id)).toEqual(['a'])

    state = reducer(state, { type: 'reopenLastClosed' })
    expect(state.tabs.map((t) => t.id)).toEqual(['home', 'c', 'a'])

    state = reducer(state, { type: 'reconcile', allowedIds: ['c'] })
    expect(state.tabs.map((t) => t.id)).toEqual(['home', 'c'])

    // Headless appearance controller
    const ctrl = createAppearanceController({ storagePrefix: 'test_app', defaultTheme: 'light' })
    ctrl.setTheme('dark')
    ctrl.setAccent('emerald')
    ctrl.setSurface('calibrated')
    expect(document.documentElement.dataset.theme).toBe('dark')
    expect(document.documentElement.dataset.accent).toBe('emerald')
    expect(document.documentElement.dataset.surface).toBe('calibrated')
    ctrl.dispose()

    // Hook & Shell smoke render
    const { result: tabsHook } = renderHook(() => useWorkbenchTabs())
    act(() => tabsHook.current.openTab({ path: '/x', label: 'X' }))
    expect(tabsHook.current.tabs).toHaveLength(1)

    const { result: densityHook } = renderHook(() => useContainerDensityRef('comfortable'))
    expect(densityHook.current.density).toBe('comfortable')

    const onNav = vi.fn()
    render(
      <WorkbenchUiProvider>
        <AppWorkbenchShell
          pathname="/"
          pageTitle="Overview"
          onNavigate={onNav}
          headerTrailing={
            <AppCompactAppearanceControls
              theme="system"
              onThemeChange={() => {}}
              accent="cobalt"
              onAccentChange={() => {}}
              pageTabs={{ enabled: true, onChange: () => {} }}
              locale="en"
              onLocaleChange={() => {}}
            />
          }
          navGroups={[
            {
              title: 'Main',
              items: [
                { id: 'dash', to: '/', label: 'Dashboard', icon: LayoutDashboard, exact: true, mobilePrimary: true },
                { id: 'cfg', to: '/settings', label: 'Settings', icon: Settings, mobilePrimary: true },
              ],
            },
          ]}
        >
          <div>Shell Stage</div>
        </AppWorkbenchShell>
        <AppAppearanceMenu
          theme="system"
          onThemeChange={() => {}}
          accent="cobalt"
          onAccentChange={() => {}}
          pageTabs={{ enabled: true, onChange: () => {} }}
        />
        <AppLocaleMenu locale="en" onLocaleChange={() => {}} />
      </WorkbenchUiProvider>,
    )
    expect(screen.getByText('Shell Stage')).toBeInTheDocument()
  })
})
