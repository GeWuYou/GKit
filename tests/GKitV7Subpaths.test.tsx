import { act, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Page, Request, Response, Route } from '@playwright/test'
import { WorkbenchUiProvider } from '../src/index.js'
import {
  browserTimezone,
  formatBytes,
  formatDateOnly,
  formatDateTime,
  formatDuration,
  formatElapsedSince,
  formatPercent,
  formatRelativeTime,
  formatTimeOnly,
  isValidTimezone,
  toValidDate,
} from '../src/format/index.js'
import {
  AppBackdropSwitcher,
  AppCompareLightbox,
  DEFAULT_MEDIA_BACKDROPS,
  MediaViewportCanvas,
  SplitCurtainCompare,
  getMediaBackdropStyle,
} from '../src/media/index.js'
import {
  BrowserEvidenceReporter,
  RealApiFaults,
  emptyStateGeometryFindings,
  type EvidenceTestInfo,
} from '../src/testing/index.js'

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

import { AppEChart, useChartPalette } from '../src/charts/index.js'

afterEach(() => {
  vi.clearAllMocks()
  document.documentElement.removeAttribute('data-theme')
  document.documentElement.removeAttribute('data-accent')
  document.documentElement.removeAttribute('data-surface')
  document.documentElement.style.cssText = ''
})

describe('Format subpath (src/format)', () => {
  it('formats dates and times across explicit IANA timezones without hardcoding a locale region', () => {
    const iso = '2026-07-15T14:30:45Z'
    expect(browserTimezone().length).toBeGreaterThan(0)
    expect(isValidTimezone('UTC')).toBe(true)
    expect(isValidTimezone('America/New_York')).toBe(true)
    expect(isValidTimezone('Europe/London')).toBe(true)
    expect(isValidTimezone('Invalid/Zone')).toBe(false)
    expect(toValidDate('not-a-date')).toBeNull()

    expect(formatTimeOnly(iso, { locale: 'en-GB', timeZone: 'UTC' })).toBe('14:30:45')
    expect(formatTimeOnly(iso, { locale: 'en-GB', timeZone: 'America/New_York' })).toBe('10:30:45')
    expect(formatTimeOnly(iso, { locale: 'en-GB', timeZone: 'Europe/London' })).toBe('15:30:45')
    expect(formatTimeOnly(iso, { locale: 'en-GB', timeZone: 'UTC', includeSeconds: false })).toBe('14:30')

    expect(formatDateOnly('2026-07-15T01:00:00Z', { locale: 'en-US', timeZone: 'UTC' })).toContain('15')
    expect(formatDateOnly('2026-07-15T01:00:00Z', { locale: 'en-US', timeZone: 'America/New_York' })).toContain('14')

    expect(
      formatDateTime(iso, { locale: 'en-US', timeZone: 'UTC', dateStyle: 'medium', timeStyle: 'short' }),
    ).toContain('2026')
    expect(formatDateTime(null, { fallback: 'N/A' })).toBe('N/A')
  })

  it('formats relative time, duration, elapsed time, bytes, and percentages', () => {
    const now = Date.UTC(2026, 6, 15, 12, 0, 0)
    expect(formatRelativeTime(now - 30_000, 'en', { nowMs: now })).toMatch(/30 seconds ago/)
    expect(formatRelativeTime(now - 5 * 60_000, 'en', { nowMs: now })).toMatch(/5 minutes ago/)
    expect(formatRelativeTime(now - 3 * 3600_000, 'en', { nowMs: now })).toMatch(/3 hours ago/)
    expect(formatRelativeTime(now - 2 * 86_400_000, 'en', { nowMs: now })).toMatch(/2 days ago/)
    expect(formatRelativeTime(now - 10 * 86_400_000, 'en-US', { nowMs: now, timeZone: 'UTC' })).toContain('2026')
    expect(formatRelativeTime(undefined, 'en', { fallback: '--' })).toBe('--')

    expect(formatDuration(0.35, { showMilliseconds: true })).toBe('350ms')
    expect(formatDuration(45)).toBe('45s')
    expect(formatDuration(95)).toBe('1m 35s')
    expect(formatDuration(3660)).toBe('1h 1m')
    expect(formatDuration(90_000)).toBe('1d 1h')
    expect(formatDuration(-5)).toBe('—')
    expect(formatElapsedSince(now - 125_000, now)).toBe('2m 5s')

    expect(formatBytes(512, 'en')).toBe('512 B')
    expect(formatBytes(1536, 'en')).toBe('1.5 KB')
    expect(formatBytes(1500, 'en', { decimal: true })).toBe('1.5 KB')
    expect(formatBytes(1024 * 1024 * 12, 'en')).toBe('12 MB')
    expect(formatBytes(-1, 'en', { fallback: '0 B' })).toBe('0 B')

    expect(formatPercent(87.45)).toBe('87.5%')
    expect(formatPercent(0.875, { ratio: true })).toBe('87.5%')
    expect(formatPercent(100)).toBe('100%')
    expect(formatPercent(Number.NaN, { fallback: 'N/A' })).toBe('N/A')
  })
})

