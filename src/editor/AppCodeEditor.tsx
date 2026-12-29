import { useCallback, useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { AlertCircle, AlertTriangle, CheckCircle2 } from 'lucide-react'
import { AppScrollArea } from '../components/ui/AppScrollArea.js'
import { cn } from '../lib/cn.js'
import { formatUiMessage, useWorkbenchUi } from '../provider/WorkbenchUiProvider.js'

export type CodeEditorLanguage = 'json' | 'toml' | 'yaml' | 'text'

export type CodeEditorDiagnosticSeverity = 'error' | 'warning'

export interface CodeEditorDiagnostic {
  readonly severity: CodeEditorDiagnosticSeverity
  readonly line?: number
  readonly message: string
}

export interface AppCodeEditorProps {
  value: string
  onChange?: (next: string) => void
  language?: CodeEditorLanguage
  readOnly?: boolean
  diagnostics?: readonly CodeEditorDiagnostic[]
  lineNumbers?: boolean
  /**
   * Capture `Tab` / `Shift+Tab` for 2-space indentation/outdentation.
   * Includes WCAG 2.1.2 Escape-releases-Tab mode: press `Escape` to let the next `Tab`/`Shift+Tab` leave focus.
   * Defaults to `true`.
   */
  indentWithTab?: boolean
  onSave?: (value: string) => void
  placeholder?: string
  ariaLabel?: string
  maxHeight?: number | string
  minRows?: number
  className?: string
  id?: string
}

function lineNumberAtOffset(source: string, offset: number): number {
  const clamped = Math.max(0, Math.min(offset, source.length))
  let line = 1
  for (let i = 0; i < clamped; i += 1) {
    if (source.charCodeAt(i) === 10) line += 1
  }
  return line
}

/**
 * Validates JSON syntax and extracts a 1-based line number from engine error messages when available.
 */
export function lintJsonSyntax(value: string): CodeEditorDiagnostic[] {
  if (value.trim().length === 0) return []
  try {
    JSON.parse(value)
    return []
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    let line: number | undefined
    const lineMatch = /\bline\s+(\d+)\b/i.exec(message)
    if (lineMatch) {
      const parsed = Number(lineMatch[1])
      if (Number.isFinite(parsed) && parsed >= 1) line = parsed
    } else {
      const posMatch = /\bposition\s+(\d+)\b/i.exec(message)
      if (posMatch) {
        const offset = Number(posMatch[1])
        if (Number.isFinite(offset) && offset >= 0) {
          line = lineNumberAtOffset(value, offset)
        }
      }
    }
    return [{ severity: 'error', ...(line !== undefined ? { line } : {}), message }]
  }
}

function formatCssDimension(value: number | string | undefined): string | undefined {
  if (value === undefined) return undefined
  return typeof value === 'number' ? `${value}px` : value
}

function computeOutdentEdit(
  source: string,
  selectionStart: number,
  selectionEnd: number,
): { next: string; start: number; end: number } | null {
  const lineStart = source.lastIndexOf('\n', Math.max(0, selectionStart - 1)) + 1
  const blockEndIdx = source.indexOf('\n', selectionEnd)
  const blockEnd = blockEndIdx === -1 ? source.length : blockEndIdx
  const block = source.slice(lineStart, blockEnd)
  const blockLines = block.split('\n')

  let changed = false
  let firstLineRemoved = 0
  let totalRemoved = 0

  const outdentedLines = blockLines.map((line, idx) => {
    let remove = 0
    if (line.startsWith('  ')) remove = 2
    else if (line.startsWith(' ') || line.startsWith('\t')) remove = 1
    if (remove > 0) {
      changed = true
      if (idx === 0) firstLineRemoved = remove
      totalRemoved += remove
      return line.slice(remove)
    }
    return line
  })

  if (!changed) return null

  const next = `${source.slice(0, lineStart)}${outdentedLines.join('\n')}${source.slice(blockEnd)}`
  const nextStart = Math.max(lineStart, selectionStart - firstLineRemoved)
  const nextEnd = Math.max(nextStart, selectionEnd - totalRemoved)
  return { next, start: nextStart, end: nextEnd }
}

/**
 * Lightweight, zero-dependency code/config editor with synchronized line-number gutter,
 * built-in JSON syntax validation, external diagnostics bar, WCAG 2.1.2 Escape-releases-Tab
 * 2-space Tab/Shift+Tab indentation, Mod+S save callback, and `<AppScrollArea>` viewport scrolling.
 */
export function AppCodeEditor({
  value,
  onChange,
  language = 'text',
  readOnly = false,
  diagnostics,
  lineNumbers = true,
  indentWithTab = true,
  onSave,
  placeholder,
  ariaLabel,
  maxHeight,
  minRows = 8,
  className,
  id,
}: AppCodeEditorProps) {
  const { messages } = useWorkbenchUi()
  const textareaRef = useRef<HTMLTextAreaElement | null>(null)
  const hintId = useId()
  const [tabFocusReleased, setTabFocusReleased] = useState(false)

  useEffect(() => {
    if (!indentWithTab || readOnly) {
      setTabFocusReleased(false)
    }
  }, [indentWithTab, readOnly])

  const lines = useMemo(() => value.split(/\r?\n/), [value])
  const lineCount = Math.max(1, lines.length)
  const effectiveRows = Math.max(minRows, lineCount)
  const maxCols = useMemo(() => {
    let longest = 40
    for (const line of lines) {
      if (line.length + 2 > longest) longest = line.length + 2
    }
    return longest
  }, [lines])

  const mergedDiagnostics = useMemo<readonly CodeEditorDiagnostic[]>(() => {
    const builtIn = language === 'json' ? lintJsonSyntax(value) : []
    if (!diagnostics || diagnostics.length === 0) return builtIn
    return [...builtIn, ...diagnostics]
  }, [language, value, diagnostics])

  const lineSeverityMap = useMemo(() => {
    const map = new Map<number, CodeEditorDiagnosticSeverity>()
    for (const diag of mergedDiagnostics) {
      if (diag.line === undefined || diag.line < 1) continue
      const existing = map.get(diag.line)
      if (existing === 'error') continue
      map.set(diag.line, diag.severity)
    }
    return map
  }, [mergedDiagnostics])

  const errorCount = useMemo(() => mergedDiagnostics.filter((d) => d.severity === 'error').length, [mergedDiagnostics])
  const warningCount = useMemo(
    () => mergedDiagnostics.filter((d) => d.severity === 'warning').length,
    [mergedDiagnostics],
  )

  const handleKeyDown = useCallback(
    (event: KeyboardEvent<HTMLTextAreaElement>) => {
      if ((event.metaKey || event.ctrlKey) && !event.altKey && event.key.toLowerCase() === 's') {
        event.preventDefault()
        event.stopPropagation()
        onSave?.(value)
        return
      }

      if (event.key === 'Escape' && !event.ctrlKey && !event.metaKey && !event.altKey && !event.shiftKey) {
        if (indentWithTab && !readOnly && !tabFocusReleased) {
          event.stopPropagation()
          setTabFocusReleased(true)
        }
        return
      }

      if (event.key === 'Tab' && !event.ctrlKey && !event.metaKey && !event.altKey) {
        if (readOnly || !indentWithTab || tabFocusReleased) return
        event.preventDefault()
        const target = event.currentTarget
        const start = target.selectionStart ?? value.length
        const end = target.selectionEnd ?? value.length

        if (event.shiftKey) {
          const outdent = computeOutdentEdit(value, start, end)
          if (!outdent) return
          onChange?.(outdent.next)
          queueMicrotask(() => {
            if (textareaRef.current) {
              textareaRef.current.selectionStart = outdent.start
              textareaRef.current.selectionEnd = outdent.end
            }
          })
          return
        }

        const next = `${value.slice(0, start)}  ${value.slice(end)}`
        onChange?.(next)
        const nextCaret = start + 2
        queueMicrotask(() => {
          if (textareaRef.current) {
            textareaRef.current.selectionStart = nextCaret
            textareaRef.current.selectionEnd = nextCaret
          }
        })
        return
      }

      if (tabFocusReleased && event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) {
        setTabFocusReleased(false)
      }
    },
    [indentWithTab, onChange, onSave, readOnly, tabFocusReleased, value],
  )

  const resolvedAriaLabel = ariaLabel ?? messages.editor.codeAriaLabel
  const maxHeightValue = formatCssDimension(maxHeight)
  const summaryText =
    mergedDiagnostics.length > 0
      ? formatUiMessage(messages.editor.diagnosticsSummary, {
          errors: errorCount,
          warnings: warningCount,
        })
      : messages.editor.noDiagnostics

  const summaryToneClass =
    errorCount > 0
      ? 'text-[var(--app-danger)]'
      : warningCount > 0
        ? 'text-[var(--app-warning)]'
        : 'text-[var(--app-success)]'

  return (
    <div
      data-slot="code-editor"
      data-language={language}
      className={cn(
        'flex min-w-0 flex-col overflow-hidden rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)]',
        className,
      )}
    >
      <AppScrollArea
        orientation="both"
        className="min-w-0 flex-1"
        viewportClassName="bg-[var(--app-surface)]"
        style={maxHeightValue ? { maxHeight: maxHeightValue } : undefined}
      >
        <div className="flex min-w-full items-stretch">
          {lineNumbers && (
            <div
              aria-hidden="true"
              data-testid="code-editor-gutter"
              className="shrink-0 select-none border-r border-[var(--app-border)] bg-[var(--app-surface-muted)]/60 py-3 font-mono text-xs leading-6 tabular-nums"
            >
              {Array.from({ length: effectiveRows }, (_, idx) => {
                const lineNum = idx + 1
                const sev = lineSeverityMap.get(lineNum)
                return (
                  <div
                    key={lineNum}
                    data-line-severity={sev}
                    className={cn(
                      'min-w-[3rem] px-3 text-right',
                      sev === 'error'
                        ? 'bg-[var(--app-danger-soft)] font-semibold text-[var(--app-danger)]'
                        : sev === 'warning'
                          ? 'bg-[var(--app-warning-soft)] font-semibold text-[var(--app-warning)]'
                          : 'text-[var(--app-fg-muted)]',
                    )}
                  >
                    {lineNum}
                  </div>
                )
              })}
            </div>
          )}

          <textarea
            ref={textareaRef}
            id={id}
            value={value}
            readOnly={readOnly}
            aria-label={resolvedAriaLabel}
            aria-describedby={indentWithTab && !readOnly ? hintId : undefined}
            aria-invalid={errorCount > 0 || undefined}
            placeholder={placeholder}
            rows={effectiveRows}
            wrap="off"
            spellCheck={false}
            autoCapitalize="off"
            autoComplete="off"
            autoCorrect="off"
            onChange={(e) => {
              if (tabFocusReleased) setTabFocusReleased(false)
              onChange?.(e.target.value)
            }}
            onBlur={() => {
              if (tabFocusReleased) setTabFocusReleased(false)
            }}
            onKeyDown={handleKeyDown}
            style={{
              height: `calc(${effectiveRows} * 1.5rem + 1.5rem)`,
              minWidth: `${maxCols}ch`,
            }}
            className={cn(
              'block flex-1 resize-none overflow-hidden bg-transparent px-3 py-3 font-mono text-xs leading-6 text-[var(--app-fg)] placeholder:text-[var(--app-fg-faint)] focus-visible:outline-none',
              readOnly && 'cursor-default text-[var(--app-fg-muted)]',
            )}
          />
        </div>
      </AppScrollArea>

      <div
        data-testid="code-editor-diagnostics-bar"
        className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--app-border)] bg-[var(--app-surface-muted)]/70 px-3 py-1.5 text-xs"
      >
        <div className={cn('inline-flex items-center gap-1.5 font-medium tabular-nums', summaryToneClass)}>
          {errorCount > 0 ? (
            <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          ) : warningCount > 0 ? (
            <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          ) : (
            <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          )}
          <span role="status" aria-live="polite">
            {summaryText}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {indentWithTab && !readOnly && (
            <span
              id={hintId}
              data-testid="code-editor-tab-hint"
              data-tab-released={tabFocusReleased ? 'true' : 'false'}
              role={tabFocusReleased ? 'status' : undefined}
              aria-live={tabFocusReleased ? 'polite' : undefined}
              className={cn(
                'text-[11px]',
                tabFocusReleased ? 'font-medium text-[var(--app-primary-text)]' : 'text-[var(--app-fg-muted)]',
              )}
            >
              {tabFocusReleased ? messages.editor.tabEscapeActive : messages.editor.tabIndentHint}
            </span>
          )}
          <span className="font-mono text-[11px] uppercase tracking-wide text-[var(--app-fg-muted)]">{language}</span>
        </div>
      </div>

      {mergedDiagnostics.length > 0 && (
        <ul
          data-testid="code-editor-diagnostics-list"
          className="divide-y divide-[var(--app-border)] border-t border-[var(--app-border)] bg-[var(--app-surface)]"
        >
          {mergedDiagnostics.map((diag, idx) => (
            <li
              key={`${diag.severity}-${diag.line ?? 'none'}-${idx}`}
              className={cn(
                'flex items-start gap-2 px-3 py-1.5 text-xs',
                diag.severity === 'error'
                  ? 'bg-[var(--app-danger-soft)] text-[var(--app-danger)]'
                  : 'bg-[var(--app-warning-soft)] text-[var(--app-warning)]',
              )}
            >
              {diag.severity === 'error' ? (
                <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              ) : (
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              )}
              <div className="min-w-0 flex-1 break-words">
                {diag.line !== undefined && (
                  <span className="mr-1.5 font-mono font-semibold tabular-nums">
                    {formatUiMessage(messages.editor.lineNumber, { line: diag.line })}:
                  </span>
                )}
                <span>{diag.message}</span>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
