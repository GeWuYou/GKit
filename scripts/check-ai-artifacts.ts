import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'
import type {
  ApiIndexDocument,
  CapabilityMapDocument,
  RecipesIndexDocument,
  TokensIndexDocument,
} from '../src/cli/types.js'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const issues: string[] = []

function readJson<T>(rel: string): T | null {
  const abs = path.join(root, rel)
  if (!fs.existsSync(abs)) {
    issues.push(`Missing required artifact: ${rel}`)
    return null
  }
  try {
    return JSON.parse(fs.readFileSync(abs, 'utf8')) as T
  } catch (err) {
    issues.push(`Invalid JSON in ${rel}: ${err instanceof Error ? err.message : String(err)}`)
    return null
  }
}

interface PackageJsonLite {
  readonly version: string
  readonly exports: Readonly<Record<string, string | { readonly types?: string; readonly import?: string }>>
}

const pkg = readJson<PackageJsonLite>('package.json')
const apiIndex = readJson<ApiIndexDocument>('dist/ai/api-index.json')
const tokensIndex = readJson<TokensIndexDocument>('dist/ai/tokens-index.json')
const recipesIndex = readJson<RecipesIndexDocument>('dist/ai/recipes-index.json')
const capMap = readJson<CapabilityMapDocument>('dist/ai/capability-map.json')

// 1. Version freshness checks
if (pkg) {
  if (apiIndex && apiIndex.version !== pkg.version) {
    issues.push(`dist/ai/api-index.json version (${apiIndex.version}) !== package.json (${pkg.version})`)
  }
  if (tokensIndex && tokensIndex.version !== pkg.version) {
    issues.push(`dist/ai/tokens-index.json version (${tokensIndex.version}) !== package.json (${pkg.version})`)
  }
  if (recipesIndex && recipesIndex.version !== pkg.version) {
    issues.push(`dist/ai/recipes-index.json version (${recipesIndex.version}) !== package.json (${pkg.version})`)
  }
  const readmePath = path.join(root, 'README.md')
  if (fs.existsSync(readmePath)) {
    const readme = fs.readFileSync(readmePath, 'utf8')
    const versionMatches = [
      ...readme.matchAll(/releases\/download\/v(\d+\.\d+\.\d+)\/gewuyou-gkit-ui-(\d+\.\d+\.\d+)\.tgz/g),
    ]
    if (versionMatches.length === 0) {
      issues.push('README.md must include a versioned GitHub Release tarball install URL matching package.json version')
    }
    for (const m of versionMatches) {
      if (m[1] !== pkg.version || m[2] !== pkg.version) {
        issues.push(`README.md tarball URL v${m[1]} (${m[2]}) drifted from package.json version ${pkg.version}`)
      }
    }
  }
}

// 2. Skills frontmatter validation
const skillsRoot = path.join(root, 'ai', 'skills')
const discoveredSkills = new Set<string>()
if (!fs.existsSync(skillsRoot)) {
  issues.push('Missing ai/skills directory')
} else {
  const dirs = fs
    .readdirSync(skillsRoot, { withFileTypes: true })
    .filter((d) => d.isDirectory() && d.name.startsWith('gkit-'))
    .map((d) => d.name)
    .sort()
  if (dirs.length === 0) {
    issues.push('ai/skills contains no gkit-* skill directories')
  }
  for (const dir of dirs) {
    discoveredSkills.add(dir)
    const skillMd = path.join(skillsRoot, dir, 'SKILL.md')
    if (!fs.existsSync(skillMd)) {
      issues.push(`Missing ai/skills/${dir}/SKILL.md`)
      continue
    }
    const text = fs.readFileSync(skillMd, 'utf8')
    const fm = text.match(/^---\r?\n([\s\S]*?)\r?\n---/)
    if (!fm) {
      issues.push(`ai/skills/${dir}/SKILL.md missing YAML frontmatter`)
      continue
    }
    const nameMatch = fm[1]!.match(/^name:\s*(.+)$/m)
    const descMatch = fm[1]!.match(/^description:\s*(.+)$/m)
    if (nameMatch?.[1]?.trim() !== dir) {
      issues.push(`ai/skills/${dir}/SKILL.md frontmatter name must equal "${dir}"`)
    }
    if (!descMatch?.[1]?.trim()) {
      issues.push(`ai/skills/${dir}/SKILL.md frontmatter missing description`)
    }
    if (!fs.existsSync(path.join(root, 'dist', 'skills', dir, 'SKILL.md'))) {
      issues.push(`Missing built skill mirror dist/skills/${dir}/SKILL.md`)
    }
  }
}

