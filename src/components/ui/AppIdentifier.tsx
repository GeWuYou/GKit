import { useCallback, useEffect, useId, useRef, useState, type FocusEvent } from 'react'
import * as PopoverPrimitive from '@radix-ui/react-popover'
import { Check, Copy } from 'lucide-react'
import { useCopyWithFeedback } from '../../hooks/useCopyWithFeedback.js'
import { cn } from '../../lib/cn.js'
import { useWorkbenchUi } from '../../provider/WorkbenchUiProvider.js'
import { Button } from './Button.js'

export interface AppIdentifierProps {
  value: string
  label: string
  head?: number
  tail?: number
  className?: string
}

export function abbreviateIdentifier(value: string, head = 8, tail = 6): string {
  const safeHead = Math.max(1, head)
  const safeTail = Math.max(1, tail)
  if (value.length > safeHead + safeTail + 1) {
    return `${value.slice(0, safeHead)}…${value.slice(-safeTail)}`
  }
  return value
}

/**
 * Middle-abbreviated technical identifier with interactive Radix Popover inspection
 * and accessible copy-to-clipboard feedback.
 */
export function AppIdentifier({ value, label, head = 8, tail = 6, className }: AppIdentifierProps) {
  const { messages } = useWorkbenchUi()
  const t = messages.identifier

  const [open, setOpen] = useState(false)
  const [copyStatus, setCopyStatus] = useState<'idle' | 'copied' | 'failed'>('idle')
  const hintId = useId()
  const rootRef = useRef<HTMLSpanElement | null>(null)
  const contentRef = useRef<HTMLDivElement | null>(null)
  const openTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const closeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const valueRef = useRef(value)

  useEffect(() => {
    valueRef.current = value
  }, [value])

  const { copiedKey, copy, reset } = useCopyWithFeedback()

  const clearTimers = useCallback(() => {
    if (openTimerRef.current !== null) {
      clearTimeout(openTimerRef.current)
      openTimerRef.current = null
    }
    if (closeTimerRef.current !== null) {
      clearTimeout(closeTimerRef.current)
      closeTimerRef.current = null
    }
  }, [])

  useEffect(() => {
    clearTimers()
    setOpen(false)
    setCopyStatus('idle')
    reset()
  }, [value, clearTimers, reset])

  useEffect(() => clearTimers, [clearTimers])

  const handleMouseEnter = useCallback(() => {
    if (closeTimerRef.current !== null) {
      clearTimeout(closeTimerRef.current)
      closeTimerRef.current = null
    }
    if (open || openTimerRef.current !== null) return
    openTimerRef.current = setTimeout(() => {
      openTimerRef.current = null
      setOpen(true)
    }, 150)
  }, [open])

  const handleMouseLeave = useCallback(() => {
    if (openTimerRef.current !== null) {
      clearTimeout(openTimerRef.current)
      openTimerRef.current = null
    }
    if (!open) return
    closeTimerRef.current = setTimeout(() => {
      closeTimerRef.current = null
      setOpen(false)
    }, 120)
  }, [open])

  const handleFocus = useCallback(() => {
    clearTimers()
    setOpen(true)
  }, [clearTimers])

  const handleBlur = useCallback((event: FocusEvent<HTMLElement>) => {
    const next = event.relatedTarget
    if (!(next instanceof Node) || (!rootRef.current?.contains(next) && !contentRef.current?.contains(next))) {
      setOpen(false)
    }
  }, [])

  const handleOpenChange = useCallback(
    (next: boolean) => {
      clearTimers()
      setOpen(next)
    },
    [clearTimers],
  )

  const handleCopy = useCallback(async () => {
    const targetValue = value
    const ok = await copy(targetValue, targetValue)
    if (valueRef.current !== targetValue) return
    setCopyStatus(ok ? 'copied' : 'failed')
  }, [copy, value])

  const abbreviated = abbreviateIdentifier(value, head, tail)
  const isCopied = copiedKey === value && copyStatus === 'copied'
  const liveMessage = copyStatus === 'copied' ? t.copied : copyStatus === 'failed' ? t.copyFailed : ''

  return (
    <span ref={rootRef} className={cn('inline-grid min-w-0 max-w-full align-middle', className)} onBlur={handleBlur}>
      <PopoverPrimitive.Root open={open} onOpenChange={handleOpenChange}>
        <PopoverPrimitive.Trigger asChild>
          <button
            type="button"
            className="inline-flex max-w-full min-w-0 items-center rounded-md px-1.5 py-0.5 text-left font-mono text-xs text-[var(--app-fg)] underline decoration-dotted decoration-[var(--app-border-strong)] underline-offset-4 transition-colors hover:bg-[var(--app-surface-muted)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--app-ring)] cursor-pointer"
            aria-label={`${label}: ${value}`}
            aria-describedby={hintId}
            aria-haspopup="dialog"
            aria-expanded={open}
            onMouseEnter={handleMouseEnter}
            onMouseLeave={handleMouseLeave}
            onFocus={handleFocus}
            onClick={(e) => {
              e.stopPropagation()
              clearTimers()
              setOpen((prev) => !prev)
            }}
          >
            <code className="block min-w-0 max-w-full truncate font-mono">{abbreviated}</code>
          </button>
        </PopoverPrimitive.Trigger>
        <span id={hintId} className="sr-only">
          {t.view}
        </span>
        <PopoverPrimitive.Portal>
          <PopoverPrimitive.Content
            ref={contentRef}
            side="top"
            align="start"
            sideOffset={6}
            aria-label={label}
            onOpenAutoFocus={(e) => e.preventDefault()}
            onMouseEnter={handleMouseEnter}
            onMouseLeave={handleMouseLeave}
            onFocus={handleFocus}
            onBlur={handleBlur}
            className="z-[var(--app-z-popover)] w-72 max-w-[min(24rem,calc(100vw-2rem))] rounded-xl border border-[var(--app-border)] bg-[var(--app-surface-raised)] p-3 text-xs text-[var(--app-fg)] shadow-[var(--app-shadow-floating)] focus:outline-none app-popover-motion"
          >
            <div className="grid gap-2 min-w-0">
              <span className="text-[11px] font-medium text-[var(--app-fg-muted)]">{label}</span>
              <code className="select-text break-all rounded-lg border border-[var(--app-border)] bg-[var(--app-surface-muted)] px-2 py-1.5 font-mono text-xs text-[var(--app-fg)]">
                {value}
              </code>
              <div className="flex items-center justify-between gap-2">
                <Button type="button" variant="outline" size="sm" onClick={handleCopy}>
                  {isCopied ? (
                    <Check className="h-3.5 w-3.5 text-[var(--app-success)]" aria-hidden="true" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  <span>{isCopied ? messages.common.copied : t.copy}</span>
                </Button>
                <span role="status" aria-live="polite" className="text-[11px] text-[var(--app-fg-muted)]">
                  {liveMessage}
                </span>
              </div>
            </div>
          </PopoverPrimitive.Content>
        </PopoverPrimitive.Portal>
      </PopoverPrimitive.Root>
    </span>
  )
}
