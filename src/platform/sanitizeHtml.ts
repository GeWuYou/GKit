export interface SanitizeRichHtmlOptions {
  /** Allowed lowercase HTML tag names. Defaults to standard rich-text formatting elements. */
  readonly allowTags?: readonly string[]
  /**
   * Allowed attribute names — either a flat list applied to all allowed tags, or a per-tag map
   * (where `'*'` applies globally to every allowed tag).
   */
  readonly allowAttrs?: readonly string[] | Readonly<Record<string, readonly string[]>>
  /** Allowed URL schemes without trailing colon (e.g. `['http', 'https', 'mailto']`). */
  readonly allowProtocols?: readonly string[]
  /** Opt in to preserving `class` attributes on allowed elements. Defaults to `false`. */
  readonly allowClasses?: boolean
  /**
   * Optional allowlist of CSS class name prefixes (e.g. `['prose-', 'language-']`).
   * When provided and non-empty, keeps only class tokens matching at least one prefix.
   */
  readonly allowedClassPrefixes?: readonly string[]
}

const DEFAULT_ALLOW_TAGS: readonly string[] =
  'a abbr b blockquote br caption cite code dd del div dl dt em figcaption figure h1 h2 h3 h4 h5 h6 hr i img ins kbd li mark ol p pre q s small span strong sub sup table tbody td tfoot th thead tr u ul'.split(
    ' ',
  )

const DEFAULT_ALLOW_ATTRS: Readonly<Record<string, readonly string[]>> = {
  '*': ['dir', 'lang'],
  a: ['href', 'target', 'rel'],
  img: ['src', 'alt', 'width', 'height'],
  ol: ['start', 'type'],
  th: ['colspan', 'rowspan', 'scope'],
  td: ['colspan', 'rowspan'],
  code: ['data-language'],
}

const DEFAULT_ALLOW_PROTOCOLS: readonly string[] = ['http', 'https', 'mailto', 'tel']

const VOID_TAGS = new Set('area base br col embed hr img input link meta param source track wbr'.split(' '))

const DROP_SUBTREE_TAGS = new Set(
  'script style iframe object embed svg math template noscript noembed noframes xmp'.split(' '),
)

const RAW_TEXT_DROP_TAGS = new Set(['script', 'style', 'xmp', 'noembed', 'noframes'])

const ALWAYS_FORBIDDEN_ATTRS = new Set(['srcdoc', 'formaction', 'xlink:href'])

const URL_ATTRS = new Set('href src action formaction cite poster background longdesc usemap data'.split(' '))

const NAMED_ENTITIES: Readonly<Record<string, string>> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: '\u00a0',
  colon: ':',
  tab: '\t',
  newline: '\n',
}

function safeFromCodePoint(codePoint: number): string {
  if (!Number.isFinite(codePoint) || codePoint <= 0 || codePoint > 0x10ffff) return ''
  try {
    return String.fromCodePoint(codePoint)
  } catch {
    return ''
  }
}