describe('Media subpath (src/media)', () => {
  it('switches D65 backdrops and supports custom consumer presets', () => {
    const onChange = vi.fn()
    const customPresets = [
      ...DEFAULT_MEDIA_BACKDROPS,
      { id: 'studio-blue', label: 'Studio Blue', style: { backgroundColor: 'var(--app-info)' } },
    ]
    render(
      <WorkbenchUiProvider locale="en">
        <AppBackdropSwitcher value="checker" onChange={onChange} presets={customPresets} ariaLabel="Backdrop" />
      </WorkbenchUiProvider>,
    )

    expect(getMediaBackdropStyle('dark')).toEqual({ backgroundColor: 'var(--gkit-media-backdrop-dark)' })
    expect(getMediaBackdropStyle('studio-blue', customPresets)).toEqual({ backgroundColor: 'var(--app-info)' })
    expect(screen.getByRole('button', { name: 'Checker' })).toHaveAttribute('aria-pressed', 'true')

    fireEvent.click(screen.getByRole('button', { name: 'Studio Blue' }))
    expect(onChange).toHaveBeenCalledWith('studio-blue')
  })

  it('supports zoom controls, wheel zoom, pixelated toggle, and Space+drag panning', () => {
    render(
      <WorkbenchUiProvider locale="en">
        <MediaViewportCanvas ariaLabel="Preview stage">
          <img src="data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7" alt="Sprite" />
        </MediaViewportCanvas>
      </WorkbenchUiProvider>,
    )

    const readout = screen.getByTestId('media-zoom-readout')
    const stage = screen.getByTestId('media-viewport-stage')
    const transform = screen.getByTestId('media-viewport-transform')
    expect(readout).toHaveTextContent('100%')

    fireEvent.click(screen.getByRole('button', { name: 'Zoom in' }))
    expect(readout).toHaveTextContent('125%')

    fireEvent.wheel(stage, { deltaY: -100 })
    expect(Number.parseInt(readout.textContent ?? '0', 10)).toBeGreaterThan(125)

    fireEvent.doubleClick(stage)
    expect(readout).toHaveTextContent('100%')
    expect(stage).toHaveAttribute('data-fit-mode', 'true')

    fireEvent.click(screen.getByRole('button', { name: 'Smooth' }))
    expect(stage).toHaveAttribute('data-pixelated', 'true')
    expect(screen.getByRole('button', { name: 'Pixel' })).toHaveAttribute('aria-pressed', 'true')

    fireEvent.keyDown(window, { code: 'Space' })
    fireEvent.pointerDown(stage, { button: 0, pointerId: 1, clientX: 100, clientY: 100 })
    fireEvent.pointerMove(stage, { button: 0, pointerId: 1, clientX: 140, clientY: 125 })
    fireEvent.pointerUp(stage, { button: 0, pointerId: 1, clientX: 140, clientY: 125 })
    fireEvent.keyUp(window, { code: 'Space' })
    expect(transform.style.transform).toContain('translate3d(40px, 25px, 0)')
  })

  it('supports keyboard and pointer drag updates on SplitCurtainCompare', () => {
    const onValueChange = vi.fn()
    render(
      <WorkbenchUiProvider locale="en">
        <SplitCurtainCompare
          before={<img src="before.png" alt="Before" />}
          after={<img src="after.png" alt="After" />}
          defaultValue={50}
          onValueChange={onValueChange}
        />
      </WorkbenchUiProvider>,
    )

    const slider = screen.getByTestId('split-curtain-handle')
    expect(slider).toHaveAttribute('role', 'slider')
    expect(slider).toHaveAttribute('aria-valuenow', '50')

    fireEvent.keyDown(slider, { key: 'ArrowRight' })
    expect(slider).toHaveAttribute('aria-valuenow', '51')
    fireEvent.keyDown(slider, { key: 'ArrowLeft', shiftKey: true })
    expect(slider).toHaveAttribute('aria-valuenow', '41')
    fireEvent.keyDown(slider, { key: 'Home' })
    expect(slider).toHaveAttribute('aria-valuenow', '0')
    fireEvent.keyDown(slider, { key: 'End' })
    expect(slider).toHaveAttribute('aria-valuenow', '100')

    const stage = screen.getByTestId('split-curtain-stage')
    vi.spyOn(stage, 'getBoundingClientRect').mockReturnValue({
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
    fireEvent.pointerDown(stage, { button: 0, pointerId: 1, clientX: 50 })
    fireEvent.pointerMove(stage, { button: 0, pointerId: 1, clientX: 150 })
    fireEvent.pointerUp(stage, { button: 0, pointerId: 1, clientX: 150 })
    expect(slider).toHaveAttribute('aria-valuenow', '75')
    expect(screen.getByTestId('split-curtain-before-layer').style.clipPath).toBe('inset(0 25% 0 0)')
    expect(onValueChange).toHaveBeenLastCalledWith(75)
  })

  it('renders AppCompareLightbox image modes, audio A-B, video frame-step, and custom footerActions', () => {
    const onOpenChange = vi.fn()
    const { rerender } = render(
      <WorkbenchUiProvider locale="en">
        <AppCompareLightbox
          open
          onOpenChange={onOpenChange}
          asset={{
            name: 'hero_idle.png',
            subtitle: 'sprites/hero_idle.png',
            beforeUrl: 'before.png',
            afterUrl: 'after.png',
          }}
          footerActions={<button type="button">Export Diff</button>}
        />
      </WorkbenchUiProvider>,
    )

    expect(screen.getByRole('heading', { name: /hero_idle\.png/ })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Export Diff' })).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Split' }))
    expect(screen.getByTestId('split-curtain-handle')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Onion skin' }))
    expect(screen.getByTestId('onion-skin-opacity-slider')).toBeInTheDocument()
    expect(screen.getByTestId('onion-skin-overlay')).toHaveStyle({ opacity: '0.5' })

    fireEvent.click(screen.getByRole('button', { name: 'Flicker' }))
    expect(screen.getByAltText('After')).toBeInTheDocument()
    fireEvent.keyDown(window, { key: 'c' })
    expect(screen.getByAltText('Before')).toBeInTheDocument()
    fireEvent.keyUp(window, { key: 'c' })
    expect(screen.getByAltText('After')).toBeInTheDocument()

    rerender(
      <WorkbenchUiProvider locale="en">
        <AppCompareLightbox
          open
          onOpenChange={onOpenChange}
          defaultMode="pixel-diff"
          mode="pixel-diff"
          asset={{ name: 'no_base.png', afterUrl: 'after.png' }}
        />
      </WorkbenchUiProvider>,
    )
    expect(screen.getByTestId('pixel-diff-fallback')).toHaveTextContent('No baseline available')

    rerender(
      <WorkbenchUiProvider locale="en">
        <AppCompareLightbox
          open
          onOpenChange={onOpenChange}
          asset={{ name: 'hit.wav', mimeType: 'audio/wav', beforeUrl: 'a.wav', afterUrl: 'b.wav' }}
        />
      </WorkbenchUiProvider>,
    )
    expect(document.querySelectorAll('audio').length).toBe(2)

    rerender(
      <WorkbenchUiProvider locale="en">
        <AppCompareLightbox
          open
          onOpenChange={onOpenChange}
          fps={25}
          asset={{ name: 'trailer.mp4', mimeType: 'video/mp4', afterUrl: 'trailer.mp4' }}
        />
      </WorkbenchUiProvider>,
    )
    const video = document.querySelector('video')
    expect(video).not.toBeNull()
    if (video) {
      Object.defineProperty(video, 'duration', { value: 10, configurable: true })
      Object.defineProperty(video, 'paused', { value: true, configurable: true })
      video.currentTime = 1
      fireEvent.click(screen.getByRole('button', { name: 'Next frame' }))
      expect(video.currentTime).toBeCloseTo(1.04, 4)
      fireEvent.click(screen.getByRole('button', { name: 'Previous frame' }))
      expect(video.currentTime).toBeCloseTo(1, 4)
    }
  })
})

describe('Charts subpath (src/charts)', () => {
  it('resolves semantic and custom CSS tokens and reacts to root attribute mutations', async () => {
    document.documentElement.style.setProperty('--app-primary', 'rgb(37, 99, 235)')
    document.documentElement.style.setProperty('--custom-series-a', 'rgb(16, 185, 129)')

    const { result } = renderHook(() => useChartPalette({ customTokens: { seriesA: '--custom-series-a' } }))
    expect(result.current.primary).toBe('rgb(37, 99, 235)')
    expect(result.current.seriesA).toBe('rgb(16, 185, 129)')

    await act(async () => {
      document.documentElement.style.setProperty('--app-primary', 'rgb(96, 165, 250)')
      document.documentElement.setAttribute('data-theme', 'dark')
    })

    await waitFor(() => {
      expect(result.current.primary).toBe('rgb(96, 165, 250)')
    })
  })

  it('initializes AppEChart with SVG renderer, default aria enabled, and replaceMerge series', () => {
    const onChartReady = vi.fn()
    const { rerender, unmount } = render(
      <AppEChart
        ariaLabel="Throughput chart"
        height={240}
        onChartReady={onChartReady}
        option={{ series: [{ type: 'line', data: [1, 2, 3] }] }}
      />,
    )

    expect(mockECharts.init).toHaveBeenCalledWith(expect.any(HTMLElement), undefined, {
      renderer: 'svg',
      width: 600,
      height: 240,
    })
    expect(onChartReady).toHaveBeenCalledWith(mockECharts.instance)
    expect(mockECharts.setOption).toHaveBeenCalledWith(
      expect.objectContaining({ aria: { enabled: true }, series: [{ type: 'line', data: [1, 2, 3] }] }),
      { replaceMerge: ['series'], lazyUpdate: false },
    )

    rerender(
      <AppEChart ariaLabel="Throughput chart" height={300} option={{ series: [{ type: 'line', data: [4, 5, 6] }] }} />,
    )
    expect(mockECharts.resize).toHaveBeenCalledWith({ width: 600, height: 300 })

    unmount()
    expect(mockECharts.dispose).toHaveBeenCalledTimes(1)
  })
})

describe('Testing subpath (src/testing)', () => {
  it('audits empty-state centering geometry within tolerance', () => {
    const viewport = { left: 0, top: 64, width: 800, height: 400 }
    const centered = { left: 300, top: 214, width: 200, height: 100 }
    expect(emptyStateGeometryFindings(viewport, centered)).toEqual([])
    expect(emptyStateGeometryFindings(viewport, { left: 320, top: 230, width: 200, height: 100 }, 2)).toHaveLength(2)
    expect(emptyStateGeometryFindings({ left: 0, top: 0, width: 0, height: 100 }, centered)).toEqual([
      'Empty state needs a measurable viewport and visible content.',
    ])
  })

  it('tracks injected, expected, and unexpected faults via RealApiFaults', async () => {
    type Listener = (arg: unknown) => void
    const listeners = new Map<string, Set<Listener>>()
    const routes: Array<{ handler: (route: Route) => Promise<void> }> = []
    let offlineState = false

    const mockPage = {
      route: vi.fn(async (_url: string | RegExp, handler: (route: Route) => Promise<void>) => {
        routes.push({ handler })
      }),
      context: () => ({
        setOffline: vi.fn(async (next: boolean) => {
          offlineState = next
        }),
      }),
      on: vi.fn((event: string, fn: Listener) => {
        if (!listeners.has(event)) listeners.set(event, new Set())
        listeners.get(event)!.add(fn)
      }),
      off: vi.fn((event: string, fn: Listener) => {
        listeners.get(event)?.delete(fn)
      }),
    } as unknown as Page

    const emit = (event: string, payload: unknown) => {
      for (const fn of listeners.get(event) ?? []) fn(payload)
    }

    const faults = new RealApiFaults(mockPage, { apiPathPrefix: '/api/v2/' })
    const monitor = faults.attachToPage()

    await faults.respondOnce(/\/api\/v2\/jobs/, 503, { error: 'unavailable' }, { method: 'GET' })
    const fulfill = vi.fn(async () => {})
    await routes[0]!.handler({
      request: () => ({ url: () => 'https://app.test/api/v2/jobs', method: () => 'GET' }),
      fulfill,
      fallback: vi.fn(async () => {}),
    } as unknown as Route)
    expect(fulfill).toHaveBeenCalledWith({ status: 503, json: { error: 'unavailable' } })

    emit('response', {
      url: () => 'https://app.test/api/v2/jobs',
      status: () => 503,
      request: () => ({ method: () => 'GET' }),
    } as unknown as Response)

    await faults.malformedOnce(/\/api\/v2\/items/, { broken: true })
    await routes[1]!.handler({
      request: () => ({ url: () => 'https://app.test/api/v2/items', method: () => 'GET' }),
      fulfill,
      fallback: vi.fn(async () => {}),
    } as unknown as Route)
    emit('response', {
      url: () => 'https://app.test/api/v2/items',
      status: () => 200,
      request: () => ({ method: () => 'GET' }),
    } as unknown as Response)

    faults.expectTransport('/api/v2/stream', /ERR_CONNECTION_RESET/)
    emit('requestfailed', {
      url: () => 'https://app.test/api/v2/stream',
      method: () => 'GET',
      failure: () => ({ errorText: 'net::ERR_CONNECTION_RESET' }),
    } as unknown as Request)

    await faults.offline(async () => {
      expect(faults.isOffline()).toBe(true)
      expect(offlineState).toBe(true)
    })
    expect(faults.isOffline()).toBe(false)
    expect(offlineState).toBe(false)

    expect(() => faults.verify()).not.toThrow()
    expect(() => monitor.assertNoUnexpected()).not.toThrow()

    emit('response', {
      url: () => 'https://app.test/api/v2/crash',
      status: () => 500,
      request: () => ({ method: () => 'POST' }),
    } as unknown as Response)
    expect(() => monitor.assertNoUnexpected()).toThrow(/POST \/api\/v2\/crash: HTTP 500/)

    faults.expectResponse('/api/v2/missing', 404)
    expect(() => faults.verify()).toThrow(/Unexercised expected API response faults/)
    monitor.detach()
  })

  it('collects structured JSON, screenshot, geometry, and summary attachments in BrowserEvidenceReporter', async () => {
    const attachments: Array<{ name: string; contentType?: string; body?: Buffer | string }> = []
    const mockTestInfo: EvidenceTestInfo = {
      attach: vi.fn(async (name, options) => {
        attachments.push({ name, contentType: options?.contentType, body: options?.body })
      }),
    }

    const reporter = new BrowserEvidenceReporter(mockTestInfo)
    await reporter.attachJson('api-trace', { ok: true }, { total: 1 })
    await reporter.captureScreenshot('stage-shot', {
      viewportSize: () => ({ width: 1280, height: 720 }),
      screenshot: vi.fn(async () => Buffer.from([137, 80, 78, 71])),
    } as unknown as Page)
    await reporter.captureGeometry('empty-check', { findings: [] })
    const summary = await reporter.flushSummary()

    expect(reporter.entries).toHaveLength(3)
    expect(summary.summary).toEqual({ count: 3 })
    expect(attachments.map((a) => a.name)).toEqual(['api-trace', 'stage-shot', 'empty-check', 'qa-evidence-summary'])
    expect(attachments[1]!.contentType).toBe('image/png')
    const parsed = JSON.parse(Buffer.from(attachments[3]!.body as Buffer).toString('utf-8')) as {
      count: number
      entries: unknown[]
    }
    expect(parsed.count).toBe(3)
    expect(parsed.entries).toHaveLength(3)
  })
})
