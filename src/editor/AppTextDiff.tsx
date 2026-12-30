import { useMemo, useState } from 'react'
import { AppScrollArea } from '../components/ui/AppScrollArea.js'
import { AppSegmentedControl } from '../components/ui/AppSegmentedControl.js'
import { Badge } from '../components/ui/Badge.js'
import { cn } from '../lib/cn.js'
import { formatUiMessage, useWorkbenchUi } from '../provider/WorkbenchUiProvider.js'
import { buildSplitDiffRows, computeLineDiff, type DiffLine } from './diffEngine.js'

export type TextDiffMode = 'unified' | 'split'

export interface AppTextDiffProps {
  before: string
  after: string
  mode?: TextDiffMode
  defaultMode?: TextDiffMode
  onModeChange?: (mode: TextDiffMode) => void
  beforeLabel?: string
  afterLabel?: string
  contextLines?: number
  maxHeight?: number | string
  className?: string
}

function formatCssDimension(value: number | string | undefined): string | undefined {
  if (value === undefined) return undefined
  return typeof value === 'number' ? `${value}px` : value
}

function lineSurfaceClass(type: DiffLine['type'] | undefined): string {
  if (type === 'added') return 'bg-[var(--app-success-soft)] text-[var(--app-success)]'
  if (type === 'removed') return 'bg-[var(--app-danger-soft)] text-[var(--app-danger)]'
  return 'text-[var(--app-fg)]'
}

function lineMarker(type: DiffLine['type'] | undefined): string {
  if (type === 'added') return '+'
  if (type === 'removed') return '-'
  return ' '
}

/**
 * Pure-TS line diff viewer supporting unified and side-by-side split views,
 * line numbers, localized summary badges, optional context hunk collapsing,
 * and `<AppScrollArea orientation="both">` viewport scrolling.
 */
