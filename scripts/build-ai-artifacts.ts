import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'
import type {
  ApiIndexDocument,
  ApiPropEntry,
  ApiSymbolEntry,
  ApiSymbolKind,
  RecipeIndexEntry,
  RecipesIndexDocument,
} from '../src/cli/types.js'
import { extractTokensIndex } from './extract-tokens-index.js'

interface PackageJsonExports {
  readonly name: string
  readonly version: string
  readonly exports: Readonly<Record<string, string | { readonly types?: string; readonly import?: string }>>
}

function cleanText(raw: string): string {
  return raw.replace(/\s+/g, ' ').trim()
}

function formatTypeText(checker: ts.TypeChecker, type: ts.Type, enclosing?: ts.Node): string {
  const raw = checker.typeToString(
    type,
    enclosing,
    ts.TypeFormatFlags.NoTruncation | ts.TypeFormatFlags.UseAliasDefinedOutsideCurrentScope,
  )
  const cleaned = cleanText(raw)
  return cleaned.length > 140 ? `${cleaned.slice(0, 137)}...` : cleaned
}

function extractPropsFromType(checker: ts.TypeChecker, propsType: ts.Type, srcRoot: string): ApiPropEntry[] {
  const allProps = propsType.getProperties()
  const owned: ApiPropEntry[] = []
  const fallback: ApiPropEntry[] = []

  for (const prop of allProps) {
    const name = prop.getName()
    if (name.startsWith('__')) continue
    const decl = prop.valueDeclaration ?? prop.declarations?.[0]
    const declFile = decl ? path.resolve(decl.getSourceFile().fileName) : ''
    const isOwned = declFile.startsWith(srcRoot)
    const propType = decl ? checker.getTypeOfSymbolAtLocation(prop, decl) : checker.getAnyType()
    const required = (prop.flags & ts.SymbolFlags.Optional) === 0
    const doc = cleanText(ts.displayPartsToString(prop.getDocumentationComment(checker)))
    const entry: ApiPropEntry = {
      name,
      type: formatTypeText(checker, propType, decl),
      required,
      ...(doc ? { description: doc } : {}),
    }
    if (isOwned) owned.push(entry)
    else if (fallback.length < 20 && !name.startsWith('aria-') && !name.startsWith('on')) fallback.push(entry)
  }

  const chosen = owned.length > 0 ? owned : fallback
  return chosen.sort((a, b) => Number(b.required) - Number(a.required) || a.name.localeCompare(b.name))
}

function classifySymbol(name: string, sym: ts.Symbol, type: ts.Type): ApiSymbolKind {
  const flags = sym.flags
  const isTypeOnly =
    (flags & (ts.SymbolFlags.Interface | ts.SymbolFlags.TypeAlias)) !== 0 &&
    (flags & (ts.SymbolFlags.Value | ts.SymbolFlags.Function | ts.SymbolFlags.Variable | ts.SymbolFlags.Class)) === 0
  if (isTypeOnly) return 'type'

  const callSigs = type.getCallSignatures()
  const isForwardRefOrMemo = Boolean(type.getProperty('render') || type.getProperty('$$typeof'))
  if (name.startsWith('use') && /^use[A-Z]/.test(name) && callSigs.length > 0) return 'hook'
  if (/^[A-Z]/.test(name) && (callSigs.length > 0 || isForwardRefOrMemo)) {
    const firstSig = callSigs[0]
    const retStr = firstSig ? (firstSig.getReturnType().symbol?.getName() ?? '') : ''
    if (isForwardRefOrMemo || retStr.includes('Element') || retStr === 'ReactNode' || !name.endsWith('Error')) {
      return 'component'
    }
  }
  if (callSigs.length > 0) return 'function'
  return 'const'
}

function resolvePropsTypeForComponent(
  checker: ts.TypeChecker,
  name: string,
  type: ts.Type,
  exportMap: ReadonlyMap<string, ts.Symbol>,
): ts.Type | null {
  const siblingPropsSym = exportMap.get(`${name}Props`)
  if (siblingPropsSym) {
    const resolved =
      siblingPropsSym.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(siblingPropsSym) : siblingPropsSym
    const t = checker.getDeclaredTypeOfSymbol(resolved)
    if (t && t.getProperties().length > 0) return t
  }

  const callSigs = type.getCallSignatures()
  if (callSigs.length > 0) {
    const firstParam = callSigs[0]!.getParameters()[0]
    if (firstParam) {
      const paramDecl = firstParam.valueDeclaration ?? firstParam.declarations?.[0]
      if (paramDecl) {
        const paramType = checker.getTypeOfSymbolAtLocation(firstParam, paramDecl)
        if (paramType.getProperties().length > 0) return paramType
      }
    }
  }

  const renderProp = type.getProperty('render')
  if (renderProp) {
    const renderDecl = renderProp.valueDeclaration ?? renderProp.declarations?.[0]
    if (renderDecl) {
      const renderType = checker.getTypeOfSymbolAtLocation(renderProp, renderDecl)
      const sig = renderType.getCallSignatures()[0]
      const firstParam = sig?.getParameters()[0]
      const pDecl = firstParam?.valueDeclaration ?? firstParam?.declarations?.[0]
      if (firstParam && pDecl) {
        const paramType = checker.getTypeOfSymbolAtLocation(firstParam, pDecl)
        if (paramType.getProperties().length > 0) return paramType
      }
    }
  }

  return null
}

