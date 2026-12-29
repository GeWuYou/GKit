import { act, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  AppCombobox,
  AppDrawer,
  AppOverflowText,
  AppTagInput,
  BUSINESS_ID_SOURCE,
  ApiError,
  NetworkError,
  TimeoutError,
  WorkbenchProviders,
  buildQuery,
  createLocaleRegistry,
  extractRequestId,
  isBusinessId,
  newIdempotencyKey,
  requestJson,
  resolveApiErrorMessage,
  useAsyncSuggestions,
  useLocaleRegistry,
  useOverflowTooltip,
  useRegisterUnsavedChanges,
  useResponsiveDrawerPlacement,
  useSubmitShortcut,
  useUnsavedChanges,
  withBrowserSessionLock,
} from '../src/index.js'
import {
  AcceptanceEvidenceReporter,
  holdApiRequests,
  summarizeAcceptanceResults,
  type AcceptanceTestLike,
} from '../src/testing/index.js'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

afterEach(() => {
  vi.restoreAllMocks()
  vi.useRealTimers()
})

describe('GKit v0.10.0 platform identifiers, locks, and API error layer', () => {
  it('validates UUIDv7 business IDs, generates v4 idempotency keys, and extracts request IDs', () => {
    const validUuidV7 = '0195f1a2-7c3d-7e4f-8a1b-2c3d4e5f6a7b'
    const validLegacyUlid = '01ARZ3NDEKTSV4RRFFQ69G5FAV'
    const invalidId = 'not-a-valid-id'

    expect(new RegExp(`^${BUSINESS_ID_SOURCE}$`).test(validUuidV7)).toBe(true)
    expect(isBusinessId(validUuidV7)).toBe(true)
    expect(isBusinessId(validLegacyUlid)).toBe(false)
    expect(isBusinessId(null)).toBe(false)

    const key1 = newIdempotencyKey()
    const key2 = newIdempotencyKey()
    expect(key1).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i)
    expect(key1).not.toBe(key2)

    expect(extractRequestId(validUuidV7, validLegacyUlid)).toBe(validUuidV7)
    expect(extractRequestId(invalidId, validUuidV7)).toBe(validUuidV7)
    expect(extractRequestId(undefined, validLegacyUlid)).toBe(validLegacyUlid)
    expect(extractRequestId(invalidId, 'bad-header')).toBeNull()
  })

  it('serializes work with withBrowserSessionLock in fallback mode', async () => {
    const order: string[] = []
    let releaseFirst!: () => void
    const firstGate = new Promise<void>((resolve) => {
      releaseFirst = resolve
    })

    const p1 = withBrowserSessionLock(
      'test-lock',
      async () => {
        order.push('start-1')
        await firstGate
        order.push('end-1')
        return 1
      },
      { isSecureContext: false },
    )

    const p2 = withBrowserSessionLock(
      'test-lock',
      async () => {
        order.push('start-2')
        order.push('end-2')
        return 2
      },
      { isSecureContext: false },
    )

    expect(order).toEqual(['start-1'])
    releaseFirst()
    expect(await Promise.all([p1, p2])).toEqual([1, 2])
    expect(order).toEqual(['start-1', 'end-1', 'start-2', 'end-2'])
  })

  it('builds queries cleanly and handles ApiError with Retry-After, X-Request-ID, validationErrors, and messageParams', async () => {
    expect(buildQuery({ page: 2, q: 'hello', empty: '', skip: undefined, nil: null, tag: ['a', 'b'] })).toBe(
      '?page=2&q=hello&tag=a&tag=b',
    )
    expect(buildQuery({ a: undefined, b: '' })).toBe('')

    const reqId = '0195f1a2-7c3d-7e4f-8a1b-2c3d4e5f6a7b'
    const fetchStub = vi.fn<typeof fetch>(async () => {
      return new Response(
        JSON.stringify({
          code: 'RATE_LIMITED',
          message: 'Too many requests',
          message_key: 'api.rate_limited',
          message_params: { seconds: 30 },
          validation_errors: [{ path: '/email', keyword: 'format' }],
          details: [
            { location: 'body', path: 'email', code: 'invalid', message: 'Invalid email', message_key: 'err.email' },
          ],
        }),
        {
          status: 422,
          headers: {
            'Content-Type': 'application/json',
            'Retry-After': '30',
            'X-Request-ID': reqId,
          },
        },
      )
    })

    let caught: unknown
    try {
      await requestJson('/api/items', { method: 'POST', json: { email: 'bad' }, fetchImpl: fetchStub })
    } catch (err) {
      caught = err
    }

    expect(caught).toBeInstanceOf(ApiError)
    const apiErr = caught as ApiError
    expect(apiErr.status).toBe(422)
    expect(apiErr.kind).toBe('validation')
    expect(apiErr.code).toBe('RATE_LIMITED')
    expect(apiErr.requestId).toBe(reqId)
    expect(apiErr.retryAfterSeconds).toBe(30)
    expect(apiErr.messageKey).toBe('api.rate_limited')
    expect(apiErr.messageParams).toEqual({ seconds: 30 })
    expect(apiErr.validationErrors).toEqual([{ path: '/email', keyword: 'format' }])
    expect(apiErr.details).toHaveLength(1)

    expect(
      resolveApiErrorMessage(apiErr, {
        'api.rate_limited': 'Please wait {seconds}s before retrying.',
      }),
    ).toBe('Please wait 30s before retrying.')
  })

  it('classifies NetworkError, TimeoutError, and 204 responses in requestJson', async () => {
    const netFetch = vi.fn<typeof fetch>(async () => {
      throw new TypeError('Failed to fetch')
    })
    await expect(requestJson('/api/offline', { fetchImpl: netFetch })).rejects.toBeInstanceOf(NetworkError)
    expect(resolveApiErrorMessage(new NetworkError(), { 'error.NETWORK_ERROR': 'Offline' })).toBe('Offline')

    const slowFetch = vi.fn<typeof fetch>((_input, init) => {
      return new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => {
          reject(init.signal?.reason ?? new DOMException('Aborted', 'AbortError'))
        })
      })
    })
    await expect(requestJson('/api/slow', { timeoutMs: 15, fetchImpl: slowFetch })).rejects.toBeInstanceOf(TimeoutError)
    expect(resolveApiErrorMessage(new TimeoutError(), { 'error.TIMEOUT': 'Timed out' })).toBe('Timed out')

    const noContentFetch = vi.fn<typeof fetch>(async () => new Response(null, { status: 204 }))
    expect(await requestJson('/api/delete', { method: 'DELETE', fetchImpl: noContentFetch })).toBeUndefined()
  })
})

