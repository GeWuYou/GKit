import { readRecipeSource } from './discovery.js'
import type {
  ApiSymbolEntry,
  CapabilityEntry,
  LoadedAiAssets,
  RecipeIndexEntry,
  TokenCategory,
  TokenEntry,
  TokenLayer,
} from './types.js'

const TOKEN_SPLIT_RE = /[A-Za-z0-9_.-]+/g

function tokenizeQuery(raw: string): string[] {
  const matches = raw.trim().toLowerCase().match(TOKEN_SPLIT_RE)
  return matches ? [...new Set(matches)] : []
}

function scoreMatch(queryLower: string, tokens: readonly string[], primaries: readonly string[], body: string): number {
  if (!queryLower || queryLower === '*') return 10
  const bodyLower = body.toLowerCase()
  if (!tokens.every((tok) => bodyLower.includes(tok))) return 0
  let score = 15
  for (const field of primaries) {
    const fl = field.toLowerCase()
    if (!fl) continue
    if (fl === queryLower) score = Math.max(score, 100)
    else if (fl.startsWith(queryLower)) score = Math.max(score, 70)
    else if (fl.includes(queryLower)) score = Math.max(score, 45)
  }
  if (bodyLower.includes(queryLower)) score += 10
  return score
}

export interface SearchOptions {
  readonly domain?: string
  readonly limit?: number
}

export interface SearchResultItem {
  readonly source: 'capability' | 'symbol' | 'recipe' | 'token'
  readonly score: number
  readonly id: string
  readonly title: string
  readonly subpath?: string
  readonly summary: string
  readonly details?: Readonly<Record<string, unknown>>
}

export interface SearchResponse {
  readonly query: string
  readonly version: string | null
  readonly totalMatches: number
  readonly warnings: readonly string[]
  readonly results: readonly SearchResultItem[]
}

export function searchGKitApi(assets: LoadedAiAssets, query: string, options: SearchOptions = {}): SearchResponse {
  const cleanQuery = query.trim()
  const queryLower = cleanQuery.toLowerCase()
  const tokens = cleanQuery && cleanQuery !== '*' ? tokenizeQuery(cleanQuery) : []
  const domainFilter = options.domain?.trim().toLowerCase()
  const limit = Math.max(1, Math.min(100, options.limit ?? 15))
  const scored: SearchResultItem[] = []

  for (const cap of assets.capabilityMap?.capabilities ?? []) {
    if (domainFilter && cap.domain.toLowerCase() !== domainFilter) continue
    const body = [
      cap.id,
      cap.domain,
      cap.intent,
      cap.subpath,
      ...cap.entrySymbols,
      ...cap.useWhen,
      ...cap.doNotUseWhen,
      ...cap.neverHandRoll,
      cap.skill,
    ].join(' ')
    const score = scoreMatch(queryLower, tokens, [cap.id, cap.domain, ...cap.entrySymbols], body)
    if (score <= 0) continue
    scored.push({
      source: 'capability',
      score: score + 6,
      id: cap.id,
      title: `${cap.id} (${cap.domain})`,
      subpath: cap.subpath,
      summary: cap.intent,
      details: {
        entrySymbols: cap.entrySymbols,
        neverHandRoll: cap.neverHandRoll,
        recipe: cap.recipe,
        skill: cap.skill,
      },
    })
  }

  if (!domainFilter) {
    for (const sym of assets.apiIndex?.symbols ?? []) {
      const propNames = (sym.props ?? []).map((p) => p.name).join(' ')
      const body = [sym.name, sym.kind, sym.recommendedSubpath, sym.summary, sym.signature ?? '', propNames].join(' ')
      const score = scoreMatch(queryLower, tokens, [sym.name, sym.recommendedSubpath], body)
      if (score <= 0) continue
      const kindBoost = sym.kind === 'component' ? 5 : sym.kind === 'hook' ? 4 : sym.kind === 'function' ? 2 : 0
      scored.push({
        source: 'symbol',
        score: score + kindBoost,
        id: sym.name,
        title: `${sym.name} (${sym.kind})`,
        subpath: sym.recommendedSubpath,
        summary: sym.summary || sym.signature || `Exported ${sym.kind}`,
        details: {
          kind: sym.kind,
          subpaths: sym.subpaths,
          propCount: sym.props?.length ?? 0,
        },
      })
    }

    for (const rec of assets.recipesIndex?.recipes ?? []) {
      const body = [rec.id, rec.title, rec.summary, ...rec.imports].join(' ')
      const score = scoreMatch(queryLower, tokens, [rec.id, rec.title], body)
      if (score <= 0) continue
      scored.push({
        source: 'recipe',
        score: score + 3,
        id: rec.id,
        title: rec.title,
        summary: rec.summary,
        details: { imports: rec.imports },
      })
    }

    for (const tok of assets.tokensIndex?.tokens ?? []) {
      const body = [tok.name, tok.layer, tok.category, tok.lightValue ?? '', tok.darkValue ?? ''].join(' ')
      const score = scoreMatch(queryLower, tokens, [tok.name], body)
      if (score <= 0) continue
      scored.push({
        source: 'token',
        score,
        id: tok.name,
        title: `${tok.name} (${tok.layer}/${tok.category})`,
        summary: `light=${tok.lightValue ?? '-'} dark=${tok.darkValue ?? '-'}`,
      })
    }
  }

  scored.sort((a, b) => b.score - a.score || a.id.localeCompare(b.id))
  return {
    query: cleanQuery,
    version: assets.locations.packageVersion,
    totalMatches: scored.length,
    warnings: assets.locations.warnings,
    results: scored.slice(0, limit),
  }
}

