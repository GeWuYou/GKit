import fs from 'node:fs'
import path from 'node:path'
import ts from 'typescript'
import { createTsSourceFile, lineOfNode } from './astUtils.js'
import {
  RESOURCE_ID_PATTERN,
  inspectIdentifierContract,
  isIdentifierFieldName,
  parseContractDocument,
  type IdentifierRuleId,
  type IdentifierViolation,
  type InspectIdentifierContractOptions,
} from './identifierContract.js'
import {
  collectScopedFiles,
  isExemptPath,
  isTestOrGeneratedFile,
  normalizeRelPath,
  type ScopedCheckOptions,
} from './shared.js'

export {
  RESOURCE_ID_PATTERN,
  inspectIdentifierContract,
  parseContractDocument,
  type IdentifierRuleId,
  type IdentifierViolation,
  type InspectIdentifierContractOptions,
}

export interface IdentifiersGovernanceOptions extends ScopedCheckOptions {
  /** Optional relative (or absolute) path to an OpenAPI JSON/YAML contract for `ID101`. Skipped if omitted or absent. */
  openapiPath?: string
  /** Optional already-parsed OpenAPI document object for `ID101`. */
  openapiDocument?: Readonly<Record<string, unknown>>
  /** Fail if `openapiPath` is configured but missing on disk. Defaults to `false`. */
  requireOpenapi?: boolean
  /** Expected `components.schemas.ResourceID` pattern. Defaults to `RESOURCE_ID_PATTERN`. */
  resourceIdPattern?: string
  /** Files authorized to allocate client-side idempotency keys (`randomUUID` / clock recipes). */
  idempotencyFiles?: readonly string[]
  /** Files authorized to generate UUIDv7 diagnostic IDs (`uuid` `v7()` / clock recipes). */
  diagnosticIdFiles?: readonly string[]
  /** Files authorized to own canonical ID regexes and 26/36-char length checks. */
  validatorOwnerFiles?: readonly string[]
  /** Optional acceptance/E2E directories (relative to root) scanned for legacy ULID fixtures (`ID104`). */
  acceptanceDirs?: readonly string[]
  /** File extensions scanned inside `acceptanceDirs`. Defaults to `['.ts', '.tsx', '.sql']`. */
  acceptanceExtensions?: readonly string[]
}

const DEFAULT_IDEMPOTENCY_FILES = ['src/platform/identifiers.ts', 'src/platform/idempotencyKey.ts'] as const
const DEFAULT_DIAGNOSTIC_ID_FILES = ['src/platform/diagnostics.ts', 'src/platform/diagnosticId.ts'] as const
const DEFAULT_VALIDATOR_OWNER_FILES = [
  'src/platform/identifiers.ts',
  'src/platform/diagnostics.ts',
  'src/platform/businessId.ts',
  'src/platform/diagnosticId.ts',
] as const
const DEFAULT_ACCEPTANCE_EXTENSIONS = ['.ts', '.tsx', '.sql'] as const

const CROCKFORD_ALPHABET = ['0123456789', 'ABCDEFGHJKMNPQRSTVWXYZ'].join('')
const LEGACY_ULID_FIXTURE_RE = new RegExp(`01[0-9A-HJKMNP-TV-Z]{22,24}|${CROCKFORD_ALPHABET}|0-9A-HJKMNP-TV-Z`)

function identifierFunctionName(name: string): boolean {
  const semantic = name.replace(/^(?:validate|valid|generate|derive|parse|check|new)/i, '')
  return (
    /id(?:factory)?$/i.test(semantic) ||
    semantic.includes('ID') ||
    /Id(?:[A-Z]|$)/.test(semantic) ||
    semantic.toLowerCase().includes('identifier')
  )
}

function isResourceFactoryName(name: string): boolean {
  const lower = name.toLowerCase()
  return identifierFunctionName(name) && (/^(?:new|generate|derive)/.test(lower) || lower.endsWith('idfactory'))
}

function containsClockOrRandomRecipe(node: ts.Node): boolean {
  if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression)) {
    const receiver = node.expression.expression
    const member = node.expression.name.text
    if (
      ts.isIdentifier(receiver) &&
      ((receiver.text === 'Date' && member === 'now') || (receiver.text === 'Math' && member === 'random'))
    ) {
      return true
    }
  }
  if (ts.isNewExpression(node) && ts.isIdentifier(node.expression) && node.expression.text === 'Date') {
    return true
  }
  let found = false
  ts.forEachChild(node, (child) => {
    if (!found && containsClockOrRandomRecipe(child)) found = true
  })
  return found
}

function looksLikeCopiedIdentifierRegex(text: string): boolean {
  const ulidLower = ['0-7', '0-9A-H']
  const uuidv7Markers = ['7[0-9a-f]', '89ab']
  return (
    text.includes(CROCKFORD_ALPHABET) ||
    (text.includes(ulidLower[0]!) && text.includes(ulidLower[1]!)) ||
    (text.includes(uuidv7Markers[0]!) && text.includes(uuidv7Markers[1]!))
  )
}

