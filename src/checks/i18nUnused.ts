import fs from 'node:fs'
import path from 'node:path'
import ts from 'typescript'
import { createTsSourceFile } from './astUtils.js'
import {
  BUILT_IN_GLOBAL_ROOTS,
  createScope,
  dedupeChains,
  extractChainsFromExpression,
  getBindingPropertyName,
  getStaticElementKey,
  isCalleeOfCallExpression,
  isStaticAccessNode,
  lookupAlias,
  recordCallReceiverChains,
  recordChainSuffixes,
  recordDynamicChainPrefixes,
  registerBindingNameShadow,
  registerStatementAliases,
  registerVariableDeclarationAlias,
  resolveChains,
  unwrapExpr,
  type AliasScope,
  type ExtractedChain,
} from './i18nUnusedAst.js'
import { collectCrossFileJsxPropReferences } from './i18nUnusedCrossFile.js'
import { collectScopedFiles, isTestOrGeneratedFile, normalizeRelPath } from './shared.js'
import type { I18nGovernanceOptions, I18nViolation, LocaleCatalogSpec } from './i18n.js'

const DEFAULT_LOCALE_DIRS = ['src/locales/'] as const

export function isPlainObject(val: unknown): val is Record<string, unknown> {
  return typeof val === 'object' && val !== null && !Array.isArray(val)
}

export function flattenCatalog(
  obj: Record<string, unknown>,
  prefix = '',
  out: Record<string, unknown> = {},
): Record<string, unknown> {
  for (const key of Object.keys(obj).sort()) {
    const full = prefix ? `${prefix}.${key}` : key
    const val = obj[key]
    if (isPlainObject(val)) {
      flattenCatalog(val, full, out)
    } else {
      out[full] = val
    }
  }
  return out
}

export interface CollectedI18nReferences {
  readonly keys: ReadonlySet<string>
  readonly prefixes: ReadonlySet<string>
}

function collectObjectBindingPaths(
  pattern: ts.ObjectBindingPattern,
  baseChain: ExtractedChain,
  keys: Set<string>,
): void {
  if (baseChain.rootId && BUILT_IN_GLOBAL_ROOTS.has(baseChain.rootId)) return
  for (const el of pattern.elements) {
    if (el.dotDotDotToken) continue
    const propName = getBindingPropertyName(el)
    if (!propName) continue

    const nextChain: ExtractedChain = {
      rootId: baseChain.rootId,
      propSegments: [...baseChain.propSegments, propName],
    }
    if (ts.isObjectBindingPattern(el.name)) {
      collectObjectBindingPaths(el.name, nextChain, keys)
    } else {
      recordChainSuffixes(nextChain, keys)
    }
  }
}

/**
 * Extracts statically referenced i18n keys and dynamic key prefixes from a TypeScript/TSX source file
 * via TS AST (string literals, template heads, string-concat prefixes, dotted property chains,
 * method-call receiver chains, intra-file sub-object aliases, and destructuring).
 */