export function formatSearchMarkdown(res: SearchResponse): string {
  const lines = [
    `## GKit API Search: \`${res.query || '*'}\``,
    `- Matches: ${res.results.length} of ${res.totalMatches}${res.version ? ` (@gewuyou/gkit-ui v${res.version})` : ''}`,
  ]
  for (const w of res.warnings) lines.push(`- WARNING: ${w}`)
  if (res.results.length === 0) {
    lines.push('\nNo matching capabilities, exported symbols, recipes, or tokens found.')
    return lines.join('\n')
  }
  for (const item of res.results) {
    lines.push('')
    lines.push(`### [${item.source}] \`${item.id}\`${item.subpath ? ` (\`${item.subpath}\`)` : ''}`)
    lines.push(`- ${item.summary}`)
    if (item.source === 'capability' && item.details) {
      const syms = item.details.entrySymbols as readonly string[] | undefined
      const never = item.details.neverHandRoll as readonly string[] | undefined
      if (syms && syms.length > 0) lines.push(`- Entry symbols: ${syms.map((s) => `\`${s}\``).join(', ')}`)
      if (never && never.length > 0) lines.push(`- Never hand-roll: ${never.join('; ')}`)
    }
  }
  return lines.join('\n')
}

export interface ShowResponse {
  readonly found: boolean
  readonly query: string
  readonly version: string | null
  readonly symbol?: ApiSymbolEntry
  readonly capabilities: readonly CapabilityEntry[]
  readonly suggestions?: readonly string[]
  readonly error?: string
}

export function showGKitSymbol(assets: LoadedAiAssets, target: string): ShowResponse {
  const clean = target.trim()
  const lower = clean.toLowerCase()
  const symbols = assets.apiIndex?.symbols ?? []
  const caps = assets.capabilityMap?.capabilities ?? []

  const exactSym =
    symbols.find((s) => s.name === clean) ??
    symbols.find((s) => s.name.toLowerCase() === lower) ??
    symbols.find((s) => s.name.toLowerCase() === `${lower}props`)

  const relatedCaps = caps.filter(
    (c) =>
      c.id.toLowerCase() === lower ||
      c.entrySymbols.some((es) => es.toLowerCase() === lower || (exactSym && es === exactSym.name)),
  )

  if (!exactSym && relatedCaps.length === 0) {
    const fallback = searchGKitApi(assets, clean, { limit: 5 }).results.map((r) => r.id)
    return {
      found: false,
      query: clean,
      version: assets.locations.packageVersion,
      capabilities: [],
      suggestions: fallback,
      error: `No GKit symbol or capability matched "${clean}".`,
    }
  }

  return {
    found: true,
    query: clean,
    version: assets.locations.packageVersion,
    symbol: exactSym,
    capabilities: relatedCaps,
  }
}

export function formatShowMarkdown(res: ShowResponse): string {
  if (!res.found) {
    const hint = res.suggestions && res.suggestions.length > 0 ? `\nDid you mean: ${res.suggestions.join(', ')}` : ''
    return `ERROR: ${res.error ?? 'Not found.'}${hint}`
  }

  const lines: string[] = []
  if (res.symbol) {
    const sym = res.symbol
    lines.push(`## \`${sym.name}\` (${sym.kind})`)
    lines.push(`- Import: \`import { ${sym.name} } from '${sym.recommendedSubpath}'\``)
    if (sym.subpaths.length > 1) {
      lines.push(`- Available subpaths: ${sym.subpaths.map((s) => `\`${s}\``).join(', ')}`)
    }
    if (sym.summary) lines.push(`- Summary: ${sym.summary}`)
    if (sym.signature) lines.push(`\n### Signature\n\`\`\`ts\n${sym.signature}\n\`\`\``)
    if (sym.props && sym.props.length > 0) {
      lines.push(`\n### Props (${sym.props.length})`)
      lines.push('| Prop | Type | Required | Description |')
      lines.push('| :--- | :--- | :---: | :--- |')
      for (const p of sym.props.slice(0, 40)) {
        const typeEsc = p.type.replace(/\|/g, '\\|').replace(/\s+/g, ' ')
        const descEsc = (p.description ?? '').replace(/\|/g, '\\|').replace(/\s+/g, ' ')
        lines.push(`| \`${p.name}\` | \`${typeEsc}\` | ${p.required ? 'yes' : 'no'} | ${descEsc || '-'} |`)
      }
      if (sym.props.length > 40) {
        lines.push(`| ... | +${sym.props.length - 40} more inherited/HTML props | - | - |`)
      }
    }
  } else if (res.capabilities[0]) {
    lines.push(`## Capability \`${res.capabilities[0].id}\` (${res.capabilities[0].domain})`)
  }

  for (const cap of res.capabilities) {
    lines.push(`\n### Capability: \`${cap.id}\` (\`${cap.subpath}\`)`)
    lines.push(`- Intent: ${cap.intent}`)
    if (cap.useWhen.length > 0) lines.push(`- Use when: ${cap.useWhen.join('; ')}`)
    if (cap.doNotUseWhen.length > 0) lines.push(`- Do NOT use when: ${cap.doNotUseWhen.join('; ')}`)
    if (cap.neverHandRoll.length > 0) lines.push(`- Never hand-roll: ${cap.neverHandRoll.join('; ')}`)
    if (cap.relatedCapabilities.length > 0) {
      lines.push(`- Related: ${cap.relatedCapabilities.map((r) => `\`${r}\``).join(', ')}`)
    }
    if (cap.recipe) lines.push(`- Recipe: \`bunx gkit api recipe ${cap.recipe}\``)
    if (cap.skill) lines.push(`- Skill: \`${cap.skill}\``)
  }

  return lines.join('\n')
}

