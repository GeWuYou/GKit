import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { act, fireEvent, render, renderHook, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { checkI18nGovernance } from '../src/checks/i18n.js'
import { runCli } from '../src/checks/cli.js'
import { isExemptPath } from '../src/checks/shared.js'
import {
  AppConnectionStatusBadge,
  AppReleaseUpdateDialog,
  Button,
  WorkbenchUiProvider,
  createAppearanceBootstrapScript,
  createAppearanceController,
  createToastChannel,
  mapRealtimeStatusToBadge,
  useConfirm,
  useReleaseUpdateController,
  useToastActions,
  useUnsavedChanges,
  useWorkbenchUi,
} from '../src/index.js'
import { AppCompareLightbox, EXTENDED_MEDIA_BACKDROPS, getMediaBackdropStyle } from '../src/media/index.js'
import { WorkbenchProviders } from '../src/provider/index.js'
import {
  LiveRefreshProvider,
  connectEventStream,
  useAdaptivePollInterval,
  useEventStreamInvalidation,
  useLiveRefresh,
} from '../src/realtime/index.js'
import { createWorkbenchManualChunks, viteAppearanceBootstrapPlugin } from '../src/vite/index.js'

const tempDirs: string[] = []

function makeTempDir(files: Record<string, string>): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gkit-v8-unifiers-'))
  tempDirs.push(dir)
  for (const [rel, content] of Object.entries(files)) {
    const abs = path.join(dir, rel)
    fs.mkdirSync(path.dirname(abs), { recursive: true })
    fs.writeFileSync(abs, content, 'utf8')
  }
  return dir
}

function createControlledStream() {
  const encoder = new TextEncoder()
  let controller: ReadableStreamDefaultController<Uint8Array> | null = null
  const stream = new ReadableStream<Uint8Array>({
    start(ctrl) {
      controller = ctrl
    },
  })
  return {
    stream,
    push(text: string) {
      controller?.enqueue(encoder.encode(text))
    },
  }
}

async function flushMicrotasks(count = 6): Promise<void> {
  for (let i = 0; i < count; i += 1) await Promise.resolve()
}

beforeEach(() => {
  Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true })
  Object.defineProperty(navigator, 'onLine', { value: true, configurable: true })
})

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
  window.localStorage.clear()
  document.documentElement.removeAttribute('data-theme')
  document.documentElement.removeAttribute('data-accent')
  document.documentElement.removeAttribute('data-surface')
  document.documentElement.removeAttribute('data-density')
  document.documentElement.removeAttribute('lang')
  document.documentElement.classList.remove('dark')
  while (tempDirs.length > 0) {
    fs.rmSync(tempDirs.pop()!, { recursive: true, force: true })
  }
})

