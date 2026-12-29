import { auditThemeContrast, type ContrastAuditPair } from '../theme/contrast.js'
import type { ThemeTokenViolation } from './themeTokens.js'

export interface ContrastAuditBuckets {
  readonly lightValues: Record<string, string>
  readonly darkValues: Record<string, string>
  readonly calibratedLightValues: Record<string, string>
  readonly calibratedDarkValues: Record<string, string>
  readonly accentLightValues: Map<string, Record<string, string>>
  readonly accentDarkValues: Map<string, Record<string, string>>
}

function resolveTokenValues(rawMap: Readonly<Record<string, string>>): Record<string, string> {
  const resolved: Record<string, string> = {}
  const resolveOne = (key: string, depth: number): string | undefined => {
    if (depth > 8) return undefined
    const val = rawMap[key]
    if (!val) return undefined
    const varRef = val.match(/^var\(\s*(--[a-zA-Z0-9-]+)\s*\)$/)
    if (varRef) {
      return resolveOne(varRef[1], depth + 1) ?? val
    }
    return val
  }
  for (const key of Object.keys(rawMap)) {
    const v = resolveOne(key, 0)
    if (v !== undefined) resolved[key] = v
  }
  return resolved
}

function auditModeContrast(
  modeLabel: string,
  baseMode: 'light' | 'dark' | 'light-calibrated' | 'dark-calibrated',
  tokens: Readonly<Record<string, string>>,
  pairs: readonly ContrastAuditPair[],
  fileLabel: string,
  violations: ThemeTokenViolation[],
  seenFailures: Set<string>,
): void {
  const report = auditThemeContrast(tokens, pairs)
  for (const fail of report.failures) {
    const sig = `${baseMode}|${fail.foregroundToken}|${fail.backgroundToken}|${fail.foreground}|${fail.background}`
    if (seenFailures.has(sig)) continue
    seenFailures.add(sig)
    violations.push({
      rule: 'contrast-aa-violation',
      file: fileLabel,
      message: `${modeLabel} mode contrast failure for "${fail.name}" (${fail.foregroundToken} ${fail.foreground} on ${fail.backgroundToken} ${fail.background}): ratio ${fail.ratio.toFixed(2)}:1 < required ${fail.minRatio}:1`,
    })
  }
}

export function auditBucketsContrast(
  buckets: ContrastAuditBuckets,
  pairs: readonly ContrastAuditPair[],
  contrastFile: string,
  violations: ThemeTokenViolation[],
): void {
  const seenFailures = new Set<string>()
  const hasCalLight = Object.keys(buckets.calibratedLightValues).length > 0
  const hasCalDark = Object.keys(buckets.calibratedDarkValues).length > 0

  auditModeContrast(
    'light',
    'light',
    resolveTokenValues(buckets.lightValues),
    pairs,
    contrastFile,
    violations,
    seenFailures,
  )
  auditModeContrast(
    'dark',
    'dark',
    resolveTokenValues({ ...buckets.lightValues, ...buckets.darkValues }),
    pairs,
    contrastFile,
    violations,
    seenFailures,
  )

  if (hasCalLight) {
    auditModeContrast(
      'light-calibrated',
      'light-calibrated',
      resolveTokenValues({ ...buckets.lightValues, ...buckets.calibratedLightValues }),
      pairs,
      contrastFile,
      violations,
      seenFailures,
    )
  }

  if (hasCalDark) {
    auditModeContrast(
      'dark-calibrated',
      'dark-calibrated',
      resolveTokenValues({
        ...buckets.lightValues,
        ...buckets.darkValues,
        ...buckets.calibratedLightValues,
        ...buckets.calibratedDarkValues,
      }),
      pairs,
      contrastFile,
      violations,
      seenFailures,
    )
  }

  const declaredAccents = [...new Set([...buckets.accentLightValues.keys(), ...buckets.accentDarkValues.keys()])].sort()
  for (const accent of declaredAccents) {
    const accentLight = buckets.accentLightValues.get(accent)
    const accentDark = buckets.accentDarkValues.get(accent)

    if (accentLight) {
      auditModeContrast(
        `light/${accent}`,
        'light',
        resolveTokenValues({ ...buckets.lightValues, ...accentLight }),
        pairs,
        contrastFile,
        violations,
        seenFailures,
      )
      if (hasCalLight) {
        auditModeContrast(
          `light-calibrated/${accent}`,
          'light-calibrated',
          resolveTokenValues({ ...buckets.lightValues, ...accentLight, ...buckets.calibratedLightValues }),
          pairs,
          contrastFile,
          violations,
          seenFailures,
        )
      }
    }

    if (accentDark) {
      auditModeContrast(
        `dark/${accent}`,
        'dark',
        resolveTokenValues({ ...buckets.lightValues, ...buckets.darkValues, ...accentDark }),
        pairs,
        contrastFile,
        violations,
        seenFailures,
      )
      if (hasCalDark) {
        auditModeContrast(
          `dark-calibrated/${accent}`,
          'dark-calibrated',
          resolveTokenValues({
            ...buckets.lightValues,
            ...buckets.darkValues,
            ...accentDark,
            ...buckets.calibratedLightValues,
            ...buckets.calibratedDarkValues,
          }),
          pairs,
          contrastFile,
          violations,
          seenFailures,
        )
      }
    }
  }
}
