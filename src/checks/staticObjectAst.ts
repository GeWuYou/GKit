import fs from 'node:fs'
import path from 'node:path'
import ts from 'typescript'

export interface ExtractStaticObjectOptions {
  /**
   * Absolute path of `sf` on disk so relative `import` / `export ... from` specifiers
   * can be recursively resolved across files.
   */
  filePath?: string
}

const TS_EXTENSIONS = ['.ts', '.tsx', '.mts', '.js', '.jsx', '.mjs'] as const
const JS_EXT_RE = /\.(?:m?js|jsx)$/

function isExistingFile(candidate: string): boolean {
  try {
    return fs.existsSync(candidate) && fs.statSync(candidate).isFile()
  } catch {
    return false
  }
}

export function resolveRelativeTsModule(fromFilePath: string, specifier: string): string | null {
  if (!specifier.startsWith('./') && !specifier.startsWith('../')) return null
  const baseDir = path.dirname(fromFilePath)
  const rawTarget = path.resolve(baseDir, specifier)

  if (JS_EXT_RE.test(rawTarget)) {
    const stripped = rawTarget.replace(JS_EXT_RE, '')
    for (const ext of ['.ts', '.tsx', '.mts'] as const) {
      const candidate = `${stripped}${ext}`
      if (isExistingFile(candidate)) return candidate
    }
  }

  if (isExistingFile(rawTarget)) return rawTarget

  for (const ext of TS_EXTENSIONS) {
    const candidate = `${rawTarget}${ext}`
    if (isExistingFile(candidate)) return candidate
  }

  for (const ext of TS_EXTENSIONS) {
    const indexCandidate = path.join(rawTarget, `index${ext}`)
    if (isExistingFile(indexCandidate)) return indexCandidate
  }

  return null
}

function createSourceFileFromDisk(absPath: string): ts.SourceFile {
  const content = fs.readFileSync(absPath, 'utf8')
  const kind = absPath.endsWith('.tsx')
    ? ts.ScriptKind.TSX
    : absPath.endsWith('.jsx')
      ? ts.ScriptKind.JSX
      : absPath.endsWith('.js') || absPath.endsWith('.mjs')
        ? ts.ScriptKind.JS
        : ts.ScriptKind.TS
  return ts.createSourceFile(absPath, content, ts.ScriptTarget.Latest, true, kind)
}

