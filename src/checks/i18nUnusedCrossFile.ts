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
  isStaticAccessNode,
  lookupAlias,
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
import { normalizeRelPath } from './shared.js'

function resolveLocalImport(
  fromRelPath: string,
  specifier: string,
  sourceFiles: ReadonlyMap<string, string>,
): string | null {
  if (!specifier.startsWith('./') && !specifier.startsWith('../')) return null
  const dir = path.posix.dirname(normalizeRelPath(fromRelPath))
  const joined = path.posix.normalize(path.posix.join(dir, specifier))
  const strippedJs = joined.replace(/\.(?:[cm]?js|jsx)$/, '')
  const candidates = [
    joined,
    strippedJs,
    `${strippedJs}.tsx`,
    `${strippedJs}.ts`,
    `${strippedJs}/index.tsx`,
    `${strippedJs}/index.ts`,
  ]
  for (const candidate of candidates) {
    if (sourceFiles.has(candidate)) {
      return candidate
    }
  }
  return null
}

function collectLocalImports(
  sf: ts.SourceFile,
  relPath: string,
  sourceFiles: ReadonlyMap<string, string>,
): Map<string, string> {
  const map = new Map<string, string>()
  for (const stmt of sf.statements) {
    if (!ts.isImportDeclaration(stmt) || !ts.isStringLiteral(stmt.moduleSpecifier)) continue
    const target = resolveLocalImport(relPath, stmt.moduleSpecifier.text, sourceFiles)
    if (!target) continue
    const clause = stmt.importClause
    if (!clause || clause.isTypeOnly) continue
    if (clause.name) {
      map.set(clause.name.text, target)
    }
    if (clause.namedBindings && ts.isNamedImports(clause.namedBindings)) {
      for (const el of clause.namedBindings.elements) {
        if (!el.isTypeOnly) {
          map.set(el.name.text, target)
        }
      }
    }
  }
  return map
}

function addIncomingPropChains(
  incoming: Map<string, Map<string, ExtractedChain[]>>,
  targetRelPath: string,
  propName: string,
  chains: readonly ExtractedChain[],
): void {
  if (chains.length === 0) return
  let propMap = incoming.get(targetRelPath)
  if (!propMap) {
    propMap = new Map()
    incoming.set(targetRelPath, propMap)
  }
  const existing = propMap.get(propName) ?? []
  propMap.set(propName, dedupeChains([...existing, ...chains]))
}

function collectOutgoingJsxProps(
  relPath: string,
  content: string,
  sourceFiles: ReadonlyMap<string, string>,
  incoming: Map<string, Map<string, ExtractedChain[]>>,
): void {
  if (!relPath.endsWith('.tsx')) return
  const sf = createTsSourceFile(relPath, content)
  const localImports = collectLocalImports(sf, relPath, sourceFiles)
  if (localImports.size === 0) return

  const rootScope = createScope(null)
  registerStatementAliases(sf.statements, rootScope)

  function inspectJsxAttributes(tagName: ts.JsxTagNameExpression, attributes: ts.JsxAttributes, scope: AliasScope) {
    if (!ts.isIdentifier(tagName)) return
    const target = localImports.get(tagName.text)
    if (!target) return

    for (const prop of attributes.properties) {
      if (!ts.isJsxAttribute(prop) || !prop.initializer) continue
      if (!ts.isJsxExpression(prop.initializer) || !prop.initializer.expression) continue
      const propName = ts.isIdentifier(prop.name) ? prop.name.text : prop.name.getText(sf)
      const resolved = resolveChains(extractChainsFromExpression(prop.initializer.expression), scope).filter(
        (chain) => chain.propSegments.length > 0 && !(chain.rootId && BUILT_IN_GLOBAL_ROOTS.has(chain.rootId)),
      )
      if (resolved.length > 0) {
        addIncomingPropChains(incoming, target, propName, resolved)
      }
    }
  }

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
        registerBindingNameShadow(param.name, fnScope)
      }
      ts.forEachChild(node, (child) => visit(child, fnScope))
      return
    }
    if (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) {
      inspectJsxAttributes(node.tagName, node.attributes, scope)
    }
    ts.forEachChild(node, (child) => visit(child, scope))
  }

  visit(sf, rootScope)
}

