export type RgbTuple = readonly [number, number, number]

export interface ContrastAuditPair {
  name: string
  foreground: string
  background: string
  minRatio?: number
}

export interface ContrastAuditResult {
  name: string
  foregroundToken: string
  backgroundToken: string
  foreground: string
  background: string
  ratio: number
  minRatio: number
  passed: boolean
}

export interface ThemeContrastAuditReport {
  passed: boolean
  results: ContrastAuditResult[]
  failures: ContrastAuditResult[]
}

export interface SoftPrimaryRamp {
  soft: string
  softStrong: string
  border: string
  ring: string
}

function clampByte(n: number): number {
  return Math.max(0, Math.min(255, Math.round(n)))
}

export function parseCssColor(color: string): RgbTuple | null {
  const trimmed = color.trim().toLowerCase()
  if (trimmed.startsWith('#')) {
    const hex = trimmed.slice(1)
    if (hex.length === 3 || hex.length === 4) {
      const r = Number.parseInt(hex[0]! + hex[0]!, 16)
      const g = Number.parseInt(hex[1]! + hex[1]!, 16)
      const b = Number.parseInt(hex[2]! + hex[2]!, 16)
      if (Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b)) return null
      return [r, g, b]
    }
    if (hex.length === 6 || hex.length === 8) {
      const r = Number.parseInt(hex.slice(0, 2), 16)
      const g = Number.parseInt(hex.slice(2, 4), 16)
      const b = Number.parseInt(hex.slice(4, 6), 16)
      if (Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b)) return null
      return [r, g, b]
    }
    return null
  }

  const rgbMatch = trimmed.match(/^rgba?\(\s*([0-9.]+)(?:\s*,\s*|\s+)([0-9.]+)(?:\s*,\s*|\s+)([0-9.]+)/)
  if (rgbMatch) {
    const r = Number.parseFloat(rgbMatch[1]!)
    const g = Number.parseFloat(rgbMatch[2]!)
    const b = Number.parseFloat(rgbMatch[3]!)
    if ([r, g, b].some((v) => Number.isNaN(v))) return null
    return [clampByte(r), clampByte(g), clampByte(b)]
  }
  return null
}

function toHexByte(n: number): string {
  return clampByte(n).toString(16).padStart(2, '0')
}

export function rgbToHex([r, g, b]: RgbTuple): string {
  return `#${toHexByte(r)}${toHexByte(g)}${toHexByte(b)}`
}

function linearizeChannel(channel: number): number {
  const srgb = channel / 255
  return srgb <= 0.03928 ? srgb / 12.92 : ((srgb + 0.055) / 1.055) ** 2.4
}

/**
 * Computes WCAG 2.1 relative luminance in the range `[0, 1]`.
 */
export function relativeLuminance(color: string | RgbTuple): number {
  const rgb = typeof color === 'string' ? parseCssColor(color) : color
  if (!rgb) {
    throw new Error(`Unsupported CSS color format: "${String(color)}"`)
  }
  const [r, g, b] = rgb
  return 0.2126 * linearizeChannel(r) + 0.7152 * linearizeChannel(g) + 0.0722 * linearizeChannel(b)
}

/**
 * Computes WCAG 2.1 contrast ratio in the range `[1, 21]`.
 */
export function contrastRatio(foreground: string | RgbTuple, background: string | RgbTuple): number {
  const l1 = relativeLuminance(foreground)
  const l2 = relativeLuminance(background)
  const lighter = Math.max(l1, l2)
  const darker = Math.min(l1, l2)
  return (lighter + 0.05) / (darker + 0.05)
}

/**
 * Selects the highest-contrast readable candidate color against `background`.
 */
export function readableColor(background: string, candidates: readonly string[] = ['#ffffff', '#0b1120']): string {
  if (candidates.length === 0) return '#ffffff'
  let best = candidates[0]!
  let bestRatio = -1
  for (const candidate of candidates) {
    const ratio = contrastRatio(candidate, background)
    if (ratio > bestRatio) {
      bestRatio = ratio
      best = candidate
    }
  }
  return best
}

function mixRgb(fg: RgbTuple, bg: RgbTuple, fgWeight: number): RgbTuple {
  const w = Math.max(0, Math.min(1, fgWeight))
  const inv = 1 - w
  return [clampByte(fg[0] * w + bg[0] * inv), clampByte(fg[1] * w + bg[1] * inv), clampByte(fg[2] * w + bg[2] * inv)]
}