export function AppTextDiff({
  before,
  after,
  mode,
  defaultMode = 'unified',
  onModeChange,
  beforeLabel,
  afterLabel,
  contextLines,
  maxHeight,
  className,
}: AppTextDiffProps) {
  const { messages } = useWorkbenchUi()
  const [internalMode, setInternalMode] = useState<TextDiffMode>(defaultMode)
  const activeMode = mode ?? internalMode
  const showModeSwitcher = mode === undefined || onModeChange !== undefined

  const handleModeChange = (next: TextDiffMode) => {
    if (mode === undefined) setInternalMode(next)
    onModeChange?.(next)
  }

  const diff = useMemo(() => computeLineDiff(before, after, contextLines), [before, after, contextLines])
  const splitRows = useMemo(
    () => (activeMode === 'split' ? buildSplitDiffRows(diff.entries) : []),
    [activeMode, diff.entries],
  )

  const resolvedBeforeLabel = beforeLabel ?? messages.editor.diffBefore
  const resolvedAfterLabel = afterLabel ?? messages.editor.diffAfter
  const maxHeightValue = formatCssDimension(maxHeight)

  const modeOptions = useMemo(
    () => [
      { value: 'unified' as const, label: messages.editor.diffUnified },
      { value: 'split' as const, label: messages.editor.diffSplit },
    ],
    [messages.editor.diffSplit, messages.editor.diffUnified],
  )

  return (
    <div
      data-slot="text-diff"
      data-diff-mode={activeMode}
      className={cn(
        'flex min-w-0 flex-col overflow-hidden rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)]',
        className,
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--app-border)] bg-[var(--app-surface-muted)]/70 px-3 py-2">
        <div className="flex flex-wrap items-center gap-1.5" data-testid="text-diff-summary">
          <Badge variant="success">{formatUiMessage(messages.editor.diffAdded, { count: diff.addedCount })}</Badge>
          <Badge variant="danger">{formatUiMessage(messages.editor.diffRemoved, { count: diff.removedCount })}</Badge>
          <Badge variant="neutral">
            {formatUiMessage(messages.editor.diffUnchanged, { count: diff.unchangedCount })}
          </Badge>
        </div>

        {showModeSwitcher && (
          <AppSegmentedControl
            size="xs"
            value={activeMode}
            onValueChange={handleModeChange}
            options={modeOptions}
            ariaLabel={`${messages.editor.diffUnified} / ${messages.editor.diffSplit}`}
          />
        )}
      </div>

      {!diff.hasChanges ? (
        <div data-testid="text-diff-no-changes" className="px-4 py-6 text-center text-xs text-[var(--app-fg-muted)]">
          {messages.editor.diffNoChanges}
        </div>
      ) : (
        <AppScrollArea
          orientation="both"
          viewportTabIndex={0}
          className="min-w-0 flex-1"
          viewportStyle={maxHeightValue ? { maxHeight: maxHeightValue } : undefined}
        >
          {activeMode === 'unified' ? (
            <div className="min-w-max font-mono text-xs leading-6">
              <div className="flex items-center gap-2 border-b border-[var(--app-border)] bg-[var(--app-surface-muted)]/40 px-3 py-1 text-[11px] font-medium text-[var(--app-fg-muted)]">
                <span>{resolvedBeforeLabel}</span>
                <span aria-hidden="true">/</span>
                <span>{resolvedAfterLabel}</span>
              </div>
              {diff.entries.map((entry, idx) => {
                if (entry.type === 'collapsed') {
                  return (
                    <div
                      key={`collapsed-${idx}`}
                      data-testid="text-diff-collapsed"
                      className="border-y border-[var(--app-border)] bg-[var(--app-surface-muted)] px-3 py-1 text-center font-sans text-[11px] text-[var(--app-fg-muted)]"
                    >
                      {formatUiMessage(messages.editor.diffCollapsed, { count: entry.count })}
                    </div>
                  )
                }

                return (
                  <div
                    key={`u-${idx}`}
                    data-diff-line={entry.type}
                    className={cn('flex items-stretch whitespace-pre', lineSurfaceClass(entry.type))}
                  >
                    <span className="w-11 shrink-0 select-none border-r border-[var(--app-border)]/60 px-2 text-right tabular-nums text-[var(--app-fg-muted)]">
                      {entry.beforeLine ?? ''}
                    </span>
                    <span className="w-11 shrink-0 select-none border-r border-[var(--app-border)]/60 px-2 text-right tabular-nums text-[var(--app-fg-muted)]">
                      {entry.afterLine ?? ''}
                    </span>
                    <span className="w-5 shrink-0 select-none text-center font-semibold" aria-hidden="true">
                      {lineMarker(entry.type)}
                    </span>
                    <span className="flex-1 pr-4">{entry.content}</span>
                  </div>
                )
              })}
            </div>
          ) : (
            <div className="min-w-max font-mono text-xs leading-6">
              <div className="grid grid-cols-2 border-b border-[var(--app-border)] bg-[var(--app-surface-muted)]/40 text-[11px] font-medium text-[var(--app-fg-muted)]">
                <div className="border-r border-[var(--app-border)] px-3 py-1">{resolvedBeforeLabel}</div>
                <div className="px-3 py-1">{resolvedAfterLabel}</div>
              </div>
              {splitRows.map((row, idx) => {
                if (row.kind === 'collapsed') {
                  return (
                    <div
                      key={`s-collapsed-${idx}`}
                      data-testid="text-diff-collapsed"
                      className="border-y border-[var(--app-border)] bg-[var(--app-surface-muted)] px-3 py-1 text-center font-sans text-[11px] text-[var(--app-fg-muted)]"
                    >
                      {formatUiMessage(messages.editor.diffCollapsed, { count: row.collapsedCount ?? 0 })}
                    </div>
                  )
                }

                return (
                  <div key={`s-${idx}`} className="grid grid-cols-2">
                    <div
                      data-diff-line={row.left?.type ?? 'empty'}
                      className={cn(
                        'flex items-stretch whitespace-pre border-r border-[var(--app-border)]',
                        row.left ? lineSurfaceClass(row.left.type) : 'bg-[var(--app-surface-muted)]/35',
                      )}
                    >
                      <span className="w-11 shrink-0 select-none border-r border-[var(--app-border)]/60 px-2 text-right tabular-nums text-[var(--app-fg-muted)]">
                        {row.left?.beforeLine ?? ''}
                      </span>
                      <span className="w-5 shrink-0 select-none text-center font-semibold" aria-hidden="true">
                        {row.left ? lineMarker(row.left.type) : ' '}
                      </span>
                      <span className="flex-1 pr-3">{row.left?.content ?? ''}</span>
                    </div>

                    <div
                      data-diff-line={row.right?.type ?? 'empty'}
                      className={cn(
                        'flex items-stretch whitespace-pre',
                        row.right ? lineSurfaceClass(row.right.type) : 'bg-[var(--app-surface-muted)]/35',
                      )}
                    >
                      <span className="w-11 shrink-0 select-none border-r border-[var(--app-border)]/60 px-2 text-right tabular-nums text-[var(--app-fg-muted)]">
                        {row.right?.afterLine ?? ''}
                      </span>
                      <span className="w-5 shrink-0 select-none text-center font-semibold" aria-hidden="true">
                        {row.right ? lineMarker(row.right.type) : ' '}
                      </span>
                      <span className="flex-1 pr-3">{row.right?.content ?? ''}</span>
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </AppScrollArea>
      )}
    </div>
  )
}
