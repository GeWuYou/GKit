import fs from 'node:fs'
import path from 'node:path'
import type { FullConfig, FullResult, Reporter, Suite, TestCase } from '@playwright/test/reporter'

export interface AcceptanceAttemptRecord {
  readonly status: string
  readonly retry: number
  readonly duration_ms: number
}

export interface AcceptanceTestRecord {
  readonly title: string
  readonly outcome: string
  readonly attempts: readonly AcceptanceAttemptRecord[]
}

export interface AcceptanceReportCounts {
  readonly discovered: number
  readonly executed: number
  readonly skipped: number
  readonly first_attempt_failed: number
  readonly flaky: number
  readonly failed: number
}

export interface AcceptanceEvidenceReport {
  readonly schema_version: 1
  readonly mode: string
  readonly suite: string
  readonly engines: readonly string[]
  readonly runtime: string
  readonly platform: string
  readonly started_at: string
  readonly duration_ms: number
  readonly status: string
  readonly strict_failures: readonly string[]
  readonly counts: AcceptanceReportCounts
  readonly tests: readonly AcceptanceTestRecord[]
}

export interface AcceptanceEvidenceReporterOptions {
  /** Logical run mode recorded in the JSON report (e.g. `'real-api'` or `'component'`). Defaults to `'acceptance'`. */
  readonly mode?: string
  /** Logical suite identifier recorded in the report. Defaults to `'browser-acceptance'`. */
  readonly suite?: string
  /** Destination path for the JSON evidence report. When omitted, skips writing to disk. */
  readonly outputFile?: string
  /** Enforce strict acceptance invariants (fails empty suites, skipped tests, and flaky/first-attempt failures). Defaults to `true`. */
  readonly strict?: boolean
  /** Override whether empty suites fail in strict mode. Defaults to `strict`. */
  readonly forbidEmpty?: boolean
  /** Override whether skipped tests fail in strict mode. Defaults to `strict`. */
  readonly forbidSkipped?: boolean
  /** Override whether flaky tests fail in strict mode. Defaults to `strict`. */
  readonly forbidFlaky?: boolean
  /** Override whether first-attempt failures fail in strict mode even if a retry passed. Defaults to `strict`. */
  readonly forbidFirstAttemptFailed?: boolean
  /** Emit one-line JSON counts summary to stdout. Defaults to `true`. */
  readonly logSummary?: boolean
}

export interface AcceptanceTestLike {
  titlePath(): string[]
  outcome(): string
  parent?: { project?: () => { name?: string } | undefined }
  results: ReadonlyArray<{
    status: string
    retry: number
    duration: number
  }>
}

const FIRST_ATTEMPT_FAILURE_STATUSES = new Set(['failed', 'timedOut', 'interrupted'])

/**
 * Pure summarizer converting Playwright `TestCase` records into a strict acceptance report
 * tracking `first_attempt_failed`, `flaky`, `skipped`, and `failed` counts.
 */
export function summarizeAcceptanceResults(
  tests: readonly AcceptanceTestLike[],
  result: Pick<FullResult, 'status' | 'startTime' | 'duration'>,
  options: AcceptanceEvidenceReporterOptions = {},
): AcceptanceEvidenceReport {
  const strict = options.strict ?? true
  const forbidEmpty = options.forbidEmpty ?? strict
  const forbidSkipped = options.forbidSkipped ?? strict
  const forbidFlaky = options.forbidFlaky ?? strict
  const forbidFirstAttemptFailed = options.forbidFirstAttemptFailed ?? strict

  const records: AcceptanceTestRecord[] = tests.map((test) => ({
    title: test.titlePath().filter(Boolean).join(' > '),
    outcome: test.outcome(),
    attempts: test.results.map((attempt) => ({
      status: attempt.status,
      retry: attempt.retry,
      duration_ms: attempt.duration,
    })),
  }))

  const counts: AcceptanceReportCounts = {
    discovered: tests.length,
    executed: records.filter((item) => item.attempts.some((a) => a.status !== 'skipped')).length,
    skipped: records.filter((item) => item.outcome === 'skipped').length,
    first_attempt_failed: records.filter((item) => FIRST_ATTEMPT_FAILURE_STATUSES.has(item.attempts[0]?.status ?? ''))
      .length,
    flaky: records.filter((item) => item.outcome === 'flaky').length,
    failed: records.filter((item) => item.outcome === 'unexpected').length,
  }

  const strictFailures: string[] = []
  if (forbidEmpty && counts.discovered === 0) {
    strictFailures.push('No acceptance tests were discovered/executed')
  }
  if (forbidSkipped && counts.skipped > 0) {
    strictFailures.push(`${counts.skipped} acceptance test(s) were skipped`)
  }
  if (forbidFlaky && counts.flaky > 0) {
    strictFailures.push(`${counts.flaky} acceptance test(s) were flaky`)
  }
  if (forbidFirstAttemptFailed && counts.first_attempt_failed > 0) {
    strictFailures.push(`${counts.first_attempt_failed} acceptance test(s) failed on first attempt`)
  }

  const engines = [...new Set(tests.map((test) => test.parent?.project?.()?.name ?? 'unknown'))]

  return {
    schema_version: 1,
    mode: options.mode ?? 'acceptance',
    suite: options.suite ?? 'browser-acceptance',
    engines,
    runtime: typeof process !== 'undefined' ? process.version : 'unknown',
    platform: typeof process !== 'undefined' ? process.platform : 'unknown',
    started_at: result.startTime.toISOString(),
    duration_ms: result.duration,
    status: strictFailures.length > 0 ? 'failed' : result.status,
    strict_failures: strictFailures,
    counts,
    tests: records,
  }
}

/**
 * Suite-level Playwright `Reporter` enforcing strict acceptance guarantees
 * (`first_attempt_failed`, `flaky`, `skipped`, and non-empty execution) and
 * optionally writing a machine-readable JSON evidence report.
 */
export class AcceptanceEvidenceReporter implements Reporter {
  private suite: Suite | undefined
  private lastReport: AcceptanceEvidenceReport | undefined

  constructor(private readonly options: AcceptanceEvidenceReporterOptions = {}) {}

  get report(): AcceptanceEvidenceReport | undefined {
    return this.lastReport
  }

  onBegin(_config: FullConfig, suite: Suite): void {
    this.suite = suite
  }

  async onEnd(result: FullResult): Promise<{ status?: FullResult['status'] } | void> {
    if (typeof process !== 'undefined' && process.argv.includes('--list')) {
      return
    }

    const tests: readonly TestCase[] = this.suite?.allTests() ?? []
    const report = summarizeAcceptanceResults(tests, result, this.options)
    this.lastReport = report

    if (this.options.outputFile) {
      const target = path.resolve(this.options.outputFile)
      fs.mkdirSync(path.dirname(target), { recursive: true })
      fs.writeFileSync(target, `${JSON.stringify(report, null, 2)}\n`, 'utf8')
    }

    if (this.options.logSummary ?? true) {
      const suffix = this.options.outputFile ? `; report: ${this.options.outputFile}` : ''
      console.log(`Acceptance evidence: ${JSON.stringify(report.counts)}${suffix}`)
    }

    if (report.strict_failures.length > 0) {
      console.error(`Strict acceptance gate failed: ${report.strict_failures.join('; ')}`)
      return { status: 'failed' }
    }
  }
}