function expandPropsChains(
  chains: readonly ExtractedChain[],
  propsParamName: string | null,
  propMap: ReadonlyMap<string, readonly ExtractedChain[]>,
): ExtractedChain[] {
  if (!propsParamName) return [...chains]
  const out: ExtractedChain[] = []
  for (const chain of chains) {
    if (chain.rootId === propsParamName && chain.propSegments.length > 0) {
      const propName = chain.propSegments[0]!
      const incomingBase = propMap.get(propName)
      if (incomingBase && incomingBase.length > 0) {
        const rest = chain.propSegments.slice(1)
        for (const base of incomingBase) {
          out.push({ rootId: base.rootId, propSegments: [...base.propSegments, ...rest] })
        }
        continue
      }
    }
    out.push(chain)
  }
  return dedupeChains(out)
}

function bindIncomingObjectPattern(
  pattern: ts.ObjectBindingPattern,
  baseChains: readonly ExtractedChain[],
  scope: AliasScope,
  keys: Set<string>,
): void {
  for (const el of pattern.elements) {
    if (el.dotDotDotToken) {
      if (ts.isIdentifier(el.name)) {
        scope.bindings.set(el.name.text, { chains: [...baseChains], scope })
      }
      continue
    }
    const propName = getBindingPropertyName(el)
    if (!propName) continue
    const nextChains = baseChains.map((base) => ({
      rootId: base.rootId,
      propSegments: [...base.propSegments, propName],
    }))
    if (ts.isObjectBindingPattern(el.name)) {
      bindIncomingObjectPattern(el.name, nextChains, scope, keys)
    } else if (ts.isIdentifier(el.name)) {
      scope.bindings.set(el.name.text, { chains: nextChains, scope })
      for (const next of nextChains) {
        recordChainSuffixes(next, keys)
      }
    }
  }
}