describe('Group 4: Realtime unifiers, ConnectionStatusBadge, online/offline reconnect', () => {
  it('maps RealtimeConnectionStatus to badge tones and accepts RealtimeConnectionStatus directly', () => {
    expect(mapRealtimeStatusToBadge('connected')).toBe('connected')
    expect(mapRealtimeStatusToBadge('connecting')).toBe('connecting')
    expect(mapRealtimeStatusToBadge('reconnecting')).toBe('reconnecting')
    expect(mapRealtimeStatusToBadge('idle')).toBe('polling')
    expect(mapRealtimeStatusToBadge('unauthorized')).toBe('disconnected')
    expect(mapRealtimeStatusToBadge('unavailable')).toBe('disconnected')

    const onReconnect = vi.fn()
    render(
      <WorkbenchProviders>
        <AppConnectionStatusBadge
          status="unavailable"
          label="Unavailable"
          tooltip="Stream unavailable"
          onReconnect={onReconnect}
        />
      </WorkbenchProviders>,
    )
    const badge = screen.getByTestId('realtime-status-badge')
    expect(badge).toHaveAttribute('data-status', 'unavailable')
    expect(badge).toHaveAttribute('data-badge-status', 'disconnected')
    fireEvent.click(badge)
    expect(onReconnect).toHaveBeenCalledTimes(1)
  })

  it('buffers topics while paused and invokes onReconnect in useEventStreamInvalidation & adapts intervals in useAdaptivePollInterval', async () => {
    vi.useFakeTimers()
    const onInvalidate = vi.fn()
    const onReconnect = vi.fn()
    let liveApi: ReturnType<typeof useLiveRefresh> | null = null

    function Consumer({ paused, status }: { paused: boolean; status: 'connected' | 'reconnecting' }) {
      liveApi = useLiveRefresh()
      const inv = useEventStreamInvalidation({
        topics: ['jobs', 'assets'],
        paused,
        onInvalidate,
        onReconnect,
      })
      const poll = useAdaptivePollInterval({
        status,
        connectedIntervalMs: 60_000,
        degradedIntervalMs: 5_000,
        hiddenIntervalMs: false,
        offlineIntervalMs: false,
      })
      return (
        <div>
          <span data-testid="buffered">{inv.bufferedTopics.join(',')}</span>
          <span data-testid="poll">{String(poll)}</span>
        </div>
      )
    }

    const { rerender } = render(
      <LiveRefreshProvider>
        <Consumer paused status="connected" />
      </LiveRefreshProvider>,
    )

    expect(screen.getByTestId('poll')).toHaveTextContent('60000')
    act(() => {
      liveApi!.invalidate(['jobs'])
      liveApi!.invalidate(['assets'])
      liveApi!.invalidate(['ignored'])
    })
    expect(onInvalidate).not.toHaveBeenCalled()
    expect(screen.getByTestId('buffered')).toHaveTextContent('jobs,assets')

    rerender(
      <LiveRefreshProvider>
        <Consumer paused={false} status="reconnecting" />
      </LiveRefreshProvider>,
    )
    expect(onInvalidate).toHaveBeenCalledTimes(1)
    expect(onInvalidate.mock.calls[0]?.[0]).toEqual(['jobs', 'assets'])
    expect(screen.getByTestId('poll')).toHaveTextContent('5000')

    // Hidden & offline drop adaptive poll interval to false
    act(() => {
      Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true })
      document.dispatchEvent(new Event('visibilitychange'))
    })
    expect(screen.getByTestId('poll')).toHaveTextContent('false')

    act(() => {
      Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true })
      document.dispatchEvent(new Event('visibilitychange'))
      Object.defineProperty(navigator, 'onLine', { value: false, configurable: true })
      window.dispatchEvent(new Event('offline'))
    })
    expect(screen.getByTestId('poll')).toHaveTextContent('false')
  })

  it('pauses SSE stream on window offline and immediately reconnects on online, triggering useEventStreamInvalidation onReconnect', async () => {
    vi.useFakeTimers()
    const stream1 = createControlledStream()
    const stream2 = createControlledStream()
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response(stream1.stream, { status: 200 }))
      .mockResolvedValueOnce(new Response(stream2.stream, { status: 200 }))

    const client = connectEventStream({
      url: '/api/events',
      fetch: fetchMock,
      debounceMs: 0,
    })

    const onReconnect = vi.fn()
    const onInvalidate = vi.fn()
    renderHook(() =>
      useEventStreamInvalidation({
        client,
        onInvalidate,
        onReconnect,
      }),
    )

    await flushMicrotasks()
    expect(client.getStatus()).toBe('connected')

    await act(async () => {
      window.dispatchEvent(new Event('offline'))
      await flushMicrotasks()
    })
    expect(client.getStatus()).toBe('reconnecting')

    await act(async () => {
      window.dispatchEvent(new Event('online'))
      await flushMicrotasks()
    })
    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(client.getStatus()).toBe('connected')
    expect(onReconnect).toHaveBeenCalledTimes(1)
    client.destroy()
  })
})

