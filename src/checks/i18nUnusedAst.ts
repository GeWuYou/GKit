import ts from 'typescript'

export const BUILT_IN_GLOBAL_ROOTS = new Set([
  'Array',
  'Boolean',
  'Buffer',
  'Date',
  'Error',
  'Intl',
  'JSON',
  'Map',
  'Math',
  'Number',
  'Object',
  'Promise',
  'Proxy',
  'React',
  'Reflect',
  'RegExp',
  'Set',
  'String',
  'Symbol',
  'URL',
  'WeakMap',
  'WeakSet',
  'console',
  'document',
  'fs',
  'globalThis',
  'history',
  'localStorage',
  'location',
  'navigator',
  'path',
  'process',
  'sessionStorage',
  'window',
])

const IGNORED_BARE_IDENTIFIERS = new Set(['undefined', 'NaN', 'Infinity'])
const MAX_ALIAS_DEPTH = 8
const MAX_RESOLVED_CHAINS = 64

export interface ExtractedChain {
  readonly rootId: string | null
  readonly propSegments: readonly string[]
}

export interface AliasBinding {
  readonly chains: ExtractedChain[]
  readonly scope: AliasScope
}

export interface AliasScope {
  readonly bindings: Map<string, AliasBinding>
  readonly parent: AliasScope | null
}

export function createScope(parent: AliasScope | null): AliasScope {
  return { bindings: new Map(), parent }
}

export function lookupAlias(scope: AliasScope, name: string): AliasBinding | undefined {
  let current: AliasScope | null = scope
  while (current !== null) {
    const found = current.bindings.get(name)
    if (found !== undefined) return found
    current = current.parent
  }
  return undefined
}

function chainKey(chain: ExtractedChain): string {
  return `${chain.rootId ?? ''}:${chain.propSegments.join('.')}`
}

export function dedupeChains(chains: readonly ExtractedChain[]): ExtractedChain[] {
  const seen = new Set<string>()
  const out: ExtractedChain[] = []
  for (const chain of chains) {
    const key = chainKey(chain)
    if (seen.has(key)) continue
    seen.add(key)
    out.push(chain)
    if (out.length >= MAX_RESOLVED_CHAINS) break
  }
  return out
}

export function unwrapExpr(expr: ts.Expression): ts.Expression {
  let current = expr
  while (
    ts.isParenthesizedExpression(current) ||
    ts.isAsExpression(current) ||
    ts.isSatisfiesExpression(current) ||
    ts.isNonNullExpression(current) ||
    ts.isTypeAssertionExpression(current)
  ) {
    current = current.expression
  }
  return current
}

export function getStaticElementKey(node: ts.ElementAccessExpression): string | null {
  const arg = unwrapExpr(node.argumentExpression)
  if (ts.isStringLiteral(arg) || ts.isNoSubstitutionTemplateLiteral(arg)) {
    return arg.text
  }
  return null
}

export function isStaticAccessNode(node: ts.Node): node is ts.PropertyAccessExpression | ts.ElementAccessExpression {
  if (ts.isPropertyAccessExpression(node)) return true
  if (ts.isElementAccessExpression(node)) return getStaticElementKey(node) !== null
  return false
}

function isLogicalOperator(kind: ts.SyntaxKind): boolean {
  return (
    kind === ts.SyntaxKind.BarBarToken ||
    kind === ts.SyntaxKind.QuestionQuestionToken ||
    kind === ts.SyntaxKind.AmpersandAmpersandToken
  )
}

