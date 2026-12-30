import { contrastRatio, parseCssColor, readableColor, rgbToHex, softPrimaryRamp, type RgbTuple } from './contrast.js'

export const DEFAULT_LIGHT_SURFACE = '#ffffff'
export const DEFAULT_DARK_SURFACE = '#0f172a'
export const DEFAULT_LIGHT_ACCENT = '#2563eb'
export const DEFAULT_DARK_ACCENT = '#60a5fa'

const DARK_INK: RgbTuple = [11, 17, 32]
const LIGHT_INK: RgbTuple = [255, 255, 255]

export interface DerivedThemePalette {
  readonly primary: string
  readonly primaryHover: string
  readonly primaryActive: string
  readonly primaryText: string
  readonly onPrimary: string
  readonly primarySoft: string
  readonly primarySoftStrong: string
  readonly primaryBorder: string
  readonly primaryRing: string
}

export interface DeriveThemePaletteOptions {
  /** Surface background color used to verify `primaryText` contrast and derive soft tints. */
  readonly surfaceColor?: string
  /** Minimum WCAG contrast ratio for `primaryText` against `surfaceColor`. Defaults to `4.5`. */
  readonly minTextContrast?: number
}

function clampByte(n: number): number {
  return Math.max(0, Math.min(255, Math.round(n)))
}

function mixRgb(a: RgbTuple, b: RgbTuple, bWeight: number): RgbTuple {
  const w = Math.max(0, Math.min(1, bWeight))
  const inv = 1 - w
  return [clampByte(a[0] * inv + b[0] * w), clampByte(a[1] * inv + b[1] * w), clampByte(a[2] * inv + b[2] * w)]
}

/**
 * Validates and normalizes a CSS hex color (`#rgb` or `#rrggbb`) into lowercase `#rrggbb`.
 * Returns `null` for non-hex or malformed inputs.
 */
export function normalizeHexColor(value: string): string | null {
  const trimmed = value.trim()
  if (!/^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(trimmed)) {
    return null
  }
  const rgb = parseCssColor(trimmed)
  return rgb ? rgbToHex(rgb) : null
}

function ensureAccessibleTextColor(
  baseRgb: RgbTuple,
  surfaceRgb: RgbTuple,
  mode: 'light' | 'dark',
  minContrast: number,
): string {
  if (contrastRatio(baseRgb, surfaceRgb) >= minContrast) {
    return rgbToHex(baseRgb)
  }
  const targetInk = mode === 'dark' ? LIGHT_INK : DARK_INK
  let low = 0
  let high = 1
  let best = targetInk

  for (let i = 0; i < 18; i += 1) {
    const mid = (low + high) / 2
    const candidate = mixRgb(baseRgb, targetInk, mid)
    if (contrastRatio(candidate, surfaceRgb) >= minContrast) {
      best = candidate
      high = mid
    } else {
      low = mid
    }
  }
  return rgbToHex(best)
}

/**
 * Derives a WCAG-checked interactive accent palette (`primary`, `primaryHover`, `primaryActive`,
 * `primaryText`, `onPrimary`, and soft surface/border/ring ramps) from a single hex accent color.
 */
export function deriveThemePalette(
  accentHex: string,
  mode: 'light' | 'dark',
  options: DeriveThemePaletteOptions = {},
): DerivedThemePalette {
  const fallbackAccent = mode === 'dark' ? DEFAULT_DARK_ACCENT : DEFAULT_LIGHT_ACCENT
  const normalizedAccent = normalizeHexColor(accentHex) ?? fallbackAccent
  const primaryRgb = parseCssColor(normalizedAccent)!

  const fallbackSurface = mode === 'dark' ? DEFAULT_DARK_SURFACE : DEFAULT_LIGHT_SURFACE
  const surfaceColor = options.surfaceColor ?? fallbackSurface
  const surfaceRgb = parseCssColor(surfaceColor) ?? parseCssColor(fallbackSurface)!
  const minTextContrast = options.minTextContrast ?? 4.5

  const hoverTarget = mode === 'dark' ? LIGHT_INK : DARK_INK
  const primaryHover = rgbToHex(mixRgb(primaryRgb, hoverTarget, mode === 'dark' ? 0.12 : 0.14))
  const primaryActive = rgbToHex(mixRgb(primaryRgb, hoverTarget, mode === 'dark' ? 0.2 : 0.24))
  const onPrimary = readableColor(normalizedAccent, ['#ffffff', '#0b1120'])
  const primaryText = ensureAccessibleTextColor(primaryRgb, surfaceRgb, mode, minTextContrast)
  const soft = softPrimaryRamp(normalizedAccent, rgbToHex(surfaceRgb), mode)

  return {
    primary: normalizedAccent,
    primaryHover,
    primaryActive,
    primaryText,
    onPrimary,
    primarySoft: soft.soft,
    primarySoftStrong: soft.softStrong,
    primaryBorder: soft.border,
    primaryRing: soft.ring,
  }
}

/**
 * Maps a `DerivedThemePalette` onto GKit's `--app-primary*` CSS custom properties.
 */
export function paletteToCssVars(palette: DerivedThemePalette): Readonly<Record<string, string>> {
  return {
    '--app-primary': palette.primary,
    '--app-primary-hover': palette.primaryHover,
    '--app-primary-active': palette.primaryActive,
    '--app-primary-text': palette.primaryText,
    '--app-on-primary': palette.onPrimary,
    '--app-primary-soft': palette.primarySoft,
    '--app-primary-soft-strong': palette.primarySoftStrong,
    '--app-primary-border': palette.primaryBorder,
    '--app-primary-ring': palette.primaryRing,
  }
}
