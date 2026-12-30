import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import type {
  ApiIndexDocument,
  CapabilityMapDocument,
  DiscoveredAiLocations,
  LoadedAiAssets,
  RecipesIndexDocument,
  TokensIndexDocument,
} from './types.js'

export const GKIT_PACKAGE_NAME = '@gewuyou/gkit-ui'

export interface DiscoverAiOptions {
  readonly root?: string
  readonly aiDir?: string | null
  readonly skillsDir?: string | null
}

function readJsonFile<T>(filePath: string): T | null {
  if (!fs.existsSync(filePath)) return null
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf8')) as T
  } catch {
    return null
  }
}

interface PackageJsonLite {
  readonly name?: string
  readonly version?: string
  readonly dependencies?: Readonly<Record<string, string>>
  readonly devDependencies?: Readonly<Record<string, string>>
}

function readDeclaredSpec(root: string): { spec: string | null; pkgDir: string | null } {
  const candidates = [root, path.join(root, 'frontend')]
  for (const dir of candidates) {
    const pkg = readJsonFile<PackageJsonLite>(path.join(dir, 'package.json'))
    if (!pkg) continue
    if (pkg.name === GKIT_PACKAGE_NAME && typeof pkg.version === 'string') {
      return { spec: pkg.version, pkgDir: dir }
    }
    const dep = pkg.dependencies?.[GKIT_PACKAGE_NAME] ?? pkg.devDependencies?.[GKIT_PACKAGE_NAME]
    if (typeof dep === 'string' && dep.trim().length > 0) {
      return { spec: dep.trim(), pkgDir: dir }
    }
  }
  return { spec: null, pkgDir: null }
}

function extractSemverFromSpec(spec: string | null): string | null {
  if (!spec) return null
  const match = spec.match(/(\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?)/)
  return match ? match[1] : null
}

function resolvePackageLocalRoot(): string {
  const currentDir = path.dirname(fileURLToPath(import.meta.url))
  // Works for both dist/cli/discovery.js and src/cli/discovery.ts
  return path.resolve(currentDir, '..', '..')
}

function hasAiArtifacts(dir: string): boolean {
  return (
    fs.existsSync(path.join(dir, 'capability-map.json')) ||
    fs.existsSync(path.join(dir, 'api-index.json')) ||
    fs.existsSync(path.join(dir, 'tokens-index.json'))
  )
}

function hasSkillsDir(dir: string): boolean {
  if (!fs.existsSync(dir) || !fs.statSync(dir).isDirectory()) return false
  return fs.readdirSync(dir).some((entry) => entry.startsWith('gkit-'))
}