export function extractChainsFromExpression(raw: ts.Expression, depth = 0): ExtractedChain[] {
  if (depth > MAX_ALIAS_DEPTH) return []
  const expr = unwrapExpr(raw)

  if (ts.isIdentifier(expr)) {
    if (IGNORED_BARE_IDENTIFIERS.has(expr.text)) return []
    return [{ rootId: expr.text, propSegments: [] }]
  }

  if (isStaticAccessNode(expr)) {
    const segments: string[] = []
    let current: ts.Expression = expr
    while (true) {
      if (ts.isPropertyAccessExpression(current)) {
        segments.push(current.name.text)
        current = unwrapExpr(current.expression)
      } else if (ts.isElementAccessExpression(current)) {
        const staticKey = getStaticElementKey(current)
        if (staticKey === null) break
        segments.push(staticKey)
        current = unwrapExpr(current.expression)
      } else {
        break
      }
    }
    segments.reverse()

    if (ts.isIdentifier(current)) {
      if (IGNORED_BARE_IDENTIFIERS.has(current.text)) return []
      return [{ rootId: current.text, propSegments: segments }]
    }
    if (
      ts.isConditionalExpression(current) ||
      (ts.isBinaryExpression(current) && isLogicalOperator(current.operatorToken.kind))
    ) {
      const bases = extractChainsFromExpression(current, depth + 1)
      return bases.map((base) => ({
        rootId: base.rootId,
        propSegments: [...base.propSegments, ...segments],
      }))
    }
    return segments.length > 0 ? [{ rootId: null, propSegments: segments }] : []
  }

  if (ts.isConditionalExpression(expr)) {
    return dedupeChains([
      ...extractChainsFromExpression(expr.whenTrue, depth + 1),
      ...extractChainsFromExpression(expr.whenFalse, depth + 1),
    ])
  }

  if (ts.isBinaryExpression(expr)) {
    const op = expr.operatorToken.kind
    if (op === ts.SyntaxKind.BarBarToken || op === ts.SyntaxKind.QuestionQuestionToken) {
      return dedupeChains([
        ...extractChainsFromExpression(expr.left, depth + 1),
        ...extractChainsFromExpression(expr.right, depth + 1),
      ])
    }
    if (op === ts.SyntaxKind.AmpersandAmpersandToken) {
      return extractChainsFromExpression(expr.right, depth + 1)
    }
  }

  return []
}

function resolveChain(
  chain: ExtractedChain,
  scope: AliasScope,
  depth = 0,
  visited: ReadonlySet<string> = new Set(),
): ExtractedChain[] {
  if (!chain.rootId || depth >= MAX_ALIAS_DEPTH || visited.has(chain.rootId)) {
    return [chain]
  }
  if (BUILT_IN_GLOBAL_ROOTS.has(chain.rootId)) {
    return [chain]
  }

  const binding = lookupAlias(scope, chain.rootId)
  if (!binding || binding.chains.length === 0) {
    return [chain]
  }

  const nextVisited = new Set(visited)
  nextVisited.add(chain.rootId)

  const resolved: ExtractedChain[] = []
  for (const target of binding.chains) {
    const combined: ExtractedChain = {
      rootId: target.rootId,
      propSegments: [...target.propSegments, ...chain.propSegments],
    }
    for (const item of resolveChain(combined, binding.scope, depth + 1, nextVisited)) {
      resolved.push(item)
      if (resolved.length >= MAX_RESOLVED_CHAINS) return dedupeChains(resolved)
    }
  }
  return dedupeChains(resolved)
}

export function resolveChains(chains: readonly ExtractedChain[], scope: AliasScope): ExtractedChain[] {
  const out: ExtractedChain[] = []
  for (const chain of chains) {
    for (const resolved of resolveChain(chain, scope)) {
      out.push(resolved)
      if (out.length >= MAX_RESOLVED_CHAINS) return dedupeChains(out)
    }
  }
  return dedupeChains(out)
}

export function isCalleeOfCallExpression(node: ts.Expression): boolean {
  let current: ts.Node = node
  while (
    current.parent &&
    (ts.isParenthesizedExpression(current.parent) ||
      ts.isAsExpression(current.parent) ||
      ts.isSatisfiesExpression(current.parent) ||
      ts.isNonNullExpression(current.parent) ||
      ts.isTypeAssertionExpression(current.parent))
  ) {
    current = current.parent
  }
  return Boolean(current.parent && ts.isCallExpression(current.parent) && current.parent.expression === current)
}

export function recordChainSuffixes(chain: ExtractedChain, keys: Set<string>): void {
  if (chain.propSegments.length === 0) return
  if (chain.rootId && BUILT_IN_GLOBAL_ROOTS.has(chain.rootId)) return

  const full = chain.rootId ? [chain.rootId, ...chain.propSegments] : [...chain.propSegments]
  for (let i = 0; i < full.length; i += 1) {
    // Do not emit a lone bare root identifier without any property segment
    if (i === 0 && chain.rootId && full.length === 1) continue
    keys.add(full.slice(i).join('.'))
  }
}

export function recordDynamicChainPrefixes(chain: ExtractedChain, prefixes: Set<string>): void {
  if (chain.propSegments.length === 0) return
  if (chain.rootId && BUILT_IN_GLOBAL_ROOTS.has(chain.rootId)) return

  for (let i = 0; i < chain.propSegments.length; i += 1) {
    const suffix = chain.propSegments.slice(i).join('.')
    if (suffix.length > 0 && !/\s/.test(suffix)) {
      prefixes.add(`${suffix}.`)
    }
  }
}

