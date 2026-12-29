import { Suspense, type ComponentType } from 'react'
import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { checkSourceFile } from '../src/checks/index.js'
import {
  AppDataTable,
  AppErrorBoundary,
  Badge,
  attemptChunkReload,
  installChunkErrorRecovery,
  isChunkLoadError,
  lazyWithChunkRecovery,
  resetChunkRecoveryState,
  type DataTableColumn,
} from '../src/index.js'

function createMemoryStorage(): Storage {
  const map = new Map<string, string>()
  return {
    get length() {
      return map.size
    },
    clear: () => map.clear(),
    getItem: (key: string) => map.get(key) ?? null,
    key: (idx: number) => Array.from(map.keys())[idx] ?? null,
    removeItem: (key: string) => {
      map.delete(key)
    },
    setItem: (key: string, value: string) => {
      map.set(key, value)
    },
  }
}

describe('GKit v0.9.1 Chunk Recovery', () => {
  it('detects dynamic import, module MIME, and CSS chunk failures accurately', () => {
    expect(isChunkLoadError(new TypeError('Failed to fetch dynamically imported module: https://x/a.js'))).toBe(true)
    expect(isChunkLoadError(new TypeError('Importing a module script failed.'))).toBe(true)
    expect(isChunkLoadError(new Error('error loading dynamically imported module: /assets/Foo.js'))).toBe(true)
    expect(isChunkLoadError(new Error('Unable to preload CSS for /assets/Foo.css'))).toBe(true)
    expect(
      isChunkLoadError(
        new Error("Failed to load module script: Expected a JavaScript module script but got MIME type 'text/html'"),
      ),
    ).toBe(true)
    const named = new Error('stale build')
    named.name = 'ChunkLoadError'
    expect(isChunkLoadError(named)).toBe(true)

    expect(isChunkLoadError(new Error('Regular runtime bug'))).toBe(false)
    expect(isChunkLoadError(null)).toBe(false)
  })

  it('guards reload attempts with a per-path cooldown to prevent infinite loops', () => {
    const storage = createMemoryStorage()
    const onReload = vi.fn()
    let nowMs = 1_000_000

    expect(attemptChunkReload({ storage, onReload, cooldownMs: 30_000, now: () => nowMs })).toBe(true)
    expect(onReload).toHaveBeenCalledTimes(1)

    // Second attempt inside cooldown is suppressed
    nowMs += 5_000
    expect(attemptChunkReload({ storage, onReload, cooldownMs: 30_000, now: () => nowMs })).toBe(false)
    expect(onReload).toHaveBeenCalledTimes(1)

    // Attempt after cooldown expires is allowed again
    nowMs += 30_000
    expect(attemptChunkReload({ storage, onReload, cooldownMs: 30_000, now: () => nowMs })).toBe(true)
    expect(onReload).toHaveBeenCalledTimes(2)
  })

  it('installs vite:preloadError listener, calls preventDefault, and cleans up', () => {
    const storage = createMemoryStorage()
    const onReload = vi.fn()
    const cleanup = installChunkErrorRecovery({ storage, onReload, cooldownMs: 30_000 })

    const ev = new Event('vite:preloadError', { cancelable: true })
    window.dispatchEvent(ev)
    expect(ev.defaultPrevented).toBe(true)
    expect(onReload).toHaveBeenCalledTimes(1)

    cleanup()
    const ev2 = new Event('vite:preloadError', { cancelable: true })
    window.dispatchEvent(ev2)
    expect(ev2.defaultPrevented).toBe(false)
    expect(onReload).toHaveBeenCalledTimes(1)
  })

  it('lazyWithChunkRecovery triggers reload on stale chunk and bubbles to ErrorBoundary inside cooldown', async () => {
    const storage = createMemoryStorage()
    const onReload = vi.fn()
    const chunkErr = new TypeError('Failed to fetch dynamically imported module: /assets/Queues-old.js')
    const consoleErr = vi.spyOn(console, 'error').mockImplementation(() => {})

    // First failure triggers reload and keeps Suspense fallback mounted without flashing an error
    const ReloadingLazy = lazyWithChunkRecovery(() => Promise.reject<{ default: ComponentType }>(chunkErr), {
      storage,
      onReload,
    })
    const { unmount } = render(
      <AppErrorBoundary>
        <Suspense fallback={<div data-testid="loading">loading</div>}>
          <ReloadingLazy />
        </Suspense>
      </AppErrorBoundary>,
    )
    await vi.waitFor(() => expect(onReload).toHaveBeenCalledTimes(1))
    expect(screen.getByTestId('loading')).toBeInTheDocument()
    unmount()

    // Simulate a fresh page lifetime after reload where sessionStorage cooldown still persists
    resetChunkRecoveryState()

    // Second failure within cooldown rethrows cleanly into AppErrorBoundary
    const BubblingLazy = lazyWithChunkRecovery(() => Promise.reject<{ default: ComponentType }>(chunkErr), {
      storage,
      onReload,
    })
    render(
      <AppErrorBoundary title="Chunk failed" retryLabel="Reload app">
        <Suspense fallback={<div>loading</div>}>
          <BubblingLazy />
        </Suspense>
      </AppErrorBoundary>,
    )
    await screen.findByText('Chunk failed')
    expect(onReload).toHaveBeenCalledTimes(1)

    // Resolved prop-bearing component renders normally
    const LoadedLazy = lazyWithChunkRecovery(() =>
      Promise.resolve({ default: ({ label }: { label: string }) => <span data-testid="loaded-lazy">{label}</span> }),
    )
    render(
      <Suspense fallback={null}>
        <LoadedLazy label="hydrated-ok" />
      </Suspense>,
    )
    expect(await screen.findByTestId('loaded-lazy')).toHaveTextContent('hydrated-ok')

    // Named-export .then() factories preserve both zero-prop and typed-prop inference
    const ZeroPropPage = () => <span data-testid="then-zero-prop">zero-prop-ok</span>
    const TypedPropWidget = ({ count }: { count: number }) => <span data-testid="then-typed-prop">count:{count}</span>
    const LazyZeroProp = lazyWithChunkRecovery(() =>
      Promise.resolve({ ZeroPropPage }).then((m) => ({ default: m.ZeroPropPage })),
    )
    const LazyTypedProp = lazyWithChunkRecovery(() =>
      Promise.resolve({ TypedPropWidget }).then((m) => ({ default: m.TypedPropWidget })),
    )
    render(
      <Suspense fallback={null}>
        <LazyZeroProp />
        <LazyTypedProp count={42} />
      </Suspense>,
    )
    expect(await screen.findByTestId('then-zero-prop')).toHaveTextContent('zero-prop-ok')
    expect(await screen.findByTestId('then-typed-prop')).toHaveTextContent('count:42')
    consoleErr.mockRestore()
  })

  it('AppErrorBoundary reloads the page on reset when error is a chunk load error without custom onReset', () => {
    const consoleErr = vi.spyOn(console, 'error').mockImplementation(() => {})
    const reloadSpy = vi.fn()
    const originalLocation = window.location
    Object.defineProperty(window, 'location', {
      configurable: true,
      value: { ...originalLocation, reload: reloadSpy },
    })

    function ThrowChunk(): never {
      throw new TypeError('Failed to fetch dynamically imported module: /assets/stale.js')
    }

    try {
      render(
        <AppErrorBoundary title="Module load failed" retryLabel="Reload">
          <ThrowChunk />
        </AppErrorBoundary>,
      )
      fireEvent.click(screen.getByRole('button', { name: 'Reload' }))
      expect(reloadSpy).toHaveBeenCalledTimes(1)
    } finally {
      Object.defineProperty(window, 'location', {
        configurable: true,
        value: originalLocation,
      })
      consoleErr.mockRestore()
    }
  })
})

