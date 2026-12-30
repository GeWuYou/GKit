import { act, fireEvent, render, renderHook, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  AppAnsiLogViewer,
  AppConnectionStatusBadge,
  AppDateTimeRangePicker,
  AppSavedViewsBar,
  Dialog,
  DialogBody,
  DialogContent,
  DialogHeader,
  DialogTitle,
  WorkbenchProviders,
  composeDateTimeIso,
  createAppearanceBootstrapScript,
  createAppearanceController,
  createInitialWorkbenchTabsState,
  getCloseImpact,
  parseAnsiSegments,
  splitDateTimeIso,
  stripAnsi,
  syncAppearanceFavicon,
  useSavedViews,
} from '../src/index.js'
import { downloadBlob, downloadText } from '../src/components/data/index.js'
import * as FormsSubpath from '../src/forms/index.js'
import * as OverlaysSubpath from '../src/overlays/index.js'
import * as ReleaseSubpath from '../src/release/index.js'
import { createWorkbenchManualChunks, viteAppearanceBootstrapPlugin } from '../src/vite/index.js'

afterEach(() => {
  vi.restoreAllMocks()
  document.head.querySelectorAll('link[rel*="icon"]').forEach((node) => node.remove())
})

describe('GKit v0.10.0 AppAnsiLogViewer & parseAnsiSegments', () => {
  it('maps ANSI SGR codes to tokens, strips OSC/CSI leaks, copies plain text, and filters lines', async () => {
    const esc = String.fromCharCode(0x1b)
    const bel = String.fromCharCode(0x07)
    const raw = [
      `${esc}]8;;https://example.test/docs${bel}${esc}[1;31mERROR${esc}[0m: build failed${esc}]8;;${bel}`,
      `${esc}[2K${esc}[32mPASS${esc}[0m: lint ok`,
    ].join('\n')

    expect(stripAnsi(raw)).toBe('ERROR: build failed\nPASS: lint ok')
    const segments = parseAnsiSegments(raw)
    expect(segments.map((s) => s.text).join('')).toBe('ERROR: build failed\nPASS: lint ok')
    expect(segments[0]?.className).toContain('text-[var(--app-danger)]')
    expect(segments[0]?.className).toContain('font-semibold')

    const writeText = vi.fn(async () => {})
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText },
    })

    render(
      <WorkbenchProviders>
        <AppAnsiLogViewer title="ci-build" content={raw} showLineNumbers />
      </WorkbenchProviders>,
    )

    expect(screen.getByTestId('ansi-log-viewer-pre').textContent).toContain('ERROR: build failed')
    expect(screen.getByTestId('ansi-log-viewer-pre').textContent).not.toContain('https://example.test/docs')

    fireEvent.click(screen.getByTestId('ansi-log-viewer-copy'))
    expect(writeText).toHaveBeenCalledWith('ERROR: build failed\nPASS: lint ok')

    fireEvent.change(screen.getByTestId('ansi-log-viewer-search'), { target: { value: 'lint' } })
    expect(screen.getByTestId('ansi-log-viewer-match-count').textContent).toBe('1 / 2 lines')
    expect(screen.getByTestId('ansi-log-viewer-pre').textContent).toContain('PASS: lint ok')
    expect(screen.getByTestId('ansi-log-viewer-pre').textContent).not.toContain('build failed')

    fireEvent.click(screen.getByTestId('ansi-log-viewer-toggle'))
    expect(screen.queryByTestId('ansi-log-viewer-pre')).not.toBeInTheDocument()
  })
})

