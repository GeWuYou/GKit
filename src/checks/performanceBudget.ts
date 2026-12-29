import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'
import { normalizeRelPath } from './shared.js'

export type PerformanceBudgetRuleId =
  | 'missing-build-manifest'
  | 'entry-js-budget-exceeded'
  | 'entry-css-budget-exceeded'
  | 'async-chunk-budget-exceeded'
  | 'forbidden-entry-chunk'
  | 'forbidden-entry-code-token'

export interface PerformanceBudgetViolation {
  rule: PerformanceBudgetRuleId
  file: string
  line?: number
  message: string
}

export interface PerformanceBudgetOptions {
  /** Build output directory relative to frontendRoot. Defaults to `'dist'`. */
  distDir?: string
  /** Vite manifest path relative to `distDir`. Defaults to `'.vite/manifest.json'` (with `'manifest.json'` fallback). */
  manifestPath?: string
  /** If `false`, gracefully skips with 0 violations when manifest is absent. Defaults to `false`. */
  requireDist?: boolean
  /** Maximum total gzipped KB for entry JS + static imports. Defaults to `250`. */
  maxEntryJsGzipKb?: number
  /** Maximum total gzipped KB for entry CSS assets. Defaults to `50`. */
  maxEntryCssGzipKb?: number
  /** Maximum gzipped KB for any single async chunk. Defaults to `150`. */
  maxAsyncChunkGzipKb?: number
  /** Chunk key or output filename substrings forbidden from the static entry dependency graph. */
  forbiddenEntryChunkFragments?: readonly string[]
  /** Code substrings forbidden inside entry JS bundles. */
  forbiddenEntryCodeTokens?: readonly string[]
}

interface ViteManifestEntry {
  file: string
  src?: string
  isEntry?: boolean
  isDynamicEntry?: boolean
  imports?: string[]
  dynamicImports?: string[]
  css?: string[]
}

function gzipSizeKb(absFile: string): number {
  const buf = fs.readFileSync(absFile)
  return zlib.gzipSync(buf).byteLength / 1024
}

function collectStaticEntryGraph(
  manifest: Readonly<Record<string, ViteManifestEntry>>,
  entryKey: string,
  visited = new Set<string>(),
): Set<string> {
  if (visited.has(entryKey)) return visited
  visited.add(entryKey)
  const item = manifest[entryKey]
  if (!item?.imports) return visited
  for (const imp of item.imports) {
    collectStaticEntryGraph(manifest, imp, visited)
  }
  return visited
}

export function checkPerformanceBudgetGovernance(
  frontendRoot: string,
  options: PerformanceBudgetOptions = {},
): PerformanceBudgetViolation[] {
  const distRel = normalizeRelPath(options.distDir ?? 'dist')
  const distAbs = path.join(frontendRoot, distRel)
  const preferredManifest = options.manifestPath ?? '.vite/manifest.json'
  const candidates = [
    path.join(distAbs, preferredManifest),
    ...(options.manifestPath ? [] : [path.join(distAbs, 'manifest.json')]),
  ]

  const manifestAbs = candidates.find((p) => fs.existsSync(p))
  if (!manifestAbs) {
    if (options.requireDist) {
      return [
        {
          rule: 'missing-build-manifest',
          file: normalizeRelPath(path.join(distRel, preferredManifest)),
          message: `Build manifest not found under "${distRel}"; run production build with Vite manifest enabled`,
        },
      ]
    }
    return []
  }

  const manifestRel = normalizeRelPath(path.relative(frontendRoot, manifestAbs))
  const manifest = JSON.parse(fs.readFileSync(manifestAbs, 'utf8')) as Record<string, ViteManifestEntry>
  const violations: PerformanceBudgetViolation[] = []

  const maxEntryJs = options.maxEntryJsGzipKb ?? 250
  const maxEntryCss = options.maxEntryCssGzipKb ?? 50
  const maxAsyncChunk = options.maxAsyncChunkGzipKb ?? 150
  const forbiddenChunks = options.forbiddenEntryChunkFragments ?? []
  const forbiddenTokens = options.forbiddenEntryCodeTokens ?? []

  const entryKeys = Object.keys(manifest).filter((k) => manifest[k]?.isEntry)
  const allStaticEntryKeys = new Set<string>()
  const entryCssFiles = new Set<string>()

  for (const entryKey of entryKeys) {
    const graphKeys = collectStaticEntryGraph(manifest, entryKey)
    let entryJsKb = 0

    for (const key of graphKeys) {
      allStaticEntryKeys.add(key)
      const chunk = manifest[key]
      if (!chunk) continue

      for (const fragment of forbiddenChunks) {
        if (key.includes(fragment) || chunk.file.includes(fragment)) {
          violations.push({
            rule: 'forbidden-entry-chunk',
            file: normalizeRelPath(path.join(distRel, chunk.file)),
            message: `Entry "${entryKey}" statically imports forbidden chunk fragment "${fragment}" via "${chunk.file}"`,
          })
        }
      }

      const chunkAbs = path.join(distAbs, chunk.file)
      if (fs.existsSync(chunkAbs) && /\.m?js$/.test(chunk.file)) {
        entryJsKb += gzipSizeKb(chunkAbs)
        if (forbiddenTokens.length > 0) {
          const code = fs.readFileSync(chunkAbs, 'utf8')
          for (const token of forbiddenTokens) {
            if (code.includes(token)) {
              violations.push({
                rule: 'forbidden-entry-code-token',
                file: normalizeRelPath(path.join(distRel, chunk.file)),
                message: `Entry JS chunk "${chunk.file}" contains forbidden token "${token}"`,
              })
            }
          }
        }
      }

      for (const cssFile of chunk.css ?? []) {
        entryCssFiles.add(cssFile)
      }
    }

    if (entryJsKb > maxEntryJs) {
      violations.push({
        rule: 'entry-js-budget-exceeded',
        file: normalizeRelPath(path.join(distRel, manifest[entryKey].file)),
        message: `Entry "${entryKey}" static JS bundle is ${entryJsKb.toFixed(1)} KB gzip > budget ${maxEntryJs} KB`,
      })
    }
  }

  let totalEntryCssKb = 0
  for (const cssFile of entryCssFiles) {
    const cssAbs = path.join(distAbs, cssFile)
    if (fs.existsSync(cssAbs)) {
      totalEntryCssKb += gzipSizeKb(cssAbs)
    }
  }
  if (totalEntryCssKb > maxEntryCss) {
    violations.push({
      rule: 'entry-css-budget-exceeded',
      file: manifestRel,
      message: `Entry CSS bundle is ${totalEntryCssKb.toFixed(1)} KB gzip > budget ${maxEntryCss} KB`,
    })
  }

  for (const [key, chunk] of Object.entries(manifest)) {
    if (allStaticEntryKeys.has(key)) continue
    if (!/\.m?js$/.test(chunk.file)) continue
    const chunkAbs = path.join(distAbs, chunk.file)
    if (!fs.existsSync(chunkAbs)) continue
    const kb = gzipSizeKb(chunkAbs)
    if (kb > maxAsyncChunk) {
      violations.push({
        rule: 'async-chunk-budget-exceeded',
        file: normalizeRelPath(path.join(distRel, chunk.file)),
        message: `Async chunk "${chunk.file}" is ${kb.toFixed(1)} KB gzip > budget ${maxAsyncChunk} KB`,
      })
    }
  }

  return violations
}