describe('GKit v0.9.1 Badge truncate, AppDataTable cell clip, and uiGovernance layout rules', () => {
  it('Badge applies max-w-full by default and wraps text cleanly when truncate is enabled', () => {
    const { rerender } = render(<Badge>Plain</Badge>)
    const plain = screen.getByText('Plain').closest('[data-slot="badge"]')!
    expect(plain.className).toContain('max-w-full')
    expect(plain.className).toContain('min-w-0')

    rerender(
      <Badge truncate dot className="max-w-[120px]">
        <svg data-testid="badge-icon" />
        Batch B-01a2c107-d00d-705c-b4a7-085caa4c75bf
      </Badge>,
    )
    const truncated = screen.getByText('Batch B-01a2c107-d00d-705c-b4a7-085caa4c75bf')
    expect(truncated.tagName).toBe('SPAN')
    expect(truncated.className).toContain('truncate')
    expect(truncated.className).toContain('min-w-0')
    const badgeEl = truncated.closest('[data-slot="badge"]')!
    expect(badgeEl.className).toContain('overflow-hidden')
    expect(screen.getByTestId('badge-icon')).toBeInTheDocument()
  })

  it('AppDataTable automatically clips cells whose cellClassName sets max-w-* without overflow-*', () => {
    interface Item {
      id: string
      outcome: string
      duration: string
    }
    const cols: DataTableColumn<Item>[] = [
      { key: 'outcome', label: 'Outcome', cellClassName: 'max-w-[200px]', render: (r) => r.outcome },
      {
        key: 'duration',
        label: 'Duration',
        cellClassName: 'max-w-[120px] overflow-visible',
        render: (r) => r.duration,
      },
    ]
    render(
      <AppDataTable
        columns={cols}
        rows={[{ id: '1', outcome: 'Long outcome', duration: '9m 11s' }]}
        rowKey={(r) => r.id}
        renderMobileCard={(r) => <div>{r.outcome}</div>}
        mobileCardsTestId="clip-mobile"
      />,
    )
    const outcomeTd = screen.getByText('Long outcome').closest('td')!
    const durationTd = screen.getByText('9m 11s').closest('td')!
    expect(outcomeTd.className).toContain('overflow-x-clip')
    expect(durationTd.className).not.toContain('overflow-x-clip')
  })

  it('uiGovernance flags raw Badge truncate, unclipped cellClassName max-w-*, and dangling Tailwind variants', () => {
    const badCode = `
      export const columns = [
        { key: 'result', label: 'Result', cellClassName: 'max-w-[260px]', render: () => null },
        { key: 'safe', label: 'Safe', cellClassName: 'max-w-[260px] overflow-x-clip', render: () => null },
      ]
      export function Demo() {
        return (
          <div className="text-xs sm: font-medium">
            <Badge className="max-w-[130px] truncate">Long</Badge>
            <Badge truncate className="max-w-[130px]">Safe</Badge>
          </div>
        )
      }
    `
    const violations = checkSourceFile('src/modules/Demo.tsx', badCode)
    expect(violations.map((v) => v.rule)).toEqual([
      'no-unclipped-table-cell-max-width',
      'no-dangling-tailwind-variant',
      'no-badge-raw-truncate',
    ])
  })
})
