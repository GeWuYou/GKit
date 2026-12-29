import fs from 'node:fs'
import path from 'node:path'
import ts from 'typescript'
import { createTsSourceFile, getStaticStringLiteral } from './astUtils.js'
import { isPlainObject } from './i18nUnused.js'
import { normalizeRelPath } from './shared.js'
import type { I18nViolation, LocaleCatalogSpec } from './i18n.js'

export const DEFAULT_ZH_LATIN_ALLOWLIST: readonly string[] = [
  'GitHub',
  'GitLab',
  'Gitea',
  'Forgejo',
  'GitHub OAuth',
  'GitLab OAuth',
  'Gitea OAuth',
  'Forgejo OAuth',
  'Conventional Commits',
  'Fast-Forward Only',
  'Merge Commit',
  'Dry-Run',
  'Device Flow',
  'Docker Compose',
  'VS Code',
  'OAuth 2.0',
  'WebAuthn',
  'Passkey',
  'Passkeys',
  'UUIDv7',
  'API',
  'CLI',
  'CI',
  'CD',
  'HTTP',
  'HTTPS',
  'JSON',
  'YAML',
  'TOML',
  'SQLite',
  'SSE',
  'TLS',
  'RBAC',
  'UTC',
  'OK',
  'N/A',
]

export interface PresentationParitySurface {
  /** Human-readable surface label (e.g. `'taskStatuses'`, `'apiErrorCodes'`). */
  label: string
  /** Key inside the JSON snapshot file holding backend string values. Defaults to `label`. */
  snapshotKey?: string
  /** Optional inline backend values array (alternative to reading from `snapshotPath`). */
  backendValues?: readonly string[]
  /** Relative path to a TS/TSX file defining a presentation map/switch/if symbol. */
  frontendFile?: string
  /** Declared variable or function symbol inside `frontendFile` to extract via `extractPresentationEntries`. */
  symbol?: string
  /** Optional dot-path inside the first loaded locale catalog whose keys represent frontend values. */
  catalogKey?: string
  /** Optional prefix prepended to each backend value before parity comparison (e.g. `'error.'`). */
  backendPrefix?: string
}

export interface PresentationParityOptions {
  /** Relative path to a JSON file mapping surface keys to arrays of backend enum/code strings. */
  snapshotPath?: string
  /** Declarative list of backend-to-frontend presentation surfaces to verify. */
  surfaces: readonly PresentationParitySurface[]
}

function unwrapExpr(expr: ts.Expression): ts.Expression {
  let current = expr
  while (
    ts.isAsExpression(current) ||
    ts.isSatisfiesExpression(current) ||
    ts.isParenthesizedExpression(current) ||
    ts.isNonNullExpression(current)
  ) {
    current = current.expression
  }
  return current
}

function collectTranslatorKeys(node: ts.Node, symbol: string): string[] {
  const keys: string[] = []
  let foundTranslatorCall = false

  function visit(child: ts.Node) {
    if (ts.isCallExpression(child)) {
      const callee = child.expression
      const isTCall =
        (ts.isIdentifier(callee) && callee.text === 't') ||
        (ts.isPropertyAccessExpression(callee) && callee.name.text === 't')
      if (isTCall) {
        foundTranslatorCall = true
        const firstArg = child.arguments[0]
        const staticKey = getStaticStringLiteral(firstArg)
        if (!staticKey) {
          throw new Error(`${symbol} must call t() with a static string key`)
        }
        keys.push(staticKey)
      }
    }
    ts.forEachChild(child, visit)
  }

  visit(node)
  if (foundTranslatorCall) return keys

  // Fallback: support static string literal values / return statements (e.g. `{ pending: 'status.pending' }`)
  if (ts.isExpression(node)) {
    const direct = getStaticStringLiteral(node)
    if (direct && direct.trim().length > 0) return [direct]
  }
  function collectStaticReturns(child: ts.Node) {
    if (ts.isReturnStatement(child) && child.expression) {
      const lit = getStaticStringLiteral(child.expression)
      if (lit && lit.trim().length > 0) keys.push(lit)
    }
    ts.forEachChild(child, collectStaticReturns)
  }
  collectStaticReturns(node)
  return keys
}