export function collectReferencedI18nKeys(
  relPath: string,
  content: string,
  keys: Set<string> = new Set(),
  prefixes: Set<string> = new Set(),
): CollectedI18nReferences {
  const sf = createTsSourceFile(relPath, content)
  const rootScope = createScope(null)
  registerStatementAliases(sf.statements, rootScope)

  function visit(node: ts.Node, scope: AliasScope) {
    if (ts.isBlock(node) || ts.isModuleBlock(node) || ts.isCaseClause(node) || ts.isDefaultClause(node)) {
      const childScope = createScope(scope)
      registerStatementAliases(node.statements, childScope)
      ts.forEachChild(node, (child) => visit(child, childScope))
      return
    }

    if (ts.isFunctionLike(node)) {
      const fnScope = createScope(scope)
      for (const param of node.parameters) {
        if (ts.isIdentifier(param.name) && param.initializer) {
          fnScope.bindings.set(param.name.text, {
            chains: extractChainsFromExpression(param.initializer),
            scope: fnScope,
          })
        } else {
          registerBindingNameShadow(param.name, fnScope)
        }
      }
      ts.forEachChild(node, (child) => visit(child, fnScope))
      return
    }

    if (ts.isForStatement(node) || ts.isForInStatement(node) || ts.isForOfStatement(node)) {
      const loopScope = createScope(scope)
      if (node.initializer && ts.isVariableDeclarationList(node.initializer)) {
        for (const decl of node.initializer.declarations) {
          registerVariableDeclarationAlias(decl, loopScope)
        }
      }
      ts.forEachChild(node, (child) => visit(child, loopScope))
      return
    }

    if (ts.isCatchClause(node)) {
      const catchScope = createScope(scope)
      if (node.variableDeclaration) {
        registerVariableDeclarationAlias(node.variableDeclaration, catchScope)
      }
      ts.forEachChild(node, (child) => visit(child, catchScope))
      return
    }

    if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) {
      const parent = node.parent
      const isModuleSpecifier =
        parent &&
        ((ts.isImportDeclaration(parent) && parent.moduleSpecifier === node) ||
          (ts.isExportDeclaration(parent) && parent.moduleSpecifier === node) ||
          (ts.isExternalModuleReference(parent) && parent.expression === node))
      if (!isModuleSpecifier && node.text.length > 0) {
        keys.add(node.text)
      }
    } else if (ts.isTemplateExpression(node)) {
      const head = node.head.text
      if (head.length > 0 && !/\s/.test(head)) {
        prefixes.add(head)
      }
    } else if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.PlusToken) {
      const left = unwrapExpr(node.left)
      if (ts.isStringLiteral(left) || ts.isNoSubstitutionTemplateLiteral(left)) {
        const head = left.text
        if (head.length > 0 && !/\s/.test(head) && /[._:-]$/.test(head)) {
          prefixes.add(head)
        }
      }
    } else if (
      ts.isBinaryExpression(node) &&
      node.operatorToken.kind === ts.SyntaxKind.EqualsToken &&
      ts.isIdentifier(node.left)
    ) {
      const binding = lookupAlias(scope, node.left.text)
      if (binding) {
        const rhsChains = resolveChains(extractChainsFromExpression(node.right), scope)
        if (rhsChains.length > 0) {
          const merged = dedupeChains([...binding.chains, ...rhsChains])
          binding.chains.length = 0
          binding.chains.push(...merged)
        }
      }
    } else if (ts.isElementAccessExpression(node) && getStaticElementKey(node) === null) {
      const baseChains = resolveChains(extractChainsFromExpression(node.expression), scope)
      for (const baseChain of baseChains) {
        recordDynamicChainPrefixes(baseChain, prefixes)
      }
    } else if (isStaticAccessNode(node)) {
      const parent = node.parent
      const continuesChain = Boolean(parent && isStaticAccessNode(parent) && parent.expression === node)
      if (!continuesChain) {
        const resolved = resolveChains(extractChainsFromExpression(node), scope)
        for (const chain of resolved) {
          recordChainSuffixes(chain, keys)
        }
        if (isCalleeOfCallExpression(node)) {
          recordCallReceiverChains(node.expression, scope, keys)
        }
      }
    } else if (ts.isVariableDeclaration(node) && ts.isObjectBindingPattern(node.name) && node.initializer) {
      const baseChains = resolveChains(extractChainsFromExpression(node.initializer), scope)
      for (const baseChain of baseChains) {
        collectObjectBindingPaths(node.name, baseChain, keys)
      }
    }

    ts.forEachChild(node, (child) => visit(child, scope))
  }

  visit(sf, rootScope)
  return { keys, prefixes }
}

function matchesPrefixList(key: string, prefixes: Iterable<string>): boolean {
  for (const raw of prefixes) {
    const prefix = raw.trim()
    if (prefix.length > 0 && key.startsWith(prefix)) {
      return true
    }
  }
  return false
}

