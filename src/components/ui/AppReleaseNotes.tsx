import { Fragment, useMemo, useState, type ReactNode } from 'react'
import { ChevronDown, ChevronUp, ExternalLink } from 'lucide-react'
import { cn } from '../../lib/cn.js'
import { formatUiMessage, useWorkbenchUi } from '../../provider/WorkbenchUiProvider.js'
import { Button } from './Button.js'

export interface AppReleaseNotesProps {
  /** Raw plain-text / lightweight markdown release notes content. */
  notes?: string | null
  /** Optional external release URL (strictly validated against the `https://` allowlist). */
  releaseUrl?: string | null
  /** Section heading label. Defaults to `messages.releaseUpdate.releaseNotes`. */
  title?: string
  /** External release link label. Defaults to `messages.releaseUpdate.viewRelease`. */
  viewReleaseLabel?: string
  /** Maximum lines shown before rendering the `"+N more lines"` disclosure toggle. Defaults to `12`. */
  maxLines?: number
  defaultExpanded?: boolean
  className?: string
}

export type ReleaseNoteInlineToken =
  | { type: 'text'; value: string }
  | { type: 'bold'; children: readonly ReleaseNoteInlineToken[] }
  | { type: 'link'; label: string; href: string }

const TRAILING_PUNCTUATION_CHARS = new Set(['.', ',', ';', ':', '!', '?', ')', ']', '}', "'", '"'])

const MATCHING_OPEN_BRACKET: Readonly<Record<string, string>> = {
  ')': '(',
  ']': '[',
  '}': '{',
}

/**
 * Validates that a candidate URL uses the strict `https://` protocol allowlist.
 */
export function isSafeHttpsUrl(candidate: string): boolean {
  const trimmed = candidate.trim()
  if (!/^https:\/\//i.test(trimmed)) return false
  try {
    const parsed = new URL(trimmed)
    return parsed.protocol === 'https:' && parsed.hostname.length > 0
  } catch {
    return false
  }
}

function countChar(text: string, ch: string): number {
  let count = 0
  for (let i = 0; i < text.length; i += 1) {
    if (text[i] === ch) count += 1
  }
  return count
}

/**
 * Strips trailing sentence punctuation from a bare URL while preserving balanced parentheses/brackets
 * (e.g. `https://en.wikipedia.org/wiki/Foo_(bar).` -> `https://en.wikipedia.org/wiki/Foo_(bar)` + `.`).
 */
export function splitBareUrlTrailingPunctuation(rawUrl: string): { url: string; trailing: string } {
  let url = rawUrl
  let trailing = ''

  while (url.length > 0) {
    const last = url[url.length - 1]!
    if (!TRAILING_PUNCTUATION_CHARS.has(last)) break

    const matchingOpen = MATCHING_OPEN_BRACKET[last]
    if (matchingOpen) {
      const openCount = countChar(url, matchingOpen)
      const closeCount = countChar(url, last)
      if (closeCount <= openCount) {
        break
      }
    }

    url = url.slice(0, -1)
    trailing = last + trailing
  }

  return { url, trailing }
}

const INLINE_TOKEN_RE = /\[([^\]]+)\]\(([^)\s]+(?:\([^)\s]*\)[^)\s]*)*)\)|\*\*([^*]+)\*\*|(https:\/\/[^\s<>]+)/g

/**
 * Tokenizes a single release-note line into safe plain-React tokens (text, bold, and https links),
 * supporting multiple markdown and bare links per line without `dangerouslySetInnerHTML`.
 */
export function parseReleaseNoteInlineTokens(line: string, allowBold = true): ReleaseNoteInlineToken[] {
  const tokens: ReleaseNoteInlineToken[] = []
  let lastIndex = 0
  const re = new RegExp(INLINE_TOKEN_RE.source, 'g')
  let match: RegExpExecArray | null

  while ((match = re.exec(line)) !== null) {
    if (match.index > lastIndex) {
      tokens.push({ type: 'text', value: line.slice(lastIndex, match.index) })
    }

    const [full, mdLabel, mdUrl, boldText, bareUrl] = match

    if (mdLabel !== undefined && mdUrl !== undefined) {
      if (isSafeHttpsUrl(mdUrl)) {
        tokens.push({ type: 'link', label: mdLabel, href: mdUrl.trim() })
      } else {
        tokens.push({ type: 'text', value: mdLabel })
      }
    } else if (boldText !== undefined) {
      if (allowBold) {
        tokens.push({
          type: 'bold',
          children: parseReleaseNoteInlineTokens(boldText, false),
        })
      } else {
        tokens.push({ type: 'text', value: full })
      }
    } else if (bareUrl !== undefined) {
      const { url, trailing } = splitBareUrlTrailingPunctuation(bareUrl)
      if (isSafeHttpsUrl(url)) {
        tokens.push({ type: 'link', label: url, href: url })
        if (trailing) {
          tokens.push({ type: 'text', value: trailing })
        }
      } else {
        tokens.push({ type: 'text', value: bareUrl })
      }
    }

    lastIndex = match.index + full.length
  }

  if (lastIndex < line.length) {
    tokens.push({ type: 'text', value: line.slice(lastIndex) })
  }

  return tokens
}

