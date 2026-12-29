import { act, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  LiveRefreshProvider,
  connectEventStream,
  createEventStream,
  parseRetryAfterMs,
  useLiveRefresh,
  useScopedLiveRefresh,
  type EventStreamError,
  type RealtimeConnectionStatus,
  type RealtimeInvalidation,
} from '../src/realtime/index.js'

const encoder = new TextEncoder()

function createControlledStream() {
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
    close() {
      controller?.close()
    },
  }
}

async function flushMicrotasks(count = 6): Promise<void> {
  for (let i = 0; i < count; i += 1) {
    await Promise.resolve()
  }
}

describe('parseRetryAfterMs', () => {
  it('parses numeric seconds and HTTP-date headers', () => {
    expect(parseRetryAfterMs('12')).toBe(12_000)
    expect(parseRetryAfterMs('0')).toBe(0)
    expect(parseRetryAfterMs('2.5')).toBe(2_500)
    const now = Date.UTC(2026, 0, 1, 0, 0, 0)
    expect(parseRetryAfterMs('Thu, 01 Jan 2026 00:00:30 GMT', now)).toBe(30_000)
    expect(parseRetryAfterMs('Thu, 01 Jan 2025 00:00:00 GMT', now)).toBe(0)
    expect(parseRetryAfterMs('invalid')).toBeNull()
    expect(parseRetryAfterMs(null)).toBeNull()
  })
})

describe('createEventStream / connectEventStream', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true })
  })

  afterEach(() => {
    vi.useRealTimers()
    Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true })
  })

  it('parses SSE frames, debounces topic invalidations with scopes, and enforces 64KiB frame cap', async () => {
    const ctrl = createControlledStream()
    const invalidations: RealtimeInvalidation[] = []
    const errors: EventStreamError[] = []
    const fetchMock = vi.fn().mockResolvedValue(new Response(ctrl.stream, { status: 200 }))

    const client = connectEventStream({
      url: '/api/events',
      fetch: fetchMock,
      debounceMs: 100,
      maxFrameBytes: 256,
      onInvalidate: (inv) => invalidations.push(inv),
      onError: (err) => errors.push(err),
    })

    await flushMicrotasks()
    expect(client.getStatus()).toBe('connected')

    ctrl.push('id: 42\nevent: update\ndata: {"topics":["orders"],"scopes":["org-1"]}\n\n')
    ctrl.push('id: 43\ndata: {"topic":"orders","scope":"org-2"}\n\n')
    await flushMicrotasks()

    expect(client.getLastEventId()).toBe('43')
    expect(invalidations).toHaveLength(0)

    vi.advanceTimersByTime(100)
    expect(invalidations).toHaveLength(1)
    expect(invalidations[0]?.topics).toEqual(['orders'])
    expect(invalidations[0]?.scopes).toEqual(['org-1', 'org-2'])

    ctrl.push(`data: ${'x'.repeat(300)}\n\n`)
    ctrl.push('data: {"topic":"health"}\n\n')
    await flushMicrotasks()
    vi.advanceTimersByTime(100)

    expect(errors.some((e) => e.kind === 'frame_overflow')).toBe(true)
    expect(invalidations).toHaveLength(2)
    expect(invalidations[1]?.topics).toEqual(['health'])

    client.destroy()
  })

  it('triggers watchdog reconnect on silent stream and resets watchdog on keepalive comments', async () => {
    const first = createControlledStream()
    const second = createControlledStream()
    const errors: EventStreamError[] = []
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response(first.stream, { status: 200 }))
      .mockResolvedValueOnce(new Response(second.stream, { status: 200 }))

    const client = connectEventStream({
      url: '/api/events',
      fetch: fetchMock,
      watchdogMs: 45_000,
      baseReconnectDelayMs: 500,
      jitterRatio: 0,
      onError: (err) => errors.push(err),
    })

    await flushMicrotasks()
    expect(fetchMock).toHaveBeenCalledTimes(1)

    vi.advanceTimersByTime(30_000)
    first.push(': keepalive\n\n')
    await flushMicrotasks()
    vi.advanceTimersByTime(30_000)
    expect(fetchMock).toHaveBeenCalledTimes(1)

    vi.advanceTimersByTime(15_000)
    expect(errors.some((e) => e.kind === 'watchdog_timeout')).toBe(true)
    expect(client.getStatus()).toBe('reconnecting')

    vi.advanceTimersByTime(500)
    await flushMicrotasks()
    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(client.getStatus()).toBe('connected')

    client.destroy()
  })

  it('classifies transient Retry-After vs unauthorized (with refresh hook) vs unavailable', async () => {
    const statuses: RealtimeConnectionStatus[] = []
    const okStream = createControlledStream()
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response(null, { status: 503, headers: { 'Retry-After': '4' } }))
      .mockResolvedValueOnce(new Response(null, { status: 401 }))
      .mockResolvedValueOnce(new Response(okStream.stream, { status: 200 }))

    const refreshToken = vi.fn().mockResolvedValue(true)
    const client = connectEventStream({
      url: '/api/events',
      fetch: fetchMock,
      refreshToken,
      onStatusChange: (s) => statuses.push(s),
    })

    await flushMicrotasks()
    expect(client.getStatus()).toBe('reconnecting')

    vi.advanceTimersByTime(3_999)
    expect(fetchMock).toHaveBeenCalledTimes(1)

    vi.advanceTimersByTime(1)
    await flushMicrotasks()
    expect(refreshToken).toHaveBeenCalledTimes(1)
    expect(fetchMock).toHaveBeenCalledTimes(3)
    expect(client.getStatus()).toBe('connected')
    client.destroy()

    const fetch404 = vi.fn().mockResolvedValue(new Response(null, { status: 404 }))
    const unavailableClient = connectEventStream({ url: '/api/missing', fetch: fetch404 })
    await flushMicrotasks()
    expect(unavailableClient.getStatus()).toBe('unavailable')
    vi.advanceTimersByTime(60_000)
    expect(fetch404).toHaveBeenCalledTimes(1)
    unavailableClient.destroy()

    const onUnauthorized = vi.fn()
    const fetch403 = vi.fn().mockResolvedValue(new Response(null, { status: 403 }))
    const unauthClient = connectEventStream({ url: '/api/private', fetch: fetch403, onUnauthorized })
    await flushMicrotasks()
    expect(unauthClient.getStatus()).toBe('unauthorized')
    expect(onUnauthorized).toHaveBeenCalledTimes(1)
    unauthClient.destroy()
  })

  it('pauses on visibility hidden, resumes on visible, and cancels stale generations', async () => {
    const staleDeferred: { resolve?: (res: Response) => void } = {}
    const freshStream = createControlledStream()
    const events: string[] = []

    const fetchMock = vi
      .fn()
      .mockImplementationOnce(
        () =>
          new Promise<Response>((resolve) => {
            staleDeferred.resolve = resolve
          }),
      )
      .mockResolvedValueOnce(new Response(freshStream.stream, { status: 200 }))

    const client = createEventStream({
      url: '/api/events',
      fetch: fetchMock,
      debounceMs: 0,
      onEvent: (e) => events.push(e.data),
    })

    client.start()
    await flushMicrotasks()
    expect(client.getStatus()).toBe('connecting')

    client.reconnect()
    await flushMicrotasks()
    expect(client.getStatus()).toBe('connected')

    const staleStream = createControlledStream()
    staleDeferred.resolve?.(new Response(staleStream.stream, { status: 200 }))
    staleStream.push('data: stale\n\n')
    freshStream.push('data: fresh\n\n')
    await flushMicrotasks()
    expect(events).toEqual(['fresh'])

    Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true })
    document.dispatchEvent(new Event('visibilitychange'))
    expect(client.getStatus()).toBe('idle')

    const resumedStream = createControlledStream()
    fetchMock.mockResolvedValueOnce(new Response(resumedStream.stream, { status: 200 }))
    Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true })
    document.dispatchEvent(new Event('visibilitychange'))
    await flushMicrotasks()
    expect(client.getStatus()).toBe('connected')

    client.destroy()
  })
})