export function recordCallReceiverChains(raw: ts.Expression, scope: AliasScope, keys: Set<string>, depth = 0): void {
  if (depth > MAX_ALIAS_DEPTH) return
  const expr = unwrapExpr(raw)

  if (ts.isCallExpression(expr)) {
    const callee = unwrapExpr(expr.expression)
    if (isStaticAccessNode(callee)) {
      for (const resolved of resolveChains(extractChainsFromExpression(callee), scope)) {
        recordChainSuffixes(resolved, keys)
      }
      recordCallReceiverChains(callee.expression, scope, keys, depth + 1)
    } else if (ts.isIdentifier(callee)) {
      for (const resolved of resolveChains(extractChainsFromExpression(callee), scope)) {
        recordChainSuffixes(resolved, keys)
      }
    } else if (ts.isCallExpression(callee)) {
      recordCallReceiverChains(callee, scope, keys, depth + 1)
    }
    return
  }

  if (ts.isConditionalExpression(expr)) {
    recordCallReceiverChains(expr.whenTrue, scope, keys, depth + 1)
    recordCallReceiverChains(expr.whenFalse, scope, keys, depth + 1)
    return
  }

  if (ts.isBinaryExpression(expr)) {
    const op = expr.operatorToken.kind
    if (op === ts.SyntaxKind.BarBarToken || op === ts.SyntaxKind.QuestionQuestionToken) {
      recordCallReceiverChains(expr.left, scope, keys, depth + 1)
      recordCallReceiverChains(expr.right, scope, keys, depth + 1)
      return
    }
    if (op === ts.SyntaxKind.AmpersandAmpersandToken) {
      recordCallReceiverChains(expr.right, scope, keys, depth + 1)
      return
    }
  }

  for (const resolved of resolveChains(extractChainsFromExpression(expr), scope)) {
    recordChainSuffixes(resolved, keys)
  }
}

export function getBindingPropertyName(el: ts.BindingElement): string | null {
  if (el.propertyName) {
    return ts.isIdentifier(el.propertyName) ||
      ts.isStringLiteral(el.propertyName) ||
      ts.isNoSubstitutionTemplateLiteral(el.propertyName)
      ? el.propertyName.text
      : null
  }
  return ts.isIdentifier(el.name) ? el.name.text : null
}

export function registerBindingNameShadow(name: ts.BindingName, scope: AliasScope): void {
  if (ts.isIdentifier(name)) {
    scope.bindings.set(name.text, { chains: [], scope })
    return
  }
  for (const el of name.elements) {
    if (ts.isBindingElement(el)) {
      registerBindingNameShadow(el.name, scope)
    }
  }
}

function registerObjectBindingAliases(
  pattern: ts.ObjectBindingPattern,
  baseChains: readonly ExtractedChain[],
  scope: AliasScope,
): void {
  if (baseChains.length === 0) {
    registerBindingNameShadow(pattern, scope)
    return
  }
  for (const el of pattern.elements) {
    if (el.dotDotDotToken) {
      if (ts.isIdentifier(el.name)) {
        scope.bindings.set(el.name.text, { chains: [...baseChains], scope })
      }
      continue
    }
    const propName = getBindingPropertyName(el)
    if (!propName) {
      registerBindingNameShadow(el.name, scope)
      continue
    }
    const nextChains = baseChains.map((base) => ({
      rootId: base.rootId,
      propSegments: [...base.propSegments, propName],
    }))
    if (ts.isObjectBindingPattern(el.name)) {
      registerObjectBindingAliases(el.name, nextChains, scope)
    } else if (ts.isIdentifier(el.name)) {
      scope.bindings.set(el.name.text, { chains: nextChains, scope })
    } else {
      registerBindingNameShadow(el.name, scope)
    }
  }
}

export function registerVariableDeclarationAlias(decl: ts.VariableDeclaration, scope: AliasScope): void {
  if (ts.isIdentifier(decl.name)) {
    const chains = decl.initializer ? extractChainsFromExpression(decl.initializer) : []
    scope.bindings.set(decl.name.text, { chains, scope })
  } else if (ts.isObjectBindingPattern(decl.name)) {
    const baseChains = decl.initializer ? extractChainsFromExpression(decl.initializer) : []
    registerObjectBindingAliases(decl.name, baseChains, scope)
  } else {
    registerBindingNameShadow(decl.name, scope)
  }
}

export function registerStatementAliases(statements: ts.NodeArray<ts.Statement>, scope: AliasScope): void {
  for (const stmt of statements) {
    if (ts.isVariableStatement(stmt)) {
      for (const decl of stmt.declarationList.declarations) {
        registerVariableDeclarationAlias(decl, scope)
      }
    }
  }
}