function unwrapExpression(expr: ts.Expression): ts.Expression {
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

function getPropertyKeyName(name: ts.PropertyName): string | null {
  if (ts.isIdentifier(name) || ts.isStringLiteral(name) || ts.isNoSubstitutionTemplateLiteral(name)) {
    return name.text
  }
  if (ts.isNumericLiteral(name)) {
    return name.text
  }
  return null
}

type ImportRef = { kind: 'named'; specifier: string; exportName: string } | { kind: 'namespace'; specifier: string }

interface ModuleStaticIndex {
  fileKey: string
  filePath: string | null
  localBindings: Map<string, ts.Expression>
  importBindings: Map<string, ImportRef>
  exportedExprs: Map<string, ts.Expression>
  reExports: Map<string, ImportRef>
  exportAllSpecifiers: string[]
  defaultExport: ts.Expression | null
}

interface EvaluationContext {
  fileCache: Map<string, ModuleStaticIndex>
  activeEvalKeys: Set<string>
}

function indexSourceFile(sf: ts.SourceFile, filePath: string | null): ModuleStaticIndex {
  const localBindings = new Map<string, ts.Expression>()
  const importBindings = new Map<string, ImportRef>()
  const exportedExprs = new Map<string, ts.Expression>()
  const reExports = new Map<string, ImportRef>()
  const exportAllSpecifiers: string[] = []
  let defaultExport: ts.Expression | null = null

  for (const stmt of sf.statements) {
    if (ts.isImportDeclaration(stmt) && ts.isStringLiteral(stmt.moduleSpecifier) && stmt.importClause) {
      if (stmt.importClause.isTypeOnly) continue
      const specifier = stmt.moduleSpecifier.text
      if (stmt.importClause.name) {
        importBindings.set(stmt.importClause.name.text, {
          kind: 'named',
          specifier,
          exportName: 'default',
        })
      }
      const namedBindings = stmt.importClause.namedBindings
      if (namedBindings) {
        if (ts.isNamespaceImport(namedBindings)) {
          importBindings.set(namedBindings.name.text, { kind: 'namespace', specifier })
        } else if (ts.isNamedImports(namedBindings)) {
          for (const spec of namedBindings.elements) {
            if (spec.isTypeOnly) continue
            const importedName = spec.propertyName ? spec.propertyName.text : spec.name.text
            importBindings.set(spec.name.text, {
              kind: 'named',
              specifier,
              exportName: importedName,
            })
          }
        }
      }
    } else if (ts.isVariableStatement(stmt)) {
      const isExported = Boolean(stmt.modifiers?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword))
      for (const decl of stmt.declarationList.declarations) {
        if (ts.isIdentifier(decl.name) && decl.initializer) {
          localBindings.set(decl.name.text, decl.initializer)
          if (isExported) {
            exportedExprs.set(decl.name.text, decl.initializer)
          }
        }
      }
    } else if (ts.isExportAssignment(stmt) && !stmt.isExportEquals) {
      defaultExport = stmt.expression
    } else if (ts.isExportDeclaration(stmt) && !stmt.isTypeOnly) {
      const fromSpecifier =
        stmt.moduleSpecifier && ts.isStringLiteral(stmt.moduleSpecifier) ? stmt.moduleSpecifier.text : null
      if (!stmt.exportClause) {
        if (fromSpecifier) exportAllSpecifiers.push(fromSpecifier)
      } else if (ts.isNamespaceExport(stmt.exportClause)) {
        if (fromSpecifier) {
          reExports.set(stmt.exportClause.name.text, { kind: 'namespace', specifier: fromSpecifier })
        }
      } else if (ts.isNamedExports(stmt.exportClause)) {
        for (const spec of stmt.exportClause.elements) {
          if (spec.isTypeOnly) continue
          const localName = spec.propertyName ? spec.propertyName.text : spec.name.text
          const pubName = spec.name.text
          if (fromSpecifier) {
            reExports.set(pubName, { kind: 'named', specifier: fromSpecifier, exportName: localName })
          } else {
            const bound = localBindings.get(localName)
            if (bound) {
              exportedExprs.set(pubName, bound)
            } else {
              const imported = importBindings.get(localName)
              if (imported) reExports.set(pubName, imported)
            }
          }
        }
      }
    }
  }

  return {
    fileKey: filePath ?? sf.fileName,
    filePath,
    localBindings,
    importBindings,
    exportedExprs,
    reExports,
    exportAllSpecifiers,
    defaultExport,
  }
}

function loadModuleIndex(absPath: string, ctx: EvaluationContext): ModuleStaticIndex | null {
  const normalized = path.resolve(absPath)
  const cached = ctx.fileCache.get(normalized)
  if (cached) return cached
  if (!isExistingFile(normalized)) return null
  const sf = createSourceFileFromDisk(normalized)
  const indexed = indexSourceFile(sf, normalized)
  ctx.fileCache.set(normalized, indexed)
  return indexed
}

function resolveImportRef(mod: ModuleStaticIndex, ref: ImportRef, ctx: EvaluationContext): unknown {
  if (!mod.filePath) return undefined
  const targetPath = resolveRelativeTsModule(mod.filePath, ref.specifier)
  if (!targetPath) return undefined
  const targetMod = loadModuleIndex(targetPath, ctx)
  if (!targetMod) return undefined
  if (ref.kind === 'namespace') {
    return evaluateModuleNamespace(targetMod, ctx)
  }
  return evaluateModuleExport(targetMod, ref.exportName, ctx)
}

