import type { Page, Request, Response, Route } from '@playwright/test'

export interface RealApiFaultsOptions {
  /** Required pathname prefix for monitored own-API endpoints. Defaults to `'/api/'`. */
  apiPathPrefix?: string
  /** Optional list of own-API origins to monitor; when omitted, any origin matching `apiPathPrefix` is monitored. */
  allowedOrigins?: readonly string[]
}

export interface AttachedFaultMonitor {
  readonly unexpected: readonly string[]
  readonly detach: () => void
  readonly assertNoUnexpected: () => void
}

interface ExpectedResponseFault {
  pathname: string
  status: number
  remaining: number
}

interface ExpectedTransportFault {
  pathname: string
  reason: string | RegExp
  remaining: number
}

const IGNORED_ABORT_RE = /ERR_ABORTED|NS_BINDING_ABORTED|cancelled|canceled/i

/**
 * Structured real-backend fault-injection & expectation tracker for Playwright acceptance tests.
 * Ensures every injected or expected HTTP/transport fault is actually exercised, while failing
 * tests on unexpected `>= 500`, `429`, or transport failures on the own-API boundary.
 */
export class RealApiFaults {
  readonly apiPathPrefix: string
  private readonly allowedOrigins: ReadonlySet<string> | null
  private readonly expectedResponses: ExpectedResponseFault[] = []
  private readonly expectedTransports: ExpectedTransportFault[] = []
  private offlineActive = false
  private pendingInjections = 0

  constructor(
    private readonly page: Page,
    options: RealApiFaultsOptions = {},
  ) {
    this.apiPathPrefix = options.apiPathPrefix ?? '/api/'
    this.allowedOrigins = options.allowedOrigins ? new Set(options.allowedOrigins) : null
  }

  private isOwnApiUrl(rawUrl: string): boolean {
    try {
      const parsed = new URL(rawUrl)
      if (this.allowedOrigins && !this.allowedOrigins.has(parsed.origin)) {
        return false
      }
      return parsed.pathname.startsWith(this.apiPathPrefix)
    } catch {
      return false
    }
  }

  expectResponse(pathname: string, status: number, count = 1): void {
    if (!pathname.startsWith(this.apiPathPrefix) || status < 400 || !Number.isInteger(count) || count < 1) {
      throw new Error(
        `Fault expectations require an own-API pathname starting with "${this.apiPathPrefix}", error status >= 400, and positive integer count.`,
      )
    }
    this.expectedResponses.push({ pathname, status, remaining: count })
  }

  expectTransport(pathname: string, reason: string | RegExp, count = 1): void {
    if (!pathname.startsWith(this.apiPathPrefix) || !Number.isInteger(count) || count < 1) {
      throw new Error(
        `Transport fault expectations require an own-API pathname starting with "${this.apiPathPrefix}" and positive integer count.`,
      )
    }
    this.expectedTransports.push({ pathname, reason, remaining: count })
  }

  consumeResponse(response: Pick<Response, 'url' | 'status'>): boolean {
    const pathname = new URL(response.url()).pathname
    const match = this.expectedResponses.find(
      (item) => item.pathname === pathname && item.status === response.status() && item.remaining > 0,
    )
    if (!match) return false
    match.remaining -= 1
    return true
  }

  consumeTransport(request: Pick<Request, 'url' | 'failure'>): boolean {
    const pathname = new URL(request.url()).pathname
    const reason = request.failure()?.errorText ?? ''
    const match = this.expectedTransports.find(
      (item) =>
        item.pathname === pathname &&
        item.remaining > 0 &&
        (typeof item.reason === 'string' ? item.reason === reason : item.reason.test(reason)),
    )
    if (!match) return false
    match.remaining -= 1
    return true
  }

  async respondOnce(
    url: string | RegExp,
    status: number,
    json: unknown,
    options: { method?: string } = {},
  ): Promise<void> {
    if (status < 400 || status > 599) {
      throw new Error('Fault injection via respondOnce only permits HTTP 4xx/5xx error statuses.')
    }
    const method = options.method?.toUpperCase()
    this.pendingInjections += 1
    let consumed = false

    const handler = async (route: Route) => {
      if (consumed || (method && route.request().method().toUpperCase() !== method)) {
        await route.fallback()
        return
      }
      const pathname = new URL(route.request().url()).pathname
      if (!pathname.startsWith(this.apiPathPrefix)) {
        await route.fallback()
        return
      }
      consumed = true
      this.pendingInjections -= 1
      this.expectResponse(pathname, status)
      await route.fulfill({ status, json })
    }

    await this.page.route(url, handler)
  }