function chooseRecommendedSubpath(pkgName: string, subpaths: readonly string[]): string {
  const specific = subpaths.filter((s) => s !== pkgName)
  if (specific.length === 0) return pkgName
  const priority = [
    '/forms',
    '/overlays',
    '/data',
    '/shell',
    '/provider',
    '/hooks',
    '/platform',
    '/realtime',
    '/theme',
    '/media',
    '/format',
    '/charts',
    '/editor',
    '/testing',
    '/vite',
    '/release',
    '/checks',
    '/primitives',
  ]
  for (const suffix of priority) {
    const hit = specific.find((s) => s.endsWith(suffix))
    if (hit) return hit
  }
  return specific[0]!
}

function buildApiIndex(root: string, pkg: PackageJsonExports): ApiIndexDocument {
  const configPath = path.join(root, 'tsconfig.build.json')
  const configFile = ts.readConfigFile(configPath, ts.sys.readFile)
  const parsedConfig = ts.parseJsonConfigFileContent(configFile.config, ts.sys, root)
  const program = ts.createProgram({ rootNames: parsedConfig.fileNames, options: parsedConfig.options })
  const checker = program.getTypeChecker()
  const srcRoot = path.resolve(root, 'src')

  const subpathEntries: Array<{ specifier: string; srcFile: string }> = []
  for (const [key, val] of Object.entries(pkg.exports)) {
    if (key.endsWith('.css') || key.endsWith('.json')) continue
    const importPath = typeof val === 'string' ? val : val.import
    if (!importPath || !importPath.startsWith('./dist/') || !importPath.endsWith('.js')) continue
    const srcRel = importPath.replace(/^\.\/dist\//, 'src/').replace(/\.js$/, '.ts')
    const absSrc = path.join(root, srcRel)
    if (!fs.existsSync(absSrc)) continue
    const specifier = key === '.' ? pkg.name : `${pkg.name}/${key.replace(/^\.\//, '')}`
    subpathEntries.push({ specifier, srcFile: absSrc })
  }

  const allExportedSymbols = new Map<string, ts.Symbol>()
  const symbolSubpaths = new Map<string, Set<string>>()
  const symbolHandle = new Map<string, ts.Symbol>()

  for (const entry of subpathEntries) {
    const sf = program.getSourceFile(entry.srcFile)
    if (!sf) continue
    const modSym = checker.getSymbolAtLocation(sf)
    if (!modSym) continue
    for (const exp of checker.getExportsOfModule(modSym)) {
      const name = exp.getName()
      if (!symbolSubpaths.has(name)) symbolSubpaths.set(name, new Set())
      symbolSubpaths.get(name)!.add(entry.specifier)
      if (!allExportedSymbols.has(name)) allExportedSymbols.set(name, exp)
      if (!symbolHandle.has(name) || entry.specifier !== pkg.name) {
        symbolHandle.set(name, exp)
      }
    }
  }

  const symbols: ApiSymbolEntry[] = []
  for (const [name, rawSym] of [...symbolHandle.entries()].sort(([a], [b]) => a.localeCompare(b))) {
    const targetSym = rawSym.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(rawSym) : rawSym
    const decl = targetSym.valueDeclaration ?? targetSym.declarations?.[0] ?? rawSym.declarations?.[0]
    const type = decl ? checker.getTypeOfSymbolAtLocation(targetSym, decl) : checker.getAnyType()
    const kind = classifySymbol(name, targetSym, type)
    const subpaths = [...(symbolSubpaths.get(name) ?? [])].sort()
    const recommendedSubpath = chooseRecommendedSubpath(pkg.name, subpaths)
    const summary = cleanText(ts.displayPartsToString(targetSym.getDocumentationComment(checker)))

    let signature: string | undefined
    let props: ApiPropEntry[] | undefined

    if (kind === 'component') {
      const propsType = resolvePropsTypeForComponent(checker, name, type, allExportedSymbols)
      if (propsType) {
        props = extractPropsFromType(checker, propsType, srcRoot)
      }
    } else if (kind === 'hook' || kind === 'function') {
      const sig = type.getCallSignatures()[0]
      if (sig) {
        signature = cleanText(checker.signatureToString(sig, decl, ts.TypeFormatFlags.NoTruncation))
        if (signature.length > 220) signature = `${signature.slice(0, 217)}...`
      }
    }

    symbols.push({
      name,
      kind,
      subpaths,
      recommendedSubpath,
      summary,
      ...(signature ? { signature } : {}),
      ...(props && props.length > 0 ? { props } : {}),
    })
  }

  return {
    schemaVersion: 1,
    packageName: pkg.name,
    version: pkg.version,
    subpaths: subpathEntries.map((e) => e.specifier).sort(),
    symbols,
  }
}

function buildRecipesIndex(root: string, distAiDir: string, version: string): RecipesIndexDocument {
  const srcRecipesDir = path.join(root, 'ai', 'recipes')
  const dstRecipesDir = path.join(distAiDir, 'recipes')
  fs.mkdirSync(dstRecipesDir, { recursive: true })

  const recipes: RecipeIndexEntry[] = []
  if (!fs.existsSync(srcRecipesDir)) {
    return { schemaVersion: 1, version, recipes }
  }

  for (const file of fs.readdirSync(srcRecipesDir).sort()) {
    if (!file.endsWith('.tsx') && !file.endsWith('.ts')) continue
    const srcPath = path.join(srcRecipesDir, file)
    const dstPath = path.join(dstRecipesDir, file)
    const content = fs.readFileSync(srcPath, 'utf8')
    fs.writeFileSync(dstPath, content, 'utf8')

    const id = file.replace(/\.tsx?$/, '')
    const titleMatch = content.match(/@recipe-title\s+(.+)/)
    const summaryMatch = content.match(/@recipe-summary\s+(.+)/)
    const imports = [...content.matchAll(/from\s+['"](@gewuyou\/gkit-ui(?:\/[^'"]+)?)['"]/g)].map((m) => m[1]!)

    recipes.push({
      id,
      title: titleMatch?.[1]?.trim() ?? id,
      summary: summaryMatch?.[1]?.trim() ?? `Runnable GKit recipe (${id})`,
      file,
      imports: [...new Set(imports)].sort(),
    })
  }

  return { schemaVersion: 1, version, recipes }
}

function copyDirectoryRecursive(src: string, dst: string): void {
  if (!fs.existsSync(src)) return
  fs.mkdirSync(dst, { recursive: true })
  for (const entry of fs.readdirSync(src, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    const srcPath = path.join(src, entry.name)
    const dstPath = path.join(dst, entry.name)
    if (entry.isDirectory()) copyDirectoryRecursive(srcPath, dstPath)
    else if (entry.isFile()) fs.copyFileSync(srcPath, dstPath)
  }
}

export function buildAiArtifacts(root: string, outDir = path.join(root, 'dist')): void {
  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')) as PackageJsonExports
  const distAiDir = path.join(outDir, 'ai')
  const distSkillsDir = path.join(outDir, 'skills')
  fs.mkdirSync(distAiDir, { recursive: true })

  const apiIndex = buildApiIndex(root, pkg)
  const tokensIndex = extractTokensIndex(root, pkg.version)
  const recipesIndex = buildRecipesIndex(root, distAiDir, pkg.version)

  fs.writeFileSync(path.join(distAiDir, 'api-index.json'), `${JSON.stringify(apiIndex, null, 2)}\n`, 'utf8')
  fs.writeFileSync(path.join(distAiDir, 'tokens-index.json'), `${JSON.stringify(tokensIndex, null, 2)}\n`, 'utf8')
  fs.writeFileSync(path.join(distAiDir, 'recipes-index.json'), `${JSON.stringify(recipesIndex, null, 2)}\n`, 'utf8')

  const capSrc = path.join(root, 'ai', 'capability-map.json')
  if (fs.existsSync(capSrc)) {
    fs.copyFileSync(capSrc, path.join(distAiDir, 'capability-map.json'))
  }

  copyDirectoryRecursive(path.join(root, 'ai', 'skills'), distSkillsDir)

  const compCount = apiIndex.symbols.filter((s) => s.kind === 'component').length
  const withPropsCount = apiIndex.symbols.filter((s) => s.kind === 'component' && (s.props?.length ?? 0) > 0).length
  console.log(
    `✓ Built AI artifacts: ${apiIndex.symbols.length} symbols (${withPropsCount}/${compCount} components with props), ${tokensIndex.tokens.length} tokens, ${recipesIndex.recipes.length} recipes`,
  )
}

const isMain =
  typeof process !== 'undefined' &&
  Boolean(process.argv[1]) &&
  path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url))

if (isMain) {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
  buildAiArtifacts(root)
}