describe('GKit v0.10.0 AppSavedViewsBar & useSavedViews', () => {
  it('persists custom views in storage, validates empty names, and supports selecting & deleting', () => {
    const store = new Map<string, string>()
    const mockStorage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => {
        store.set(k, v)
      },
    }

    const onSaveHook = vi.fn()
    const onDeleteHook = vi.fn()
    const { result } = renderHook(() =>
      useSavedViews<{ status: string }>({
        storageKey: 'test.saved-views',
        storage: mockStorage,
        defaultActiveId: 'all',
        onSave: onSaveHook,
        onDelete: onDeleteHook,
      }),
    )

    let createdView: ReturnType<typeof result.current.saveView> | undefined
    act(() => {
      createdView = result.current.saveView('Urgent Items', { status: 'urgent' })
    })
    expect(createdView).toMatchObject({ id: 'custom:urgent-items', name: 'Urgent Items' })
    expect(result.current.customViews).toHaveLength(1)
    expect(result.current.customViews[0]?.id).toBe('custom:urgent-items')
    expect(result.current.activeViewId).toBe('custom:urgent-items')
    expect(onSaveHook).toHaveBeenCalledTimes(1)
    expect(onSaveHook).toHaveBeenCalledWith(createdView)
    expect(JSON.parse(store.get('test.saved-views')!)).toHaveLength(1)

    const onSelectBuiltIn = vi.fn()
    const onSelectCustom = vi.fn()
    const onSaveCustom = vi.fn()
    const onDeleteCustom = vi.fn()

    render(
      <WorkbenchProviders>
        <AppSavedViewsBar
          builtInViews={[
            { id: 'all', label: 'All', count: 10 },
            { id: 'active', label: 'Active', count: 4 },
          ]}
          activeViewId="all"
          customViews={result.current.customViews}
          onSelectBuiltIn={onSelectBuiltIn}
          onSelectCustom={onSelectCustom}
          onSaveCustom={onSaveCustom}
          onDeleteCustom={onDeleteCustom}
        />
      </WorkbenchProviders>,
    )

    fireEvent.click(screen.getByTestId('saved-views-bar-view-active'))
    expect(onSelectBuiltIn).toHaveBeenCalledWith('active')

    fireEvent.click(screen.getByTestId('saved-views-bar-custom-custom:urgent-items'))
    expect(onSelectCustom).toHaveBeenCalledWith(result.current.customViews[0])

    fireEvent.click(screen.getByTestId('saved-views-bar-save-open'))
    fireEvent.click(screen.getByTestId('saved-views-bar-save-confirm'))
    expect(screen.getByRole('alert')).toHaveTextContent('Please enter a view name')

    fireEvent.change(screen.getByTestId('saved-views-bar-save-input'), { target: { value: 'My Queue' } })
    fireEvent.click(screen.getByTestId('saved-views-bar-save-confirm'))
    expect(onSaveCustom).toHaveBeenCalledWith('My Queue')

    fireEvent.click(screen.getByTestId('saved-views-bar-delete-custom:urgent-items'))
    expect(onDeleteCustom).toHaveBeenCalledWith(result.current.customViews[0])

    let removedView: ReturnType<typeof result.current.deleteView> | undefined
    act(() => {
      removedView = result.current.deleteView('custom:urgent-items')
    })
    expect(removedView).toMatchObject({ id: 'custom:urgent-items', name: 'Urgent Items' })
    expect(result.current.customViews).toHaveLength(0)
    expect(result.current.activeViewId).toBe('all')
    expect(onDeleteHook).toHaveBeenCalledTimes(1)
    expect(onDeleteHook).toHaveBeenCalledWith(removedView)
  })
})

describe('GKit v0.10.0 AppConnectionStatusBadge paused/buffered uplift', () => {
  it('renders paused label, buffered count pill, and triggers onResume when clicked', () => {
    const onResume = vi.fn()
    render(
      <WorkbenchProviders>
        <AppConnectionStatusBadge
          status="connected"
          label="Live"
          paused
          pausedLabel="Paused"
          bufferedCount={7}
          tooltip="Stream paused"
          resumeAriaLabel="Resume stream"
          onResume={onResume}
        />
      </WorkbenchProviders>,
    )

    const btn = screen.getByRole('button', { name: 'Paused (+7) — Resume stream' })
    expect(btn).toHaveAttribute('data-paused', 'true')
    expect(btn).toHaveTextContent('+7')
    fireEvent.click(btn)
    expect(onResume).toHaveBeenCalledTimes(1)
  })
})