  /** Injects a malformed HTTP 200 payload once to verify client-side schema/contract resilience. */
  async malformedOnce(url: string | RegExp, json: unknown, options: { method?: string } = {}): Promise<void> {
    const method = options.method?.toUpperCase()
    this.pendingInjections += 1
    let consumed = false

    const handler = async (route: Route) => {
      if (consumed || (method && route.request().method().toUpperCase() !== method)) {
        await route.fallback()
        return
      }
      const pathname = new URL(route.request().url()).pathname
      if (!pathname.startsWith(this.apiPathPrefix)) {
        throw new Error(`Malformed response injection must target "${this.apiPathPrefix}" boundary, got "${pathname}".`)
      }
      consumed = true
      this.pendingInjections -= 1
      this.expectedResponses.push({ pathname, status: 200, remaining: 1 })
      await route.fulfill({ status: 200, json })
    }

    await this.page.route(url, handler)
  }

  async offline<T>(action: () => Promise<T>): Promise<T> {
    this.offlineActive = true
    await this.page.context().setOffline(true)
    try {
      return await action()
    } finally {
      await this.page.context().setOffline(false)
      this.offlineActive = false
    }
  }

  isOffline(): boolean {
    return this.offlineActive
  }

  /** Attaches `response` and `requestfailed` listeners to record unexpected own-API failures. */
  attachToPage(page: Page = this.page): AttachedFaultMonitor {
    const unexpected: string[] = []

    const onResponse = (response: Response) => {
      if (!this.isOwnApiUrl(response.url())) return
      const expected = this.consumeResponse(response)
      if ((response.status() >= 500 || response.status() === 429) && !expected) {
        unexpected.push(`${response.request().method()} ${new URL(response.url()).pathname}: HTTP ${response.status()}`)
      }
    }

    const onRequestFailed = (request: Request) => {
      if (this.consumeTransport(request)) return
      if (!this.isOwnApiUrl(request.url()) || this.isOffline()) return
      const reason = request.failure()?.errorText ?? 'unknown transport failure'
      if (IGNORED_ABORT_RE.test(reason)) return
      unexpected.push(`${request.method()} ${new URL(request.url()).pathname}: ${reason}`)
    }

    page.on('response', onResponse)
    page.on('requestfailed', onRequestFailed)

    return {
      unexpected,
      detach: () => {
        page.off('response', onResponse)
        page.off('requestfailed', onRequestFailed)
      },
      assertNoUnexpected: () => {
        if (unexpected.length > 0) {
          throw new Error(`Unexpected own-API failures recorded:\n${unexpected.join('\n')}`)
        }
      },
    }
  }

  /** Asserts that every injected and declared API/transport fault was exercised. */
  verify(): void {
    const errors: string[] = []
    if (this.pendingInjections !== 0) {
      errors.push(`Expected all injected faults to be exercised, but ${this.pendingInjections} remained pending.`)
    }
    const missingResponses = this.expectedResponses.filter((item) => item.remaining > 0)
    if (missingResponses.length > 0) {
      errors.push(
        `Unexercised expected API response faults: ${missingResponses.map((i) => `${i.pathname} (${i.status} x${i.remaining})`).join(', ')}`,
      )
    }
    const missingTransports = this.expectedTransports.filter((item) => item.remaining > 0)
    if (missingTransports.length > 0) {
      errors.push(
        `Unexercised expected transport faults: ${missingTransports.map((i) => `${i.pathname} (${String(i.reason)} x${i.remaining})`).join(', ')}`,
      )
    }
    if (errors.length > 0) {
      throw new Error(errors.join('\n'))
    }
  }
}

export interface HoldApiRequestsOptions {
  /** Optional HTTP method filter (case-insensitive, e.g. `'GET'` or `'POST'`). */
  readonly method?: string
  /** Optional maximum number of requests to hold; subsequent requests pass through immediately. */
  readonly times?: number
}

export interface HeldApiRequest {
  readonly url: string
  readonly method: string
  readonly release: () => void
  readonly abort: (errorCode?: string) => void
}

