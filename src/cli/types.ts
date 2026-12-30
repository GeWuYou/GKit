export interface CapabilityEntry {
  readonly id: string
  readonly domain: string
  readonly intent: string
  readonly subpath: string
  readonly entrySymbols: readonly string[]
  readonly useWhen: readonly string[]
  readonly doNotUseWhen: readonly string[]
  readonly neverHandRoll: readonly string[]
  readonly relatedCapabilities: readonly string[]
  readonly recipe: string | null
  readonly checks: readonly string[]
  readonly skill: string
  readonly optional?: boolean
  readonly peerDependencies?: readonly string[]
}

export interface CapabilityMapDocument {
  readonly schemaVersion: 1
  readonly capabilities: readonly CapabilityEntry[]
}

export type ApiSymbolKind = 'component' | 'hook' | 'function' | 'type' | 'const'

export interface ApiPropEntry {
  readonly name: string
  readonly type: string
  readonly required: boolean
  readonly description?: string
}

export interface ApiSymbolEntry {
  readonly name: string
  readonly kind: ApiSymbolKind
  readonly subpaths: readonly string[]
  readonly recommendedSubpath: string
  readonly summary: string
  readonly signature?: string
  readonly props?: readonly ApiPropEntry[]
}

export interface ApiIndexDocument {
  readonly schemaVersion: 1
  readonly packageName: string
  readonly version: string
  readonly subpaths: readonly string[]
  readonly symbols: readonly ApiSymbolEntry[]
}

export type TokenLayer = 'primitive' | 'semantic' | 'component'

export type TokenCategory =
  'color' | 'spacing' | 'radius' | 'typography' | 'z-index' | 'motion' | 'layout' | 'shadow' | 'media' | 'other'

export interface TokenEntry {
  readonly name: string
  readonly layer: TokenLayer
  readonly category: TokenCategory
  readonly lightValue?: string
  readonly darkValue?: string
  readonly calibratedLightValue?: string
  readonly calibratedDarkValue?: string
  readonly sourceFile: string
}

export interface TokensIndexDocument {
  readonly schemaVersion: 1
  readonly version: string
  readonly tokens: readonly TokenEntry[]
}

export interface RecipeIndexEntry {
  readonly id: string
  readonly title: string
  readonly summary: string
  readonly file: string
  readonly imports: readonly string[]
}

export interface RecipesIndexDocument {
  readonly schemaVersion: 1
  readonly version: string
  readonly recipes: readonly RecipeIndexEntry[]
}

export interface DiscoveredAiLocations {
  readonly root: string
  readonly packageVersion: string | null
  readonly declaredSpec: string | null
  readonly aiDir: string | null
  readonly skillsDir: string | null
  readonly source: 'explicit' | 'consumer-node-modules' | 'consumer-frontend-node-modules' | 'package-local' | 'missing'
  readonly warnings: readonly string[]
}

export interface LoadedAiAssets {
  readonly locations: DiscoveredAiLocations
  readonly capabilityMap: CapabilityMapDocument | null
  readonly apiIndex: ApiIndexDocument | null
  readonly tokensIndex: TokensIndexDocument | null
  readonly recipesIndex: RecipesIndexDocument | null
  readonly skillsDir: string | null
}
