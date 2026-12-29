import { useEffect, useMemo, useRef, useState } from 'react'

export interface BaseChartPalette {
  fg: string
  fgMuted: string
  fgFaint: string
  border: string
  surface: string
  surfaceRaised: string
  primary: string
  success: string
  warning: string
  danger: string
  info: string
  secondary: string
  fontUi: string
  shadowFloating: string
}

export type ChartPalette<TCustom extends Record<string, string> = Record<string, never>> = BaseChartPalette & {
  [K in keyof TCustom]: string
}

export interface UseChartPaletteOptions<TCustom extends Record<string, string> = Record<string, never>> {
  /** Optional consumer-configured map of output key -> CSS custom property name (e.g. `{ seriesA: '--my-series-a' }`). */
  customTokens?: TCustom
  /** Element to read computed CSS custom properties from. Defaults to `document.documentElement`. */
  rootElement?: HTMLElement | null
}

const DEFAULT_FONT_UI = 'system-ui, -apple-system, sans-serif'
const DEFAULT_SHADOW_FLOATING = 'none'

const OBSERVED_ATTRIBUTES = ['data-theme', 'data-accent', 'data-surface', 'data-density', 'class', 'style']

function normalizeCssVarName(name: string): string {
  const trimmed = name.trim()
  return trimmed.startsWith('--') ? trimmed : `--${trimmed}`
}

function buildEmptyPalette<TCustom extends Record<string, string>>(customTokens?: TCustom): ChartPalette<TCustom> {
  const base: BaseChartPalette = {
    fg: '',
    fgMuted: '',
    fgFaint: '',
    border: '',
    surface: '',
    surfaceRaised: '',
    primary: '',
    success: '',
    warning: '',
    danger: '',
    info: '',
    secondary: '',
    fontUi: DEFAULT_FONT_UI,
    shadowFloating: DEFAULT_SHADOW_FLOATING,
  }
  const extra: Record<string, string> = {}
  if (customTokens) {
    for (const key of Object.keys(customTokens)) {
      extra[key] = ''
    }
  }
  return { ...base, ...extra } as ChartPalette<TCustom>
}

/**
 * Synchronously resolves GKit's semantic `--app-*` design tokens and any consumer-specified
 * `customTokens` via `getComputedStyle`.
 */
export function readChartPalette<TCustom extends Record<string, string> = Record<string, never>>(
  options?: UseChartPaletteOptions<TCustom>,
): ChartPalette<TCustom> {
  const customTokens = options?.customTokens
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return buildEmptyPalette(customTokens)
  }

  const target = options?.rootElement ?? document.documentElement
  if (!target) {
    return buildEmptyPalette(customTokens)
  }

  const style = window.getComputedStyle(target)
  const pick = (varName: string, fallback = '') => style.getPropertyValue(varName).trim() || fallback

  const base: BaseChartPalette = {
    fg: pick('--app-fg'),
    fgMuted: pick('--app-fg-muted'),
    fgFaint: pick('--app-fg-faint'),
    border: pick('--app-border'),
    surface: pick('--app-surface'),
    surfaceRaised: pick('--app-surface-raised'),
    primary: pick('--app-primary'),
    success: pick('--app-success'),
    warning: pick('--app-warning'),
    danger: pick('--app-danger'),
    info: pick('--app-info'),
    secondary: pick('--app-accent-secondary'),
    fontUi: pick('--app-font-ui', DEFAULT_FONT_UI),
    shadowFloating: pick('--app-shadow-floating', DEFAULT_SHADOW_FLOATING),
  }

  const extra: Record<string, string> = {}
  if (customTokens) {
    for (const [key, tokenName] of Object.entries(customTokens)) {
      extra[key] = pick(normalizeCssVarName(tokenName))
    }
  }

  return { ...base, ...extra } as ChartPalette<TCustom>
}

function palettesEqual(a: Record<string, string>, b: Record<string, string>): boolean {
  const keysA = Object.keys(a)
  const keysB = Object.keys(b)
  if (keysA.length !== keysB.length) return false
  for (const key of keysA) {
    if (a[key] !== b[key]) return false
  }
  return true
}

/**
 * React hook resolving semantic `--app-*` tokens and optional consumer `customTokens`
 * via `getComputedStyle`, automatically reacting to theme, accent, surface, and class
 * mutations on `document.documentElement` (and any scoped `rootElement`).
 */
export function useChartPalette<TCustom extends Record<string, string> = Record<string, never>>(
  options?: UseChartPaletteOptions<TCustom>,
): ChartPalette<TCustom> {
  const customTokens = options?.customTokens
  const rootElement = options?.rootElement

  const customSignature = useMemo(() => {
    if (!customTokens) return ''
    return Object.entries(customTokens)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([k, v]) => `${k}=${v}`)
      .join('|')
  }, [customTokens])

  const customTokensRef = useRef(customTokens)
  customTokensRef.current = customTokens

  const [palette, setPalette] = useState<ChartPalette<TCustom>>(() => readChartPalette({ customTokens, rootElement }))

  useEffect(() => {
    const refresh = () => {
      const next = readChartPalette({
        customTokens: customTokensRef.current,
        rootElement,
      })
      setPalette((prev) => (palettesEqual(prev, next) ? prev : next))
    }

    refresh()

    if (typeof MutationObserver === 'undefined' || typeof document === 'undefined') {
      return
    }

    const observer = new MutationObserver(refresh)
    const docEl = document.documentElement
    if (docEl) {
      observer.observe(docEl, { attributes: true, attributeFilter: OBSERVED_ATTRIBUTES })
    }
    if (rootElement && rootElement !== docEl) {
      observer.observe(rootElement, { attributes: true, attributeFilter: OBSERVED_ATTRIBUTES })
    }

    return () => {
      observer.disconnect()
    }
  }, [rootElement, customSignature])

  return palette
}