describe('GKit v0.10.0 appearance favicon sync, workbenchTabs.getCloseImpact, and DialogBody focus reveal', () => {
  it('syncs canonical favicon link via createAppearanceController & viteAppearanceBootstrapPlugin', () => {
    const stray = document.createElement('link')
    stray.rel = 'icon'
    stray.href = '/old.png'
    document.head.appendChild(stray)

    const controller = createAppearanceController<'cobalt' | 'sakura' | 'astral' | 'emerald'>({
      storagePrefix: 'v10_fav_test',
      storage: null,
      defaultTheme: 'dark',
      defaultAccent: 'sakura',
      faviconHref: (theme, accent) => `/favicons/${theme}-${accent}.svg`,
    })

    const icons = document.head.querySelectorAll('link[rel="icon"]')
    expect(icons).toHaveLength(1)
    expect(icons[0]?.id).toBe('app-favicon')
    expect(icons[0]?.getAttribute('href')).toBe('/favicons/dark-sakura.svg')

    controller.setTheme('light')
    controller.setAccent('emerald')
    expect(document.getElementById('app-favicon')?.getAttribute('href')).toBe('/favicons/light-emerald.svg')
    controller.dispose()

    // Bootstrap script & Vite plugin embed pre-resolved favicon table
    const script = createAppearanceBootstrapScript({
      storagePrefix: 'v10_boot',
      defaultTheme: 'dark',
      defaultAccent: 'astral',
      faviconHref: (theme, accent) => `/favicons/${theme}-${accent}.svg`,
    })
    expect(script).toContain('/favicons/dark-astral.svg')
    expect(script).toContain('/favicons/light-cobalt.svg')

    const plugin = viteAppearanceBootstrapPlugin({
      faviconHref: (theme, accent) => `/favicons/${theme}-${accent}.svg`,
    })
    const result = plugin.transformIndexHtml('<html><head></head></html>')
    expect(result.tags[0]?.children).toContain('/favicons/dark-sakura.svg')

    syncAppearanceFavicon('/favicons/custom.png')
    expect(document.getElementById('app-favicon')?.getAttribute('type')).toBeNull()
  })

  it('computes closedDirtyTabs and nextActiveTab accurately in workbenchTabs.getCloseImpact', () => {
    const state = createInitialWorkbenchTabsState({
      initialTabs: [
        { id: 'home', path: '/', label: 'Home', pinned: true, closable: false },
        { id: 'a', path: '/a', label: 'A', dirty: true },
        { id: 'b', path: '/b', label: 'B', dirty: false },
        { id: 'c', path: '/c', label: 'C', dirty: true },
      ],
    })
    const activeState = { ...state, activeId: 'b' }

    const closeSingle = getCloseImpact(activeState, { type: 'close', id: 'b' })
    expect(closeSingle.closedTabs.map((t) => t.id)).toEqual(['b'])
    expect(closeSingle.closedDirtyTabs).toEqual([])
    expect(closeSingle.nextActiveTab?.id).toBe('c')

    const closeOthers = getCloseImpact(activeState, { type: 'closeOthers', id: 'b' })
    expect(closeOthers.closedTabs.map((t) => t.id)).toEqual(['a', 'c'])
    expect(closeOthers.closedDirtyTabs.map((t) => t.id)).toEqual(['a', 'c'])
    expect(closeOthers.nextActiveId).toBe('b')

    const closeAll = getCloseImpact(activeState, { type: 'closeAll' })
    expect(closeAll.closedTabs.map((t) => t.id)).toEqual(['a', 'b', 'c'])
    expect(closeAll.closedDirtyTabs.map((t) => t.id)).toEqual(['a', 'c'])
    expect(closeAll.nextActiveTab?.id).toBe('home')
  })

  it('scrolls obscured focused inputs cleanly into view inside DialogBody', () => {
    render(
      <WorkbenchProviders>
        <Dialog open onOpenChange={() => {}}>
          <DialogContent stickyLayout scrollable={false}>
            <DialogHeader sticky>
              <DialogTitle>Scroll Test</DialogTitle>
            </DialogHeader>
            <DialogBody>
              <input aria-label="Bottom field" />
            </DialogBody>
          </DialogContent>
        </Dialog>
      </WorkbenchProviders>,
    )

    const body = document.querySelector('[data-slot="dialog-body"]') as HTMLElement
    const viewport = (body.querySelector('[data-radix-scroll-area-viewport]') as HTMLElement) ?? body
    const input = screen.getByLabelText('Bottom field')

    const scrollBySpy = vi.fn()
    viewport.scrollBy = scrollBySpy
    vi.spyOn(viewport, 'getBoundingClientRect').mockReturnValue({
      top: 100,
      bottom: 300,
      left: 0,
      right: 400,
      width: 400,
      height: 200,
      x: 0,
      y: 100,
      toJSON: () => ({}),
    })
    vi.spyOn(input, 'getBoundingClientRect').mockReturnValue({
      top: 310,
      bottom: 340,
      left: 16,
      right: 300,
      width: 284,
      height: 30,
      x: 16,
      y: 310,
      toJSON: () => ({}),
    })

    fireEvent.focus(input)
    expect(scrollBySpy).toHaveBeenCalledWith({ top: 52, behavior: 'auto' })
  })
})