describe('GKit v0.10.0 scoped UnsavedChangesProvider & WorkbenchProviders order', () => {
  it('uses localized Radix ConfirmDialog inside WorkbenchProviders (never window.confirm) and runs scoped discard', async () => {
    const windowConfirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(true)
    const discardA = vi.fn()
    const discardB = vi.fn()
    let lastConfirmed: boolean | null = null

    function Harness() {
      const [dirtyA, setDirtyA] = [true, vi.fn()]
      useRegisterUnsavedChanges('/settings', dirtyA, {
        label: 'Settings',
        message: 'Discard settings draft?',
        discard: discardA,
      })
      useRegisterUnsavedChanges('/profile', true, {
        label: 'Profile',
        discard: discardB,
      })
      const { confirmEntries, isDirtyEntry } = useUnsavedChanges()
      void setDirtyA
      return (
        <div>
          <span data-testid="dirty-check">{String(isDirtyEntry('/settings'))}</span>
          <button
            type="button"
            onClick={() => {
              void confirmEntries(['/settings']).then((ok) => {
                lastConfirmed = ok
              })
            }}
          >
            Leave settings
          </button>
        </div>
      )
    }

    render(
      <WorkbenchProviders locale="en">
        <Harness />
      </WorkbenchProviders>,
    )

    expect(screen.getByTestId('dirty-check').textContent).toBe('true')
    fireEvent.click(screen.getByRole('button', { name: 'Leave settings' }))

    const dialog = await screen.findByRole('alertdialog')
    expect(dialog).toHaveTextContent('Discard settings draft?')
    expect(windowConfirmSpy).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole('button', { name: 'Discard & leave' }))

    await waitFor(() => {
      expect(lastConfirmed).toBe(true)
    })
    expect(discardA).toHaveBeenCalledTimes(1)
    expect(discardB).not.toHaveBeenCalled()
  })
})

