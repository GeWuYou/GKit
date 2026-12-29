import { useMemo, useState, type ReactNode } from 'react'
import { Check, ChevronDown, Copy, Search, X } from 'lucide-react'
import { useCopyWithFeedback } from '../../hooks/useCopyWithFeedback.js'
import { cn } from '../../lib/cn.js'
import { formatUiMessage, useWorkbenchUi } from '../../provider/WorkbenchUiProvider.js'
import { AppScrollArea } from './AppScrollArea.js'
import { Button } from './Button.js'
import { Input } from './Controls.js'

export interface AnsiSegment {
  readonly text: string
  readonly className?: string
}

// OSC sequences: ESC ] ... (BEL or ST)
const ANSI_OSC_RE = new RegExp(
  `${String.fromCharCode(0x1b)}\\][^${String.fromCharCode(0x07)}${String.fromCharCode(0x1b)}]*(?:${String.fromCharCode(0x07)}|${String.fromCharCode(0x1b)}\\\\)`,
  'g',
)
// Non-SGR CSI sequences: ESC [ params intermediates final-byte (excluding 'm')
const ANSI_NON_SGR_CSI_RE = new RegExp(`${String.fromCharCode(0x1b)}\\[[0-9:;<=>?]*[ -/]*[@-ln-~]`, 'g')
// Any CSI sequence (including SGR)
const ANSI_ALL_CSI_RE = new RegExp(`${String.fromCharCode(0x1b)}\\[[0-9:;<=>?]*[ -/]*[@-~]`, 'g')
// Two-byte ESC sequences (e.g. ESC ( B, ESC =, ESC >)
const ANSI_ESC_OTHER_RE = new RegExp(`${String.fromCharCode(0x1b)}(?:\\([A-Za-z0-9]|[@-Z\\\\-_])`, 'g')
// SGR sequence: ESC [ <codes> m
const ANSI_SGR_RE = new RegExp(`${String.fromCharCode(0x1b)}\\[([0-9;]*)m`, 'g')

interface SgrStyleState {
  color?: string
  bold?: boolean
  dim?: boolean
  italic?: boolean
  underline?: boolean
}

function stripNonSgrEscapes(raw: string): string {
  return raw.replace(ANSI_OSC_RE, '').replace(ANSI_NON_SGR_CSI_RE, '').replace(ANSI_ESC_OTHER_RE, '')
}

/**
 * Strips all ANSI SGR, CSI, OSC (hyperlinks/titles), and 2-byte ESC sequences from raw log text.
 */
export function stripAnsi(raw: string): string {
  if (!raw) return ''
  return raw.replace(ANSI_OSC_RE, '').replace(ANSI_ALL_CSI_RE, '').replace(ANSI_ESC_OTHER_RE, '')
}

function mapSgrCodes(codes: readonly number[], prev: SgrStyleState): SgrStyleState {
  if (codes.length === 0) return {}
  const next: SgrStyleState = { ...prev }
  for (let i = 0; i < codes.length; i += 1) {
    const code = codes[i]!
    if (code === 0) {
      next.color = undefined
      next.bold = false
      next.dim = false
      next.italic = false
      next.underline = false
    } else if (code === 1) {
      next.bold = true
    } else if (code === 2) {
      next.dim = true
    } else if (code === 3) {
      next.italic = true
    } else if (code === 4) {
      next.underline = true
    } else if (code === 22) {
      next.bold = false
      next.dim = false
    } else if (code === 23) {
      next.italic = false
    } else if (code === 24) {
      next.underline = false
    } else if (code === 30 || code === 90) {
      next.color = 'text-[var(--app-fg-muted)]'
    } else if (code === 31 || code === 91) {
      next.color = 'text-[var(--app-danger)]'
    } else if (code === 32 || code === 92) {
      next.color = 'text-[var(--app-success)]'
    } else if (code === 33 || code === 93) {
      next.color = 'text-[var(--app-warning)]'
    } else if (code === 34 || code === 94 || code === 36 || code === 96) {
      next.color = 'text-[var(--app-info)]'
    } else if (code === 35 || code === 95) {
      next.color = 'text-[var(--app-primary-text)]'
    } else if (code === 37 || code === 97) {
      next.color = 'text-[var(--app-fg)]'
    } else if (code === 39) {
      next.color = undefined
    } else if (code === 38 || code === 48) {
      // Skip extended 256-color (5;n) or truecolor (2;r;g;b) arguments cleanly
      const mode = codes[i + 1]
      if (mode === 5) i += 2
      else if (mode === 2) i += 4
    }
  }
  return next
}

function buildSegmentClass(style: SgrStyleState): string | undefined {
  return (
    cn(
      style.color,
      style.bold && 'font-semibold',
      style.dim && 'opacity-70',
      style.italic && 'italic',
      style.underline && 'underline',
    ) || undefined
  )
}