describe('Group 4: WorkbenchProviders, Appearance Bootstrap Vite Plugin & Controller Sync', () => {
  it('WorkbenchProviders composes all 5 providers and stabilizes inline messages memoization', () => {
    const seenValues = new Set<unknown>()

    function Probe() {
      const ui = useWorkbenchUi()
      seenValues.add(ui)
      const unsaved = useUnsavedChanges()
      const confirm = useConfirm()
      const toasts = useToastActions()
      return (
        <div>
          <span data-testid="close-label">{ui.messages.common.close}</span>
          <span data-testid="dirty">{String(unsaved.hasUnsavedChanges)}</span>
          <Button onClick={() => toasts.success('Bootstrapped!')}>Toast</Button>
          <Button onClick={() => void confirm({ title: 'Check', description: 'Ready' })}>Confirm</Button>
        </div>
      )
    }

    const { rerender } = render(
      <WorkbenchProviders locale="en" messages={{ common: { close: 'Dismiss' } }}>
        <Probe />
      </WorkbenchProviders>,
    )
    // Re-render with a brand-new inline messages object of identical content
    rerender(
      <WorkbenchProviders locale="en" messages={{ common: { close: 'Dismiss' } }}>
        <Probe />
      </WorkbenchProviders>,
    )

    expect(seenValues.size).toBe(1)
    expect(screen.getByTestId('close-label')).toHaveTextContent('Dismiss')
    fireEvent.click(screen.getByRole('button', { name: 'Toast' }))
    expect(screen.getByRole('status')).toHaveTextContent('Bootstrapped!')
  })

  it('WorkbenchProviders preserves default renderToaster: true when toast options omit renderToaster, and respects explicit renderToaster: false', () => {
    const channel = createToastChannel()
    const first = render(
      <WorkbenchProviders toast={{ channel }}>
        <div>Workspace</div>
      </WorkbenchProviders>,
    )

    expect(screen.getByTestId('app-toaster')).toBeInTheDocument()
    act(() => {
      channel.info('Channel toast rendered')
    })
    expect(screen.getByRole('status')).toHaveTextContent('Channel toast rendered')
    first.unmount()

    const channel2 = createToastChannel()
    render(
      <WorkbenchProviders toast={{ channel: channel2, renderToaster: false }}>
        <div>Workspace Without Toaster</div>
      </WorkbenchProviders>,
    )
    expect(screen.queryByTestId('app-toaster')).toBeNull()
  })

  it('supports locale options in createAppearanceBootstrapScript, injects via viteAppearanceBootstrapPlugin, and syncs createAppearanceController cross-tab', () => {
    window.localStorage.setItem('myapp_theme', 'dark')
    window.localStorage.setItem('myapp_accent', 'gold')
    window.localStorage.setItem('myapp_locale', 'zh-CN')

    const script = createAppearanceBootstrapScript({
      storagePrefix: 'myapp',
      defaultSurface: 'calibrated',
      validAccents: ['cobalt', 'gold'],
      defaultLocale: 'en',
      detectBrowserLocale: true,
      setHtmlLang: true,
    })
    new Function(script)()
    expect(document.documentElement.dataset.theme).toBe('dark')
    expect(document.documentElement.dataset.accent).toBe('gold')
    expect(document.documentElement.dataset.surface).toBe('calibrated')
    expect(document.documentElement.lang).toBe('zh-CN')

    const plugin = viteAppearanceBootstrapPlugin({
      storagePrefix: 'myapp',
      nonce: 'csp-123',
      setHtmlLang: true,
    })
    expect(plugin.name).toBe('gkit:appearance-bootstrap')
    const transformed = plugin.transformIndexHtml('<html><head></head><body></body></html>')
    expect(transformed.tags).toHaveLength(1)
    expect(transformed.tags[0]?.tag).toBe('script')
    expect(transformed.tags[0]?.attrs).toEqual({ nonce: 'csp-123' })
    expect(transformed.tags[0]?.injectTo).toBe('head-prepend')
    expect(transformed.tags[0]?.children).toContain('myapp_locale')

    // AppearanceController: validAccents, onChange, cross-tab storage sync
    const onChange = vi.fn()
    const ctrl = createAppearanceController({
      storagePrefix: 'sync_app',
      validAccents: ['cobalt', 'custom-amber'] as const,
      defaultAccent: 'cobalt',
      defaultTheme: 'light',
      onChange,
    })
    ctrl.setAccent('custom-amber')
    expect(ctrl.getSnapshot().accent).toBe('custom-amber')
    expect(onChange).toHaveBeenCalledTimes(1)

    // Cross-tab storage event updates snapshot + DOM + notifies onChange
    window.dispatchEvent(
      new StorageEvent('storage', {
        key: 'sync_app_theme',
        newValue: 'dark',
        storageArea: window.localStorage,
      }),
    )
    expect(ctrl.getSnapshot().theme).toBe('dark')
    expect(document.documentElement.dataset.theme).toBe('dark')
    expect(onChange).toHaveBeenCalledTimes(2)
    ctrl.dispose()
  })
})