/**
 * Product-neutral AST extractor for frontend presentation maps, switch statements, and
 * `===` branch functions. Returns a map from domain value -> static translation keys.
 */
export function extractPresentationEntries(
  source: string,
  symbol: string,
  relPath = 'presentation.ts',
): ReadonlyMap<string, readonly string[]> {
  const sf = createTsSourceFile(relPath, source)
  const entries = new Map<string, readonly string[]>()
  let declaration: ts.VariableDeclaration | ts.FunctionDeclaration | undefined

  function findDeclaration(node: ts.Node) {
    if (
      (ts.isVariableDeclaration(node) || ts.isFunctionDeclaration(node)) &&
      node.name &&
      ts.isIdentifier(node.name) &&
      node.name.text === symbol
    ) {
      declaration = node
    }
    ts.forEachChild(node, findDeclaration)
  }
  findDeclaration(sf)

  if (!declaration) {
    throw new Error(`Missing presentation declaration "${symbol}"`)
  }

  function recordEntry(value: string, targetNode: ts.Node) {
    if (entries.has(value)) {
      throw new Error(`Duplicate presentation value "${value}" in "${symbol}"`)
    }
    const keys = collectTranslatorKeys(targetNode, symbol)
    if (keys.length === 0) {
      throw new Error(`Presentation value "${symbol}.${value}" has no static translation key`)
    }
    entries.set(value, keys)
  }

  function visitDecl(node: ts.Node) {
    if (ts.isObjectLiteralExpression(node)) {
      for (const prop of node.properties) {
        if (
          !ts.isPropertyAssignment(prop) ||
          (!ts.isStringLiteral(prop.name) &&
            !ts.isIdentifier(prop.name) &&
            !ts.isNoSubstitutionTemplateLiteral(prop.name))
        ) {
          throw new Error(`Unsupported presentation entry in "${symbol}"`)
        }
        recordEntry(prop.name.text, prop.initializer)
      }
      return
    }

    if (ts.isCaseClause(node)) {
      const caseValue = getStaticStringLiteral(node.expression)
      if (caseValue !== null) {
        recordEntry(caseValue, node)
        return
      }
    }

    if (
      ts.isIfStatement(node) &&
      ts.isBinaryExpression(node.expression) &&
      node.expression.operatorToken.kind === ts.SyntaxKind.EqualsEqualsEqualsToken
    ) {
      const lit = getStaticStringLiteral(node.expression.right) ?? getStaticStringLiteral(node.expression.left)
      if (lit !== null) {
        recordEntry(lit, node.thenStatement)
        if (node.elseStatement) visitDecl(node.elseStatement)
        return
      }
    }

    ts.forEachChild(node, visitDecl)
  }

  if (ts.isVariableDeclaration(declaration) && declaration.initializer) {
    visitDecl(unwrapExpr(declaration.initializer))
  } else {
    visitDecl(declaration)
  }

  if (entries.size === 0) {
    throw new Error(`Empty presentation declaration "${symbol}"`)
  }
  return entries
}

/**
 * Compares backend producer values against frontend presentation keys and reports
 * missing or stale values under rule `'i18n-presentation-parity'`.
 */
export function comparePresentationSets(
  label: string,
  backendValues: readonly string[],
  frontendValues: readonly string[],
  file = 'presentation-parity',
): I18nViolation[] {
  const violations: I18nViolation[] = []
  const backendSet = new Set(backendValues)
  const frontendSet = new Set(frontendValues)

  for (const value of [...backendSet].sort()) {
    if (!frontendSet.has(value)) {
      violations.push({
        rule: 'i18n-presentation-parity',
        file,
        message: `${label}: backend value "${value}" has no frontend presentation translation`,
      })
    }
  }

  for (const value of [...frontendSet].sort()) {
    if (!backendSet.has(value)) {
      violations.push({
        rule: 'i18n-presentation-parity',
        file,
        message: `${label}: stale frontend presentation value "${value}" has no backend producer`,
      })
    }
  }

  return violations
}

