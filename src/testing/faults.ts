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
