export interface TruncateGraphemesOptions {
  /** Ellipsis suffix appended when truncation occurs. Defaults to `'…'`. */
  readonly ellipsis?: string
  /** Optional BCP-47 locale forwarded to `Intl.Segmenter`. */
  readonly locale?: string
}

interface GraphemeSegmenterLike {
  segment(input: string): Iterable<{ segment: string }>
}

interface IntlWithSegmenter {
  Segmenter?: new (locale?: string, options?: { granularity: 'grapheme' }) => GraphemeSegmenterLike
}

function splitGraphemes(text: string, locale?: string): string[] {
  if (!text) return []
  const SegmenterCtor = (Intl as unknown as IntlWithSegmenter).Segmenter
  if (typeof SegmenterCtor === 'function') {
    const segmenter = new SegmenterCtor(locale, { granularity: 'grapheme' })
    const out: string[] = []
    for (const seg of segmenter.segment(text)) {
      out.push(seg.segment)
    }
    return out
  }
  return Array.from(text)
}

/**
 * Counts user-perceived grapheme clusters without splitting emoji, ZWJ sequences,
 * or combining diacritical marks.
 */
export function countGraphemes(text: string, locale?: string): number {
  return splitGraphemes(text, locale).length
}

/**
 * Truncates `text` to at most `maxGraphemes` user-perceived grapheme clusters
 * (including the ellipsis suffix when truncated) without breaking emoji or ZWJ sequences.
 */
export function truncateGraphemes(text: string, maxGraphemes: number, options: TruncateGraphemesOptions = {}): string {
  const limit = Math.max(0, Math.floor(maxGraphemes))
  if (limit === 0 || !text) return ''

  const clusters = splitGraphemes(text, options.locale)
  if (clusters.length <= limit) return text

  const ellipsis = options.ellipsis ?? '…'
  const ellipsisLen = splitGraphemes(ellipsis, options.locale).length
  if (ellipsisLen >= limit) {
    return clusters.slice(0, limit).join('')
  }
  return `${clusters.slice(0, limit - ellipsisLen).join('')}${ellipsis}`
}