function analyzeTargetComponent(
  fn: ts.FunctionLikeDeclaration,
  propMap: ReadonlyMap<string, readonly ExtractedChain[]>,
  keys: Set<string>,
  prefixes: Set<string>,
): void {
  const firstParam = fn.parameters[0]
  if (!firstParam || !fn.body) return

  const fnScope = createScope(null)
  let propsParamName: string | null = null
  let matchedAnyProp = false

  if (ts.isObjectBindingPattern(firstParam.name)) {
    for (const el of firstParam.name.elements) {
      if (el.dotDotDotToken) continue
      const propName = getBindingPropertyName(el)
      if (!propName) continue
      const incomingBase = propMap.get(propName)
      if (!incomingBase || incomingBase.length === 0) continue
      matchedAnyProp = true
      if (ts.isIdentifier(el.name)) {
        fnScope.bindings.set(el.name.text, { chains: [...incomingBase], scope: fnScope })
      } else if (ts.isObjectBindingPattern(el.name)) {
        bindIncomingObjectPattern(el.name, incomingBase, fnScope, keys)
      }
    }
  } else if (ts.isIdentifier(firstParam.name)) {
    propsParamName = firstParam.name.text
    matchedAnyProp = true
  }

  if (!matchedAnyProp) return

  function resolveWithProps(expr: ts.Expression, scope: AliasScope): ExtractedChain[] {
    const raw = extractChainsFromExpression(expr)
    const resolved = resolveChains(raw, scope)
    return expandPropsChains(resolved, propsParamName, propMap)
  }

  function visit(node: ts.Node, scope: AliasScope) {
    if (ts.isBlock(node) || ts.isCaseClause(node) || ts.isDefaultClause(node)) {
      const childScope = createScope(scope)
      registerStatementAliases(node.statements, childScope)
      for (const stmt of node.statements) {
        if (!ts.isVariableStatement(stmt)) continue
        for (const decl of stmt.declarationList.declarations) {
          if (!decl.initializer) continue
          const initChains = resolveWithProps(decl.initializer, childScope)
          if (ts.isIdentifier(decl.name)) {
            childScope.bindings.set(decl.name.text, { chains: initChains, scope: childScope })
          } else if (ts.isObjectBindingPattern(decl.name) && initChains.length > 0) {
            bindIncomingObjectPattern(decl.name, initChains, childScope, keys)
          }
        }
      }
      ts.forEachChild(node, (child) => visit(child, childScope))
      return
    }

    if (ts.isFunctionLike(node) && node !== fn) {
      const nestedScope = createScope(scope)
      for (const param of node.parameters) {
        registerBindingNameShadow(param.name, nestedScope)
      }
      ts.forEachChild(node, (child) => visit(child, nestedScope))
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

    if (
      ts.isBinaryExpression(node) &&
      node.operatorToken.kind === ts.SyntaxKind.EqualsToken &&
      ts.isIdentifier(node.left)
    ) {
      const binding = lookupAlias(scope, node.left.text)
      if (binding) {
        const rhsChains = resolveWithProps(node.right, scope)
        if (rhsChains.length > 0) {
          const merged = dedupeChains([...binding.chains, ...rhsChains])
          binding.chains.length = 0
          binding.chains.push(...merged)
        }
      }
    } else if (ts.isElementAccessExpression(node) && getStaticElementKey(node) === null) {
      for (const baseChain of resolveWithProps(node.expression, scope)) {
        recordDynamicChainPrefixes(baseChain, prefixes)
      }
    } else if (isStaticAccessNode(node)) {
      const parent = node.parent
      const continuesChain = Boolean(parent && isStaticAccessNode(parent) && parent.expression === node)
      if (!continuesChain) {
        for (const chain of resolveWithProps(node, scope)) {
          recordChainSuffixes(chain, keys)
        }
      }
    } else if (ts.isVariableDeclaration(node) && ts.isObjectBindingPattern(node.name) && node.initializer) {
      const baseChains = resolveWithProps(node.initializer, scope)
      if (baseChains.length > 0) {
        bindIncomingObjectPattern(node.name, baseChains, scope, keys)
      }
    }

    ts.forEachChild(node, (child) => visit(child, scope))
  }

  visit(fn.body, fnScope)
}

/**
 * Performs bounded 1-hop cross-file JSX prop sub-object tracking for `i18nUnused`:
 * when a parent passes `<Child section={t.settings.updates} />` to a locally imported component,
 * property reads (`section.title`, `props.section.title`, or `section[key]`) in `Child` are attributed
 * back to the parent's i18n key path (`settings.updates.title` / `settings.updates.`).
 */
export function collectCrossFileJsxPropReferences(
  sourceFiles: ReadonlyMap<string, string>,
  keys: Set<string>,
  prefixes: Set<string>,
): void {
  const incoming = new Map<string, Map<string, ExtractedChain[]>>()
  for (const [relPath, content] of sourceFiles) {
    collectOutgoingJsxProps(relPath, content, sourceFiles, incoming)
  }

  for (const [targetRelPath, propMap] of incoming) {
    const content = sourceFiles.get(targetRelPath)
    if (!content) continue
    const sf = createTsSourceFile(targetRelPath, content)

    for (const stmt of sf.statements) {
      if (ts.isFunctionDeclaration(stmt)) {
        analyzeTargetComponent(stmt, propMap, keys, prefixes)
      } else if (ts.isVariableStatement(stmt)) {
        for (const decl of stmt.declarationList.declarations) {
          if (!decl.initializer) continue
          const init = unwrapExpr(decl.initializer)
          if (ts.isArrowFunction(init) || ts.isFunctionExpression(init)) {
            analyzeTargetComponent(init, propMap, keys, prefixes)
          } else if (ts.isCallExpression(init)) {
            for (const arg of init.arguments) {
              const unwrapped = unwrapExpr(arg)
              if (ts.isArrowFunction(unwrapped) || ts.isFunctionExpression(unwrapped)) {
                analyzeTargetComponent(unwrapped, propMap, keys, prefixes)
              }
            }
          }
        }
      } else if (ts.isExportAssignment(stmt)) {
        const expr = unwrapExpr(stmt.expression)
        if (ts.isArrowFunction(expr) || ts.isFunctionExpression(expr)) {
          analyzeTargetComponent(expr, propMap, keys, prefixes)
        }
      }
    }
  }
}