describe('Group 4: Release Update Controller & AppCompareLightbox pins/slots/backdrops', () => {
  it('orchestrates check -> apply -> version arrival -> reload in useReleaseUpdateController and AppReleaseUpdateDialog', async () => {
    vi.useFakeTimers()
    const onReload = vi.fn()
    let polls = 0

    const { result } = renderHook(() =>
      useReleaseUpdateController({
        initialCurrentVersion: '0.7.0',
        pollIntervalMs: 500,
        pollTimeoutMs: 5000,
        onReload,
        check: async () => ({
          status: 'available',
          currentVersion: '0.7.0',
          latestVersion: '0.8.0',
          manifestVerified: true,
          canApply: true,
        }),
        apply: async () => ({ targetVersion: '0.8.0', awaitArrival: true }),
        pollVersion: async () => {
          polls += 1
          return polls === 1 ? { ok: false } : { ok: true, version: 'v0.8.0' }
        },
      }),
    )

    await act(async () => {
      await result.current.checkNow()
    })
    expect(result.current.status).toBe('available')
    expect(result.current.latestVersion).toBe('0.8.0')

    await act(async () => {
      await result.current.applyNow()
      await flushMicrotasks()
    })
    expect(result.current.arrival.status).toBe('reconnecting')

    await act(async () => {
      await vi.advanceTimersByTimeAsync(500)
    })
    expect(result.current.arrival.arrived).toBe(true)

    render(
      <WorkbenchProviders>
        <AppReleaseUpdateDialog
          open
          onOpenChange={() => {}}
          currentVersion={result.current.currentVersion}
          latestVersion={result.current.latestVersion}
          status={result.current.status}
          arrival={result.current.arrival}
          onReload={result.current.reload}
        />
      </WorkbenchProviders>,
    )
    fireEvent.click(screen.getByRole('button', { name: 'Reload now' }))
    expect(onReload).toHaveBeenCalledTimes(1)
  })

  it('renders AppCompareLightbox sidePanel/headerExtra/footerExtra/pins with <4px drag guard and supports clay/white backdrops', () => {
    const onPinAdd = vi.fn()
    const onPinClick = vi.fn()

    expect(getMediaBackdropStyle('clay')).toEqual({ backgroundColor: 'var(--gkit-media-backdrop-clay)' })
    expect(getMediaBackdropStyle('white')).toEqual({ backgroundColor: 'var(--gkit-media-backdrop-white)' })

    render(
      <WorkbenchProviders>
        <AppCompareLightbox
          open
          onOpenChange={() => {}}
          defaultMode="flicker"
          defaultBackdrop="clay"
          backdropPresets={EXTENDED_MEDIA_BACKDROPS}
          asset={{ name: 'sprite.png', beforeUrl: 'before.png', afterUrl: 'after.png' }}
          headerExtra={<span data-testid="lb-header-extra">v2</span>}
          sidePanel={<div data-testid="lb-side-panel">Review Notes</div>}
          footerExtra={<span data-testid="lb-footer-extra">2 pins</span>}
          pins={[{ id: 'p1', x: 0.5, y: 0.5, label: '1', onClick: onPinClick }]}
          onPinAdd={onPinAdd}
        />
      </WorkbenchProviders>,
    )

    expect(screen.getByRole('button', { name: 'Clay' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: 'White' })).toBeInTheDocument()
    expect(screen.getByTestId('lb-header-extra')).toBeInTheDocument()
    expect(screen.getByTestId('lb-side-panel')).toBeInTheDocument()
    expect(screen.getByTestId('lb-footer-extra')).toBeInTheDocument()

    // Clicking existing pin invokes pin.onClick without calling onPinAdd
    fireEvent.click(screen.getByRole('button', { name: '1' }))
    expect(onPinClick).toHaveBeenCalledTimes(1)
    expect(onPinAdd).not.toHaveBeenCalled()

    const overlay = screen.getByTestId('compare-pin-overlay')
    vi.spyOn(overlay, 'getBoundingClientRect').mockReturnValue({
      left: 0,
      top: 0,
      right: 200,
      bottom: 100,
      width: 200,
      height: 100,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    })

    // Drag >= 4px (panning) MUST NOT add a pin
    fireEvent.pointerDown(overlay, { button: 0, pointerId: 1, clientX: 50, clientY: 50 })
    fireEvent.pointerMove(overlay, { button: 0, pointerId: 1, clientX: 60, clientY: 50 })
    fireEvent.pointerUp(overlay, { button: 0, pointerId: 1, clientX: 60, clientY: 50 })
    expect(onPinAdd).not.toHaveBeenCalled()

    // Click with travel < 4px adds a normalized pin
    fireEvent.pointerDown(overlay, { button: 0, pointerId: 2, clientX: 100, clientY: 50 })
    fireEvent.pointerMove(overlay, { button: 0, pointerId: 2, clientX: 101, clientY: 51 })
    fireEvent.pointerUp(overlay, { button: 0, pointerId: 2, clientX: 101, clientY: 51 })
    expect(onPinAdd).toHaveBeenCalledWith({ x: 0.505, y: 0.51 })
  })

  it('keeps SplitCurtainCompare handle draggable above pin overlay in split mode while stage clicks add pins without jumping the curtain', () => {
    const onPinAdd = vi.fn()
    const onPinClick = vi.fn()

    render(
      <WorkbenchProviders>
        <AppCompareLightbox
          open
          onOpenChange={() => {}}
          defaultMode="split"
          asset={{ name: 'sprite.png', beforeUrl: 'before.png', afterUrl: 'after.png' }}
          pins={[{ id: 'p1', x: 0.25, y: 0.5, label: '1', onClick: onPinClick }]}
          onPinAdd={onPinAdd}
        />
      </WorkbenchProviders>,
    )

    const stage = screen.getByTestId('split-curtain-stage')
    const handle = screen.getByTestId('split-curtain-handle')
    const overlay = screen.getByTestId('compare-pin-overlay')
    const rect = {
      left: 0,
      top: 0,
      right: 200,
      bottom: 100,
      width: 200,
      height: 100,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    }
    vi.spyOn(stage, 'getBoundingClientRect').mockReturnValue(rect)
    vi.spyOn(overlay, 'getBoundingClientRect').mockReturnValue(rect)

    expect(handle.className).toContain('z-20')
    expect(handle).toHaveAttribute('aria-valuenow', '50')

    // Dragging the curtain handle updates split position without dropping a pin
    fireEvent.pointerDown(handle, { button: 0, pointerId: 1, clientX: 100, clientY: 50 })
    fireEvent.pointerMove(handle, { button: 0, pointerId: 1, clientX: 150, clientY: 50 })
    fireEvent.pointerUp(handle, { button: 0, pointerId: 1, clientX: 150, clientY: 50 })
    expect(handle).toHaveAttribute('aria-valuenow', '75')
    expect(onPinAdd).not.toHaveBeenCalled()

    // Clicking the pin overlay adds a pin without jumping the curtain away from 75%
    fireEvent.pointerDown(overlay, { button: 0, pointerId: 2, clientX: 40, clientY: 50 })
    fireEvent.pointerUp(overlay, { button: 0, pointerId: 2, clientX: 41, clientY: 50 })
    expect(onPinAdd).toHaveBeenCalledWith({ x: 0.205, y: 0.5 })
    expect(handle).toHaveAttribute('aria-valuenow', '75')

    // Clicking an existing pin fires pin.onClick without moving the curtain or adding another pin
    fireEvent.click(screen.getByRole('button', { name: '1' }))
    expect(onPinClick).toHaveBeenCalledTimes(1)
    expect(onPinAdd).toHaveBeenCalledTimes(1)
    expect(handle).toHaveAttribute('aria-valuenow', '75')
  })

  it('supports standalone video ArrowLeft/ArrowRight frame stepping in AppCompareLightbox without ShortcutProvider', () => {
    render(
      <WorkbenchUiProvider>
        <AppCompareLightbox
          open
          onOpenChange={() => {}}
          asset={{ name: 'anim.mp4', afterUrl: 'anim.mp4', mimeType: 'video/mp4', fps: 20 }}
          sidePanel={<input aria-label="Review note" />}
        />
      </WorkbenchUiProvider>,
    )

    const video = document.querySelector('video') as HTMLVideoElement
    expect(video).toBeTruthy()
    Object.defineProperty(video, 'duration', { value: 10, configurable: true })
    Object.defineProperty(video, 'paused', { value: true, configurable: true })
    video.currentTime = 1

    const rightEvt = new KeyboardEvent('keydown', { key: 'ArrowRight', cancelable: true, bubbles: true })
    act(() => {
      window.dispatchEvent(rightEvt)
    })
    expect(rightEvt.defaultPrevented).toBe(true)
    expect(video.currentTime).toBeCloseTo(1.05, 5)

    const leftEvt = new KeyboardEvent('keydown', { key: 'ArrowLeft', cancelable: true, bubbles: true })
    act(() => {
      window.dispatchEvent(leftEvt)
    })
    expect(leftEvt.defaultPrevented).toBe(true)
    expect(video.currentTime).toBeCloseTo(1, 5)

    // Editable target or modified keys must not hijack video frame stepping
    fireEvent.keyDown(screen.getByLabelText('Review note'), { key: 'ArrowRight' })
    expect(video.currentTime).toBeCloseTo(1, 5)

    const altRightEvt = new KeyboardEvent('keydown', {
      key: 'ArrowRight',
      altKey: true,
      cancelable: true,
      bubbles: true,
    })
    act(() => {
      window.dispatchEvent(altRightEvt)
    })
    expect(video.currentTime).toBeCloseTo(1, 5)
  })
})