describe('GKit v0.10.0 createLocaleRegistry & useSubmitShortcut', () => {
  it('deduplicates lazy locale loaders, syncs storage & html[lang], and detects browser locale', async () => {
    const storageMap = new Map<string, string>()
    const mockStorage = {
      getItem: (k: string) => storageMap.get(k) ?? null,
      setItem: (k: string, v: string) => {
        storageMap.set(k, v)
      },
    }

    let loadCalls = 0
    const registry = createLocaleRegistry<'en' | 'zh-CN' | 'zh-TW', { hello: string }>({
      supportedLocales: ['en', 'zh-CN', 'zh-TW'],
      defaultLocale: 'en',
      initialCatalogs: { en: { hello: 'Hello' } },
      loaders: {
        'zh-CN': async () => {
          loadCalls += 1
          await Promise.resolve()
          return { hello: '你好' }
        },
        'zh-TW': async () => ({ default: { hello: '哈囉' } }),
      },
      storage: mockStorage,
      storageKey: 'test_locale',
      navigatorLanguages: ['zh-Hant-TW', 'en-US'],
    })

    expect(registry.getLocale()).toBe('zh-TW')
    expect(document.documentElement.lang).toBe('zh-TW')

    const [m1, m2] = await Promise.all([registry.loadLocale('zh-CN'), registry.loadLocale('zh-CN')])
    expect(loadCalls).toBe(1)
    expect(m1).toEqual({ hello: '你好' })
    expect(m2).toEqual({ hello: '你好' })

    const { result } = renderHook(() => useLocaleRegistry(registry))
    await act(async () => {
      await registry.setLocale('zh_cn')
    })
    expect(result.current.locale).toBe('zh-CN')
    expect(result.current.messages).toEqual({ hello: '你好' })
    expect(storageMap.get('test_locale')).toBe('zh-CN')
    expect(document.documentElement.lang).toBe('zh-CN')
  })

  it('supports shift+enter submit mode in useSubmitShortcut', () => {
    const onSubmit = vi.fn()
    renderHook(() => useSubmitShortcut({ onSubmit, submitMode: 'shift+enter' }))
    fireEvent.keyDown(window, { key: 'Enter' })
    expect(onSubmit).not.toHaveBeenCalled()
    fireEvent.keyDown(window, { key: 'Enter', shiftKey: true })
    expect(onSubmit).toHaveBeenCalledTimes(1)
  })
})

