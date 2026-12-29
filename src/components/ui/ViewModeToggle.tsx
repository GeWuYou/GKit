import { useCallback, useRef, type ComponentType, type KeyboardEvent } from 'react'
import { Columns2, LayoutGrid, Table2 } from 'lucide-react'
import { cn } from '../../lib/cn.js'
import { useWorkbenchUi } from '../../provider/WorkbenchUiProvider.js'
import { AppActionTooltip } from './AppActionTooltip.js'

export type ViewMode = 'table' | 'grid' | 'split'

export interface ViewModeToggleProps {
  value: ViewMode
  onValueChange: (mode: ViewMode) => void
  /** Subset and order of view modes to expose. Defaults to `['table', 'grid', 'split']`. */
  modes?: readonly ViewMode[]
  /** Optional localized labels per mode. */
  labels?: Partial<Record<ViewMode, string>>
  /** Show text labels alongside icons. Defaults to `false` (icon-only with accessible tooltips). */
  showLabels?: boolean
  size?: 'xs' | 'sm'
  ariaLabel?: string
  className?: string
}

const DEFAULT_MODES: readonly ViewMode[] = ['table', 'grid', 'split']

const MODE_ICON: Record<ViewMode, ComponentType<{ className?: string }>> = {
  table: Table2,
  grid: LayoutGrid,
  split: Columns2,
}

/**
 * Accessible segmented view-mode switcher (`table | grid | split`) with roving tabindex,
 * `aria-pressed` semantics, optional custom subset of modes, and `<AppActionTooltip>` hints.
 */
export function ViewModeToggle({
  value,
  onValueChange,
  modes = DEFAULT_MODES,
  labels,
  showLabels = false,
  size = 'sm',
  ariaLabel = 'View mode',
  className,
}: ViewModeToggleProps) {
  const { messages } = useWorkbenchUi()
  const buttonRefs = useRef<Map<ViewMode, HTMLButtonElement>>(new Map())

  const defaultLabels: Record<ViewMode, string> = {
    table: 'Table',
    grid: 'Grid',
    split: messages.media.split,
  }

  const resolvedModes = modes.length > 0 ? modes : DEFAULT_MODES
  const activeIdx = resolvedModes.indexOf(value)
  const focusableIdx = activeIdx >= 0 ? activeIdx : 0

  const focusAt = useCallback(
    (index: number) => {
      const target = resolvedModes[index]
      if (!target) return
      onValueChange(target)
      buttonRefs.current.get(target)?.focus()
    },
    [onValueChange, resolvedModes],
  )

  const handleKeyDown = (event: KeyboardEvent<HTMLButtonElement>, currentIdx: number) => {
    if (resolvedModes.length <= 1) return
    if (event.key === 'ArrowRight' || event.key === 'ArrowDown') {
      event.preventDefault()
      focusAt((currentIdx + 1) % resolvedModes.length)
    } else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') {
      event.preventDefault()
      focusAt((currentIdx - 1 + resolvedModes.length) % resolvedModes.length)
    } else if (event.key === 'Home') {
      event.preventDefault()
      focusAt(0)
    } else if (event.key === 'End') {
      event.preventDefault()
      focusAt(resolvedModes.length - 1)
    }
  }

  return (
    <div
      role="group"
      aria-label={ariaLabel}
      data-slot="view-mode-toggle"
      className={cn(
        'inline-flex items-center gap-0.5 rounded-lg border border-[var(--app-border)] bg-[var(--app-surface-muted)] p-0.5',
        className,
      )}
    >
      {resolvedModes.map((mode, idx) => {
        const Icon = MODE_ICON[mode]
        const label = labels?.[mode] ?? defaultLabels[mode]
        const active = value === mode

        const button = (
          <button
            ref={(node) => {
              if (node) buttonRefs.current.set(mode, node)
              else buttonRefs.current.delete(mode)
            }}
            type="button"
            aria-label={showLabels ? undefined : label}
            aria-pressed={active}
            tabIndex={idx === focusableIdx ? 0 : -1}
            onClick={() => onValueChange(mode)}
            onKeyDown={(e) => handleKeyDown(e, idx)}
            className={cn(
              'inline-flex shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-md font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--app-ring)]',
              showLabels
                ? size === 'xs'
                  ? 'px-2.5 py-1 text-xs'
                  : 'px-3 py-1.5 text-xs sm:text-sm'
                : size === 'xs'
                  ? 'h-7 w-7'
                  : 'h-8 w-8',
              active
                ? 'bg-[var(--app-primary)] text-[var(--app-on-primary)] shadow-2xs'
                : 'text-[var(--app-fg-muted)] hover:text-[var(--app-fg)]',
            )}
          >
            <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            {showLabels && <span>{label}</span>}
          </button>
        )

        if (showLabels) {
          return <span key={mode}>{button}</span>
        }

        return (
          <AppActionTooltip key={mode} content={label} side="top">
            {button}
          </AppActionTooltip>
        )
      })}
    </div>
  )
}