function decodeHtmlEntitiesOnce(input: string): string {
  return input
    .replace(/&#x([0-9a-f]+);?/gi, (_m, hex: string) => safeFromCodePoint(Number.parseInt(hex, 16)))
    .replace(/&#([0-9]+);?/g, (_m, dec: string) => safeFromCodePoint(Number.parseInt(dec, 10)))
    .replace(/&([a-z]+);/gi, (full, name: string) => {
      const replacement = NAMED_ENTITIES[name.toLowerCase()]
      return replacement !== undefined ? replacement : full
    })
}

function decodeHtmlEntities(input: string): string {
  return decodeHtmlEntitiesOnce(input)
}

function escapeHtmlText(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

function escapeAttrValue(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

function isSafeUrl(rawValue: string, allowedProtocols: ReadonlySet<string>): boolean {
  // Decode up to two passes to catch entity-obfuscated schemes (e.g. java&#x09;script&#58; or &amp;#106;...)
  const decoded = decodeHtmlEntitiesOnce(decodeHtmlEntitiesOnce(rawValue))
  // Strip ASCII whitespace and C0/C1 control characters before protocol inspection
  let compact = ''
  for (let i = 0; i < decoded.length; i += 1) {
    const code = decoded.charCodeAt(i)
    if (code <= 0x20 || (code >= 0x7f && code <= 0x9f)) continue
    compact += decoded[i]
  }
  if (compact.length === 0) return true

  if (compact.startsWith('//')) {
    return allowedProtocols.has('http') || allowedProtocols.has('https')
  }

  const firstDelim = compact.search(/[/?#]/)
  const prefix = firstDelim === -1 ? compact : compact.slice(0, firstDelim)
  const colonIdx = prefix.indexOf(':')
  if (colonIdx !== -1) {
    const scheme = prefix.slice(0, colonIdx).toLowerCase()
    return allowedProtocols.has(scheme)
  }

  return true
}

function mergeRelNoopenerNoreferrer(existingRel: string | undefined): string {
  const tokens: string[] = []
  const seen = new Set<string>()
  const addToken = (tok: string) => {
    const clean = tok.trim()
    if (!clean) return
    const lower = clean.toLowerCase()
    if (seen.has(lower)) return
    seen.add(lower)
    tokens.push(clean)
  }

  if (existingRel) {
    for (const part of existingRel.split(/\s+/)) addToken(part)
  }
  addToken('noopener')
  addToken('noreferrer')
  return tokens.join(' ')
}

function isReadonlyStringArray(value: unknown): value is readonly string[] {
  return Array.isArray(value)
}

function buildAttrAllowChecker(
  allowAttrs: SanitizeRichHtmlOptions['allowAttrs'],
): (tag: string, attrName: string) => boolean {
  if (isReadonlyStringArray(allowAttrs)) {
    const flat = new Set(allowAttrs.map((a) => a.trim().toLowerCase()).filter(Boolean))
    return (_tag, attr) => flat.has(attr)
  }
  const source: Readonly<Record<string, readonly string[]>> = allowAttrs ?? DEFAULT_ALLOW_ATTRS
  const globalSet = new Set((source['*'] ?? []).map((a) => a.trim().toLowerCase()).filter(Boolean))
  const perTag = new Map<string, ReadonlySet<string>>()
  for (const [tag, attrs] of Object.entries(source)) {
    if (tag === '*') continue
    perTag.set(tag.trim().toLowerCase(), new Set(attrs.map((a) => a.trim().toLowerCase()).filter(Boolean)))
  }
  return (tag, attr) => globalSet.has(attr) || Boolean(perTag.get(tag)?.has(attr))
}

interface ParsedTagResult {
  readonly nextIndex: number
  readonly selfClosing: boolean
  readonly attrs: ReadonlyArray<readonly [string, string]>
  readonly invalidAnglePos: number | null
}

function isTagNameChar(ch: string): boolean {
  return /[A-Za-z0-9:-]/.test(ch)
}

function parseAttributes(html: string, startPos: number): ParsedTagResult {
  const attrs: Array<readonly [string, string]> = []
  const seenNames = new Set<string>()
  let pos = startPos
  let selfClosing = false

  while (pos < html.length) {
    while (pos < html.length && /\s/.test(html[pos]!)) pos += 1
    if (pos >= html.length) break

    const ch = html[pos]!
    if (ch === '>') {
      return { nextIndex: pos + 1, selfClosing, attrs, invalidAnglePos: null }
    }
    if (ch === '<') {
      return { nextIndex: pos, selfClosing: false, attrs, invalidAnglePos: pos }
    }
    if (ch === '/') {
      if (html[pos + 1] === '>') {
        return { nextIndex: pos + 2, selfClosing: true, attrs, invalidAnglePos: null }
      }
      pos += 1
      continue
    }

    const nameStart = pos
    while (pos < html.length && !/[\s=/>]/.test(html[pos]!)) {
      if (html[pos] === '<') break
      pos += 1
    }
    const rawName = html.slice(nameStart, pos).toLowerCase()
    if (!rawName) {
      pos += 1
      continue
    }

    while (pos < html.length && /\s/.test(html[pos]!)) pos += 1
    let value = ''
    if (html[pos] === '=') {
      pos += 1
      while (pos < html.length && /\s/.test(html[pos]!)) pos += 1
      if (pos < html.length && (html[pos] === '"' || html[pos] === "'")) {
        const quote = html[pos]!
        pos += 1
        const valStart = pos
        while (pos < html.length && html[pos] !== quote) pos += 1
        value = html.slice(valStart, pos)
        if (pos < html.length && html[pos] === quote) pos += 1
      } else {
        const valStart = pos
        while (pos < html.length && !/[\s>]/.test(html[pos]!)) pos += 1
        value = html.slice(valStart, pos)
        if (value.endsWith('/') && html[pos] === '>') {
          value = value.slice(0, -1)
          selfClosing = true
        }
      }
    }

    if (!seenNames.has(rawName)) {
      seenNames.add(rawName)
      attrs.push([rawName, value])
    }
  }

  return { nextIndex: pos, selfClosing, attrs, invalidAnglePos: null }
}

function filterClassList(rawValue: string, prefixes: readonly string[]): string {
  const tokens = rawValue
    .split(/\s+/)
    .map((tok) => tok.trim())
    .filter((tok) => tok.length > 0 && (prefixes.length === 0 || prefixes.some((prefix) => tok.startsWith(prefix))))
  return tokens.join(' ')
}

function findRawCloseTagEnd(html: string, fromPos: number, tag: string): number {
  const re = new RegExp(`</${tag}(?:[\\s/>]|$)`, 'gi')
  re.lastIndex = fromPos
  const match = re.exec(html)
  if (!match) return html.length
  const closeGt = html.indexOf('>', match.index + 2 + tag.length)
  return closeGt === -1 ? html.length : closeGt + 1
}

/**
 * Deterministic, zero-side-effect allowlist HTML sanitizer.
 *
 * Strips dangerous elements (`<script>`, `<style>`, `<iframe>`, `<object>`, `<embed>`, `<svg>`, `<math>`,
 * `<template>`) along with their contents, strips all `on*` event handlers, `srcdoc`, `formaction`, and
 * unsafe `javascript:`/`vbscript:`/`data:` URLs (after HTML entity decoding and whitespace/control stripping),
 * enforces balanced tags, and injects `rel="noopener noreferrer"` when `target="_blank"`.
 */
export function sanitizeRichHtml(html: string, options: SanitizeRichHtmlOptions = {}): string {
  if (!html) return ''

  const allowedTagSet = new Set(
    (options.allowTags ?? DEFAULT_ALLOW_TAGS)
      .map((t) => t.trim().toLowerCase())
      .filter((t) => t.length > 0 && !DROP_SUBTREE_TAGS.has(t)),
  )
  const isAttrAllowed = buildAttrAllowChecker(options.allowAttrs)
  const classPrefixes = (options.allowedClassPrefixes ?? []).map((p) => p.trim()).filter(Boolean)
  const allowClassesByOption = Boolean(options.allowClasses) || classPrefixes.length > 0
  const allowedProtocols = new Set(
    (options.allowProtocols ?? DEFAULT_ALLOW_PROTOCOLS)
      .map((p) => p.trim().toLowerCase().replace(/:+$/, ''))
      .filter(Boolean),
  )

  const out: string[] = []
  const openStack: string[] = []
  const dropStack: string[] = []
  let i = 0

  while (i < html.length) {
    const lt = html.indexOf('<', i)
    if (lt === -1) {
      if (dropStack.length === 0) {
        out.push(escapeHtmlText(decodeHtmlEntities(html.slice(i))))
      }
      break
    }

    if (lt > i && dropStack.length === 0) {
      out.push(escapeHtmlText(decodeHtmlEntities(html.slice(i, lt))))
    }
    i = lt

    // HTML comments: <!-- ... -->
    if (html.startsWith('<!--', i)) {
      const end = html.indexOf('-->', i + 4)
      i = end === -1 ? html.length : end + 3
      continue
    }

    // CDATA sections: <![CDATA[ ... ]]>
    if (html.slice(i, i + 9).toLowerCase() === '<![cdata[') {
      const end = html.indexOf(']]>', i + 9)
      i = end === -1 ? html.length : end + 3
      continue
    }

    // Declarations / processing instructions: <!...> or <?...>
    const second = html[i + 1]
    if (second === '!' || second === '?') {
      const end = html.indexOf('>', i + 2)
      i = end === -1 ? html.length : end + 1
      continue
    }

    // Closing tags: </tag>
    if (second === '/') {
      let pos = i + 2
      if (pos < html.length && /[A-Za-z]/.test(html[pos]!)) {
        const nameStart = pos
        while (pos < html.length && isTagNameChar(html[pos]!)) pos += 1
        const tag = html.slice(nameStart, pos).toLowerCase()
        const gt = html.indexOf('>', pos)
        const nextLt = html.indexOf('<', pos)
        if (gt === -1 || (nextLt !== -1 && nextLt < gt)) {
          i = nextLt === -1 ? html.length : nextLt
          continue
        }
        i = gt + 1

        if (dropStack.length > 0) {
          const dropIdx = dropStack.lastIndexOf(tag)
          if (dropIdx !== -1) {
            dropStack.length = dropIdx
          }
          continue
        }

        if (allowedTagSet.has(tag) && !VOID_TAGS.has(tag)) {
          const openIdx = openStack.lastIndexOf(tag)
          if (openIdx !== -1) {
            while (openStack.length > openIdx) {
              out.push(`</${openStack.pop()!}>`)
            }
          }
        }
        continue
      }

      const end = html.indexOf('>', i + 2)
      i = end === -1 ? html.length : end + 1
      continue
    }

    // Opening tags: <tag ...>
    if (second && /[A-Za-z]/.test(second)) {
      let pos = i + 1
      const nameStart = pos
      while (pos < html.length && isTagNameChar(html[pos]!)) pos += 1
      const tag = html.slice(nameStart, pos).toLowerCase()

      // Guard against mXSS nested-tag tricks such as `<scr<script>ipt>`
      if (pos < html.length && html[pos] === '<') {
        if (dropStack.length === 0) {
          out.push(escapeHtmlText(html.slice(i, pos)))
        }
        i = pos
        continue
      }

      const parsed = parseAttributes(html, pos)
      if (parsed.invalidAnglePos !== null) {
        if (dropStack.length === 0) {
          out.push(escapeHtmlText(html.slice(i, parsed.invalidAnglePos)))
        }
        i = parsed.invalidAnglePos
        continue
      }
      i = parsed.nextIndex

      if (DROP_SUBTREE_TAGS.has(tag)) {
        if (RAW_TEXT_DROP_TAGS.has(tag)) {
          i = findRawCloseTagEnd(html, i, tag)
        } else if (!VOID_TAGS.has(tag) && !parsed.selfClosing) {
          dropStack.push(tag)
        }
        continue
      }

      if (dropStack.length > 0 || !allowedTagSet.has(tag)) {
        continue
      }

      const keptAttrs = new Map<string, string>()
      for (const [attrName, rawVal] of parsed.attrs) {
        if (attrName.startsWith('on') || ALWAYS_FORBIDDEN_ATTRS.has(attrName)) continue
        const isClassAttr = attrName === 'class'
        if (isClassAttr) {
          if (!allowClassesByOption && !isAttrAllowed(tag, attrName)) continue
          const decodedClass = decodeHtmlEntities(rawVal)
          const filteredClass = filterClassList(decodedClass, classPrefixes)
          if (filteredClass) keptAttrs.set('class', filteredClass)
          continue
        }
        if (!isAttrAllowed(tag, attrName)) continue
        const decodedVal = decodeHtmlEntities(rawVal)
        if (URL_ATTRS.has(attrName) && !isSafeUrl(rawVal, allowedProtocols)) continue
        keptAttrs.set(attrName, decodedVal)
      }

      const targetVal = keptAttrs.get('target')
      if (targetVal && targetVal.trim().toLowerCase() === '_blank') {
        keptAttrs.set('rel', mergeRelNoopenerNoreferrer(keptAttrs.get('rel')))
      }

      let attrString = ''
      for (const [k, v] of keptAttrs) {
        attrString += ` ${k}="${escapeAttrValue(v)}"`
      }
      out.push(`<${tag}${attrString}>`)

      if (!VOID_TAGS.has(tag) && !parsed.selfClosing) {
        openStack.push(tag)
      }
      continue
    }

    // Stray '<' that does not start a valid tag
    if (dropStack.length === 0) {
      out.push('&lt;')
    }
    i += 1
  }

  while (openStack.length > 0) {
    out.push(`</${openStack.pop()!}>`)
  }

  return out.join('')
}
