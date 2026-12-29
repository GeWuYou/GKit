import { createRequire } from 'node:module'
import type * as CssTreeTypes from 'css-tree'
import { stripCssComments } from './shared.js'

export type CssTreeModule = typeof CssTreeTypes

export interface ParsedCssDeclaration {
  property: string
  value: string
  line: number
}

export interface ParsedCssRule {
  selectors: string[]
  declarations: ParsedCssDeclaration[]
  line: number
}

let cachedCssTree: CssTreeModule | null | undefined

/**
 * Gracefully loads optional peer dependency `css-tree` if available in the consumer environment.
 * Returns `null` when unavailable so callers can fall back cleanly without crashing.
 */
export function loadOptionalCssTree(): CssTreeModule | null {
  if (cachedCssTree !== undefined) return cachedCssTree
  try {
    const req = createRequire(import.meta.url)
    cachedCssTree = req('css-tree') as CssTreeModule
  } catch {
    cachedCssTree = null
  }
  return cachedCssTree
}

function lineAtOffset(source: string, offset: number): number {
  let line = 1
  for (let i = 0; i < offset && i < source.length; i += 1) {
    if (source.charCodeAt(i) === 10) line += 1
  }
  return line
}

function fallbackParseCssRules(cssText: string): ParsedCssRule[] {
  const cleaned = stripCssComments(cssText)
  const rules: ParsedCssRule[] = []
  const ruleRe = /([^{}@][^{}]*)\{([^{}]*)\}/g
  let match: RegExpExecArray | null
  while ((match = ruleRe.exec(cleaned)) !== null) {
    const prelude = match[1].trim()
    const body = match[2]
    if (!prelude || prelude.startsWith('@')) continue
    const selectors = prelude
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
    const ruleLine = lineAtOffset(cleaned, match.index)
    const declarations: ParsedCssDeclaration[] = []
    const bodyStart = match.index + match[0].indexOf('{') + 1
    const declRe = /([a-zA-Z0-9_-]+)\s*:\s*([^;]+);?/g
    let dm: RegExpExecArray | null
    while ((dm = declRe.exec(body)) !== null) {
      declarations.push({
        property: dm[1].trim(),
        value: dm[2].trim(),
        line: lineAtOffset(cleaned, bodyStart + dm.index),
      })
    }
    rules.push({ selectors, declarations, line: ruleLine })
  }
  return rules
}

/**
 * Parses CSS style rules using `css-tree` when installed, or falls back to a comment-stripped
 * structural rule scanner when `css-tree` is not present.
 */
export function parseCssRules(cssText: string, fileLabel = 'styles.css'): ParsedCssRule[] {
  const csstree = loadOptionalCssTree()
  if (!csstree) {
    return fallbackParseCssRules(cssText)
  }

  const ast = csstree.parse(cssText, { filename: fileLabel, positions: true })
  const rules: ParsedCssRule[] = []

  csstree.walk(ast, {
    visit: 'Rule',
    enter(node) {
      if (node.type !== 'Rule' || node.prelude.type !== 'SelectorList') return
      const selectors = csstree
        .generate(node.prelude)
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
      const declarations: ParsedCssDeclaration[] = []
      csstree.walk(node.block, {
        visit: 'Declaration',
        enter(decl) {
          if (decl.type === 'Declaration') {
            declarations.push({
              property: decl.property,
              value: csstree.generate(decl.value).trim(),
              line: decl.loc?.start.line ?? node.loc?.start.line ?? 1,
            })
          }
        },
      })
      rules.push({
        selectors,
        declarations,
        line: node.loc?.start.line ?? 1,
      })
    },
  })

  return rules
}
