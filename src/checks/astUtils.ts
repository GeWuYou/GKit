import ts from 'typescript'

export function createTsSourceFile(relPath: string, content: string): ts.SourceFile {
  const kind = relPath.endsWith('.tsx')
    ? ts.ScriptKind.TSX
    : relPath.endsWith('.jsx')
      ? ts.ScriptKind.JSX
      : relPath.endsWith('.js') || relPath.endsWith('.mjs')
        ? ts.ScriptKind.JS
        : ts.ScriptKind.TS
  return ts.createSourceFile(relPath, content, ts.ScriptTarget.Latest, true, kind)
}

export function lineOfNode(sf: ts.SourceFile, node: ts.Node): number {
  return sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1
}

export function getJsxTagName(tag: ts.JsxTagNameExpression): string {
  if (ts.isIdentifier(tag)) return tag.text
  if (ts.isPropertyAccessExpression(tag)) return tag.getText()
  return ''
}

export function getJsxAttribute(attributes: ts.JsxAttributes, name: string): ts.JsxAttribute | undefined {
  for (const prop of attributes.properties) {
    if (ts.isJsxAttribute(prop) && ts.isIdentifier(prop.name) && prop.name.text === name) {
      return prop
    }
  }
  return undefined
}

export function getStaticStringLiteral(node: ts.Node | undefined): string | null {
  if (!node) return null
  if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) {
    return node.text
  }
  if (ts.isParenthesizedExpression(node) || ts.isAsExpression(node) || ts.isSatisfiesExpression(node)) {
    return getStaticStringLiteral(node.expression)
  }
  return null
}

/**
 * Recursively extracts all static string fragments from an expression used for class names
 * (supports string literals, template literals, ternaries, logical expressions, arrays,
 * object-map keys in `clsx`/`cn`, and nested helper calls like `cn(...)`, `clsx(...)`, `twMerge(...)`).
 */
export function extractStringFragmentsFromExpression(expr: ts.Expression, out: string[] = []): string[] {
  if (
    ts.isParenthesizedExpression(expr) ||
    ts.isAsExpression(expr) ||
    ts.isSatisfiesExpression(expr) ||
    ts.isNonNullExpression(expr) ||
    ts.isTypeAssertionExpression(expr)
  ) {
    return extractStringFragmentsFromExpression(expr.expression, out)
  }

  if (ts.isStringLiteral(expr) || ts.isNoSubstitutionTemplateLiteral(expr)) {
    out.push(expr.text)
    return out
  }

  if (ts.isTemplateExpression(expr)) {
    if (expr.head.text) out.push(expr.head.text)
    for (const span of expr.templateSpans) {
      extractStringFragmentsFromExpression(span.expression, out)
      if (span.literal.text) out.push(span.literal.text)
    }
    return out
  }

  if (ts.isConditionalExpression(expr)) {
    extractStringFragmentsFromExpression(expr.whenTrue, out)
    extractStringFragmentsFromExpression(expr.whenFalse, out)
    return out
  }

  if (ts.isBinaryExpression(expr)) {
    const op = expr.operatorToken.kind
    if (op === ts.SyntaxKind.AmpersandAmpersandToken) {
      extractStringFragmentsFromExpression(expr.right, out)
    } else if (
      op === ts.SyntaxKind.BarBarToken ||
      op === ts.SyntaxKind.QuestionQuestionToken ||
      op === ts.SyntaxKind.PlusToken
    ) {
      extractStringFragmentsFromExpression(expr.left, out)
      extractStringFragmentsFromExpression(expr.right, out)
    }
    return out
  }

  if (ts.isArrayLiteralExpression(expr)) {
    for (const el of expr.elements) {
      if (ts.isSpreadElement(el)) {
        extractStringFragmentsFromExpression(el.expression, out)
      } else {
        extractStringFragmentsFromExpression(el, out)
      }
    }
    return out
  }

  if (ts.isObjectLiteralExpression(expr)) {
    for (const prop of expr.properties) {
      if (ts.isPropertyAssignment(prop)) {
        if (ts.isStringLiteral(prop.name) || ts.isNoSubstitutionTemplateLiteral(prop.name)) {
          out.push(prop.name.text)
        } else if (ts.isIdentifier(prop.name)) {
          out.push(prop.name.text)
        } else if (ts.isComputedPropertyName(prop.name)) {
          extractStringFragmentsFromExpression(prop.name.expression, out)
        }
      } else if (ts.isShorthandPropertyAssignment(prop)) {
        out.push(prop.name.text)
      }
    }
    return out
  }

  if (ts.isCallExpression(expr)) {
    for (const arg of expr.arguments) {
      if (ts.isSpreadElement(arg)) {
        extractStringFragmentsFromExpression(arg.expression, out)
      } else {
        extractStringFragmentsFromExpression(arg, out)
      }
    }
    return out
  }

  return out
}