function getNestedRecord(obj: Record<string, unknown>, dotPath: string): Record<string, unknown> | null {
  let current: unknown = obj
  for (const segment of dotPath.split('.')) {
    if (!isPlainObject(current) || !(segment in current)) return null
    current = current[segment]
  }
  return isPlainObject(current) ? current : null
}

export function checkPresentationParity(
  frontendRoot: string,
  loaded: readonly { spec: LocaleCatalogSpec; obj: Record<string, unknown> }[],
  parity: PresentationParityOptions,
): I18nViolation[] {
  const violations: I18nViolation[] = []
  let snapshot: Record<string, unknown> | null = null
  const snapRel = parity.snapshotPath ? normalizeRelPath(parity.snapshotPath) : undefined

  if (snapRel) {
    const snapAbs = path.join(frontendRoot, snapRel)
    if (!fs.existsSync(snapAbs)) {
      return [
        {
          rule: 'i18n-presentation-parity',
          file: snapRel,
          message: `Missing presentation parity snapshot file "${snapRel}"`,
        },
      ]
    }
    const parsed: unknown = JSON.parse(fs.readFileSync(snapAbs, 'utf8'))
    if (!isPlainObject(parsed)) {
      return [
        {
          rule: 'i18n-presentation-parity',
          file: snapRel,
          message: `Invalid presentation parity snapshot "${snapRel}": expected JSON object`,
        },
      ]
    }
    snapshot = parsed
  }

  for (const surface of parity.surfaces) {
    const snapKey = surface.snapshotKey ?? surface.label
    let backendRaw: unknown = surface.backendValues
    if (backendRaw === undefined && snapshot) {
      backendRaw = snapshot[snapKey]
    }
    if (!Array.isArray(backendRaw) || !backendRaw.every((v): v is string => typeof v === 'string' && v.length > 0)) {
      violations.push({
        rule: 'i18n-presentation-parity',
        file: snapRel ?? surface.frontendFile ?? 'presentation-parity',
        message: `${surface.label}: missing or invalid backend value array for "${snapKey}"`,
      })
      continue
    }

    const backendValues = surface.backendPrefix ? backendRaw.map((v) => `${surface.backendPrefix}${v}`) : backendRaw

    if (surface.frontendFile && surface.symbol) {
      const rel = normalizeRelPath(surface.frontendFile)
      const abs = path.join(frontendRoot, rel)
      if (!fs.existsSync(abs)) {
        violations.push({
          rule: 'i18n-presentation-parity',
          file: rel,
          message: `${surface.label}: missing frontend presentation file "${rel}"`,
        })
        continue
      }
      try {
        const entries = extractPresentationEntries(fs.readFileSync(abs, 'utf8'), surface.symbol, rel)
        violations.push(...comparePresentationSets(surface.label, backendValues, [...entries.keys()], rel))
      } catch (err) {
        violations.push({
          rule: 'i18n-presentation-parity',
          file: rel,
          message: `${surface.label}: ${(err as Error).message}`,
        })
      }
      continue
    }

    if (surface.catalogKey) {
      const firstCatalog = loaded[0]
      if (!firstCatalog) {
        violations.push({
          rule: 'i18n-presentation-parity',
          file: snapRel ?? 'presentation-parity',
          message: `${surface.label}: no loaded locale catalog available to inspect "${surface.catalogKey}"`,
        })
        continue
      }
      const section = getNestedRecord(firstCatalog.obj, surface.catalogKey)
      if (!section) {
        violations.push({
          rule: 'i18n-presentation-parity',
          file: firstCatalog.spec.path,
          message: `${surface.label}: locale catalog "${firstCatalog.spec.path}" is missing section "${surface.catalogKey}"`,
        })
        continue
      }
      violations.push(
        ...comparePresentationSets(surface.label, backendValues, Object.keys(section), firstCatalog.spec.path),
      )
    }
  }

  return violations
}
