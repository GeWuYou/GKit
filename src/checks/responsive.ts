import fs from 'node:fs'
import path from 'node:path'
import ts from 'typescript'
import { createTsSourceFile, getJsxTagName, lineOfNode } from './astUtils.js'
import {
  collectScopedFiles,
  isExemptPath,
  isTestOrGeneratedFile,
  lineNumberAtOffset,
  normalizeRelPath,
  stripJsComments,
  type ScopedCheckOptions,
} from './shared.js'

export type ResponsiveRuleId =
  | 'responsive-manifest-missing'
  | 'responsive-manifest-invalid'
  | 'responsive-unregistered-view'
  | 'responsive-missing-entry-component'
  | 'responsive-nested-page-container'
  | 'responsive-page-media-query'
  | 'responsive-viewport-api'
  | 'responsive-device-name-branch'
  | 'responsive-literal-px-width'

export interface ResponsiveViolation {
  rule: ResponsiveRuleId
  file: string
  line?: number
  message: string
}

export interface ResponsiveManifestView {
  route: string
  name: string
  path: string
  pageKind?: string
  entryComponent?: string
  status?: string
}

export interface ResponsiveManifestDocument {
  schemaVersion?: number
  breakpoints?: Record<string, number>
  requiredQaWidths?: number[]
  views?: ResponsiveManifestView[]
  viewFiles?: string[]
  exceptions?: unknown[]
  debt?: unknown[]
}

export interface ResponsiveGovernanceOptions extends ScopedCheckOptions {
  /** Optional relative path to a declarative responsive view manifest JSON (e.g. `'docs/responsive/manifest.json'`). */
  manifestPath?: string
  /** Fail if `manifestPath` is missing. Defaults to `false` so existing consumers without a manifest stay clean. */
  requireManifest?: boolean
  /** Relative file globs/prefixes representing route page files (e.g. `['src/modules/**\/*Page.tsx']`). */
  pageGlobs?: readonly string[]
  /** Required page entry component tag name inside registered views (e.g. `'AppResponsivePage'`). */
  entryComponentName?: string
  /** Optional relative paths/prefixes (e.g. sub-route panels) where page entry components must NOT be mounted. */
  forbidEntryInPaths?: readonly string[]
  /** Optional expected requiredQaWidths inside manifest (e.g. `[360, 768, 1440]`). */
  expectedQaWidths?: readonly number[]
  /** Optional rule IDs to disable. */
  disabledRules?: readonly ResponsiveRuleId[]
}

interface PagePatternSpec {
  readonly rule: ResponsiveRuleId
  readonly pattern: RegExp
  readonly message: string
}