export interface ListOptions {
  readonly subpath?: string
  readonly domain?: string
}

export interface ListResponse {
  readonly version: string | null
  readonly subpaths: readonly string[]
  readonly capabilities: readonly CapabilityEntry[]
  readonly symbols: readonly ApiSymbolEntry[]
}

export function listGKitApi(assets: LoadedAiAssets, options: ListOptions = {}): ListResponse {
  const subpathFilter = options.subpath?.trim()
  const domainFilter = options.domain?.trim().toLowerCase()
  const normalizedSubpath =
    subpathFilter && !subpathFilter.startsWith('@gewuyou/gkit-ui')
      ? subpathFilter === '.'
        ? '@gewuyou/gkit-ui'
        : `@gewuyou/gkit-ui/${subpathFilter.replace(/^\.?\//, '')}`
      : subpathFilter

  const capabilities = (assets.capabilityMap?.capabilities ?? []).filter((c) => {
    if (domainFilter && c.domain.toLowerCase() !== domainFilter) return false
    if (normalizedSubpath && c.subpath !== normalizedSubpath) return false
    return true
  })

  const symbols = (assets.apiIndex?.symbols ?? []).filter((s) => {
    if (normalizedSubpath && !s.subpaths.includes(normalizedSubpath)) return false
    if (domainFilter) {
      const capSymbols = new Set(capabilities.flatMap((c) => c.entrySymbols))
      return capSymbols.has(s.name)
    }
    return true
  })

  return {
    version: assets.locations.packageVersion,
    subpaths: assets.apiIndex?.subpaths ?? [],
    capabilities,
    symbols,
  }
}