describe('Group 4: Governance checks (glob, placeholder parity, CLI presets) & manualChunks splits', () => {
  it('matches glob patterns in isExemptPath, emits i18n-placeholder-parity, and runs CLI --preset pre-build|post-build|all', async () => {
    expect(isExemptPath('src/modules/assets/preview/Grid.tsx', ['src/modules/*/preview/**'])).toBe(true)
    expect(isExemptPath('src/modules/assets/preview/sub/Deep.tsx', ['src/modules/*/preview/**'])).toBe(true)
    expect(isExemptPath('src/modules/assets/main/Grid.tsx', ['src/modules/*/preview/**'])).toBe(false)
    expect(isExemptPath('src/modules/a/b/preview/Grid.tsx', ['src/modules/*/preview/**'])).toBe(false)

    const root = makeTempDir({
      'src/index.css': `@import '@gewuyou/gkit-ui/tokens.css';\n@import '@gewuyou/gkit-ui/styles.css';`,
      'src/locales/zh-CN.ts': `export const zhCN = { hello: '你好 {name}', count: '共 {{total}} 项' } as const`,
      'src/locales/en.ts': `export const en = { hello: 'Hello {user}', count: 'Total {{total}}' } as const`,
    })

    const i18nViolations = checkI18nGovernance(root)
    expect(i18nViolations.map((v) => v.rule)).toContain('i18n-placeholder-parity')

    const logSpy = vi.spyOn(console, 'log').mockImplementation(() => {})
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {})

    const postCode = await runCli(['--preset', 'post-build', '--root', root])
    expect(postCode).toBe(0)

    const invalidCode = await runCli(['--preset', 'bogus', '--root', root])
    expect(invalidCode).toBe(1)

    logSpy.mockRestore()
    errSpy.mockRestore()
  })

  it('splits GKit subpaths and Radix overlay vs core tiers in createWorkbenchManualChunks', () => {
    const manualChunks = createWorkbenchManualChunks({
      splitGKitSubpaths: true,
      splitRadixByTier: true,
    })

    expect(manualChunks('/app/node_modules/@gewuyou/gkit-ui/dist/charts/AppEChart.js')).toBe('vendor-gkit-charts')
    expect(manualChunks('/app/node_modules/@gewuyou/gkit-ui/dist/media/AppCompareLightbox.js')).toBe(
      'vendor-gkit-media',
    )
    expect(manualChunks('/app/node_modules/@gewuyou/gkit-ui/dist/components/data/AppDataTable.js')).toBe(
      'vendor-gkit-data',
    )
    expect(manualChunks('/app/node_modules/@gewuyou/gkit-ui/dist/components/shell/AppWorkbenchShell.js')).toBe(
      'vendor-gkit-shell',
    )
    expect(manualChunks('/app/node_modules/@gewuyou/gkit-ui/dist/components/ui/Button.js')).toBe('vendor-gkit-core')

    expect(manualChunks('/app/node_modules/@radix-ui/react-dialog/dist/index.mjs')).toBe('vendor-radix-overlays')
    expect(manualChunks('/app/node_modules/@radix-ui/react-popover/dist/index.mjs')).toBe('vendor-radix-overlays')
    expect(manualChunks('/app/node_modules/@radix-ui/react-tabs/dist/index.mjs')).toBe('vendor-radix-core')
    expect(manualChunks('/app/node_modules/@radix-ui/react-checkbox/dist/index.mjs')).toBe('vendor-radix-core')
  })

  it('declares v0.13.1 and ./shell, ./platform, ./provider, ./editor, ./forms, ./overlays, ./release, ./ai subpath exports in package.json', () => {
    const pkg = JSON.parse(fs.readFileSync(path.resolve(import.meta.dirname, '..', 'package.json'), 'utf8')) as {
      version: string
      exports: Record<string, unknown>
    }
    expect(pkg.version).toBe('0.13.1')
    expect(pkg.exports['./shell']).toBeDefined()
    expect(pkg.exports['./platform']).toBeDefined()
    expect(pkg.exports['./provider']).toBeDefined()
    expect(pkg.exports['./editor']).toBeDefined()
    expect(pkg.exports['./forms']).toBeDefined()
    expect(pkg.exports['./overlays']).toBeDefined()
    expect(pkg.exports['./release']).toBeDefined()
    expect(pkg.exports['./ai']).toBeDefined()
  })
})