function evaluateModuleNamespace(mod: ModuleStaticIndex, ctx: EvaluationContext): Record<string, unknown> | undefined {
  const guardKey = `${mod.fileKey}::*`
  if (ctx.activeEvalKeys.has(guardKey)) return undefined
  ctx.activeEvalKeys.add(guardKey)
  try {
    const out: Record<string, unknown> = {}
    for (const specifier of mod.exportAllSpecifiers) {
      if (!mod.filePath) continue
      const targetPath = resolveRelativeTsModule(mod.filePath, specifier)
      if (!targetPath) continue
      const targetMod = loadModuleIndex(targetPath, ctx)
      if (!targetMod) continue
      const subNs = evaluateModuleNamespace(targetMod, ctx)
      if (subNs) {
        for (const [k, v] of Object.entries(subNs)) {
          if (k !== 'default') out[k] = v
        }
      }
    }
    for (const [name] of mod.exportedExprs) {
      const val = evaluateModuleExport(mod, name, ctx)
      if (val !== undefined) out[name] = val
    }
    for (const [name] of mod.reExports) {
      const val = evaluateModuleExport(mod, name, ctx)
      if (val !== undefined) out[name] = val
    }
    if (mod.defaultExport) {
      const val = evaluateModuleExport(mod, 'default', ctx)
      if (val !== undefined) out.default = val
    }
    return out
  } finally {
    ctx.activeEvalKeys.delete(guardKey)
  }
}

function evaluateModuleExport(mod: ModuleStaticIndex, exportName: string, ctx: EvaluationContext): unknown {
  const guardKey = `${mod.fileKey}::export:${exportName}`
  if (ctx.activeEvalKeys.has(guardKey)) return undefined
  ctx.activeEvalKeys.add(guardKey)
  try {
    const directExpr = mod.exportedExprs.get(exportName)
    if (directExpr) {
      return evaluateStaticExpression(directExpr, mod, ctx)
    }
    const reExport = mod.reExports.get(exportName)
    if (reExport) {
      return resolveImportRef(mod, reExport, ctx)
    }
    if (exportName === 'default' && mod.defaultExport) {
      return evaluateStaticExpression(mod.defaultExport, mod, ctx)
    }
    if (exportName !== 'default' && mod.filePath) {
      for (const specifier of mod.exportAllSpecifiers) {
        const targetPath = resolveRelativeTsModule(mod.filePath, specifier)
        if (!targetPath) continue
        const targetMod = loadModuleIndex(targetPath, ctx)
        if (!targetMod) continue
        const val = evaluateModuleExport(targetMod, exportName, ctx)
        if (val !== undefined) return val
      }
    }
    return undefined
  } finally {
    ctx.activeEvalKeys.delete(guardKey)
  }
}