describe('GKit v0.10.0 manualChunks tiers, subpath barrels, AppDateTimeRangePicker & downloadBlob', () => {
  it('splits @gewuyou/gkit-ui into overlays/forms/release/core tiers and exports subpath barrels', () => {
    const chunk = createWorkbenchManualChunks({ splitGKitUiByTier: true })
    expect(chunk('/app/node_modules/@gewuyou/gkit-ui/dist/components/ui/Dialog.js')).toBe('vendor-gkit-overlays')
    expect(chunk('/app/node_modules/@gewuyou/gkit-ui/dist/overlays/index.js')).toBe('vendor-gkit-overlays')
    expect(chunk('/app/node_modules/@gewuyou/gkit-ui/dist/components/ui/AppDateTimeRangePicker.js')).toBe(
      'vendor-gkit-forms',
    )
    expect(chunk('/app/node_modules/@gewuyou/gkit-ui/dist/forms/index.js')).toBe('vendor-gkit-forms')
    expect(chunk('/app/node_modules/@gewuyou/gkit-ui/dist/components/ui/AppReleaseUpdateDialog.js')).toBe(
      'vendor-gkit-release',
    )
    expect(chunk('/app/node_modules/@gewuyou/gkit-ui/dist/release/index.js')).toBe('vendor-gkit-release')
    expect(chunk('/app/node_modules/@gewuyou/gkit-ui/dist/components/ui/Button.js')).toBe('vendor-gkit-core')

    expect(typeof FormsSubpath.AppDateTimeRangePicker).toBe('function')
    expect(typeof OverlaysSubpath.AppDrawer).toBe('function')
    expect(typeof ReleaseSubpath.AppReleaseUpdateDialog).toBe('function')
    expect(typeof downloadBlob).toBe('function')
    expect(typeof downloadText).toBe('function')
  })

  it('supports Local/UTC timezone mode, ISO round-trip, and order validation in AppDateTimeRangePicker', () => {
    const iso = composeDateTimeIso('2026-04-05', '14:30', 'utc')
    expect(iso).toBe('2026-04-05T14:30:00.000Z')
    expect(splitDateTimeIso(iso, 'utc')).toEqual({ date: '2026-04-05', time: '14:30' })

    const onChange = vi.fn()
    render(
      <WorkbenchProviders>
        <AppDateTimeRangePicker
          variant="inline"
          value={{
            start: '2026-04-05T16:00:00.000Z',
            end: '2026-04-05T14:00:00.000Z',
            mode: 'utc',
          }}
          onValueChange={onChange}
        />
      </WorkbenchProviders>,
    )

    expect(screen.getByTestId('date-time-range-tz-badge')).toHaveTextContent('UTC')
    expect(screen.getByTestId('date-time-range-error')).toHaveTextContent('End time must be after start time')

    fireEvent.click(screen.getByRole('button', { name: 'Local' }))
    expect(onChange).toHaveBeenCalledWith({
      start: '2026-04-05T16:00:00.000Z',
      end: '2026-04-05T14:00:00.000Z',
      mode: 'local',
    })
  })
})
