export type MarkdownTableAlignment = 'left' | 'center' | 'right' | null

export type MarkdownInlineNode =
  | { type: 'text'; value: string }
  | { type: 'code'; value: string }
  | { type: 'strong'; children: MarkdownInlineNode[] }
  | { type: 'em'; children: MarkdownInlineNode[] }
  | { type: 'del'; children: MarkdownInlineNode[] }
  | { type: 'link'; href: string; external: boolean; children: MarkdownInlineNode[] }

export type MarkdownBlockNode =
  | { type: 'heading'; level: 1 | 2 | 3 | 4 | 5 | 6; inlines: MarkdownInlineNode[] }
  | { type: 'paragraph'; inlines: MarkdownInlineNode[] }
  | { type: 'list'; ordered: boolean; items: MarkdownInlineNode[][] }
  | { type: 'code'; language: string; content: string }
  | { type: 'blockquote'; blocks: MarkdownBlockNode[] }
  | { type: 'hr' }
  | {
      type: 'table'
      headers: MarkdownInlineNode[][]
      alignments: MarkdownTableAlignment[]
      rows: MarkdownInlineNode[][][]
    }

const HEADING_RE = /^(#{1,6})\s+(.+?)\s*#*$/
const HR_RE = /^(?:-{3,}|\*{3,}|_{3,})$/
const FENCE_RE = /^```([A-Za-z0-9_.+-]*)\s*$/
const UNORDERED_ITEM_RE = /^[-*+]\s+(.*)$/
const ORDERED_ITEM_RE = /^\d+\.\s+(.*)$/
const TABLE_SEP_CELL_RE = /^:?-{3,}:?$/

function stripControlChars(input: string): string {
  let out = ''
  for (let i = 0; i < input.length; i += 1) {
    const code = input.charCodeAt(i)
    if (code >= 0x20 && code !== 0x7f) {
      out += input[i]
    }
  }
  return out
}

/**
 * Strictly validates link hrefs against the allowed protocol set:
 * `http:`, `https:`, `mailto:`, same-page `#` fragments, and root-relative `/` paths (not `//`).
 */
export function resolveSafeMarkdownHref(rawHref: string): { href: string; external: boolean } | null {
  const cleaned = stripControlChars(rawHref).trim()
  if (!cleaned || cleaned.length > 2048) return null
  if (cleaned.startsWith('#')) {
    return { href: cleaned, external: false }
  }
  if (cleaned.startsWith('/') && !cleaned.startsWith('//')) {
    return { href: cleaned, external: false }
  }
  try {
    const parsed = new URL(cleaned)
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return { href: parsed.href, external: true }
    }
    if (parsed.protocol === 'mailto:') {
      return { href: parsed.href, external: false }
    }
    return null
  } catch {
    return null
  }
}

