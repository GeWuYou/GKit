import { useCallback, useId, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { Loader2, Plus, X } from 'lucide-react'
import { useAsyncSuggestions, type AsyncSuggestionsFetcher } from '../../hooks/useAsyncSuggestions.js'
import { cn } from '../../lib/cn.js'
import { formatUiMessage, useWorkbenchUi } from '../../provider/WorkbenchUiProvider.js'
import { Button } from './Button.js'
import { Input } from './Controls.js'

export interface AppTagInputProps {
  value: readonly string[]
  onChange: (next: string[]) => void
  label: string
  placeholder?: string
  suggestions?: readonly string[]
  /** Optional abortable paginated async suggestion fetcher powered by `useAsyncSuggestions`. */
  onSearchSuggestions?: AsyncSuggestionsFetcher<string>
  /** Debounce delay in ms for `onSearchSuggestions`. Defaults to `200`. */
  searchDebounceMs?: number
  maxTags?: number
  maxLength?: number
  caseSensitive?: boolean
  disabled?: boolean
  className?: string
}

type TagErrorKind = 'length' | 'duplicate' | 'limit' | null

/**
 * IME-safe editable tag/chip input with validation feedback and clickable suggestions,
 * with keyboard entry, validation, and suggestion chips.
 */
export function AppTagInput({
  value,
  onChange,
  label,
  placeholder,
  suggestions = [],
  onSearchSuggestions,
  searchDebounceMs = 200,
  maxTags = 16,
  maxLength = 64,
  caseSensitive = false,
  disabled = false,
  className,
}: AppTagInputProps) {
  const { messages } = useWorkbenchUi()
  const t = messages.tagInput
  const errorId = useId()
  const inputRef = useRef<HTMLInputElement | null>(null)
  const [draft, setDraft] = useState('')
  const [error, setError] = useState<TagErrorKind>(null)

  const normalizeKey = useCallback(
    (raw: string) => {
      const trimmed = raw.trim()
      return caseSensitive ? trimmed : trimmed.toLowerCase()
    },
    [caseSensitive],
  )

  const noopFetcher = useCallback<AsyncSuggestionsFetcher<string>>(async () => [], [])
  const asyncSuggestions = useAsyncSuggestions<string>({
    fetchPage: onSearchSuggestions ?? noopFetcher,
    query: draft,
    enabled: Boolean(onSearchSuggestions) && !disabled,
    debounceMs: searchDebounceMs,
    dedupeKey: normalizeKey,
  })

  const selectedKeys = useMemo(() => new Set(value.map(normalizeKey)), [value, normalizeKey])

  const visibleSuggestions = useMemo(() => {
    const query = draft.trim().toLowerCase()
    const seen = new Set(selectedKeys)
    const out: string[] = []
    const combined = onSearchSuggestions ? [...asyncSuggestions.items, ...suggestions] : suggestions
    for (const item of combined) {
      const clean = item.trim()
      const key = normalizeKey(clean)
      if (!clean || seen.has(key)) continue
      if (!onSearchSuggestions && query && !clean.toLowerCase().includes(query)) continue
      seen.add(key)
      out.push(clean)
      if (!onSearchSuggestions && out.length >= 8) break
    }
    return out
  }, [suggestions, asyncSuggestions.items, onSearchSuggestions, draft, selectedKeys, normalizeKey])

  const commitTag = (raw: string) => {
    const clean = raw.trim()
    if (!clean || disabled) return
    if (Array.from(clean).length > maxLength) {
      setError('length')
      return
    }
    if (selectedKeys.has(normalizeKey(clean))) {
      setError('duplicate')
      return
    }
    if (value.length >= maxTags) {
      setError('limit')
      return
    }
    onChange([...value, clean])
    setDraft('')
    setError(null)
    inputRef.current?.focus()
  }

  const removeTag = (index: number) => {
    if (disabled) return
    onChange(value.filter((_, idx) => idx !== index))
    setError(null)
    inputRef.current?.focus()
  }

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.nativeEvent.isComposing || event.keyCode === 229) {
      if (event.key === 'Enter') event.stopPropagation()
      return
    }
    if (event.key === 'Enter' || event.key === ',') {
      event.preventDefault()
      event.stopPropagation()
      commitTag(draft)
    } else if (event.key === 'Backspace' && draft === '' && value.length > 0) {
      removeTag(value.length - 1)
    }
  }

  const errorText =
    error === 'length' ? t.length : error === 'duplicate' ? t.duplicate : error === 'limit' ? t.limit : ''

  return (
    <div className={cn('grid min-w-0 gap-2', className)} role="group" aria-label={label}>
      {value.length > 0 && (
        <ul className="m-0 flex list-none flex-wrap gap-1.5 p-0">
          {value.map((tag, idx) => (
            <li key={`${tag}-${idx}`} className="max-w-full min-w-0">
              <button
                type="button"
                disabled={disabled}
                aria-label={formatUiMessage(t.remove, { tag })}
                onClick={() => removeTag(idx)}
                className="inline-flex max-w-full cursor-pointer items-center gap-1 rounded-full border border-[var(--app-border)] bg-[var(--app-surface-muted)] px-2.5 py-1 font-mono text-xs text-[var(--app-fg)] transition-colors hover:border-[var(--app-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--app-ring)] disabled:cursor-default disabled:opacity-60"
              >
                <span className="min-w-0 truncate">{tag}</span>
                <X className="h-3 w-3 shrink-0 text-[var(--app-fg-muted)]" aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      )}

      <div className="flex min-w-0 items-center gap-1.5">
        <Input
          ref={inputRef}
          type="text"
          value={draft}
          disabled={disabled}
          aria-label={label}
          aria-invalid={Boolean(error)}
          aria-describedby={error ? errorId : undefined}
          placeholder={placeholder ?? t.placeholder}
          onChange={(e) => {
            setDraft(e.target.value)
            if (error) setError(null)
          }}
          onKeyDown={handleKeyDown}
          className="h-8 min-w-0 flex-1 text-xs"
        />
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={disabled || !draft.trim()}
          onClick={() => commitTag(draft)}
          className="h-8 shrink-0 px-2.5"
        >
          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
          <span>{t.add}</span>
        </Button>
      </div>

      {errorText && (
        <p id={errorId} role="alert" className="m-0 text-xs text-[var(--app-danger)]">
          {errorText}
        </p>
      )}

      {(visibleSuggestions.length > 0 || asyncSuggestions.loading) && !disabled && (
        <div className="flex min-w-0 flex-wrap items-center gap-1.5" role="group" aria-label={t.suggestions}>
          {visibleSuggestions.map((suggestion) => (
            <button
              key={suggestion}
              type="button"
              onClick={() => commitTag(suggestion)}
              className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-dashed border-[var(--app-border-strong)] bg-[var(--app-surface)] px-2 py-0.5 font-mono text-[11px] text-[var(--app-fg-muted)] transition-colors hover:border-[var(--app-primary)] hover:text-[var(--app-primary-text)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--app-ring)]"
            >
              <Plus className="h-2.5 w-2.5" aria-hidden="true" />
              <span>{suggestion}</span>
            </button>
          ))}
          {(asyncSuggestions.loading || asyncSuggestions.loadingMore) && (
            <span className="inline-flex items-center gap-1 text-[11px] text-[var(--app-fg-muted)]">
              <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
              <span>{messages.common.loading}</span>
            </span>
          )}
          {onSearchSuggestions &&
            asyncSuggestions.hasMore &&
            !asyncSuggestions.loading &&
            !asyncSuggestions.loadingMore && (
              <button
                type="button"
                onClick={() => asyncSuggestions.loadMore()}
                className="inline-flex cursor-pointer items-center rounded-md border border-[var(--app-border)] bg-[var(--app-surface-muted)] px-2 py-0.5 text-[11px] text-[var(--app-primary-text)] hover:bg-[var(--app-surface-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--app-ring)]"
              >
                {messages.expandable.showMore}
              </button>
            )}
        </div>
      )}
    </div>
  )
}