/**
 * Parses ANSI log text into semantic design-token segments while stripping OSC hyperlinks,
 * cursor-control CSI codes, and stray escape sequences so nothing leaks into rendered output.
 */
export function parseAnsiSegments(raw: string): AnsiSegment[] {
  if (!raw) return []
  const cleaned = stripNonSgrEscapes(raw)
  const segments: AnsiSegment[] = []
  let style: SgrStyleState = {}
  let lastIdx = 0

  ANSI_SGR_RE.lastIndex = 0
  let match: RegExpExecArray | null
  while ((match = ANSI_SGR_RE.exec(cleaned)) !== null) {
    if (match.index > lastIdx) {
      segments.push({
        text: cleaned.slice(lastIdx, match.index),
        className: buildSegmentClass(style),
      })
    }
    const codes = match[1]
      ? match[1]
          .split(';')
          .map((n) => (n === '' ? 0 : Number.parseInt(n, 10)))
          .filter((n) => !Number.isNaN(n))
      : [0]
    style = mapSgrCodes(codes, style)
    lastIdx = ANSI_SGR_RE.lastIndex
  }

  if (lastIdx < cleaned.length) {
    segments.push({
      text: cleaned.slice(lastIdx),
      className: buildSegmentClass(style),
    })
  }
  return segments
}

interface ParsedLogLine {
  readonly lineNumber: number
  readonly plainText: string
  readonly segments: readonly AnsiSegment[]
}

function parseLogLines(raw: string): ParsedLogLine[] {
  if (!raw) return []
  const normalized = stripNonSgrEscapes(raw).replace(/\r\n/g, '\n')
  const rawLines = normalized.split('\n')
  let style: SgrStyleState = {}

  return rawLines.map((line, index) => {
    const segments: AnsiSegment[] = []
    let plainText = ''
    let lastIdx = 0
    ANSI_SGR_RE.lastIndex = 0
    let match: RegExpExecArray | null
    while ((match = ANSI_SGR_RE.exec(line)) !== null) {
      if (match.index > lastIdx) {
        const chunk = line.slice(lastIdx, match.index)
        plainText += chunk
        segments.push({ text: chunk, className: buildSegmentClass(style) })
      }
      const codes = match[1]
        ? match[1]
            .split(';')
            .map((n) => (n === '' ? 0 : Number.parseInt(n, 10)))
            .filter((n) => !Number.isNaN(n))
        : [0]
      style = mapSgrCodes(codes, style)
      lastIdx = ANSI_SGR_RE.lastIndex
    }
    if (lastIdx < line.length) {
      const chunk = line.slice(lastIdx)
      plainText += chunk
      segments.push({ text: chunk, className: buildSegmentClass(style) })
    }
    return {
      lineNumber: index + 1,
      plainText,
      segments,
    }
  })
}

export interface AppAnsiLogViewerProps {
  /** Raw log text potentially containing ANSI SGR/CSI/OSC escape sequences. */
  content: string
  /** Optional header title (e.g. step or job name). */
  title?: ReactNode
  /** Optional status badge displayed next to the title. */
  badge?: ReactNode
  /** Optional extra header actions (e.g. external log link). */
  actions?: ReactNode
  /** Enable expand/collapse toggle. Defaults to `true`. */
  collapsible?: boolean
  /** Initial expanded state when `collapsible` is true. Defaults to `true`. */
  defaultExpanded?: boolean
  /** Enable built-in line search input. Defaults to `true`. */
  searchable?: boolean
  /** Enable plain-text copy button (copies ANSI-stripped text). Defaults to `true`. */
  copyable?: boolean
  /** Display 1-based line numbers alongside log lines. Defaults to `false`. */
  showLineNumbers?: boolean
  /** Tailwind max-height class applied to the `<AppScrollArea>` viewport. Defaults to `'max-h-72'`. */
  maxHeightClassName?: string
  /** Custom empty-state text. */
  emptyText?: string
  onCopySuccess?: (plainText: string) => void
  onCopyError?: () => void
  testId?: string
  className?: string
}

/**
 * Token-mapped ANSI log viewer with OSC/CSI stripping, plain-text clipboard copy,
 * inline line filtering, optional line numbers, and a collapsible `<AppScrollArea>` viewport.
 */