// 3. Capability map zero-drift validation against compiled api-index
if (capMap && apiIndex) {
  if (capMap.schemaVersion !== 1) {
    issues.push(`capability-map.json schemaVersion must be 1, got ${String(capMap.schemaVersion)}`)
  }
  const symbolByName = new Map(apiIndex.symbols.map((s) => [s.name, s]))
  const recipeIds = new Set((recipesIndex?.recipes ?? []).map((r) => r.id))
  const seenCapIds = new Set<string>()

  for (const cap of capMap.capabilities) {
    if (!cap.id || seenCapIds.has(cap.id)) {
      issues.push(`Duplicate or empty capability id: "${cap.id}"`)
      continue
    }
    seenCapIds.add(cap.id)
    if (!cap.useWhen?.length) issues.push(`Capability "${cap.id}" missing useWhen entries`)
    if (!cap.doNotUseWhen?.length) issues.push(`Capability "${cap.id}" missing doNotUseWhen entries`)
    if (!cap.neverHandRoll?.length) issues.push(`Capability "${cap.id}" missing neverHandRoll entries`)
    if (cap.skill && !discoveredSkills.has(cap.skill)) {
      issues.push(`Capability "${cap.id}" references unknown skill "${cap.skill}"`)
    }
    if (cap.recipe && !recipeIds.has(cap.recipe)) {
      issues.push(`Capability "${cap.id}" references unknown recipe "${cap.recipe}"`)
    }
    for (const symName of cap.entrySymbols) {
      const found = symbolByName.get(symName)
      if (!found) {
        issues.push(`Capability "${cap.id}" entrySymbol "${symName}" not found in dist/ai/api-index.json`)
      } else if (!found.subpaths.includes(cap.subpath) && !found.subpaths.includes('@gewuyou/gkit-ui')) {
        issues.push(
          `Capability "${cap.id}" entrySymbol "${symName}" is not exported from "${cap.subpath}" (exported from: ${found.subpaths.join(', ')})`,
        )
      }
    }
  }

  // Verify props extraction quality threshold (>= 85% of exported components have extracted props)
  const components = apiIndex.symbols.filter((s) => s.kind === 'component')
  const componentsWithProps = components.filter((s) => (s.props?.length ?? 0) > 0)
  const ratio = components.length > 0 ? componentsWithProps.length / components.length : 1
  if (ratio < 0.85) {
    const missing = components.filter((s) => !(s.props?.length ?? 0)).map((s) => s.name)
    issues.push(
      `Component props extraction below 85% (${componentsWithProps.length}/${components.length} = ${(ratio * 100).toFixed(1)}%). Missing props: ${missing.slice(0, 15).join(', ')}`,
    )
  }
}

// 4. Token index sanity
if (tokensIndex && tokensIndex.tokens.length < 40) {
  issues.push(`dist/ai/tokens-index.json unexpectedly small (${tokensIndex.tokens.length} tokens)`)
}

// 5. Typecheck all ai/recipes/*.{ts,tsx} against dist/ declarations
if (pkg && recipesIndex && recipesIndex.recipes.length > 0) {
  const pathsMap: Record<string, string[]> = {}
  for (const [key, val] of Object.entries(pkg.exports)) {
    if (key.endsWith('.css') || key.endsWith('.json')) continue
    const typesPath = typeof val === 'string' ? undefined : val.types
    if (!typesPath) continue
    const spec = key === '.' ? '@gewuyou/gkit-ui' : `@gewuyou/gkit-ui/${key.replace(/^\.\//, '')}`
    pathsMap[spec] = [path.join(root, typesPath)]
  }
  const recipeFiles = recipesIndex.recipes.map((r) => path.join(root, 'ai', 'recipes', r.file))
  const options: ts.CompilerOptions = {
    target: ts.ScriptTarget.ES2022,
    module: ts.ModuleKind.NodeNext,
    moduleResolution: ts.ModuleResolutionKind.NodeNext,
    jsx: ts.JsxEmit.ReactJSX,
    strict: true,
    noEmit: true,
    skipLibCheck: true,
    baseUrl: root,
    paths: pathsMap,
  }
  const program = ts.createProgram({ rootNames: recipeFiles, options })
  const diagnostics = ts.getPreEmitDiagnostics(program)
  for (const diag of diagnostics) {
    const file = diag.file ? path.relative(root, diag.file.fileName) : '<recipe>'
    const msg = ts.flattenDiagnosticMessageText(diag.messageText, '\n')
    issues.push(`Recipe typecheck failed in ${file}: ${msg}`)
  }
}

if (issues.length > 0) {
  console.error(`✗ AI artifacts validation failed (${issues.length} issue(s)):`)
  for (const issue of issues) {
    console.error(`  - ${issue}`)
  }
  process.exit(1)
}

console.log(
  `✓ AI artifacts verified (${capMap?.capabilities.length ?? 0} capabilities, ${apiIndex?.symbols.length ?? 0} symbols, ${tokensIndex?.tokens.length ?? 0} tokens, ${recipesIndex?.recipes.length ?? 0} recipes, ${discoveredSkills.size} skills)`,
)