export function extractAttributeStringFragments(attr: ts.JsxAttribute): string[] {
  if (!attr.initializer) return []
  if (ts.isStringLiteral(attr.initializer)) return [attr.initializer.text]
  if (ts.isJsxExpression(attr.initializer) && attr.initializer.expression) {
    return extractStringFragmentsFromExpression(attr.initializer.expression)
  }
  return []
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

function evaluateStaticValue(
  rawExpr: ts.Expression,
  bindings: ReadonlyMap<string, ts.Expression>,
  seen: Set<string>,
): unknown {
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
    const left = evaluateStaticValue(expr.left, bindings, seen)
    const right = evaluateStaticValue(expr.right, bindings, seen)
    if (typeof left === 'string' && typeof right === 'string') {
      return left + right
    }
    return undefined
  }

  if (ts.isIdentifier(expr)) {
    const target = bindings.get(expr.text)
    if (!target || seen.has(expr.text)) return undefined
    seen.add(expr.text)
    const val = evaluateStaticValue(target, bindings, seen)
    seen.delete(expr.text)
    return val
  }

  if (ts.isArrayLiteralExpression(expr)) {
    return expr.elements.map((el) => (ts.isSpreadElement(el) ? undefined : evaluateStaticValue(el, bindings, seen)))
  }

  if (ts.isObjectLiteralExpression(expr)) {
    const obj: Record<string, unknown> = {}
    for (const prop of expr.properties) {
      if (ts.isPropertyAssignment(prop)) {
        const key = getPropertyKeyName(prop.name)
        if (key === null) continue
        const val = evaluateStaticValue(prop.initializer, bindings, seen)
        if (val !== undefined) obj[key] = val
      } else if (ts.isShorthandPropertyAssignment(prop)) {
        const val = evaluateStaticValue(prop.name, bindings, seen)
        if (val !== undefined) obj[prop.name.text] = val
      } else if (ts.isSpreadAssignment(prop)) {
        const spreadVal = evaluateStaticValue(prop.expression, bindings, seen)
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
 * using the TypeScript AST — no dynamic `import()` or TS runtime loader required.
 */
export function extractStaticObjectLiteral(sf: ts.SourceFile, exportName?: string): Record<string, unknown> | null {
  const bindings = new Map<string, ts.Expression>()
  const exported = new Map<string, ts.Expression>()
  let defaultExport: ts.Expression | null = null

  for (const stmt of sf.statements) {
    if (ts.isVariableStatement(stmt)) {
      const isExported = Boolean(stmt.modifiers?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword))
      for (const decl of stmt.declarationList.declarations) {
        if (ts.isIdentifier(decl.name) && decl.initializer) {
          bindings.set(decl.name.text, decl.initializer)
          if (isExported) {
            exported.set(decl.name.text, decl.initializer)
          }
        }
      }
    } else if (ts.isExportAssignment(stmt) && !stmt.isExportEquals) {
      defaultExport = stmt.expression
    } else if (ts.isExportDeclaration(stmt) && stmt.exportClause && ts.isNamedExports(stmt.exportClause)) {
      for (const spec of stmt.exportClause.elements) {
        const localName = spec.propertyName ? spec.propertyName.text : spec.name.text
        const pubName = spec.name.text
        const bound = bindings.get(localName)
        if (bound) {
          exported.set(pubName, bound)
        }
      }
    }
  }

  let candidate: ts.Expression | undefined
  if (exportName) {
    candidate = exported.get(exportName) ?? (exportName === 'default' && defaultExport ? defaultExport : undefined)
  } else {
    candidate = exported.values().next().value ?? defaultExport ?? undefined
  }

  if (!candidate) return null
  const evaluated = evaluateStaticValue(candidate, bindings, new Set())
  if (evaluated && typeof evaluated === 'object' && !Array.isArray(evaluated)) {
    return evaluated as Record<string, unknown>
  }
  return null
}