/**
 * Audits a TypeScript/TSX source file for client-side business ID allocation (`ID102`)
 * and duplicated ID length/regex validators (`ID103`).
 */
export function checkIdentifiersFile(
  relPath: string,
  content: string,
  options: IdentifiersGovernanceOptions = {},
): IdentifierViolation[] {
  const normalized = normalizeRelPath(relPath)
  if (!/\.(?:[cm]?[jt]sx?)$/.test(normalized)) return []
  if (isTestOrGeneratedFile(normalized) || isExemptPath(normalized, options.exemptFiles ?? [])) return []

  const idempotencyFiles = options.idempotencyFiles ?? DEFAULT_IDEMPOTENCY_FILES
  const diagnosticIdFiles = options.diagnosticIdFiles ?? DEFAULT_DIAGNOSTIC_ID_FILES
  const validatorOwnerFiles = options.validatorOwnerFiles ?? DEFAULT_VALIDATOR_OWNER_FILES

  const isIdempotencyOwner = isExemptPath(normalized, idempotencyFiles)
  const isDiagnosticOwner = isExemptPath(normalized, diagnosticIdFiles)
  const isValidatorOwner = isExemptPath(normalized, validatorOwnerFiles)

  const sf = createTsSourceFile(normalized, content)
  const violations: IdentifierViolation[] = []
  const uuidFactories = new Map<string, string>()
  const uuidNamespaces = new Set<string>()

  function add(rule: IdentifierRuleId, node: ts.Node, message: string) {
    violations.push({
      rule,
      file: normalized,
      line: lineOfNode(sf, node),
      message,
    })
  }

  for (const stmt of sf.statements) {
    if (
      ts.isImportDeclaration(stmt) &&
      ts.isStringLiteral(stmt.moduleSpecifier) &&
      stmt.moduleSpecifier.text === 'uuid'
    ) {
      const bindings = stmt.importClause?.namedBindings
      if (bindings && ts.isNamedImports(bindings)) {
        for (const item of bindings.elements) {
          uuidFactories.set(item.name.text, item.propertyName?.text ?? item.name.text)
        }
      }
      if (bindings && ts.isNamespaceImport(bindings)) {
        uuidNamespaces.add(bindings.name.text)
      }
      if (stmt.importClause?.name) {
        uuidNamespaces.add(stmt.importClause.name.text)
      }
    }
  }

  function visit(node: ts.Node) {
    if (!isIdempotencyOwner && !isDiagnosticOwner) {
      if (
        ts.isVariableDeclaration(node) &&
        ts.isIdentifier(node.name) &&
        node.initializer &&
        isIdentifierFieldName(node.name.text) &&
        containsClockOrRandomRecipe(node.initializer)
      ) {
        add(
          'ID102',
          node,
          'Resource identifier definitions must not derive identity from clocks or Math.random; keep client keys in a semantic adapter',
        )
      }

      if (
        ts.isFunctionDeclaration(node) &&
        node.name &&
        node.body &&
        isResourceFactoryName(node.name.text) &&
        containsClockOrRandomRecipe(node.body)
      ) {
        add('ID102', node, 'Resource ID factories must use server-provided identifiers, not clock or random recipes')
      }
    }

    if (!isValidatorOwner && ts.isFunctionDeclaration(node) && node.body && node.name) {
      const lower = node.name.text.toLowerCase()
      if (identifierFunctionName(node.name.text) && /valid|parse|check/.test(lower)) {
        const inspectLength = (child: ts.Node) => {
          if (ts.isBinaryExpression(child)) {
            const pairs: ReadonlyArray<readonly [ts.Expression, ts.Expression]> = [
              [child.left, child.right],
              [child.right, child.left],
            ]
            for (const [left, right] of pairs) {
              if (
                ts.isPropertyAccessExpression(left) &&
                left.name.text === 'length' &&
                ts.isNumericLiteral(right) &&
                (right.text === '26' || right.text === '36')
              ) {
                add(
                  'ID103',
                  child,
                  'Reuse the shared canonical business ID validator instead of a local 26/36-character length check',
                )
              }
            }
          }
          ts.forEachChild(child, inspectLength)
        }
        inspectLength(node.body)
      }
    }

    if (ts.isCallExpression(node)) {
      const expr = node.expression
      const isRandomUuidCall =
        (ts.isPropertyAccessExpression(expr) && expr.name.text === 'randomUUID') ||
        (ts.isElementAccessExpression(expr) &&
          ts.isStringLiteral(expr.argumentExpression) &&
          expr.argumentExpression.text === 'randomUUID')
      if (isRandomUuidCall && !isIdempotencyOwner) {
        add(
          'ID102',
          node,
          'Use the semantic idempotency/client boundary; browsers must not allocate business resource IDs via randomUUID()',
        )
      }

      const factory = ts.isIdentifier(expr)
        ? uuidFactories.get(expr.text)
        : ts.isPropertyAccessExpression(expr) &&
            ts.isIdentifier(expr.expression) &&
            uuidNamespaces.has(expr.expression.text)
          ? expr.name.text
          : undefined
      if (factory && /^v\d+/i.test(factory)) {
        if (!isDiagnosticOwner) {
          add(
            'ID102',
            node,
            'Resource IDs are server-owned; UUID generation belongs only in a declared diagnostic/semantic adapter',
          )
        } else if (factory.toLowerCase() !== 'v7') {
          add('ID102', node, 'Diagnostic IDs must use UUIDv7 (uuid.v7)')
        }
      }
    }

    if (
      !isValidatorOwner &&
      (ts.isRegularExpressionLiteral(node) || ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node))
    ) {
      if (looksLikeCopiedIdentifierRegex(node.text)) {
        add(
          'ID103',
          node,
          'Reuse the shared canonical identifier pattern/validator instead of copying ULID or UUIDv7 regular expressions',
        )
      }
    }

    ts.forEachChild(node, visit)
  }

  visit(sf)
  return violations
}

