import type { Locator, Page, TestInfo } from '@playwright/test'

export type BrowserEvidenceKind = 'json' | 'screenshot' | 'geometry'

export interface BrowserEvidenceEntry {
  readonly name: string
  readonly kind: BrowserEvidenceKind
  readonly contentType: string
  readonly timestamp: string
  readonly summary?: Record<string, unknown>
}

export interface CaptureScreenshotOptions {
  fullPage?: boolean
  clip?: {
    x: number
    y: number
    width: number
    height: number
  }
}

export type EvidenceTestInfo = Pick<TestInfo, 'attach'>

/**
 * Structured QA evidence collector that attaches JSON diagnostics, PNG screenshots,
 * geometry snapshots, and a consolidated summary to Playwright `TestInfo`.
 */
export class BrowserEvidenceReporter {
  private readonly recorded: BrowserEvidenceEntry[] = []

  constructor(private readonly testInfo: EvidenceTestInfo) {}

  get entries(): readonly BrowserEvidenceEntry[] {
    return [...this.recorded]
  }

  async attachJson(name: string, payload: unknown, summary?: Record<string, unknown>): Promise<BrowserEvidenceEntry> {
    const serialized = JSON.stringify(payload, null, 2)
    await this.testInfo.attach(name, {
      body: Buffer.from(serialized, 'utf-8'),
      contentType: 'application/json',
    })
    const entry: BrowserEvidenceEntry = {
      name,
      kind: 'json',
      contentType: 'application/json',
      timestamp: new Date().toISOString(),
      ...(summary ? { summary } : {}),
    }
    this.recorded.push(entry)
    return entry
  }

  async captureScreenshot(
    name: string,
    target: Page | Locator,
    options?: CaptureScreenshotOptions,
  ): Promise<BrowserEvidenceEntry> {
    const buffer =
      'viewportSize' in target
        ? await target.screenshot({
            fullPage: options?.fullPage,
            clip: options?.clip,
          })
        : await target.screenshot()

    await this.testInfo.attach(name, {
      body: buffer,
      contentType: 'image/png',
    })
    const entry: BrowserEvidenceEntry = {
      name,
      kind: 'screenshot',
      contentType: 'image/png',
      timestamp: new Date().toISOString(),
      summary: { bytes: buffer.byteLength },
    }
    this.recorded.push(entry)
    return entry
  }

  async captureGeometry(name: string, geometry: Record<string, unknown>): Promise<BrowserEvidenceEntry> {
    const payload = {
      mode: 'geometry',
      name,
      ...geometry,
    }
    const serialized = JSON.stringify(payload, null, 2)
    await this.testInfo.attach(name, {
      body: Buffer.from(serialized, 'utf-8'),
      contentType: 'application/json',
    })
    const entry: BrowserEvidenceEntry = {
      name,
      kind: 'geometry',
      contentType: 'application/json',
      timestamp: new Date().toISOString(),
      summary: { keys: Object.keys(geometry) },
    }
    this.recorded.push(entry)
    return entry
  }

  async flushSummary(name = 'qa-evidence-summary'): Promise<BrowserEvidenceEntry> {
    const snapshot = [...this.recorded]
    const payload = {
      count: snapshot.length,
      entries: snapshot,
    }
    const serialized = JSON.stringify(payload, null, 2)
    await this.testInfo.attach(name, {
      body: Buffer.from(serialized, 'utf-8'),
      contentType: 'application/json',
    })
    const entry: BrowserEvidenceEntry = {
      name,
      kind: 'json',
      contentType: 'application/json',
      timestamp: new Date().toISOString(),
      summary: { count: snapshot.length },
    }
    return entry
  }
}