function evaluateStaticExpression(rawExpr: ts.Expression, mod: ModuleStaticIndex, ctx: EvaluationContext): unknown {
  const expr = unwrapExpression(rawExpr)

  if (ts.isStringLiteral(expr) || ts.isNoSubstitutionTemplateLiteral(expr)) {
    return expr.text
  }
  if (ts.isNumericLiteral(expr)) {
    return Number(expr.text)
  }
  if (expr.kind === ts.SyntaxKind.TrueKeyword) return true
  if (expr.kind === ts.SyntaxKind.FalseKeyword) return false
  if (expr.kind === ts.SyntaxKind.NullKeyword) return null

  if (ts.isBinaryExpression(expr) && expr.operatorToken.kind === ts.SyntaxKind.PlusToken) {
    const left = evaluateStaticExpression(expr.left, mod, ctx)
    const right = evaluateStaticExpression(expr.right, mod, ctx)
    if (typeof left === 'string' && typeof right === 'string') {
      return left + right
    }
    return undefined
  }

  if (ts.isIdentifier(expr)) {
    const name = expr.text
    const localTarget = mod.localBindings.get(name)
    if (localTarget) {
      const guardKey = `${mod.fileKey}::local:${name}`
      if (ctx.activeEvalKeys.has(guardKey)) return undefined
      ctx.activeEvalKeys.add(guardKey)
      try {
        return evaluateStaticExpression(localTarget, mod, ctx)
      } finally {
        ctx.activeEvalKeys.delete(guardKey)
      }
    }
    const importRef = mod.importBindings.get(name)
    if (importRef) {
      return resolveImportRef(mod, importRef, ctx)
    }
    return undefined
  }

  if (ts.isPropertyAccessExpression(expr)) {
    const target = evaluateStaticExpression(expr.expression, mod, ctx)
    if (target && typeof target === 'object' && !Array.isArray(target)) {
      return (target as Record<string, unknown>)[expr.name.text]
    }
    return undefined
  }

  if (ts.isArrayLiteralExpression(expr)) {
    const result: unknown[] = []
    for (const el of expr.elements) {
      if (ts.isSpreadElement(el)) {
        const spread = evaluateStaticExpression(el.expression, mod, ctx)
        if (Array.isArray(spread)) result.push(...spread)
      } else {
        result.push(evaluateStaticExpression(el, mod, ctx))
      }
    }
    return result
  }

  if (ts.isObjectLiteralExpression(expr)) {
    const obj: Record<string, unknown> = {}
    for (const prop of expr.properties) {
      if (ts.isPropertyAssignment(prop)) {
        const key = getPropertyKeyName(prop.name)
        if (key === null) continue
        const val = evaluateStaticExpression(prop.initializer, mod, ctx)
        if (val !== undefined) obj[key] = val
      } else if (ts.isShorthandPropertyAssignment(prop)) {
        const val = evaluateStaticExpression(prop.name, mod, ctx)
        if (val !== undefined) obj[prop.name.text] = val
      } else if (ts.isSpreadAssignment(prop)) {
        const spreadVal = evaluateStaticExpression(prop.expression, mod, ctx)
        if (spreadVal && typeof spreadVal === 'object' && !Array.isArray(spreadVal)) {
          Object.assign(obj, spreadVal as Record<string, unknown>)
        }
      }
    }
    return obj
  }

  return undefined
}

/**
 * Statically extracts an exported object literal from a TypeScript/JavaScript source file
 * using the TypeScript AST — recursively resolving relative static `import` / `export`
 * bindings and spread properties with cycle protection and no dynamic `import()` required.
 */
export function extractStaticObjectLiteral(
  sf: ts.SourceFile,
  exportName?: string,
  options: ExtractStaticObjectOptions = {},
): Record<string, unknown> | null {
  const resolvedPath = options.filePath ? path.resolve(options.filePath) : null
  const rootMod = indexSourceFile(sf, resolvedPath)
  const ctx: EvaluationContext = {
    fileCache: new Map(),
    activeEvalKeys: new Set(),
  }
  if (resolvedPath) {
    ctx.fileCache.set(resolvedPath, rootMod)
  }

  let evaluated: unknown
  if (exportName) {
    evaluated = evaluateModuleExport(rootMod, exportName, ctx)
  } else {
    const firstExportName =
      rootMod.exportedExprs.keys().next().value ??
      rootMod.reExports.keys().next().value ??
      (rootMod.defaultExport ? 'default' : undefined)
    if (firstExportName) {
      evaluated = evaluateModuleExport(rootMod, firstExportName, ctx)
    } else if (rootMod.exportAllSpecifiers.length > 0) {
      evaluated = evaluateModuleNamespace(rootMod, ctx)
    }
  }

  if (evaluated && typeof evaluated === 'object' && !Array.isArray(evaluated)) {
    return evaluated as Record<string, unknown>
  }
  return null
}
