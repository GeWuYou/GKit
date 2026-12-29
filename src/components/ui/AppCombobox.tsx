import { useCallback, useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import * as PopoverPrimitive from '@radix-ui/react-popover'
import { Check, ChevronDown, Loader2, Search, X } from 'lucide-react'
import { useAsyncSuggestions, type AsyncSuggestionsFetcher } from '../../hooks/useAsyncSuggestions.js'
import { cn } from '../../lib/cn.js'
import { useWorkbenchUi } from '../../provider/WorkbenchUiProvider.js'
import { AppScrollArea } from './AppScrollArea.js'

export interface ComboboxOption {
  value: string
  label: string
  description?: string
  keywords?: readonly string[]
  disabled?: boolean
}

export interface AppComboboxProps {
  value: string
  onValueChange: (value: string) => void
  /** Static or externally managed options list. */
  options?: readonly ComboboxOption[]
  /**
   * Optional async/sync search callback. Returning a `Promise<readonly ComboboxOption[]>` updates
   * internal async options with automatic debouncing and stale-response cancellation.
   */
  onSearch?: (query: string) => Promise<readonly ComboboxOption[]> | void
  /**
   * Optional abortable paginated async search callback powered by `useAsyncSuggestions`.
   * Supports `{ query, page, signal }` and renders a "Show more" action when `hasMore` is true.
   */
  onSearchPage?: AsyncSuggestionsFetcher<ComboboxOption>
  /** Debounce delay in ms for `onSearch` / `onSearchPage`. Defaults to `200`. */
  searchDebounceMs?: number
  loading?: boolean
  clearable?: boolean
  /** Allow creating/committing arbitrary typed values not present in `options`. Defaults to `false`. */
  allowCustomValue?: boolean
  disabled?: boolean
  placeholder?: string
  emptyText?: string
  ariaLabel?: string
  id?: string
  className?: string
}

function matchesQuery(option: ComboboxOption, normalizedQuery: string): boolean {
  if (!normalizedQuery) return true
  if (option.label.toLowerCase().includes(normalizedQuery)) return true
  if (option.value.toLowerCase().includes(normalizedQuery)) return true
  if (option.description?.toLowerCase().includes(normalizedQuery)) return true
  if (option.keywords?.some((kw) => kw.toLowerCase().includes(normalizedQuery))) return true
  return false
}

/**
 * Searchable sync/async combobox built on Radix Popover + `<AppScrollArea>` with full WAI-ARIA
 * `combobox`/`listbox`/`option` semantics, `aria-activedescendant`, keyboard navigation,
 * clearable action, loading indicator, and debounced async stale-response guard.
 */
export function AppCombobox({
  value,
  onValueChange,
  options = [],
  onSearch,
  onSearchPage,
  searchDebounceMs = 200,
  loading = false,
  clearable = true,
  allowCustomValue = false,
  disabled = false,
  placeholder,
  emptyText,
  ariaLabel,
  id,
  className,
}: AppComboboxProps) {
  const { messages } = useWorkbenchUi()
  const baseId = useId()
  const listboxId = `${baseId}-listbox`

  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [asyncOptions, setAsyncOptions] = useState<readonly ComboboxOption[] | null>(null)
  const [asyncLoading, setAsyncLoading] = useState(false)
  const [highlightedIndex, setHighlightedIndex] = useState<number>(-1)

  const inputRef = useRef<HTMLInputElement | null>(null)
  const searchRequestIdRef = useRef(0)
  const onSearchRef = useRef(onSearch)
  onSearchRef.current = onSearch

  const noopPageFetcher = useCallback<AsyncSuggestionsFetcher<ComboboxOption>>(async () => [], [])
  const pagedSuggestions = useAsyncSuggestions<ComboboxOption>({
    fetchPage: onSearchPage ?? noopPageFetcher,
    query,
    enabled: Boolean(onSearchPage) && open && !disabled,
    debounceMs: searchDebounceMs,
    dedupeKey: (opt) => opt.value,
  })

  const effectiveOptions = onSearchPage ? pagedSuggestions.items : (asyncOptions ?? options)

  const selectedOption = useMemo(
    () => effectiveOptions.find((opt) => opt.value === value) ?? options.find((opt) => opt.value === value) ?? null,
    [effectiveOptions, options, value],
  )

  const filteredOptions = useMemo(() => {
    const normalized = query.trim().toLowerCase()
    const base =
      onSearch || onSearchPage ? effectiveOptions : effectiveOptions.filter((opt) => matchesQuery(opt, normalized))
    if (!allowCustomValue) return base
    const trimmed = query.trim()
    if (!trimmed) return base
    const hasExact = base.some((opt) => opt.value === trimmed || opt.label.toLowerCase() === normalized)
    if (hasExact) return base
    return [...base, { value: trimmed, label: `${messages.tagInput.add} "${trimmed}"` }]
  }, [allowCustomValue, effectiveOptions, messages.tagInput.add, onSearch, onSearchPage, query])

  const enabledIndices = useMemo(
    () => filteredOptions.map((opt, idx) => (opt.disabled ? -1 : idx)).filter((idx) => idx >= 0),
    [filteredOptions],
  )

  // Keep highlightedIndex valid whenever filtered options or open state changes
  useEffect(() => {
    if (!open) {
      setHighlightedIndex(-1)
      return
    }
    if (enabledIndices.length === 0) {
      setHighlightedIndex(-1)
      return
    }
    const selectedIdx = filteredOptions.findIndex((opt) => opt.value === value && !opt.disabled)
    setHighlightedIndex((prev) => {
      if (prev >= 0 && prev < filteredOptions.length && !filteredOptions[prev]?.disabled) {
        return prev
      }
      return selectedIdx >= 0 ? selectedIdx : enabledIndices[0]!
    })
  }, [open, filteredOptions, enabledIndices, value])

  // Debounced async search with monotonic stale-response guard
  useEffect(() => {
    const searchFn = onSearchRef.current
    if (!searchFn || !open) return

    const requestId = ++searchRequestIdRef.current
    const delay = Math.max(0, searchDebounceMs)

    const execute = () => {
      const maybePromise = searchFn(query)
      if (maybePromise && typeof (maybePromise as Promise<readonly ComboboxOption[]>).then === 'function') {
        setAsyncLoading(true)
        ;(maybePromise as Promise<readonly ComboboxOption[]>)
          .then((result) => {
            if (searchRequestIdRef.current !== requestId) return
            setAsyncOptions(result)
            setAsyncLoading(false)
          })
          .catch(() => {
            if (searchRequestIdRef.current !== requestId) return
            setAsyncLoading(false)
          })
      }
    }

    if (delay === 0) {
      execute()
      return () => {
        searchRequestIdRef.current += 1
      }
    }

    const timer = setTimeout(execute, delay)
    return () => {
      clearTimeout(timer)
      searchRequestIdRef.current += 1
    }
  }, [query, open, searchDebounceMs])

  const closePopover = useCallback(() => {
    setOpen(false)
    setQuery('')
    setHighlightedIndex(-1)
  }, [])

  const selectOption = useCallback(
    (option: ComboboxOption) => {
      if (option.disabled) return
      onValueChange(option.value)
      closePopover()
    },
    [closePopover, onValueChange],
  )

  const moveHighlight = useCallback(
    (direction: 'next' | 'prev' | 'first' | 'last') => {
      if (enabledIndices.length === 0) return
      if (direction === 'first') {
        setHighlightedIndex(enabledIndices[0]!)
        return
      }
      if (direction === 'last') {
        setHighlightedIndex(enabledIndices[enabledIndices.length - 1]!)
        return
      }
      const pos = enabledIndices.indexOf(highlightedIndex)
      if (pos < 0) {
        setHighlightedIndex(direction === 'next' ? enabledIndices[0]! : enabledIndices[enabledIndices.length - 1]!)
        return
      }
      const nextPos =
        direction === 'next'
          ? (pos + 1) % enabledIndices.length
          : (pos - 1 + enabledIndices.length) % enabledIndices.length
      setHighlightedIndex(enabledIndices[nextPos]!)
    },
    [enabledIndices, highlightedIndex],
  )

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (disabled) return
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      if (!open) {
        setOpen(true)
      } else {
        moveHighlight('next')
      }
    } else if (event.key === 'ArrowUp') {
      event.preventDefault()
      if (!open) {
        setOpen(true)
      } else {
        moveHighlight('prev')
      }
    } else if (event.key === 'Home' && open) {
      event.preventDefault()
      moveHighlight('first')
    } else if (event.key === 'End' && open) {
      event.preventDefault()
      moveHighlight('last')
    } else if (event.key === 'Enter' && open) {
      const active = highlightedIndex >= 0 ? filteredOptions[highlightedIndex] : undefined
      if (active && !active.disabled) {
        event.preventDefault()
        selectOption(active)
      } else if (allowCustomValue && query.trim().length > 0) {
        event.preventDefault()
        onValueChange(query.trim())
        closePopover()
      }
    } else if (event.key === 'Escape' && open) {
      event.preventDefault()
      closePopover()
    }
  }

  const isLoading = loading || asyncLoading || pagedSuggestions.loading
  const displayValue = open ? query : (selectedOption?.label ?? value)
  const activeOption = highlightedIndex >= 0 ? filteredOptions[highlightedIndex] : undefined
  const activeOptionId = open && activeOption ? `${baseId}-opt-${highlightedIndex}` : undefined
  const showClear = clearable && !disabled && value.length > 0

  return (
    <PopoverPrimitive.Root
      open={open}
      onOpenChange={(next) => {
        if (disabled) return
        if (!next) closePopover()
        else setOpen(true)
      }}
    >
      <PopoverPrimitive.Anchor asChild>
        <div
          className={cn(
            'relative flex h-9 w-full items-center rounded-lg border border-[var(--app-border-control)] bg-[var(--app-surface)] text-sm text-[var(--app-fg)] shadow-2xs transition-colors focus-within:border-[var(--app-primary)] focus-within:ring-2 focus-within:ring-[var(--app-ring)]',
            disabled && 'opacity-50 pointer-events-none',
            className,
          )}
        >
          <Search className="ml-2.5 h-3.5 w-3.5 shrink-0 text-[var(--app-fg-faint)]" aria-hidden="true" />
          <input
            ref={inputRef}
            id={id}
            type="text"
            role="combobox"
            aria-expanded={open}
            aria-controls={listboxId}
            aria-autocomplete="list"
            aria-activedescendant={activeOptionId}
            aria-label={ariaLabel ?? placeholder ?? messages.common.search}
            disabled={disabled}
            value={displayValue}
            placeholder={placeholder ?? messages.common.search}
            onFocus={() => {
              if (!disabled && !open) {
                setOpen(true)
              }
            }}
            onClick={() => {
              if (!disabled && !open) {
                setOpen(true)
              }
            }}
            onChange={(event) => {
              setQuery(event.target.value)
              if (!open) setOpen(true)
            }}
            onKeyDown={handleKeyDown}
            className="h-full min-w-0 flex-1 bg-transparent px-2 text-sm text-[var(--app-fg)] placeholder:text-[var(--app-fg-faint)] focus:outline-none"
          />

          <div className="mr-1 flex shrink-0 items-center gap-0.5">
            {isLoading && (
              <Loader2 className="h-3.5 w-3.5 animate-spin text-[var(--app-fg-muted)]" aria-hidden="true" />
            )}
            {showClear && (
              <button
                type="button"
                aria-label={messages.common.clear}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  onValueChange('')
                  setQuery('')
                  inputRef.current?.focus()
                }}
                className="inline-flex h-6 w-6 items-center justify-center rounded-md text-[var(--app-fg-muted)] hover:bg-[var(--app-surface-muted)] hover:text-[var(--app-fg)] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--app-ring)]"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            )}
            <button
              type="button"
              tabIndex={-1}
              aria-label={open ? messages.common.collapse : messages.common.expand}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                if (open) closePopover()
                else {
                  setOpen(true)
                  inputRef.current?.focus()
                }
              }}
              className="inline-flex h-6 w-6 items-center justify-center rounded-md text-[var(--app-fg-muted)] hover:bg-[var(--app-surface-muted)] hover:text-[var(--app-fg)] cursor-pointer"
            >
              <ChevronDown
                className={cn('h-3.5 w-3.5 transition-transform duration-[var(--app-motion-ui)]', open && 'rotate-180')}
                aria-hidden="true"
              />
            </button>
          </div>
        </div>
      </PopoverPrimitive.Anchor>

      <PopoverPrimitive.Portal>
        <PopoverPrimitive.Content
          align="start"
          sideOffset={6}
          onOpenAutoFocus={(event) => event.preventDefault()}
          onInteractOutside={(event) => {
            if (event.target instanceof Node && inputRef.current?.contains(event.target)) {
              event.preventDefault()
            }
          }}
          className="z-[var(--app-z-popover)] w-[var(--radix-popover-trigger-width)] min-w-[14rem] max-w-[min(28rem,calc(100vw-2rem))] overflow-hidden rounded-xl border border-[var(--app-border)] bg-[var(--app-surface-raised)] p-1 text-[var(--app-fg)] shadow-[var(--app-shadow-floating)] focus:outline-none app-popover-motion"
        >
          <AppScrollArea viewportClassName="max-h-60">
            <div
              id={listboxId}
              role="listbox"
              aria-label={ariaLabel ?? messages.common.search}
              className="space-y-0.5 p-0.5"
            >
              {isLoading && filteredOptions.length === 0 ? (
                <div className="flex items-center justify-center gap-2 py-5 text-xs text-[var(--app-fg-muted)]">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                  <span>{messages.common.loading}</span>
                </div>
              ) : filteredOptions.length === 0 ? (
                <div className="py-5 text-center text-xs text-[var(--app-fg-muted)]">
                  {emptyText ?? messages.common.noResults}
                </div>
              ) : (
                filteredOptions.map((opt, idx) => {
                  const selected = opt.value === value
                  const highlighted = idx === highlightedIndex
                  return (
                    <button
                      key={opt.value}
                      id={`${baseId}-opt-${idx}`}
                      type="button"
                      role="option"
                      tabIndex={-1}
                      data-action-layout="block"
                      aria-selected={selected}
                      aria-disabled={opt.disabled || undefined}
                      disabled={opt.disabled}
                      onMouseDown={(e) => e.preventDefault()}
                      onMouseEnter={() => {
                        if (!opt.disabled) setHighlightedIndex(idx)
                      }}
                      onClick={() => selectOption(opt)}
                      className={cn(
                        'flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-sm transition-colors cursor-pointer disabled:pointer-events-none disabled:opacity-45',
                        highlighted
                          ? 'bg-[var(--app-primary-soft)] text-[var(--app-primary-text)]'
                          : 'text-[var(--app-fg)] hover:bg-[var(--app-surface-hover)]',
                      )}
                    >
                      <span className="flex h-4 w-4 shrink-0 items-center justify-center">
                        {selected && <Check className="h-3.5 w-3.5 text-[var(--app-primary)]" aria-hidden="true" />}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className={cn('block truncate', selected && 'font-medium')}>{opt.label}</span>
                        {opt.description && (
                          <span className="block truncate text-xs text-[var(--app-fg-faint)]">{opt.description}</span>
                        )}
                      </span>
                    </button>
                  )
                })
              )}
              {onSearchPage && pagedSuggestions.hasMore && !pagedSuggestions.loading && (
                <button
                  type="button"
                  data-action-layout="block"
                  disabled={pagedSuggestions.loadingMore}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => pagedSuggestions.loadMore()}
                  className="mt-1 flex w-full items-center justify-center gap-1.5 rounded-lg border border-[var(--app-border)] bg-[var(--app-surface-muted)]/60 px-2.5 py-1.5 text-xs font-medium text-[var(--app-primary-text)] hover:bg-[var(--app-surface-hover)] cursor-pointer disabled:opacity-60"
                >
                  {pagedSuggestions.loadingMore && <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />}
                  <span>{pagedSuggestions.loadingMore ? messages.common.loading : messages.expandable.showMore}</span>
                </button>
              )}
            </div>
          </AppScrollArea>
        </PopoverPrimitive.Content>
      </PopoverPrimitive.Portal>
    </PopoverPrimitive.Root>
  )
}
