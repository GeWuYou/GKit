import { useEffect, useMemo, useState, type ComponentType, type KeyboardEvent } from 'react'
import { Search } from 'lucide-react'
import { cn } from '../../lib/cn.js'
import { useWorkbenchUi } from '../../provider/WorkbenchUiProvider.js'
import { AppScrollArea } from './AppScrollArea.js'
import { Input } from './Controls.js'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from './Dialog.js'

export interface CommandPaletteItem {
  id: string
  group: string
  label: string
  keywords?: string
  icon?: ComponentType<{ className?: string }>
  onSelect: () => void
}

export interface AppCommandPaletteProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  items: readonly CommandPaletteItem[]
  title?: string
  placeholder?: string
  emptyText?: string
  closeLabel?: string
}

/**
 * Registers the global `Cmd/Ctrl + K` shortcut to open a command palette.
 */
export function useCommandPaletteShortcut(onOpen: () => void, enabled = true): void {
  useEffect(() => {
    if (!enabled) return
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        onOpen()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [onOpen, enabled])
}

/**
 * Keyboard-accessible command palette modal with search filtering, grouped hints,
 * and `ArrowUp`/`ArrowDown`/`Enter` navigation.
 */
export function AppCommandPalette({
  open,
  onOpenChange,
  items,
  title,
  placeholder,
  emptyText,
  closeLabel,
}: AppCommandPaletteProps) {
  const { messages } = useWorkbenchUi()
  const [query, setQuery] = useState('')
  const [activeIndex, setActiveIndex] = useState(0)

  const resolvedTitle = title ?? messages.commandPalette.title
  const resolvedPlaceholder = placeholder ?? messages.commandPalette.placeholder
  const resolvedEmpty = emptyText ?? messages.commandPalette.empty

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return items
    return items.filter(
      (item) =>
        item.label.toLowerCase().includes(q) ||
        item.group.toLowerCase().includes(q) ||
        (item.keywords?.toLowerCase().includes(q) ?? false),
    )
  }, [items, query])

  useEffect(() => {
    setActiveIndex(0)
  }, [query, open])

  const clampedIndex = filtered.length > 0 ? Math.min(activeIndex, filtered.length - 1) : 0

  const runItem = (fn: () => void) => {
    onOpenChange(false)
    setQuery('')
    setActiveIndex(0)
    fn()
  }

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (filtered.length === 0) return
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      setActiveIndex((prev) => (prev + 1) % filtered.length)
    } else if (event.key === 'ArrowUp') {
      event.preventDefault()
      setActiveIndex((prev) => (prev - 1 + filtered.length) % filtered.length)
    } else if (event.key === 'Enter') {
      event.preventDefault()
      const selected = filtered[clampedIndex]
      if (selected) runItem(selected.onSelect)
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        onOpenChange(next)
        if (!next) {
          setQuery('')
          setActiveIndex(0)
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
        </DialogHeader>
        <div className="relative pr-10">
          <Search
            className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-[var(--app-fg-muted)]"
            aria-hidden="true"
          />
          <Input
            type="text"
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
          <div className="space-y-1 pr-1" role="listbox" aria-label={resolvedTitle}>
            {filtered.length === 0 ? (
              <div className="py-8 text-center text-xs text-[var(--app-fg-muted)]">{resolvedEmpty}</div>
            ) : (
              filtered.map((item, idx) => {
                const Icon = item.icon
                const isSelected = idx === clampedIndex
                return (
                  <button
                    key={item.id}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    data-active={isSelected ? 'true' : 'false'}
                    onMouseEnter={() => setActiveIndex(idx)}
                    onClick={() => runItem(item.onSelect)}
                    className={cn(
                      'flex w-full cursor-pointer items-center justify-between gap-3 rounded-lg px-3 py-2 text-left text-sm transition-colors',
                      isSelected
                        ? 'bg-[var(--app-primary-soft)] text-[var(--app-primary-text)]'
                        : 'text-[var(--app-fg)] hover:bg-[var(--app-primary-soft)] hover:text-[var(--app-primary-text)]',
                    )}
                  >
                    <span className="flex min-w-0 items-center gap-2.5">
                      {Icon && <Icon className="h-4 w-4 shrink-0 text-[var(--app-fg-muted)]" aria-hidden="true" />}
                      <span className="truncate font-medium">{item.label}</span>
                    </span>
                    <span className="shrink-0 text-[11px] text-[var(--app-fg-faint)]">{item.group}</span>
                  </button>
                )
              })
            )}
          </div>
        </AppScrollArea>
      </DialogContent>
    </Dialog>
  )
}