function renderInlineTokens(tokens: readonly ReleaseNoteInlineToken[], keyPrefix: string): ReactNode {
  return tokens.map((token, idx) => {
    const key = `${keyPrefix}-${idx}`
    if (token.type === 'text') {
      return <Fragment key={key}>{token.value}</Fragment>
    }
    if (token.type === 'bold') {
      return (
        <strong key={key} className="font-semibold text-[var(--app-fg)]">
          {renderInlineTokens(token.children, key)}
        </strong>
      )
    }
    return (
      <a
        key={key}
        href={token.href}
        target="_blank"
        rel="noopener noreferrer"
        className="text-[var(--app-primary-text)] underline decoration-[var(--app-primary-border)] underline-offset-2 hover:decoration-current break-all"
      >
        {token.label}
      </a>
    )
  })
}

/**
 * Safe plain-React release notes renderer (zero `dangerouslySetInnerHTML`):
 * renders headings, bold spans, multiple markdown & bare `https://` links per line
 * with trailing punctuation stripping, strict `https://` allowlist enforcement,
 * and an explicit `"+N more lines"` / collapse disclosure beyond `maxLines`.
 */
export function AppReleaseNotes({
  notes,
  releaseUrl,
  title,
  viewReleaseLabel,
  maxLines = 12,
  defaultExpanded = false,
  className,
}: AppReleaseNotesProps) {
  const { messages } = useWorkbenchUi()
  const [expanded, setExpanded] = useState(defaultExpanded)

  const lines = useMemo(() => {
    return (notes ?? '')
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line.length > 0)
  }, [notes])

  const safeReleaseUrl = releaseUrl && isSafeHttpsUrl(releaseUrl) ? releaseUrl.trim() : null

  if (lines.length === 0) return null

  const safeLimit = Math.max(1, maxLines)
  const hasOverflow = lines.length > safeLimit
  const visibleLines = expanded || !hasOverflow ? lines : lines.slice(0, safeLimit)
  const hiddenCount = lines.length - safeLimit

  return (
    <div data-slot="release-notes" className={cn('space-y-1.5', className)}>
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-semibold text-[var(--app-fg-muted)]">
          {title ?? messages.releaseUpdate.releaseNotes}
        </span>
        {safeReleaseUrl && (
          <a
            href={safeReleaseUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-xs font-medium text-[var(--app-primary-text)] hover:underline"
          >
            <span>{viewReleaseLabel ?? messages.releaseUpdate.viewRelease}</span>
            <ExternalLink className="h-3 w-3 shrink-0" aria-hidden="true" />
          </a>
        )}
      </div>

      <div className="space-y-1.5 rounded-xl border border-[var(--app-border)] bg-[var(--app-surface-muted)]/55 p-3.5 text-xs leading-relaxed text-[var(--app-fg-muted)]">
        {visibleLines.map((line, index) => {
          const headingMatch = line.match(/^(#{1,6})\s+(.+)$/)
          if (headingMatch) {
            const headingText = headingMatch[2]!
            const tokens = parseReleaseNoteInlineTokens(headingText)
            return (
              <div
                key={index}
                data-line-kind="heading"
                className={cn('font-semibold text-[var(--app-fg)]', index > 0 && 'pt-1.5')}
              >
                {renderInlineTokens(tokens, `h-${index}`)}
              </div>
            )
          }

          const bulletMatch = line.match(/^[-*]\s+(.+)$/)
          if (bulletMatch) {
            const tokens = parseReleaseNoteInlineTokens(bulletMatch[1]!)
            return (
              <div key={index} data-line-kind="bullet" className="flex items-start gap-1.5 break-words">
                <span aria-hidden="true" className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-[var(--app-fg-faint)]" />
                <span className="min-w-0 flex-1">{renderInlineTokens(tokens, `b-${index}`)}</span>
              </div>
            )
          }

          const tokens = parseReleaseNoteInlineTokens(line)
          return (
            <div key={index} data-line-kind="paragraph" className="break-words">
              {renderInlineTokens(tokens, `p-${index}`)}
            </div>
          )
        })}

        {hasOverflow && (
          <div className="pt-1">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              aria-expanded={expanded}
              onClick={() => setExpanded((prev) => !prev)}
              className="h-7 px-2 text-xs text-[var(--app-primary-text)]"
            >
              {expanded ? (
                <>
                  <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{messages.releaseUpdate.showLessLines}</span>
                </>
              ) : (
                <>
                  <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{formatUiMessage(messages.releaseUpdate.showMoreLines, { count: hiddenCount })}</span>
                </>
              )}
            </Button>
          </div>
        )}
      </div>
    </div>
  )
}
