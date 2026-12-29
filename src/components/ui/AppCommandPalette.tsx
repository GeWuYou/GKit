import { useEffect, useId, useMemo, useRef, useState, type ComponentType, type KeyboardEvent } from 'react'
import { Search } from 'lucide-react'
import { cn } from '../../lib/cn.js'
import { useOptionalShortcutRuntime } from '../../platform/shortcuts/react.js'
import { useWorkbenchUi } from '../../provider/WorkbenchUiProvider.js'
import { AppScrollArea } from './AppScrollArea.js'
import { Input } from './Controls.js'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from './Dialog.js'

export interface CommandPaletteItem {
  id: string
  group: string
  label: string
  description?: string
  keywords?: string | readonly string[]
  shortcut?: string
  disabled?: boolean
  icon?: ComponentType<{ className?: string }>
  onSelect: () => void
}

export interface AppCommandPaletteProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  items: readonly CommandPaletteItem[]
  title?: string
  description?: string
  placeholder?: string
  emptyText?: string
  closeLabel?: string
}

/**
 * Registers the global `Cmd/Ctrl + K` shortcut to open a command palette.
 * Integrates with `<ShortcutProvider>` when mounted and falls back cleanly to a `window` listener standalone.
 */
export function useCommandPaletteShortcut(onOpen: () => void, enabled = true): void {
  const runtime = useOptionalShortcutRuntime()
  const { messages } = useWorkbenchUi()
  const onOpenRef = useRef(onOpen)
  onOpenRef.current = onOpen
  const enabledRef = useRef(enabled)
  enabledRef.current = enabled
  const label = messages.commandPalette.title

  useEffect(() => {
    if (!enabled) return
    if (runtime) {
      return runtime.register(
        { id: 'gkit-command-palette-shortcut', kind: 'global', active: () => enabledRef.current },
        [
          {
            id: 'command-palette.open',
            label,
            canExecute: () => enabledRef.current,
            execute: () => onOpenRef.current(),
          },
        ],
        [
          {
            command: 'command-palette.open',
            keys: ['Mod+K'],
            category: 'navigation',
            allowInput: true,
          },
        ],
      )
    }

    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        onOpenRef.current()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [runtime, enabled, label])
}

function normalizeKeywords(keywords?: string | readonly string[]): string {
  if (!keywords) return ''
  return typeof keywords === 'string' ? keywords.toLowerCase() : keywords.join(' ').toLowerCase()
}

/**
 * Keyboard-accessible command palette modal with grouped results, search filtering,
 * combobox ARIA semantics, disabled-item skipping, shortcut hints, and `scrollIntoView`.
 */
export function AppCommandPalette({
  open,
  onOpenChange,
  items,
  title,
  description,
  placeholder,
  emptyText,
  closeLabel,
}: AppCommandPaletteProps) {
  const { messages } = useWorkbenchUi()
  const [query, setQuery] = useState('')
  const [activeItemId, setActiveItemId] = useState<string | null>(null)
  const listboxId = useId()
  const optionRefs = useRef<Map<string, HTMLButtonElement>>(new Map())

  const resolvedTitle = title ?? messages.commandPalette.title
  const resolvedPlaceholder = placeholder ?? messages.commandPalette.placeholder
  const resolvedEmpty = emptyText ?? messages.commandPalette.empty
  const resolvedDescription = description ?? resolvedPlaceholder

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return items
    return items.filter(
      (item) =>
        item.label.toLowerCase().includes(q) ||
        item.group.toLowerCase().includes(q) ||
        (item.description?.toLowerCase().includes(q) ?? false) ||
        normalizeKeywords(item.keywords).includes(q),
    )
  }, [items, query])

  const grouped = useMemo(() => {
    const groups: Array<{ name: string; entries: Array<{ item: CommandPaletteItem; index: number }> }> = []
    const indexByGroup = new Map<string, number>()
    filtered.forEach((item, index) => {
      let groupIdx = indexByGroup.get(item.group)
      if (groupIdx === undefined) {
        groupIdx = groups.length
        indexByGroup.set(item.group, groupIdx)
        groups.push({ name: item.group, entries: [] })
      }
      groups[groupIdx]!.entries.push({ item, index })
    })
    return groups
  }, [filtered])

  const enabledIndices = useMemo(
    () => filtered.map((item, idx) => (item.disabled ? -1 : idx)).filter((idx) => idx >= 0),
    [filtered],
  )

  useEffect(() => {
    if (!open) {
      setActiveItemId(null)
    }
  }, [open])

  const clampedIndex = useMemo(() => {
    if (activeItemId !== null) {
      const matched = filtered.findIndex((item) => item.id === activeItemId && !item.disabled)
      if (matched >= 0) return matched
    }
    return enabledIndices[0] ?? -1
  }, [activeItemId, enabledIndices, filtered])

  const activeItem = clampedIndex >= 0 ? filtered[clampedIndex] : undefined
  const activeOptionId = activeItem ? `${listboxId}-opt-${activeItem.id}` : undefined

  useEffect(() => {
    if (!open || !activeItem) return
    const node = optionRefs.current.get(activeItem.id)
    if (node && typeof node.scrollIntoView === 'function') {
      node.scrollIntoView({ block: 'nearest' })
    }
  }, [open, activeItem])

  const runItem = (item: CommandPaletteItem) => {
    if (item.disabled) return
    onOpenChange(false)
    setQuery('')
    setActiveItemId(null)
    item.onSelect()
  }

  const moveSelection = (delta: 1 | -1) => {
    if (enabledIndices.length === 0) return
    const currentPos = enabledIndices.indexOf(clampedIndex)
    if (currentPos < 0) {
      const firstIdx = enabledIndices[0]!
      setActiveItemId(filtered[firstIdx]?.id ?? null)
      return
    }
    const nextPos = (currentPos + delta + enabledIndices.length) % enabledIndices.length
    const nextIdx = enabledIndices[nextPos]!
    setActiveItemId(filtered[nextIdx]?.id ?? null)
  }

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (enabledIndices.length === 0) return
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      moveSelection(1)
    } else if (event.key === 'ArrowUp') {
      event.preventDefault()
      moveSelection(-1)
    } else if (event.key === 'Home') {
      event.preventDefault()
      const firstIdx = enabledIndices[0]!
      setActiveItemId(filtered[firstIdx]?.id ?? null)
    } else if (event.key === 'End') {
      event.preventDefault()
      const lastIdx = enabledIndices[enabledIndices.length - 1]!
      setActiveItemId(filtered[lastIdx]?.id ?? null)
    } else if (event.key === 'Enter') {
      event.preventDefault()
      if (activeItem && !activeItem.disabled) runItem(activeItem)
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        onOpenChange(next)
        if (!next) {
          setQuery('')
          setActiveItemId(null)
        }
      }}
    >
      <DialogContent
        mobileSheet={false}
        scrollable={false}
        size="sm"
        closeLabel={closeLabel}
        className="top-[12dvh] translate-y-0 sm:top-1/2 sm:-translate-y-1/2 p-4 sm:p-5"
      >
        <DialogHeader className="sr-only">
          <DialogTitle>{resolvedTitle}</DialogTitle>
          <DialogDescription>{resolvedDescription}</DialogDescription>
        </DialogHeader>
        <div className="relative pr-10">
          <Search
            className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-[var(--app-fg-muted)]"
            aria-hidden="true"
          />
          <Input
            type="text"
            role="combobox"
            aria-expanded={open}
            aria-controls={listboxId}
            aria-autocomplete="list"
            aria-activedescendant={activeOptionId}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder={resolvedPlaceholder}
            aria-label={resolvedPlaceholder}
            autoFocus
            className="pl-9"
          />
        </div>
        <AppScrollArea className="mt-3" viewportClassName="max-h-72">
          <div id={listboxId} className="space-y-3 pr-1" role="listbox" aria-label={resolvedTitle}>
            {filtered.length === 0 ? (
              <div className="py-8 text-center text-xs text-[var(--app-fg-muted)]">{resolvedEmpty}</div>
            ) : (
              grouped.map((group) => (
                <div key={group.name} role="group" aria-label={group.name} className="space-y-1">
                  <div className="px-2.5 pt-1 text-[11px] font-semibold tracking-wide text-[var(--app-fg-faint)]">
                    {group.name}
                  </div>
                  {group.entries.map(({ item, index }) => {
                    const Icon = item.icon
                    const isSelected = index === clampedIndex
                    return (
                      <button
                        key={item.id}
                        id={`${listboxId}-opt-${item.id}`}
                        ref={(node) => {
                          if (node) optionRefs.current.set(item.id, node)
                          else optionRefs.current.delete(item.id)
                        }}
                        type="button"
                        tabIndex={-1}
                        data-action-layout="block"
                        role="option"
                        disabled={item.disabled}
                        aria-disabled={item.disabled || undefined}
                        aria-selected={isSelected}
                        data-active={isSelected ? 'true' : 'false'}
                        onMouseEnter={() => {
                          if (!item.disabled) setActiveItemId(item.id)
                        }}
                        onClick={() => runItem(item)}
                        className={cn(
                          'flex w-full items-center justify-between gap-3 rounded-lg px-3 py-2 text-left text-sm transition-colors',
                          item.disabled
                            ? 'cursor-not-allowed opacity-45 text-[var(--app-fg-muted)]'
                            : isSelected
                              ? 'cursor-pointer bg-[var(--app-primary-soft)] text-[var(--app-primary-text)]'
                              : 'cursor-pointer text-[var(--app-fg)] hover:bg-[var(--app-primary-soft)] hover:text-[var(--app-primary-text)]',
                        )}
                      >
                        <span className="flex min-w-0 items-center gap-2.5">
                          {Icon && <Icon className="h-4 w-4 shrink-0 text-[var(--app-fg-muted)]" aria-hidden="true" />}
                          <span className="min-w-0">
                            <span className="block truncate font-medium">{item.label}</span>
                            {item.description && (
                              <span className="block truncate text-xs text-[var(--app-fg-muted)]">
                                {item.description}
                              </span>
                            )}
                          </span>
                        </span>
                        <span className="flex shrink-0 items-center gap-2">
                          {item.shortcut && (
                            <kbd className="rounded border border-[var(--app-border)] bg-[var(--app-surface-muted)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--app-fg-muted)]">
                              {item.shortcut}
                            </kbd>
                          )}
                        </span>
                      </button>
                    )
                  })}
                </div>
              ))
            )}
          </div>
        </AppScrollArea>
      </DialogContent>
    </Dialog>
  )
}