describe('LiveRefreshProvider and useScopedLiveRefresh', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true })
    Object.defineProperty(navigator, 'onLine', { value: true, configurable: true })
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('protects edits when blocked, throttles via minIntervalMs, respects busy/active/online/reconcile', async () => {
    const onRefresh = vi.fn()
    let api: ReturnType<typeof useLiveRefresh> | null = null

    function Consumer({ blocked, busy, active }: { blocked: boolean; busy: boolean; active: boolean }) {
      api = useLiveRefresh()
      const state = useScopedLiveRefresh({
        topics: ['orders'],
        scopes: ['org-1'],
        onRefresh,
        blocked,
        busy,
        active,
        minIntervalMs: 500,
        reconcileIntervalMs: 10_000,
      })
      return <span data-testid="pending">{String(state.hasPending)}</span>
    }

    const { rerender } = render(
      <LiveRefreshProvider>
        <Consumer blocked={true} busy={false} active={true} />
      </LiveRefreshProvider>,
    )

    act(() => {
      api!.invalidate(['other-topic'], ['org-1'])
      api!.invalidate(['orders'], ['org-2'])
    })
    expect(onRefresh).not.toHaveBeenCalled()
    expect(screen.getByTestId('pending')).toHaveTextContent('false')

    act(() => {
      api!.invalidate(['orders'], ['org-1'])
    })
    expect(onRefresh).not.toHaveBeenCalled()
    expect(screen.getByTestId('pending')).toHaveTextContent('true')

    rerender(
      <LiveRefreshProvider>
        <Consumer blocked={false} busy={false} active={true} />
      </LiveRefreshProvider>,
    )
    expect(onRefresh).toHaveBeenCalledTimes(1)
    expect(screen.getByTestId('pending')).toHaveTextContent('false')

    act(() => {
      api!.invalidate(['orders'], ['org-1'])
    })
    expect(onRefresh).toHaveBeenCalledTimes(1)

    act(() => {
      vi.advanceTimersByTime(500)
    })
    expect(onRefresh).toHaveBeenCalledTimes(2)

    rerender(
      <LiveRefreshProvider>
        <Consumer blocked={false} busy={true} active={true} />
      </LiveRefreshProvider>,
    )
    act(() => {
      vi.advanceTimersByTime(500)
      api!.invalidate(['orders'], ['org-1'])
    })
    expect(onRefresh).toHaveBeenCalledTimes(2)

    rerender(
      <LiveRefreshProvider>
        <Consumer blocked={false} busy={false} active={true} />
      </LiveRefreshProvider>,
    )
    expect(onRefresh).toHaveBeenCalledTimes(3)

    act(() => {
      vi.advanceTimersByTime(10_000)
    })
    expect(onRefresh).toHaveBeenCalledTimes(4)

    act(() => {
      vi.advanceTimersByTime(500)
      window.dispatchEvent(new Event('online'))
    })
    expect(onRefresh).toHaveBeenCalledTimes(5)

    rerender(
      <LiveRefreshProvider>
        <Consumer blocked={false} busy={false} active={false} />
      </LiveRefreshProvider>,
    )
    act(() => {
      vi.advanceTimersByTime(20_000)
    })
    expect(onRefresh).toHaveBeenCalledTimes(5)
  })
})
