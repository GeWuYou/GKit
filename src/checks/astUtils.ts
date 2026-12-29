import ts from 'typescript'

export {
  extractStaticObjectLiteral,
  resolveRelativeTsModule,
  type ExtractStaticObjectOptions,
} from './staticObjectAst.js'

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
