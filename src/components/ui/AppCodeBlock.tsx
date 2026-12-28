import { useCallback, useEffect } from 'react'
import { Check, Copy } from 'lucide-react'
import { useCopyWithFeedback } from '../../hooks/useCopyWithFeedback.js'
import { cn } from '../../lib/cn.js'
import { useWorkbenchUi } from '../../provider/WorkbenchUiProvider.js'
import { AppHorizontalScroll } from './AppHorizontalScroll.js'
import { Button } from './Button.js'
import { Tooltip } from './Controls.js'

export interface AppCodeBlockProps {
  code: string
  label?: string
  /** Keep single-line code/CLI commands horizontally scrollable instead of wrapping. */
  scrollable?: boolean
  copyLabel?: string
  onCopied?: () => void
  className?: string
}

/**
 * Plain monospace code/CLI presentation ported from Aruhaia's MarkdownCodeBlock,
 * with accessible corner copy action and polite live-region feedback.
 */
export function AppCodeBlock({ code, label, scrollable = false, copyLabel, onCopied, className }: AppCodeBlockProps) {
  const { messages } = useWorkbenchUi()
  const { copiedKey, copy, reset } = useCopyWithFeedback()
  const isCopied = copiedKey === code
  const resolvedCopyLabel = copyLabel ?? messages.codeBlock.copyCode

  useEffect(() => {
    reset()
  }, [code, reset])

  const handleCopy = useCallback(async () => {
    const ok = await copy(code, code)
    if (ok) onCopied?.()
  }, [code, copy, onCopied])

  return (
    <div
      className={cn(
        'relative min-w-0 rounded-xl border border-[var(--app-border)] bg-[var(--app-surface-muted)]/75',
        className,
      )}
    >
      {label && (
        <div className="flex items-center justify-between gap-2 border-b border-[var(--app-border)] px-3 py-1.5">
          <span className="truncate font-mono text-[11px] font-medium text-[var(--app-fg-muted)]">{label}</span>
        </div>
      )}
      <div className="relative flex items-center gap-2 p-2.5 pr-11">
        {scrollable ? (
          <AppHorizontalScroll className="min-w-0 flex-1" trackClassName="p-0">
            <pre className="m-0 font-mono text-xs leading-relaxed whitespace-nowrap text-[var(--app-fg)]">
              <code>{code}</code>
            </pre>
          </AppHorizontalScroll>
        ) : (
          <pre className="m-0 min-w-0 flex-1 font-mono text-xs leading-relaxed whitespace-pre-wrap [overflow-wrap:anywhere] text-[var(--app-fg)]">
            <code>{code}</code>
          </pre>
        )}

        <div className="absolute top-1.5 right-1.5">
          <span role="status" aria-live="polite" className="sr-only">
            {isCopied ? messages.codeBlock.copied : ''}
          </span>
          <Tooltip content={isCopied ? messages.common.copied : resolvedCopyLabel} side="top">
            <Button
              type="button"
              variant="ghost"
              size="iconSm"
              aria-label={resolvedCopyLabel}
              onClick={() => void handleCopy()}
            >
              {isCopied ? (
                <Check className="h-3.5 w-3.5 text-[var(--app-success)]" aria-hidden="true" />
              ) : (
                <Copy className="h-3.5 w-3.5" aria-hidden="true" />
              )}
            </Button>
          </Tooltip>
        </div>
      </div>
    </div>
  )
}