function mixSrgb(fg: RgbTuple, bg: RgbTuple, fgWeight: number): string {
  return rgbToHex(mixRgb(fg, bg, fgWeight))
}

function splitTopLevelCommas(input: string): string[] {
  const parts: string[] = []
  let depth = 0
  let start = 0
  for (let i = 0; i < input.length; i += 1) {
    const ch = input[i]
    if (ch === '(') depth += 1
    else if (ch === ')') depth = Math.max(0, depth - 1)
    else if (ch === ',' && depth === 0) {
      parts.push(input.slice(start, i).trim())
      start = i + 1
    }
  }
  const tail = input.slice(start).trim()
  if (tail) parts.push(tail)
  return parts
}

function parseColorMixArg(arg: string): { colorExpr: string; weight: number | null } {
  const trimmed = arg.trim()
  const trailingPct = trimmed.match(/^(.*)\s+([0-9.]+)%$/)
  if (trailingPct) {
    return { colorExpr: trailingPct[1]!.trim(), weight: Number.parseFloat(trailingPct[2]!) / 100 }
  }
  const leadingPct = trimmed.match(/^([0-9.]+)%\s+(.*)$/)
  if (leadingPct) {
    return { colorExpr: leadingPct[2]!.trim(), weight: Number.parseFloat(leadingPct[1]!) / 100 }
  }
  return { colorExpr: trimmed, weight: null }
}

/**
 * Resolves a CSS color token value — supporting `#hex`, `rgb()`, `var(--token)`,
 * and `color-mix(in srgb, <a [pct%]>, <b [pct%]>)` — into an `[r, g, b]` tuple.
 */
export function resolveTokenColor(value: string, tokens: Readonly<Record<string, string>>, depth = 0): RgbTuple | null {
  if (depth > 10) return null
  const trimmed = value.trim()
  const direct = parseCssColor(trimmed)
  if (direct) return direct

  const varMatch = trimmed.match(/^var\(\s*(--[a-zA-Z0-9-]+)(?:\s*,\s*([^)]+))?\s*\)$/)
  if (varMatch) {
    const target = tokens[varMatch[1]!]
    if (target !== undefined) return resolveTokenColor(target, tokens, depth + 1)
    if (varMatch[2]) return resolveTokenColor(varMatch[2], tokens, depth + 1)
    return null
  }

  const mixMatch = trimmed.match(/^color-mix\(\s*in\s+srgb\s*,(.+)\)$/i)
  if (mixMatch) {
    const args = splitTopLevelCommas(mixMatch[1]!)
    if (args.length !== 2) return null
    const left = parseColorMixArg(args[0]!)
    const right = parseColorMixArg(args[1]!)
    if (left.colorExpr === 'transparent' || right.colorExpr === 'transparent') return null
    const leftRgb = resolveTokenColor(left.colorExpr, tokens, depth + 1)
    const rightRgb = resolveTokenColor(right.colorExpr, tokens, depth + 1)
    if (!leftRgb || !rightRgb) return null
    let leftWeight = 0.5
    if (left.weight !== null && right.weight !== null) {
      const sum = left.weight + right.weight
      leftWeight = sum > 0 ? left.weight / sum : 0.5
    } else if (left.weight !== null) {
      leftWeight = left.weight
    } else if (right.weight !== null) {
      leftWeight = 1 - right.weight
    }
    return mixRgb(leftRgb, rightRgb, leftWeight)
  }

  return null
}

/**
 * Computes soft accent surface/border/ring hex values matching GKit's `color-mix` recipes.
 */
export function softPrimaryRamp(
  primaryColor: string,
  surfaceColor: string,
  theme: 'light' | 'dark' = 'light',
): SoftPrimaryRamp {
  const primary = parseCssColor(primaryColor)
  const surface = parseCssColor(surfaceColor)
  if (!primary || !surface) {
    throw new Error('softPrimaryRamp requires valid hex or rgb() colors')
  }
  const isDark = theme === 'dark'
  return {
    soft: mixSrgb(primary, surface, isDark ? 0.14 : 0.1),
    softStrong: mixSrgb(primary, surface, isDark ? 0.22 : 0.16),
    border: mixSrgb(primary, surface, isDark ? 0.36 : 0.32),
    ring: mixSrgb(primary, surface, isDark ? 0.42 : 0.34),
  }
}