export function checkUnusedI18nKeys(
  frontendRoot: string,
  loaded: readonly { spec: LocaleCatalogSpec; obj: Record<string, unknown> }[],
  options: I18nGovernanceOptions,
): I18nViolation[] {
  if (loaded.length === 0) return []

  const localeDirs = (options.localeDirs ?? DEFAULT_LOCALE_DIRS).map((d) => normalizeRelPath(d))
  const localeFilePaths = new Set(loaded.map((entry) => normalizeRelPath(entry.spec.path)))

  const catalogKeys = new Map<string, string>()
  for (const entry of loaded) {
    const flat = flattenCatalog(entry.obj)
    for (const key of Object.keys(flat).sort()) {
      if (!catalogKeys.has(key)) {
        catalogKeys.set(key, entry.spec.path)
      }
    }
  }

  const allSrcFiles = collectScopedFiles(frontendRoot, 'src', {
    extensions: ['.ts', '.tsx'],
    includeTests: false,
  })

  const referencedKeys = new Set<string>()
  const referencedPrefixes = new Set<string>()
  const sourceFiles = new Map<string, string>()

  for (const abs of allSrcFiles) {
    const rel = normalizeRelPath(path.relative(frontendRoot, abs))
    if (isTestOrGeneratedFile(rel)) continue
    if (localeFilePaths.has(rel) || localeDirs.some((dir) => rel.startsWith(dir))) continue
    const content = fs.readFileSync(abs, 'utf8')
    sourceFiles.set(rel, content)
    collectReferencedI18nKeys(rel, content, referencedKeys, referencedPrefixes)
  }

  collectCrossFileJsxPropReferences(sourceFiles, referencedKeys, referencedPrefixes)

  const configuredPrefixes = options.dynamicKeyPrefixes ?? []
  const violations: I18nViolation[] = []

  for (const key of [...catalogKeys.keys()].sort()) {
    if (matchesPrefixList(key, configuredPrefixes)) continue
    if (referencedKeys.has(key)) continue
    if (matchesPrefixList(key, referencedPrefixes)) continue

    violations.push({
      rule: 'i18n-unused-key',
      file: catalogKeys.get(key)!,
      message: `Unused i18n key "${key}" is never referenced in non-locale src/ files`,
    })
  }

  return violations
}

export function checkI18nSnapshotParity(
  frontendRoot: string,
  loaded: readonly { spec: LocaleCatalogSpec; obj: Record<string, unknown> }[],
  options: I18nGovernanceOptions,
): I18nViolation[] {
  if (!options.snapshotPath) return []
  const violations: I18nViolation[] = []
  const snapRel = normalizeRelPath(options.snapshotPath)
  const snapAbs = path.join(frontendRoot, snapRel)
  if (!fs.existsSync(snapAbs)) {
    return [{ rule: 'i18n-snapshot-parity', file: snapRel, message: `Missing i18n snapshot file "${snapRel}"` }]
  }

  const snapData = JSON.parse(fs.readFileSync(snapAbs, 'utf8')) as Record<string, unknown>
  const mappings = options.catalogMappings ?? {}
  for (const entry of loaded) {
    const mappedSection = mappings[entry.spec.locale] ?? mappings[entry.spec.path] ?? entry.spec.locale
    const snapSection = snapData[mappedSection]
    if (!isPlainObject(snapSection)) {
      violations.push({
        rule: 'i18n-snapshot-parity',
        file: snapRel,
        message: `Snapshot "${snapRel}" is missing section "${mappedSection}" for locale "${entry.spec.locale}"`,
      })
      continue
    }
    const liveKeys = new Set(Object.keys(flattenCatalog(entry.obj)))
    const snapKeys = new Set(Object.keys(flattenCatalog(snapSection)))
    for (const key of [...snapKeys].sort()) {
      if (!liveKeys.has(key)) {
        violations.push({
          rule: 'i18n-snapshot-parity',
          file: entry.spec.path,
          message: `Key "${key}" present in snapshot "${mappedSection}" is missing from ${entry.spec.path}`,
        })
      }
    }
    for (const key of [...liveKeys].sort()) {
      if (!snapKeys.has(key)) {
        violations.push({
          rule: 'i18n-snapshot-parity',
          file: snapRel,
          message: `Key "${key}" in ${entry.spec.path} is missing from snapshot "${mappedSection}"`,
        })
      }
    }
  }
  return violations
}