const FORBIDDEN_PAGE_PATTERNS: readonly PagePatternSpec[] = [
  {
    rule: 'responsive-page-media-query',
    pattern: /@media\b/gu,
    message: 'Page-local @media rules are forbidden; use shared responsive layout primitives or container utilities',
  },
  {
    rule: 'responsive-viewport-api',
    pattern:
      /\b(?:window\.(?:innerWidth|outerWidth)|visualViewport|window\.matchMedia|screen\.(?:width|availWidth)|document\.(?:body|documentElement)\.(?:clientWidth|offsetWidth))\b/gu,
    message: 'Direct viewport/device width APIs are forbidden in route pages; use shared responsive/container hooks',
  },
  {
    rule: 'responsive-device-name-branch',
    pattern: /\bis(?:Mobile|Tablet|Desktop)\b|\bis_(?:mobile|tablet|desktop)\b/gu,
    message:
      'Device-named responsive branches (isMobile/isTablet/isDesktop) are forbidden; branch by semantic container/density intent',
  },
  {
    rule: 'responsive-literal-px-width',
    pattern: /(?:min|max)?(?:Width|InlineSize)\s*:\s*['"]?\d+(?:\.\d+)?px\b/gu,
    message: 'Hardcoded pixel width declarations in page code are forbidden; use design tokens or semantic measures',
  },
]

function loadManifestViews(
  frontendRoot: string,
  manifestRel: string,
): { manifest: ResponsiveManifestDocument | null; views: ResponsiveManifestView[]; violations: ResponsiveViolation[] } {
  const abs = path.join(frontendRoot, manifestRel)
  if (!fs.existsSync(abs)) {
    return { manifest: null, views: [], violations: [] }
  }
  try {
    const raw = JSON.parse(fs.readFileSync(abs, 'utf8')) as ResponsiveManifestDocument
    const views: ResponsiveManifestView[] = []
    if (Array.isArray(raw.views)) {
      views.push(...raw.views)
    }
    if (Array.isArray(raw.viewFiles)) {
      const manifestDir = path.dirname(abs)
      for (const vf of raw.viewFiles) {
        if (typeof vf !== 'string') continue
        const vfAbs = path.join(manifestDir, vf)
        if (!fs.existsSync(vfAbs)) {
          return {
            manifest: raw,
            views,
            violations: [
              {
                rule: 'responsive-manifest-invalid',
                file: manifestRel,
                message: `Referenced responsive view fragment does not exist: ${vf}`,
              },
            ],
          }
        }
        const fragment = JSON.parse(fs.readFileSync(vfAbs, 'utf8')) as unknown
        if (!Array.isArray(fragment)) {
          return {
            manifest: raw,
            views,
            violations: [
              {
                rule: 'responsive-manifest-invalid',
                file: manifestRel,
                message: `Responsive view fragment must be a JSON array: ${vf}`,
              },
            ],
          }
        }
        views.push(...(fragment as ResponsiveManifestView[]))
      }
    }
    return { manifest: raw, views, violations: [] }
  } catch (err) {
    return {
      manifest: null,
      views: [],
      violations: [
        {
          rule: 'responsive-manifest-invalid',
          file: manifestRel,
          message: `Invalid responsive manifest JSON: ${err instanceof Error ? err.message : String(err)}`,
        },
      ],
    }
  }
}

export function checkResponsivePageFile(
  relPath: string,
  content: string,
  options: ResponsiveGovernanceOptions = {},
): ResponsiveViolation[] {
  const normalized = normalizeRelPath(relPath)
  if (!/\.(?:[cm]?[jt]sx?|vue)$/.test(normalized)) return []
  if (isTestOrGeneratedFile(normalized) || isExemptPath(normalized, options.exemptFiles ?? [])) return []

  const disabled = new Set<ResponsiveRuleId>(options.disabledRules ?? [])
  const stripped = stripJsComments(content)
  const violations: ResponsiveViolation[] = []

  for (const spec of FORBIDDEN_PAGE_PATTERNS) {
    if (disabled.has(spec.rule)) continue
    spec.pattern.lastIndex = 0
    for (const match of stripped.matchAll(spec.pattern)) {
      violations.push({
        rule: spec.rule,
        file: normalized,
        line: lineNumberAtOffset(stripped, match.index ?? 0),
        message: `${spec.message} (found: ${match[0]})`,
      })
    }
  }

  if (!disabled.has('responsive-nested-page-container') && /\.(?:[jt]sx)$/.test(normalized)) {
    const pageTag = options.entryComponentName ?? 'AppResponsivePage'
    const forbidHere = Boolean(
      options.forbidEntryInPaths?.length && isExemptPath(normalized, options.forbidEntryInPaths),
    )
    const sf = createTsSourceFile(normalized, content)
    const walk = (node: ts.Node, depth: number) => {
      if (ts.isJsxElement(node)) {
        const tag = getJsxTagName(node.openingElement.tagName)
        if (tag === pageTag) {
          if (forbidHere || depth > 0) {
            violations.push({
              rule: 'responsive-nested-page-container',
              file: normalized,
              line: lineOfNode(sf, node),
              message: forbidHere
                ? `Sub-route panel "${normalized}" must not mount page-level <${pageTag}>; inherit the parent route container.`
                : `Nested <${pageTag}> inside another <${pageTag}> causes duplicate page padding and measure constraints.`,
            })
          }
          ts.forEachChild(node, (child) => walk(child, depth + 1))
          return
        }
      } else if (ts.isJsxSelfClosingElement(node)) {
        const tag = getJsxTagName(node.tagName)
        if (tag === pageTag && (forbidHere || depth > 0)) {
          violations.push({
            rule: 'responsive-nested-page-container',
            file: normalized,
            line: lineOfNode(sf, node),
            message: forbidHere
              ? `Sub-route panel "${normalized}" must not mount page-level <${pageTag}>; inherit the parent route container.`
              : `Nested <${pageTag}> inside another <${pageTag}> causes duplicate page padding and measure constraints.`,
          })
        }
      }
      ts.forEachChild(node, (child) => walk(child, depth))
    }
    walk(sf, 0)
  }

  return violations.sort((a, b) => (a.line ?? 0) - (b.line ?? 0) || a.rule.localeCompare(b.rule))
}

export function checkResponsiveGovernance(
  frontendRoot: string,
  options: ResponsiveGovernanceOptions = {},
): ResponsiveViolation[] {
  const violations: ResponsiveViolation[] = []
  const disabled = new Set<ResponsiveRuleId>(options.disabledRules ?? [])
  const pageGlobs = options.pageGlobs ?? []

  if (options.manifestPath) {
    const manifestRel = normalizeRelPath(options.manifestPath)
    const absManifest = path.join(frontendRoot, manifestRel)
    if (!fs.existsSync(absManifest)) {
      if (options.requireManifest && !disabled.has('responsive-manifest-missing')) {
        violations.push({
          rule: 'responsive-manifest-missing',
          file: manifestRel,
          message: `Required responsive manifest is missing: ${manifestRel}`,
        })
      }
    } else {
      const { manifest, views, violations: loadErrors } = loadManifestViews(frontendRoot, manifestRel)
      violations.push(...loadErrors)
      if (manifest && loadErrors.length === 0) {
        if (
          options.expectedQaWidths &&
          JSON.stringify(manifest.requiredQaWidths) !== JSON.stringify(options.expectedQaWidths)
        ) {
          violations.push({
            rule: 'responsive-manifest-invalid',
            file: manifestRel,
            message: `Manifest requiredQaWidths must equal ${JSON.stringify(options.expectedQaWidths)}`,
          })
        }
        const registeredPaths = new Set<string>()
        const seenRoutes = new Set<string>()
        for (const view of views) {
          if (!view.route?.startsWith('/') || !view.name || !view.path) {
            violations.push({
              rule: 'responsive-manifest-invalid',
              file: manifestRel,
              message: `Invalid view entry (route, name, and path are required): ${JSON.stringify(view)}`,
            })
            continue
          }
          if (seenRoutes.has(view.route)) {
            violations.push({
              rule: 'responsive-manifest-invalid',
              file: manifestRel,
              message: `Duplicate route in responsive manifest: ${view.route}`,
            })
          }
          seenRoutes.add(view.route)
          const viewPath = normalizeRelPath(view.path)
          registeredPaths.add(viewPath)
          const absView = path.join(frontendRoot, viewPath)
          if (!fs.existsSync(absView)) {
            violations.push({
              rule: 'responsive-manifest-invalid',
              file: manifestRel,
              message: `Declared responsive view path does not exist: ${viewPath}`,
            })
          } else if (options.entryComponentName && !disabled.has('responsive-missing-entry-component')) {
            const viewSrc = fs.readFileSync(absView, 'utf8')
            const entryRe = new RegExp(`<${options.entryComponentName}\\b`)
            if (!entryRe.test(viewSrc)) {
              violations.push({
                rule: 'responsive-missing-entry-component',
                file: viewPath,
                message: `Registered responsive view must render <${options.entryComponentName}> as its page entry`,
              })
            }
          }
        }

        if (pageGlobs.length > 0 && !disabled.has('responsive-unregistered-view')) {
          const allPages = collectScopedFiles(frontendRoot, 'src', {
            extensions: ['.ts', '.tsx', '.vue'],
            files: options.files,
          })
            .map((abs) => normalizeRelPath(path.relative(frontendRoot, abs)))
            .filter((rel) => isExemptPath(rel, pageGlobs) && !isExemptPath(rel, options.exemptFiles ?? []))
          for (const rel of allPages) {
            if (!registeredPaths.has(rel)) {
              violations.push({
                rule: 'responsive-unregistered-view',
                file: rel,
                message: `Page view "${rel}" is not registered in ${manifestRel}`,
              })
            }
          }
        }
      }
    }
  }

  if (pageGlobs.length > 0) {
    const files = collectScopedFiles(frontendRoot, 'src', {
      extensions: ['.ts', '.tsx', '.js', '.jsx', '.vue'],
      files: options.files,
    })
    for (const abs of files) {
      const rel = normalizeRelPath(path.relative(frontendRoot, abs))
      if (!isExemptPath(rel, pageGlobs)) continue
      violations.push(...checkResponsivePageFile(rel, fs.readFileSync(abs, 'utf8'), options))
    }
  }

  return violations
}