describe('GKit v0.10.0 hooks: useAsyncSuggestions, useOverflowTooltip, useResponsiveDrawerPlacement', () => {
  it('aborts stale requests and appends paginated pages in useAsyncSuggestions, AppTagInput, and AppCombobox', async () => {
    const signals: AbortSignal[] = []
    const fetcher = vi.fn(async ({ query, page, signal }: { query: string; page: number; signal: AbortSignal }) => {
      signals.push(signal)
      return {
        items: [`${query}-p${page}-a`, `${query}-p${page}-b`],
        hasMore: page === 1,
        total: 4,
      }
    })

    const { result, rerender } = renderHook(
      ({ q }) => useAsyncSuggestions({ fetchPage: fetcher, query: q, debounceMs: 0 }),
      { initialProps: { q: 'alpha' } },
    )

    await waitFor(() => {
      expect(result.current.items).toEqual(['alpha-p1-a', 'alpha-p1-b'])
    })
    expect(result.current.hasMore).toBe(true)

    act(() => {
      result.current.loadMore()
    })

    await waitFor(() => {
      expect(result.current.items).toEqual(['alpha-p1-a', 'alpha-p1-b', 'alpha-p2-a', 'alpha-p2-b'])
    })
    expect(result.current.hasMore).toBe(false)

    rerender({ q: 'beta' })
    await waitFor(() => {
      expect(result.current.items).toEqual(['beta-p1-a', 'beta-p1-b'])
    })
    expect(signals.length).toBeGreaterThanOrEqual(3)

    // Wired into AppTagInput
    const onTagChange = vi.fn()
    render(
      <WorkbenchProviders>
        <AppTagInput
          value={[]}
          onChange={onTagChange}
          label="Tags"
          searchDebounceMs={0}
          onSearchSuggestions={async ({ page }) => ({
            items: page === 1 ? ['tag-one'] : ['tag-two'],
            hasMore: page === 1,
          })}
        />
      </WorkbenchProviders>,
    )

    expect(await screen.findByRole('button', { name: 'tag-one' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Show more' }))
    expect(await screen.findByRole('button', { name: 'tag-two' })).toBeInTheDocument()

    // Wired into AppCombobox
    const onComboChange = vi.fn()
    render(
      <WorkbenchProviders>
        <AppCombobox
          value=""
          onValueChange={onComboChange}
          ariaLabel="Async combo"
          searchDebounceMs={0}
          onSearchPage={async ({ page }) => ({
            items: page === 1 ? [{ value: 'opt1', label: 'Option One' }] : [{ value: 'opt2', label: 'Option Two' }],
            hasMore: page === 1,
          })}
        />
      </WorkbenchProviders>,
    )

    const comboInput = screen.getByRole('combobox', { name: 'Async combo' })
    fireEvent.focus(comboInput)
    expect(await screen.findByRole('option', { name: 'Option One' })).toBeInTheDocument()
    const showMoreBtns = screen.getAllByRole('button', { name: 'Show more' })
    fireEvent.click(showMoreBtns[showMoreBtns.length - 1]!)
    expect(await screen.findByRole('option', { name: 'Option Two' })).toBeInTheDocument()
  })

  it('provides WCAG 1.4.13 focusable, Escape-dismissible, hover-bridge overflow tooltip via useOverflowTooltip & AppOverflowText', () => {
    vi.useFakeTimers()

    function OverflowHarness() {
      const { containerRef, triggerProps, contentProps, open } = useOverflowTooltip({
        openDelayMs: 50,
        closeDelayMs: 100,
      })
      return (
        <div>
          <span ref={containerRef} data-testid="overflow-trigger" {...triggerProps}>
            Very long overflowing text
          </span>
          {open && (
            <div data-testid="overflow-content" {...contentProps}>
              Tooltip content
            </div>
          )}
        </div>
      )
    }

    const { rerender } = render(<OverflowHarness />)
    const trigger = screen.getByTestId('overflow-trigger')
    Object.defineProperty(trigger, 'scrollWidth', { configurable: true, value: 300 })
    Object.defineProperty(trigger, 'clientWidth', { configurable: true, value: 100 })
    rerender(<OverflowHarness />)

    // Force layout measure by focusing/re-rendering with updated prop
    const { container } = render(
      <WorkbenchProviders>
        <AppOverflowText delayMs={0} closeDelayMs={100}>
          Overflowing text sample
        </AppOverflowText>
      </WorkbenchProviders>,
    )
    const span = container.querySelector('[data-overflowing]') as HTMLElement
    expect(span).toBeTruthy()
    Object.defineProperty(span, 'scrollWidth', { configurable: true, value: 260 })
    Object.defineProperty(span, 'clientWidth', { configurable: true, value: 80 })

    // Re-test hook directly with overflowing element mounted before measure
    function MeasuredOverflow() {
      const hook = useOverflowTooltip({ openDelayMs: 0, closeDelayMs: 100 })
      return (
        <div>
          <span
            ref={(el) => {
              if (el) {
                Object.defineProperty(el, 'scrollWidth', { configurable: true, value: 300 })
                Object.defineProperty(el, 'clientWidth', { configurable: true, value: 100 })
              }
              hook.containerRef(el)
            }}
            data-testid="measured-trigger"
            {...hook.triggerProps}
          >
            Truncated label
          </span>
          {hook.open && (
            <div data-testid="measured-tooltip" {...hook.contentProps}>
              Full tooltip
            </div>
          )}
        </div>
      )
    }

    render(<MeasuredOverflow />)
    const measured = screen.getByTestId('measured-trigger')
    expect(measured).toHaveAttribute('data-overflowing', 'true')
    expect(measured).toHaveAttribute('tabindex', '0')

    // Keyboard focus opens tooltip immediately; Escape dismisses it
    fireEvent.focus(measured)
    expect(screen.getByTestId('measured-tooltip')).toBeInTheDocument()
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.queryByTestId('measured-tooltip')).not.toBeInTheDocument()

    // Hover bridge: leaving trigger stays open during grace period when pointer enters tooltip content
    fireEvent.pointerEnter(measured, { pointerType: 'mouse', buttons: 0 })
    expect(screen.getByTestId('measured-tooltip')).toBeInTheDocument()
    fireEvent.pointerLeave(measured)
    act(() => {
      vi.advanceTimersByTime(50)
    })
    expect(screen.getByTestId('measured-tooltip')).toBeInTheDocument()
    fireEvent.pointerEnter(screen.getByTestId('measured-tooltip'), { pointerType: 'mouse' })
    act(() => {
      vi.advanceTimersByTime(200)
    })
    expect(screen.getByTestId('measured-tooltip')).toBeInTheDocument()
    fireEvent.pointerLeave(screen.getByTestId('measured-tooltip'))
    act(() => {
      vi.advanceTimersByTime(110)
    })
    expect(screen.queryByTestId('measured-tooltip')).not.toBeInTheDocument()
  })

  it('resolves responsive drawer placement and supports side="auto" on AppDrawer', () => {
    vi.spyOn(window, 'matchMedia').mockImplementation((query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }))

    const { result } = renderHook(() => useResponsiveDrawerPlacement({ desktopSide: 'left' }))
    expect(result.current).toBe('bottom')

    render(
      <WorkbenchProviders>
        <AppDrawer open onOpenChange={() => {}} side="auto" title="Auto Drawer">
          Body
        </AppDrawer>
      </WorkbenchProviders>,
    )
    const dlg = screen.getByRole('dialog')
    expect(dlg.className).toContain('app-sheet-motion-bottom')
  })
})

describe('GKit v0.10.0 testing helpers: AcceptanceEvidenceReporter & holdApiRequests', () => {
  it('summarizes first_attempt_failed, flaky, and skipped tests strictly and writes JSON evidence report', async () => {
    const tests: AcceptanceTestLike[] = [
      {
        titlePath: () => ['chromium', 'spec.ts', 'passes cleanly'],
        outcome: () => 'expected',
        parent: { project: () => ({ name: 'chromium' }) },
        results: [{ status: 'passed', retry: 0, duration: 120 }],
      },
      {
        titlePath: () => ['chromium', 'spec.ts', 'flaky test'],
        outcome: () => 'flaky',
        parent: { project: () => ({ name: 'chromium' }) },
        results: [
          { status: 'failed', retry: 0, duration: 80 },
          { status: 'passed', retry: 1, duration: 90 },
        ],
      },
      {
        titlePath: () => ['chromium', 'spec.ts', 'skipped test'],
        outcome: () => 'skipped',
        parent: { project: () => ({ name: 'chromium' }) },
        results: [{ status: 'skipped', retry: 0, duration: 0 }],
      },
    ]

    const report = summarizeAcceptanceResults(
      tests,
      { status: 'passed', startTime: new Date('2026-04-01T00:00:00.000Z'), duration: 500 },
      { mode: 'real-api', suite: 'smoke', strict: true },
    )
    expect(report.counts).toEqual({
      discovered: 3,
      executed: 2,
      skipped: 1,
      first_attempt_failed: 1,
      flaky: 1,
      failed: 0,
    })
    expect(report.status).toBe('failed')
    expect(report.strict_failures.length).toBe(3)

    const tmpFile = path.join(os.tmpdir(), `gkit-acceptance-${Date.now()}.json`)
    const logSpy = vi.spyOn(console, 'log').mockImplementation(() => {})
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    const reporter = new AcceptanceEvidenceReporter({ outputFile: tmpFile, strict: true })
    reporter.onBegin(
      {} as never,
      {
        allTests: () => tests,
      } as never,
    )
    const outcome = await reporter.onEnd({
      status: 'passed',
      startTime: new Date('2026-04-01T00:00:00.000Z'),
      duration: 500,
    })
    expect(outcome).toEqual({ status: 'failed' })
    expect(fs.existsSync(tmpFile)).toBe(true)
    const disk = JSON.parse(fs.readFileSync(tmpFile, 'utf8')) as { counts: { flaky: number } }
    expect(disk.counts.flaky).toBe(1)
    fs.unlinkSync(tmpFile)
    logSpy.mockRestore()
    errSpy.mockRestore()
  })

  it('pauses and releases Playwright route requests deterministically via holdApiRequests', async () => {
    let routeHandler: ((route: unknown) => Promise<void>) | null = null
    const unroute = vi.fn(async () => {})
    const fakePage = {
      route: vi.fn(async (_url: string | RegExp, handler: (route: unknown) => Promise<void>) => {
        routeHandler = handler
      }),
      unroute,
    }

    const gate = await holdApiRequests(fakePage as never, /\/api\/jobs/, { method: 'GET' })
    const continued: string[] = []

    const makeRoute = (url: string) => ({
      request: () => ({ url: () => url, method: () => 'GET' }),
      continue: vi.fn(async () => {
        continued.push(url)
      }),
      abort: vi.fn(async () => {}),
      fallback: vi.fn(async () => {}),
    })

    const r1 = makeRoute('https://example.test/api/jobs?page=1')
    const r2 = makeRoute('https://example.test/api/jobs?page=2')
    const p1 = routeHandler!(r1)
    const p2 = routeHandler!(r2)

    await gate.waitForCount(2)
    expect(gate.pendingCount).toBe(2)
    expect(continued).toEqual([])

    expect(gate.releaseNext()).toBe(true)
    await p1
    expect(continued).toEqual(['https://example.test/api/jobs?page=1'])
    expect(gate.pendingCount).toBe(1)

    await gate.dispose()
    await p2
    expect(continued).toEqual(['https://example.test/api/jobs?page=1', 'https://example.test/api/jobs?page=2'])
    expect(unroute).toHaveBeenCalledTimes(1)
  })
})