export function discoverAiLocations(options: DiscoverAiOptions = {}): DiscoveredAiLocations {
  const root = path.resolve(options.root ?? process.cwd())
  const warnings: string[] = []
  const declared = readDeclaredSpec(root)

  let aiDir: string | null = null
  let skillsDir: string | null = null
  let packageVersion: string | null = null
  let source: DiscoveredAiLocations['source'] = 'missing'

  if (options.aiDir) {
    const resolved = path.resolve(root, options.aiDir)
    if (!fs.existsSync(resolved)) {
      throw new Error(`Explicit --ai-dir does not exist: ${resolved}`)
    }
    aiDir = resolved
    source = 'explicit'
    const siblingSkills = path.resolve(resolved, '..', 'skills')
    if (hasSkillsDir(siblingSkills)) {
      skillsDir = siblingSkills
    }
    const apiIdx = readJsonFile<ApiIndexDocument>(path.join(resolved, 'api-index.json'))
    packageVersion = apiIdx?.version ?? null
  } else {
    const candidates: ReadonlyArray<{
      readonly ai: string
      readonly skills: string
      readonly pkgJson: string
      readonly source: DiscoveredAiLocations['source']
    }> = [
      {
        ai: path.join(root, 'node_modules', '@gewuyou', 'gkit-ui', 'dist', 'ai'),
        skills: path.join(root, 'node_modules', '@gewuyou', 'gkit-ui', 'dist', 'skills'),
        pkgJson: path.join(root, 'node_modules', '@gewuyou', 'gkit-ui', 'package.json'),
        source: 'consumer-node-modules',
      },
      {
        ai: path.join(root, 'frontend', 'node_modules', '@gewuyou', 'gkit-ui', 'dist', 'ai'),
        skills: path.join(root, 'frontend', 'node_modules', '@gewuyou', 'gkit-ui', 'dist', 'skills'),
        pkgJson: path.join(root, 'frontend', 'node_modules', '@gewuyou', 'gkit-ui', 'package.json'),
        source: 'consumer-frontend-node-modules',
      },
      {
        ai: path.join(resolvePackageLocalRoot(), 'dist', 'ai'),
        skills: path.join(resolvePackageLocalRoot(), 'dist', 'skills'),
        pkgJson: path.join(resolvePackageLocalRoot(), 'package.json'),
        source: 'package-local',
      },
    ]

    for (const candidate of candidates) {
      if (hasAiArtifacts(candidate.ai)) {
        aiDir = candidate.ai
        skillsDir = hasSkillsDir(candidate.skills) ? candidate.skills : null
        const pkg = readJsonFile<PackageJsonLite>(candidate.pkgJson)
        packageVersion = typeof pkg?.version === 'string' ? pkg.version : null
        source = candidate.source
        break
      }
    }

    if (!aiDir) {
      const repoAi = path.join(root, 'ai')
      const repoSkills = path.join(root, 'ai', 'skills')
      if (hasAiArtifacts(repoAi)) {
        aiDir = repoAi
        skillsDir = hasSkillsDir(repoSkills) ? repoSkills : null
        const pkg = readJsonFile<PackageJsonLite>(path.join(root, 'package.json'))
        packageVersion = typeof pkg?.version === 'string' ? pkg.version : null
        source = 'package-local'
      }
    }
  }

  if (options.skillsDir) {
    const resolvedSkills = path.resolve(root, options.skillsDir)
    if (!fs.existsSync(resolvedSkills)) {
      throw new Error(`Explicit --skills-source does not exist: ${resolvedSkills}`)
    }
    skillsDir = resolvedSkills
  }

  const declaredVersion = extractSemverFromSpec(declared.spec)
  if (declaredVersion && packageVersion && declaredVersion !== packageVersion) {
    warnings.push(
      `Installed ${GKIT_PACKAGE_NAME} version (${packageVersion}) differs from package.json spec (${declared.spec}). Run \`bun install\` to synchronize.`,
    )
  }

  return {
    root,
    packageVersion: packageVersion ?? declaredVersion,
    declaredSpec: declared.spec,
    aiDir,
    skillsDir,
    source,
    warnings,
  }
}

export function loadAiAssets(options: DiscoverAiOptions = {}): LoadedAiAssets {
  const locations = discoverAiLocations(options)
  const dir = locations.aiDir
  const capabilityMap = dir ? readJsonFile<CapabilityMapDocument>(path.join(dir, 'capability-map.json')) : null
  const apiIndex = dir ? readJsonFile<ApiIndexDocument>(path.join(dir, 'api-index.json')) : null
  const tokensIndex = dir ? readJsonFile<TokensIndexDocument>(path.join(dir, 'tokens-index.json')) : null
  const recipesIndex = dir ? readJsonFile<RecipesIndexDocument>(path.join(dir, 'recipes-index.json')) : null

  return {
    locations,
    capabilityMap,
    apiIndex,
    tokensIndex,
    recipesIndex,
    skillsDir: locations.skillsDir,
  }
}

export function readRecipeSource(assets: LoadedAiAssets, fileRel: string): string | null {
  if (!assets.locations.aiDir) return null
  const resolved = path.resolve(assets.locations.aiDir, 'recipes', path.basename(fileRel))
  if (!fs.existsSync(resolved)) return null
  return fs.readFileSync(resolved, 'utf8')
}

export function getPackageVersion(): string {
  const pkg = readJsonFile<PackageJsonLite>(path.join(resolvePackageLocalRoot(), 'package.json'))
  return typeof pkg?.version === 'string' ? pkg.version : '0.0.0'
}
