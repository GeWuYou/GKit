export type BrowserMatrixTier = 'full' | 'ci'

export type BrowserEngine = 'chromium' | 'firefox' | 'webkit'

export interface BrowserSelectionOptions {
  /** Fallback tier when `tier` is omitted or empty. Defaults to `'ci'`. */
  readonly defaultTier?: BrowserMatrixTier
  /** Engines enabled in `'full'` tier. Defaults to `['chromium', 'firefox', 'webkit']`. */
  readonly fullEngines?: readonly BrowserEngine[]
  /** Engines enabled in `'ci'` tier. Defaults to `['chromium']`. */
  readonly ciEngines?: readonly BrowserEngine[]
}

const KNOWN_ENGINES = new Set<BrowserEngine>(['chromium', 'firefox', 'webkit'])
const DEFAULT_FULL_ENGINES: readonly BrowserEngine[] = ['chromium', 'firefox', 'webkit']
const DEFAULT_CI_ENGINES: readonly BrowserEngine[] = ['chromium']

function parseExplicitEngines(raw: string): readonly BrowserEngine[] | null {
  const parts = raw
    .split(',')
    .map((part) => part.trim().toLowerCase())
    .filter((part) => part.length > 0)
  if (parts.length === 0) return null
  if (!parts.every((part): part is BrowserEngine => KNOWN_ENGINES.has(part as BrowserEngine))) {
    return null
  }
  return Array.from(new Set(parts))
}

/**
 * Normalizes an optional matrix tier string (`'full' | 'ci'`) with a deterministic fallback.
 */
export function resolveBrowserMatrixTier(tier?: string | null, fallback: BrowserMatrixTier = 'ci'): BrowserMatrixTier {
  const normalized = tier?.trim().toLowerCase()
  if (normalized === 'full') return 'full'
  if (normalized === 'ci') return 'ci'
  return fallback
}

/**
 * Returns the ordered list of Playwright browser engines enabled for a given matrix tier
 * (`'full'`, `'ci'`, or an explicit comma-separated engine override such as `'chromium,firefox'`).
 */
export function selectedBrowserEngines(
  tier?: string | null,
  options: BrowserSelectionOptions = {},
): readonly BrowserEngine[] {
  const trimmed = tier?.trim()
  if (trimmed) {
    const explicit = parseExplicitEngines(trimmed)
    if (explicit) return explicit
  }
  const resolved = resolveBrowserMatrixTier(trimmed, options.defaultTier ?? 'ci')
  return resolved === 'full' ? (options.fullEngines ?? DEFAULT_FULL_ENGINES) : (options.ciEngines ?? DEFAULT_CI_ENGINES)
}

/**
 * Pure helper for Playwright configs to decide whether a given browser engine should be registered
 * for the requested tier (`'full'`, `'ci'`, `undefined`, or explicit comma-separated engine list).
 */
export function browserSelection(
  tier: string | null | undefined,
  engine: BrowserEngine,
  options: BrowserSelectionOptions = {},
): boolean {
  return selectedBrowserEngines(tier, options).includes(engine)
}