export interface HeldApiRequestsHandle {
  /** Current number of requests paused at the gate. */
  readonly pendingCount: number
  /** Total number of matching requests intercepted so far. */
  readonly totalIntercepted: number
  /** Snapshot of currently held requests. */
  readonly heldRequests: readonly HeldApiRequest[]
  /** Resolves once at least `count` total requests have reached the gate. */
  waitForCount: (count: number, timeoutMs?: number) => Promise<void>
  /** Releases the oldest currently held request to continue to the network/backend. */
  releaseNext: () => boolean
  /** Releases all currently held requests to continue to the network/backend. */
  releaseAll: () => void
  /** Aborts all currently held requests. */
  abortAll: (errorCode?: string) => void
  /** Releases any pending requests and removes the Playwright route interceptor. */
  dispose: () => Promise<void>
}

interface InternalHeldEntry {
  readonly record: HeldApiRequest
  readonly resolve: (action: { kind: 'continue' } | { kind: 'abort'; errorCode?: string }) => void
}

/**
 * Playwright route gate that pauses matching API requests until tests explicitly release
 * or abort them — ideal for deterministic testing of loading states, skeletons, race
 * conditions, and abort-on-unmount flows without flaky timeouts.
 */
export async function holdApiRequests(
  page: Page,
  url: string | RegExp,
  options: HoldApiRequestsOptions = {},
): Promise<HeldApiRequestsHandle> {
  const methodFilter = options.method?.toUpperCase()
  const maxTimes = options.times
  const held: InternalHeldEntry[] = []
  const waiters: Array<{ target: number; resolve: () => void }> = []
  let totalIntercepted = 0
  let disposed = false

  const notifyWaiters = () => {
    for (let i = waiters.length - 1; i >= 0; i -= 1) {
      if (totalIntercepted >= waiters[i]!.target) {
        const [waiter] = waiters.splice(i, 1)
        waiter!.resolve()
      }
    }
  }

  const handler = async (route: Route) => {
    const req = route.request()
    if (
      disposed ||
      (methodFilter && req.method().toUpperCase() !== methodFilter) ||
      (maxTimes !== undefined && totalIntercepted >= maxTimes)
    ) {
      await route.fallback()
      return
    }

    totalIntercepted += 1
    let settled = false
    let settleFn!: (action: { kind: 'continue' } | { kind: 'abort'; errorCode?: string }) => void
    const gate = new Promise<{ kind: 'continue' } | { kind: 'abort'; errorCode?: string }>((resolve) => {
      settleFn = resolve
    })

    const finish = (action: { kind: 'continue' } | { kind: 'abort'; errorCode?: string }) => {
      if (settled) return
      settled = true
      const idx = held.findIndex((item) => item.resolve === settleFn)
      if (idx >= 0) held.splice(idx, 1)
      settleFn(action)
    }

    const record: HeldApiRequest = {
      url: req.url(),
      method: req.method(),
      release: () => finish({ kind: 'continue' }),
      abort: (errorCode?: string) => finish({ kind: 'abort', errorCode }),
    }

    held.push({ record, resolve: settleFn })
    notifyWaiters()

    const decision = await gate
    if (decision.kind === 'abort') {
      await route.abort(decision.errorCode)
    } else {
      await route.continue()
    }
  }

  await page.route(url, handler)

  return {
    get pendingCount() {
      return held.length
    },
    get totalIntercepted() {
      return totalIntercepted
    },
    get heldRequests() {
      return held.map((item) => item.record)
    },
    waitForCount(count: number, timeoutMs = 5000): Promise<void> {
      if (totalIntercepted >= count) return Promise.resolve()
      return new Promise<void>((resolve, reject) => {
        const waiter = {
          target: count,
          resolve: () => {
            clearTimeout(timer)
            resolve()
          },
        }
        const timer = setTimeout(() => {
          const idx = waiters.indexOf(waiter)
          if (idx >= 0) waiters.splice(idx, 1)
          reject(
            new Error(
              `Timed out after ${timeoutMs}ms waiting for ${count} held API request(s) (received ${totalIntercepted})`,
            ),
          )
        }, timeoutMs)
        waiters.push(waiter)
      })
    },
    releaseNext(): boolean {
      const first = held[0]
      if (!first) return false
      first.record.release()
      return true
    },
    releaseAll(): void {
      for (const entry of [...held]) {
        entry.record.release()
      }
    },
    abortAll(errorCode?: string): void {
      for (const entry of [...held]) {
        entry.record.abort(errorCode)
      }
    },
    async dispose(): Promise<void> {
      if (disposed) return
      disposed = true
      for (const entry of [...held]) {
        entry.record.release()
      }
      await page.unroute(url, handler)
    },
  }
}