/**
 * Audits acceptance/E2E fixture files for legacy 26-character ULID literals or alphabets (`ID104`).
 */
export function checkAcceptanceIdentifiersFile(
  relPath: string,
  content: string,
  options: Pick<IdentifiersGovernanceOptions, 'exemptFiles'> = {},
): IdentifierViolation[] {
  const normalized = normalizeRelPath(relPath)
  if (isExemptPath(normalized, options.exemptFiles ?? [])) return []

  const violations: IdentifierViolation[] = []
  const lines = content.split('\n')
  for (let idx = 0; idx < lines.length; idx += 1) {
    if (LEGACY_ULID_FIXTURE_RE.test(lines[idx]!)) {
      violations.push({
        rule: 'ID104',
        file: normalized,
        line: idx + 1,
        message: 'Acceptance seeds and assertions must use canonical UUIDv7 identifiers instead of legacy ULIDs',
      })
    }
  }
  return violations
}

/**
 * Runs identifier governance across OpenAPI contract (`ID101`), runtime sources (`ID102`, `ID103`),
 * and optional acceptance/E2E fixtures (`ID104`).
 */
export function checkIdentifiersGovernance(
  frontendRoot: string,
  options: IdentifiersGovernanceOptions = {},
): IdentifierViolation[] {
  const violations: IdentifierViolation[] = []

  if (options.openapiDocument) {
    violations.push(
      ...inspectIdentifierContract(options.openapiDocument, {
        resourceIdPattern: options.resourceIdPattern,
      }),
    )
  } else if (options.openapiPath) {
    const absContract = path.isAbsolute(options.openapiPath)
      ? options.openapiPath
      : path.resolve(frontendRoot, options.openapiPath)
    if (fs.existsSync(absContract)) {
      const parsed = parseContractDocument(fs.readFileSync(absContract, 'utf8'))
      violations.push(
        ...inspectIdentifierContract(parsed, {
          resourceIdPattern: options.resourceIdPattern,
        }),
      )
    } else if (options.requireOpenapi) {
      violations.push({
        rule: 'ID101',
        file: normalizeRelPath(options.openapiPath),
        line: 1,
        message: `Required OpenAPI contract file "${options.openapiPath}" was not found`,
      })
    }
  }

  const srcFiles = collectScopedFiles(frontendRoot, 'src', {
    extensions: ['.ts', '.tsx', '.js', '.jsx'],
    files: options.files,
  })
  for (const abs of srcFiles) {
    const rel = normalizeRelPath(path.relative(frontendRoot, abs))
    violations.push(...checkIdentifiersFile(rel, fs.readFileSync(abs, 'utf8'), options))
  }

  const acceptanceExts = options.acceptanceExtensions ?? DEFAULT_ACCEPTANCE_EXTENSIONS
  for (const dir of options.acceptanceDirs ?? []) {
    const absDir = path.isAbsolute(dir) ? dir : path.resolve(frontendRoot, dir)
    if (!fs.existsSync(absDir)) continue
    const relDir = normalizeRelPath(path.relative(frontendRoot, absDir))
    const accFiles = collectScopedFiles(frontendRoot, relDir, {
      extensions: acceptanceExts,
      includeTests: true,
      files: options.files,
    })
    for (const abs of accFiles) {
      const rel = normalizeRelPath(path.relative(frontendRoot, abs))
      violations.push(...checkAcceptanceIdentifiersFile(rel, fs.readFileSync(abs, 'utf8'), options))
    }
  }

  return violations.sort((a, b) => `${a.file}:${a.line}:${a.rule}`.localeCompare(`${b.file}:${b.line}:${b.rule}`))
}
