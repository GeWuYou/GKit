import { useRef } from 'react'
import { act, render, renderHook, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  CONTAINER_BREAKPOINTS,
  DEFAULT_PENDING_DELAY_MS,
  DEFAULT_PENDING_MIN_VISIBLE_MS,
  resolveContainerDensity,
  useContainerDensity,
  useCopyWithFeedback,
  useDeferredPending,
  usePageBounds,
  useResponsiveSheetPlacement,
  type ContainerDensity,
  type PageBoundsPagination,
} from '../src/index.js'

describe('useDeferredPending', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('suppresses pending bursts shorter than delayMs', () => {
    const { result, rerender } = renderHook(({ pending }) => useDeferredPending(pending), {
      initialProps: { pending: false },
    })
    expect(result.current).toBe(false)

    rerender({ pending: true })
    act(() => {
      vi.advanceTimersByTime(DEFAULT_PENDING_DELAY_MS - 50)
    })
    expect(result.current).toBe(false)

    rerender({ pending: false })
    act(() => {
      vi.advanceTimersByTime(1000)
    })
    expect(result.current).toBe(false)
  })

  it('shows after delayMs and holds visible for at least minVisibleMs', () => {
    const { result, rerender } = renderHook(({ pending }) => useDeferredPending(pending), {
      initialProps: { pending: true },
    })

    act(() => {
      vi.advanceTimersByTime(DEFAULT_PENDING_DELAY_MS)
    })
    expect(result.current).toBe(true)

    act(() => {
      vi.advanceTimersByTime(100)
    })
    rerender({ pending: false })
    expect(result.current).toBe(true)

    act(() => {
      vi.advanceTimersByTime(DEFAULT_PENDING_MIN_VISIBLE_MS - 150)
    })
    expect(result.current).toBe(true)

    act(() => {
      vi.advanceTimersByTime(60)
    })
    expect(result.current).toBe(false)
  })

  it('cancels hide timer if pending becomes true again during minVisibleMs hold and cleans up on unmount', () => {
    const { result, rerender, unmount } = renderHook(
      ({ pending }) => useDeferredPending(pending, { delayMs: 100, minVisibleMs: 400 }),
      { initialProps: { pending: true } },
    )

    act(() => {
      vi.advanceTimersByTime(100)
    })
    expect(result.current).toBe(true)

    rerender({ pending: false })
    act(() => {
      vi.advanceTimersByTime(150)
    })
    expect(result.current).toBe(true)

    rerender({ pending: true })
    act(() => {
      vi.advanceTimersByTime(500)
    })
    expect(result.current).toBe(true)

    unmount()
    expect(() => vi.runAllTimers()).not.toThrow()
  })
})

describe('usePageBounds', () => {
  it('clamps page only when fresh pagination matches current page and pageSize', () => {
    const onPageChange = vi.fn()
    const { rerender } = renderHook(
      ({ page, pageSize, pagination }) => usePageBounds({ page, pageSize, pagination, onPageChange }),
      {
        initialProps: {
          page: 3,
          pageSize: 10,
          pagination: undefined as PageBoundsPagination | undefined,
        },
      },
    )

    expect(onPageChange).not.toHaveBeenCalled()

    // Stale pagination from page 1 should not clamp page 3
    rerender({ page: 3, pageSize: 10, pagination: { page: 1, pageSize: 10, total: 12 } })
    expect(onPageChange).not.toHaveBeenCalled()

    // Stale pageSize should not clamp
    rerender({ page: 3, pageSize: 20, pagination: { page: 3, pageSize: 10, total: 12 } })
    expect(onPageChange).not.toHaveBeenCalled()

    // Fresh matching pagination clamps 3 -> 2 (total=12, pageSize=10 -> last=2)
    rerender({ page: 3, pageSize: 10, pagination: { page: 3, pageSize: 10, total: 12 } })
    expect(onPageChange).toHaveBeenCalledWith(2)

    // Empty result clamps to page 1
    onPageChange.mockClear()
    rerender({ page: 2, pageSize: 10, pagination: { page: 2, pageSize: 10, total: 0 } })
    expect(onPageChange).toHaveBeenCalledWith(1)
  })
})