export function parseMarkdownInlines(input: string): MarkdownInlineNode[] {
  const nodes: MarkdownInlineNode[] = []
  let plain = ''
  let i = 0

  const flush = () => {
    if (plain.length > 0) {
      nodes.push({ type: 'text', value: plain })
      plain = ''
    }
  }

  while (i < input.length) {
    const ch = input[i]

    // Backslash escape for punctuation
    if (ch === '\\' && i + 1 < input.length && /[\\`*_{}[\]()#+\-.!~|]/.test(input[i + 1]!)) {
      plain += input[i + 1]
      i += 2
      continue
    }

    // Inline code
    if (ch === '`') {
      const end = input.indexOf('`', i + 1)
      if (end > i + 1) {
        flush()
        nodes.push({ type: 'code', value: input.slice(i + 1, end) })
        i = end + 1
        continue
      }
    }

    // Markdown link: [label](href)
    if (ch === '[') {
      const closeBracket = input.indexOf(']', i + 1)
      if (closeBracket > i + 1 && input[closeBracket + 1] === '(') {
        const closeParen = input.indexOf(')', closeBracket + 2)
        if (closeParen > closeBracket + 2) {
          const labelText = input.slice(i + 1, closeBracket)
          const rawHref = input.slice(closeBracket + 2, closeParen)
          const safe = resolveSafeMarkdownHref(rawHref)
          flush()
          const children = parseMarkdownInlines(labelText)
          if (safe) {
            nodes.push({ type: 'link', href: safe.href, external: safe.external, children })
          } else {
            nodes.push(...children)
          }
          i = closeParen + 1
          continue
        }
      }
    }

    // Bold **text** or __text__
    if ((ch === '*' && input[i + 1] === '*') || (ch === '_' && input[i + 1] === '_')) {
      const marker = ch + ch
      const end = input.indexOf(marker, i + 2)
      if (end > i + 2) {
        flush()
        nodes.push({ type: 'strong', children: parseMarkdownInlines(input.slice(i + 2, end)) })
        i = end + 2
        continue
      }
    }

    // Strikethrough ~~text~~
    if (ch === '~' && input[i + 1] === '~') {
      const end = input.indexOf('~~', i + 2)
      if (end > i + 2) {
        flush()
        nodes.push({ type: 'del', children: parseMarkdownInlines(input.slice(i + 2, end)) })
        i = end + 2
        continue
      }
    }

    // Italic *text* or _text_
    if (ch === '*' || ch === '_') {
      const end = input.indexOf(ch, i + 1)
      if (end > i + 1 && input[i + 1] !== ' ' && input[end - 1] !== ' ') {
        flush()
        nodes.push({ type: 'em', children: parseMarkdownInlines(input.slice(i + 1, end)) })
        i = end + 1
        continue
      }
    }

    plain += ch
    i += 1
  }

  flush()
  return nodes
}

function splitTableRow(line: string): string[] {
  const trimmed = line.trim().replace(/^\|/, '').replace(/\|$/, '')
  return trimmed.split('|').map((cell) => cell.trim())
}

function parseTableSeparator(line: string): MarkdownTableAlignment[] | null {
  if (!line.includes('|')) return null
  const cells = splitTableRow(line)
  if (cells.length === 0) return null
  const alignments: MarkdownTableAlignment[] = []
  for (const cell of cells) {
    if (!TABLE_SEP_CELL_RE.test(cell)) return null
    const left = cell.startsWith(':')
    const right = cell.endsWith(':')
    if (left && right) alignments.push('center')
    else if (right) alignments.push('right')
    else if (left) alignments.push('left')
    else alignments.push(null)
  }
  return alignments
}

function isBlockStarter(line: string, nextLine?: string): boolean {
  const trimmed = line.trim()
  if (!trimmed) return true
  if (FENCE_RE.test(trimmed)) return true
  if (HEADING_RE.test(trimmed)) return true
  if (HR_RE.test(trimmed)) return true
  if (trimmed.startsWith('>')) return true
  if (UNORDERED_ITEM_RE.test(trimmed) || ORDERED_ITEM_RE.test(trimmed)) return true
  if (trimmed.includes('|') && nextLine && parseTableSeparator(nextLine) !== null) return true
  return false
}

/**
 * Pure TypeScript Markdown AST parser supporting headings, paragraphs, lists,
 * fenced code blocks, blockquotes, horizontal rules, inline formatting, safe links,
 * and GFM pipe tables — with zero HTML string injection.
 */
export function parseMarkdownAst(source: string): MarkdownBlockNode[] {
  const lines = source.replace(/\r\n?/g, '\n').split('\n')
  const blocks: MarkdownBlockNode[] = []
  let i = 0

  while (i < lines.length) {
    const rawLine = lines[i]!
    const trimmed = rawLine.trim()

    if (!trimmed) {
      i += 1
      continue
    }

    // Fenced code block
    const fenceMatch = FENCE_RE.exec(trimmed)
    if (fenceMatch) {
      const language = fenceMatch[1] ?? ''
      const codeLines: string[] = []
      i += 1
      while (i < lines.length && !lines[i]!.trim().startsWith('```')) {
        codeLines.push(lines[i]!)
        i += 1
      }
      if (i < lines.length) i += 1
      blocks.push({ type: 'code', language, content: codeLines.join('\n') })
      continue
    }

    // Horizontal rule
    if (HR_RE.test(trimmed)) {
      blocks.push({ type: 'hr' })
      i += 1
      continue
    }

    // Heading
    const headingMatch = HEADING_RE.exec(trimmed)
    if (headingMatch) {
      const level = headingMatch[1]!.length as 1 | 2 | 3 | 4 | 5 | 6
      blocks.push({ type: 'heading', level, inlines: parseMarkdownInlines(headingMatch[2]!) })
      i += 1
      continue
    }

    // Blockquote
    if (trimmed.startsWith('>')) {
      const quoteLines: string[] = []
      while (i < lines.length && lines[i]!.trim().startsWith('>')) {
        quoteLines.push(lines[i]!.trim().replace(/^>\s?/, ''))
        i += 1
      }
      blocks.push({ type: 'blockquote', blocks: parseMarkdownAst(quoteLines.join('\n')) })
      continue
    }

    // GFM Table
    if (trimmed.includes('|') && i + 1 < lines.length) {
      const alignments = parseTableSeparator(lines[i + 1]!)
      if (alignments) {
        const headerCells = splitTableRow(trimmed)
        if (headerCells.length === alignments.length) {
          const headers = headerCells.map((cell) => parseMarkdownInlines(cell))
          const rows: MarkdownInlineNode[][][] = []
          i += 2
          while (i < lines.length && lines[i]!.trim().includes('|') && lines[i]!.trim().length > 0) {
            const cells = splitTableRow(lines[i]!)
            const normalizedCells = alignments.map((_, idx) => parseMarkdownInlines(cells[idx] ?? ''))
            rows.push(normalizedCells)
            i += 1
          }
          blocks.push({ type: 'table', headers, alignments, rows })
          continue
        }
      }
    }

    // Unordered list
    if (UNORDERED_ITEM_RE.test(trimmed)) {
      const items: MarkdownInlineNode[][] = []
      while (i < lines.length) {
        const match = UNORDERED_ITEM_RE.exec(lines[i]!.trim())
        if (!match) break
        items.push(parseMarkdownInlines(match[1]!))
        i += 1
      }
      blocks.push({ type: 'list', ordered: false, items })
      continue
    }

    // Ordered list
    if (ORDERED_ITEM_RE.test(trimmed)) {
      const items: MarkdownInlineNode[][] = []
      while (i < lines.length) {
        const match = ORDERED_ITEM_RE.exec(lines[i]!.trim())
        if (!match) break
        items.push(parseMarkdownInlines(match[1]!))
        i += 1
      }
      blocks.push({ type: 'list', ordered: true, items })
      continue
    }

    // Paragraph
    const paragraphLines: string[] = [trimmed]
    i += 1
    while (i < lines.length && !isBlockStarter(lines[i]!, lines[i + 1])) {
      paragraphLines.push(lines[i]!.trim())
      i += 1
    }
    blocks.push({ type: 'paragraph', inlines: parseMarkdownInlines(paragraphLines.join(' ')) })
  }

  return blocks
}