export const DEFAULT_CONTRAST_AUDIT_PAIRS: readonly ContrastAuditPair[] = [
  { name: 'fg on bg', foreground: '--app-fg', background: '--app-bg', minRatio: 4.5 },
  { name: 'fg on surface', foreground: '--app-fg', background: '--app-surface', minRatio: 4.5 },
  { name: 'fg on surface-raised', foreground: '--app-fg', background: '--app-surface-raised', minRatio: 4.5 },
  { name: 'fg on surface-muted', foreground: '--app-fg', background: '--app-surface-muted', minRatio: 4.5 },
  { name: 'fg-muted on bg', foreground: '--app-fg-muted', background: '--app-bg', minRatio: 4.5 },
  { name: 'fg-muted on surface', foreground: '--app-fg-muted', background: '--app-surface', minRatio: 4.5 },
  { name: 'fg-faint on surface', foreground: '--app-fg-faint', background: '--app-surface', minRatio: 4.5 },
  { name: 'fg-faint on surface-muted', foreground: '--app-fg-faint', background: '--app-surface-muted', minRatio: 4.5 },
  { name: 'fg-faint on surface-hover', foreground: '--app-fg-faint', background: '--app-surface-hover', minRatio: 4.5 },
  { name: 'on-primary on primary', foreground: '--app-on-primary', background: '--app-primary', minRatio: 4.5 },
  { name: 'on-danger on danger', foreground: '--app-on-danger', background: '--app-danger', minRatio: 4.5 },
  { name: 'primary-text on surface', foreground: '--app-primary-text', background: '--app-surface', minRatio: 4.5 },
  {
    name: 'primary-text on primary-soft',
    foreground: '--app-primary-text',
    background: '--app-primary-soft',
    minRatio: 4.5,
  },
  {
    name: 'primary-text on primary-soft-strong',
    foreground: '--app-primary-text',
    background: '--app-primary-soft-strong',
    minRatio: 4.5,
  },
  { name: 'success on surface', foreground: '--app-success', background: '--app-surface', minRatio: 4.5 },
  { name: 'success on success-soft', foreground: '--app-success', background: '--app-success-soft', minRatio: 4.5 },
  { name: 'warning on surface', foreground: '--app-warning', background: '--app-surface', minRatio: 4.5 },
  { name: 'warning on warning-soft', foreground: '--app-warning', background: '--app-warning-soft', minRatio: 4.5 },
  { name: 'danger on surface', foreground: '--app-danger', background: '--app-surface', minRatio: 4.5 },
  { name: 'danger on danger-soft', foreground: '--app-danger', background: '--app-danger-soft', minRatio: 4.5 },
  {
    name: 'danger on danger-soft-hover',
    foreground: '--app-danger',
    background: '--app-danger-soft-hover',
    minRatio: 4.5,
  },
  { name: 'info on surface', foreground: '--app-info', background: '--app-surface', minRatio: 4.5 },
  { name: 'info on info-soft', foreground: '--app-info', background: '--app-info-soft', minRatio: 4.5 },
  { name: 'border-control on surface', foreground: '--app-border-control', background: '--app-surface', minRatio: 3.0 },
  { name: 'border-strong on surface', foreground: '--app-border-strong', background: '--app-surface', minRatio: 3.0 },
]

/**
 * Audits a resolved token map against WCAG AA & WCAG 1.4.11 contrast requirements.
 * Supports `#hex`, `rgb()`, `var(--token)`, and `color-mix(in srgb, ...)` token values.
 */
export function auditThemeContrast(
  tokens: Readonly<Record<string, string>>,
  pairs: readonly ContrastAuditPair[] = DEFAULT_CONTRAST_AUDIT_PAIRS,
): ThemeContrastAuditReport {
  const results: ContrastAuditResult[] = []

  for (const pair of pairs) {
    const fgValue = tokens[pair.foreground]
    const bgValue = tokens[pair.background]
    if (!fgValue || !bgValue) continue
    const fgRgb = resolveTokenColor(fgValue, tokens)
    const bgRgb = resolveTokenColor(bgValue, tokens)
    if (!fgRgb || !bgRgb) continue
    const minRatio = pair.minRatio ?? 4.5
    const ratio = contrastRatio(fgRgb, bgRgb)
    results.push({
      name: pair.name,
      foregroundToken: pair.foreground,
      backgroundToken: pair.background,
      foreground: rgbToHex(fgRgb),
      background: rgbToHex(bgRgb),
      ratio,
      minRatio,
      passed: ratio >= minRatio,
    })
  }

  const failures = results.filter((r) => !r.passed)
  return {
    passed: failures.length === 0,
    results,
    failures,
  }
}