export function AppAnsiLogViewer({
  content,
  title,
  badge,
  actions,
  collapsible = true,
  defaultExpanded = true,
  searchable = true,
  copyable = true,
  showLineNumbers = false,
  maxHeightClassName = 'max-h-72',
  emptyText,
  onCopySuccess,
  onCopyError,
  testId = 'ansi-log-viewer',
  className,
}: AppAnsiLogViewerProps) {
  const { messages } = useWorkbenchUi()
  const t = messages.ansiLog
  const [expanded, setExpanded] = useState(collapsible ? defaultExpanded : true)
  const [searchQuery, setSearchQuery] = useState('')

  const plainText = useMemo(() => stripAnsi(content).replace(/\r\n/g, '\n'), [content])
  const lines = useMemo(() => parseLogLines(content), [content])

  const normalizedQuery = searchQuery.trim().toLowerCase()
  const filteredLines = useMemo(() => {
    if (!normalizedQuery) return lines
    return lines.filter((line) => line.plainText.toLowerCase().includes(normalizedQuery))
  }, [lines, normalizedQuery])

  const { copiedKey, copy } = useCopyWithFeedback({
    onSuccess: () => onCopySuccess?.(plainText),
    onError: () => onCopyError?.(),
  })
  const copied = copiedKey === 'ansi-log'

  const showHeader = Boolean(title || badge || actions || copyable || collapsible)
  const isExpanded = collapsible ? expanded : true

  return (
    <div
      data-testid={testId}
      className={cn(
        'flex flex-col gap-2 rounded-xl border border-[var(--app-border)] bg-[var(--app-surface-muted)]/40 p-2.5',
        className,
      )}
    >
      {showHeader && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex min-w-0 flex-wrap items-center gap-1.5">
            {title && <span className="break-all font-mono text-xs font-semibold text-[var(--app-fg)]">{title}</span>}
            {badge}
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            {actions}
            {copyable && plainText.length > 0 && (
              <Button
                type="button"
                variant="ghost"
                size="iconSm"
                aria-label={copied ? t.copied : t.copyLogs}
                data-testid={`${testId}-copy`}
                onClick={() => void copy('ansi-log', plainText)}
              >
                {copied ? (
                  <Check className="h-3.5 w-3.5 text-[var(--app-success)]" aria-hidden="true" />
                ) : (
                  <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                )}
              </Button>
            )}
            {collapsible && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                aria-expanded={expanded}
                data-testid={`${testId}-toggle`}
                onClick={() => setExpanded((prev) => !prev)}
              >
                <ChevronDown
                  className={cn(
                    'h-3.5 w-3.5 transition-transform duration-[var(--app-motion-ui)]',
                    expanded && 'rotate-180',
                  )}
                  aria-hidden="true"
                />
                <span>{expanded ? t.hideLogs : t.showLogs}</span>
              </Button>
            )}
          </div>
        </div>
      )}

      {isExpanded && (
        <div className="space-y-2">
          {searchable && lines.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative min-w-[12rem] flex-1">
                <Search
                  className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--app-fg-faint)]"
                  aria-hidden="true"
                />
                <Input
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={t.searchPlaceholder}
                  aria-label={t.searchPlaceholder}
                  data-testid={`${testId}-search`}
                  className="h-8 pl-8 pr-8 text-xs"
                />
                {searchQuery && (
                  <button
                    type="button"
                    aria-label={messages.common.clear}
                    onClick={() => setSearchQuery('')}
                    className="absolute right-1.5 top-1/2 inline-flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-md text-[var(--app-fg-muted)] hover:bg-[var(--app-surface-hover)] hover:text-[var(--app-fg)] cursor-pointer"
                  >
                    <X className="h-3 w-3" aria-hidden="true" />
                  </button>
                )}
              </div>
              {normalizedQuery && (
                <span
                  data-testid={`${testId}-match-count`}
                  className="shrink-0 font-mono text-[11px] tabular-nums text-[var(--app-fg-muted)]"
                >
                  {formatUiMessage(t.matchCount, { matched: filteredLines.length, total: lines.length })}
                </span>
              )}
            </div>
          )}

          <AppScrollArea
            type="hover"
            className="rounded-lg border border-[var(--app-border)] bg-[var(--app-surface)]"
            viewportClassName={maxHeightClassName}
          >
            <pre
              data-testid={`${testId}-pre`}
              className="m-0 p-2.5 font-mono text-xs leading-relaxed text-[var(--app-fg-muted)] whitespace-pre-wrap break-all"
            >
              {lines.length === 0 ? (
                <span className="text-[var(--app-fg-faint)]">{emptyText ?? t.empty}</span>
              ) : filteredLines.length === 0 ? (
                <span className="text-[var(--app-fg-faint)]">{t.noMatches}</span>
              ) : (
                filteredLines.map((line) => (
                  <span key={line.lineNumber} className="block">
                    {showLineNumbers && (
                      <span
                        aria-hidden="true"
                        className="mr-3 inline-block w-8 select-none text-right tabular-nums text-[var(--app-fg-faint)]"
                      >
                        {line.lineNumber}
                      </span>
                    )}
                    {line.segments.length > 0
                      ? line.segments.map((seg, idx) => (
                          <span key={idx} className={seg.className}>
                            {seg.text}
                          </span>
                        ))
                      : '\u200b'}
                  </span>
                ))
              )}
            </pre>
          </AppScrollArea>
        </div>
      )}
    </div>
  )
}