export function formatListMarkdown(res: ListResponse): string {
  const lines = [`## GKit API Catalog${res.version ? ` (v${res.version})` : ''}`]
  if (res.capabilities.length > 0) {
    lines.push('\n### Capabilities')
    for (const c of res.capabilities) {
      lines.push(`- \`${c.id}\` (${c.domain}, \`${c.subpath}\`): ${c.intent}`)
    }
  }
  const components = res.symbols.filter((s) => s.kind === 'component' || s.kind === 'hook' || s.kind === 'function')
  if (components.length > 0) {
    lines.push(`\n### Runtime Exports (${components.length})`)
    for (const s of components.slice(0, 80)) {
      lines.push(`- \`${s.name}\` (${s.kind}, \`${s.recommendedSubpath}\`)`)
    }
    if (components.length > 80) lines.push(`- ... (+${components.length - 80} more; filter with --subpath)`)
  }
  return lines.join('\n')
}

export interface RecipeResponse {
  readonly found: boolean
  readonly recipe?: RecipeIndexEntry
  readonly source?: string
  readonly available: readonly RecipeIndexEntry[]
  readonly error?: string
}

export function showGKitRecipe(assets: LoadedAiAssets, id?: string): RecipeResponse {
  const recipes = assets.recipesIndex?.recipes ?? []
  if (!id || !id.trim()) {
    return { found: true, available: recipes }
  }
  const lower = id.trim().toLowerCase()
  const matched = recipes.find((r) => r.id.toLowerCase() === lower)
  if (!matched) {
    return { found: false, available: recipes, error: `Unknown recipe "${id}".` }
  }
  const source = readRecipeSource(assets, matched.file) ?? ''
  return { found: true, recipe: matched, source, available: recipes }
}

export function formatRecipeMarkdown(res: RecipeResponse): string {
  if (!res.found) {
    const ids = res.available.map((r) => `\`${r.id}\``).join(', ')
    return `ERROR: ${res.error ?? 'Recipe not found.'}${ids ? `\nAvailable recipes: ${ids}` : ''}`
  }
  if (!res.recipe) {
    const lines = ['## GKit Runnable Recipes']
    for (const r of res.available) {
      lines.push(`- \`${r.id}\` — **${r.title}**: ${r.summary}`)
    }
    return lines.join('\n')
  }
  const lang = res.recipe.file.endsWith('.tsx') ? 'tsx' : 'ts'
  return [
    `## Recipe: \`${res.recipe.id}\` — ${res.recipe.title}`,
    res.recipe.summary,
    '',
    `\`\`\`${lang}`,
    (res.source ?? '').trimEnd(),
    '```',
  ].join('\n')
}

export interface TokenSearchOptions {
  readonly layer?: TokenLayer
  readonly category?: TokenCategory
  readonly limit?: number
}

export interface TokenSearchResponse {
  readonly query: string
  readonly totalMatches: number
  readonly tokens: readonly TokenEntry[]
}

export function searchGKitTokens(
  assets: LoadedAiAssets,
  query = '',
  options: TokenSearchOptions = {},
): TokenSearchResponse {
  const clean = query.trim().toLowerCase()
  const limit = Math.max(1, Math.min(200, options.limit ?? 30))
  const parts = clean ? clean.split(/[\s|]+/).filter(Boolean) : []

  const matched = (assets.tokensIndex?.tokens ?? []).filter((t) => {
    if (options.layer && t.layer !== options.layer) return false
    if (options.category && t.category !== options.category) return false
    if (parts.length === 0 || clean === '*') return true
    const hay = `${t.name} ${t.layer} ${t.category} ${t.lightValue ?? ''} ${t.darkValue ?? ''}`.toLowerCase()
    return parts.some((p) => hay.includes(p))
  })

  return {
    query: query.trim(),
    totalMatches: matched.length,
    tokens: matched.slice(0, limit),
  }
}

export function formatTokensMarkdown(res: TokenSearchResponse): string {
  const lines = [
    `## GKit Design Tokens${res.query ? `: \`${res.query}\`` : ''} (${res.tokens.length} of ${res.totalMatches})`,
    '',
    '| Token | Layer | Category | Light | Dark |',
    '| :--- | :--- | :--- | :--- | :--- |',
  ]
  for (const t of res.tokens) {
    lines.push(
      `| \`${t.name}\` | ${t.layer} | ${t.category} | \`${t.lightValue ?? '-'}\` | \`${t.darkValue ?? '-'}\` |`,
    )
  }
  return lines.join('\n')
}