describe('useCopyWithFeedback', () => {
  const originalClipboard = navigator.clipboard

  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
    Object.defineProperty(navigator, 'clipboard', {
      value: originalClipboard,
      configurable: true,
    })
  })

  it('copies text via clipboard API, sets copiedKey, and resets after timeoutMs', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText },
      configurable: true,
    })
    const onSuccess = vi.fn()

    const { result, unmount } = renderHook(() => useCopyWithFeedback({ timeoutMs: 1000, onSuccess }))
    expect(result.current.copiedKey).toBeNull()

    let ok = false
    await act(async () => {
      ok = await result.current.copy('token-1', 'secret-value')
    })

    expect(ok).toBe(true)
    expect(writeText).toHaveBeenCalledWith('secret-value')
    expect(onSuccess).toHaveBeenCalledWith('secret-value')
    expect(result.current.copiedKey).toBe('token-1')

    act(() => {
      vi.advanceTimersByTime(1000)
    })
    expect(result.current.copiedKey).toBeNull()

    await act(async () => {
      await result.current.copy('token-2', 'other')
    })
    expect(result.current.copiedKey).toBe('token-2')

    act(() => {
      result.current.reset()
    })
    expect(result.current.copiedKey).toBeNull()

    unmount()
  })

  it('handles clipboard errors and reports via onError', async () => {
    const err = new Error('Permission denied')
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: vi.fn().mockRejectedValue(err) },
      configurable: true,
    })
    const onError = vi.fn()

    const { result } = renderHook(() => useCopyWithFeedback({ onError }))

    let ok = true
    await act(async () => {
      ok = await result.current.copy('id', 'abc')
    })

    expect(ok).toBe(false)
    expect(result.current.copiedKey).toBeNull()
    expect(onError).toHaveBeenCalledWith(err)
  })
})

function DensityProbe({ fallback }: { fallback?: ContainerDensity }) {
  const ref = useRef<HTMLDivElement | null>(null)
  const density = useContainerDensity(ref, fallback)
  return (
    <div ref={ref} data-testid="density-probe">
      {density}
    </div>
  )
}

describe('useContainerDensity & useResponsiveSheetPlacement', () => {
  const originalResizeObserver = globalThis.ResizeObserver
  const originalMatchMedia = window.matchMedia

  afterEach(() => {
    globalThis.ResizeObserver = originalResizeObserver
    Object.defineProperty(window, 'matchMedia', {
      value: originalMatchMedia,
      configurable: true,
      writable: true,
    })
  })

  it('resolves density boundaries consistently with CONTAINER_BREAKPOINTS', () => {
    expect(CONTAINER_BREAKPOINTS).toEqual({ s: 640, m: 1024, l: 1280, xl: 1536 })
    expect(resolveContainerDensity(320)).toBe('compact')
    expect(resolveContainerDensity(639)).toBe('compact')
    expect(resolveContainerDensity(640)).toBe('comfortable')
    expect(resolveContainerDensity(1279)).toBe('comfortable')
    expect(resolveContainerDensity(1280)).toBe('spacious')
    expect(resolveContainerDensity(1600)).toBe('spacious')
  })

  it('keeps fallback on 0-width / missing ResizeObserver and updates reactively when ResizeObserver fires', () => {
    let observerCallback: ResizeObserverCallback | null = null
    class TestResizeObserver implements ResizeObserver {
      constructor(cb: ResizeObserverCallback) {
        observerCallback = cb
      }
      observe(): void {}
      unobserve(): void {}
      disconnect(): void {}
    }
    globalThis.ResizeObserver = TestResizeObserver

    render(<DensityProbe />)
    const probe = screen.getByTestId('density-probe')
    expect(probe).toHaveTextContent('comfortable')

    // 0-width entry should keep fallback rather than collapsing to compact
    act(() => {
      observerCallback?.([{ contentRect: { width: 0 } } as ResizeObserverEntry], {} as ResizeObserver)
    })
    expect(probe).toHaveTextContent('comfortable')

    act(() => {
      observerCallback?.([{ contentRect: { width: 480 } } as ResizeObserverEntry], {} as ResizeObserver)
    })
    expect(probe).toHaveTextContent('compact')

    act(() => {
      observerCallback?.([{ contentRect: { width: 1320 } } as ResizeObserverEntry], {} as ResizeObserver)
    })
    expect(probe).toHaveTextContent('spacious')
  })

  it('returns bottom placement below 768px and right placement at >= 768px', () => {
    let listeners: Array<(e: MediaQueryListEvent) => void> = []
    let matches = false

    Object.defineProperty(window, 'matchMedia', {
      configurable: true,
      writable: true,
      value: vi.fn().mockImplementation((query: string) => ({
        matches,
        media: query,
        addEventListener: (_: string, fn: (e: MediaQueryListEvent) => void) => listeners.push(fn),
        removeEventListener: (_: string, fn: (e: MediaQueryListEvent) => void) => {
          listeners = listeners.filter((l) => l !== fn)
        },
        addListener: () => {},
        removeListener: () => {},
      })),
    })

    const { result } = renderHook(() => useResponsiveSheetPlacement())
    expect(result.current).toBe('bottom')

    act(() => {
      matches = true
      listeners.forEach((fn) => fn({ matches: true } as MediaQueryListEvent))
    })
    expect(result.current).toBe('right')
  })
})
