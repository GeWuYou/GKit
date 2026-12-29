import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from 'react'
import { ChevronDown, ChevronLeft, ChevronRight, ChevronUp } from 'lucide-react'
import { cn } from '../../lib/cn.js'
import { useWorkbenchUi } from '../../provider/WorkbenchUiProvider.js'
import { AppActionTooltip } from './AppActionTooltip.js'

export type SplitPaneOrientation = 'horizontal' | 'vertical'
export type SplitPaneUnit = 'px' | 'percent'
export type SplitResizablePane = 'primary' | 'secondary'

export interface ResizableSplitPaneProps {
  /** Split direction: `'horizontal'` puts panes left/right; `'vertical'` puts panes top/bottom. Defaults to `'horizontal'`. */
  orientation?: SplitPaneOrientation
  /** Unit used for `size`, `defaultSize`, `minSize`, `maxSize`, and keyboard steps. Defaults to `'px'`. */
  unit?: SplitPaneUnit
  /** Which pane's size is directly controlled and resized. Defaults to `'primary'`. */
  resizablePane?: SplitResizablePane
  primary: ReactNode
  secondary: ReactNode
  /** Controlled size of the resizable pane (in `unit`). */
  size?: number
  /** Initial / reset size of the resizable pane (in `unit`). */
  defaultSize?: number
  /** Minimum size bound (in `unit`). */
  minSize?: number
  /** Maximum size bound (in `unit`). */
  maxSize?: number
  /** Keyboard arrow step size (in `unit`). */
  step?: number
  /** Keyboard Shift+arrow step size (in `unit`). */
  largeStep?: number
  onSizeChange?: (size: number) => void
  primaryCollapsed?: boolean
  secondaryCollapsed?: boolean
  defaultPrimaryCollapsed?: boolean
  defaultSecondaryCollapsed?: boolean
  onPrimaryCollapsedChange?: (collapsed: boolean) => void
  onSecondaryCollapsedChange?: (collapsed: boolean) => void
  /** Show an optional collapse/expand button for the primary pane on the divider. */
  collapsiblePrimary?: boolean
  /** Show an optional collapse/expand button for the secondary pane on the divider. */
  collapsibleSecondary?: boolean
  /** Optional `localStorage` key for persisting the resized pane dimension. */
  storageKey?: string
  dividerAriaLabel?: string
  className?: string
  primaryClassName?: string
  secondaryClassName?: string
  dividerClassName?: string
}

function clamp(value: number, min: number, max: number): number {
  const safeMin = Math.min(min, max)
  const safeMax = Math.max(min, max)
  return Math.min(safeMax, Math.max(safeMin, value))
}

function readStoredSize(storageKey?: string): number | null {
  if (!storageKey || typeof window === 'undefined') return null
  try {
    const raw = window.localStorage.getItem(storageKey)
    if (raw === null) return null
    const parsed = Number(raw)
    return Number.isFinite(parsed) ? parsed : null
  } catch {
    return null
  }
}

function writeStoredSize(storageKey: string | undefined, value: number): void {
  if (!storageKey || typeof window === 'undefined') return
  try {
    window.localStorage.setItem(storageKey, String(Math.round(value * 100) / 100))
  } catch {
    // Ignore storage quota or private-mode failures.
  }
}

/**
 * Accessible horizontal/vertical draggable split pane with WAI-ARIA separator semantics,
 * keyboard arrow stepping (`Shift` large step, `Home`/`End`), double-click reset,
 * optional pane collapse toggles, and optional `localStorage` persistence.
 */
export function ResizableSplitPane({
  orientation = 'horizontal',
  unit = 'px',
  resizablePane = 'primary',
  primary,
  secondary,
  size: controlledSize,
  defaultSize: defaultSizeProp,
  minSize: minSizeProp,
  maxSize: maxSizeProp,
  step: stepProp,
  largeStep: largeStepProp,
  onSizeChange,
  primaryCollapsed: controlledPrimaryCollapsed,
  secondaryCollapsed: controlledSecondaryCollapsed,
  defaultPrimaryCollapsed = false,
  defaultSecondaryCollapsed = false,
  onPrimaryCollapsedChange,
  onSecondaryCollapsedChange,
  collapsiblePrimary = false,
  collapsibleSecondary = false,
  storageKey,
  dividerAriaLabel,
  className,
  primaryClassName,
  secondaryClassName,
  dividerClassName,
}: ResizableSplitPaneProps) {
  const { messages } = useWorkbenchUi()

  const defaultSize = defaultSizeProp ?? (unit === 'percent' ? 50 : 280)
  const minSize = minSizeProp ?? (unit === 'percent' ? 15 : 160)
  const maxSize = maxSizeProp ?? (unit === 'percent' ? 85 : 640)
  const step = stepProp ?? (unit === 'percent' ? 2 : 16)
  const largeStep = largeStepProp ?? (unit === 'percent' ? 10 : 64)

  const [uncontrolledSize, setUncontrolledSize] = useState<number>(() => {
    const stored = readStoredSize(storageKey)
    return clamp(stored ?? defaultSize, minSize, maxSize)
  })
  const [uncontrolledPrimaryCollapsed, setUncontrolledPrimaryCollapsed] = useState(defaultPrimaryCollapsed)
  const [uncontrolledSecondaryCollapsed, setUncontrolledSecondaryCollapsed] = useState(defaultSecondaryCollapsed)
  const [dragging, setDragging] = useState(false)

  const containerRef = useRef<HTMLDivElement | null>(null)
  const dragStateRef = useRef<{
    pointerId: number
    startPos: number
    startSize: number
    containerExtent: number
  } | null>(null)

  const isHorizontal = orientation === 'horizontal'
  const currentSize = clamp(controlledSize ?? uncontrolledSize, minSize, maxSize)
  const isPrimaryCollapsed = controlledPrimaryCollapsed ?? uncontrolledPrimaryCollapsed
  const isSecondaryCollapsed = controlledSecondaryCollapsed ?? uncontrolledSecondaryCollapsed

  const commitSize = useCallback(
    (nextRaw: number) => {
      const next = clamp(Math.round(nextRaw * 100) / 100, minSize, maxSize)
      if (controlledSize === undefined) {
        setUncontrolledSize(next)
      }
      writeStoredSize(storageKey, next)
      onSizeChange?.(next)
    },
    [controlledSize, maxSize, minSize, onSizeChange, storageKey],
  )

  const setPrimaryCollapsed = useCallback(
    (next: boolean) => {
      if (controlledPrimaryCollapsed === undefined) {
        setUncontrolledPrimaryCollapsed(next)
      }
      onPrimaryCollapsedChange?.(next)
    },
    [controlledPrimaryCollapsed, onPrimaryCollapsedChange],
  )

  const setSecondaryCollapsed = useCallback(
    (next: boolean) => {
      if (controlledSecondaryCollapsed === undefined) {
        setUncontrolledSecondaryCollapsed(next)
      }
      onSecondaryCollapsedChange?.(next)
    },
    [controlledSecondaryCollapsed, onSecondaryCollapsedChange],
  )

  const applyDeltaFromDrag = useCallback(
    (clientPos: number) => {
      const drag = dragStateRef.current
      if (!drag) return
      const rawPxDelta = clientPos - drag.startPos
      const signedPxDelta = resizablePane === 'primary' ? rawPxDelta : -rawPxDelta
      const deltaInUnit = unit === 'percent' ? (signedPxDelta / Math.max(drag.containerExtent, 1)) * 100 : signedPxDelta
      commitSize(drag.startSize + deltaInUnit)
    },
    [commitSize, resizablePane, unit],
  )

  useEffect(() => {
    if (!dragging) return
    const handleWindowMove = (event: globalThis.PointerEvent) => {
      applyDeltaFromDrag(isHorizontal ? event.clientX : event.clientY)
    }
    const handleWindowUp = () => {
      dragStateRef.current = null
      setDragging(false)
    }
    window.addEventListener('pointermove', handleWindowMove)
    window.addEventListener('pointerup', handleWindowUp)
    window.addEventListener('pointercancel', handleWindowUp)
    return () => {
      window.removeEventListener('pointermove', handleWindowMove)
      window.removeEventListener('pointerup', handleWindowUp)
      window.removeEventListener('pointercancel', handleWindowUp)
    }
  }, [dragging, applyDeltaFromDrag, isHorizontal])

  const handleDividerPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 && event.pointerType === 'mouse') return
    if (isPrimaryCollapsed || isSecondaryCollapsed) return
    event.preventDefault()
    const rect = containerRef.current?.getBoundingClientRect()
    const extent = rect ? (isHorizontal ? rect.width : rect.height) : 0
    dragStateRef.current = {
      pointerId: event.pointerId,
      startPos: isHorizontal ? event.clientX : event.clientY,
      startSize: currentSize,
      containerExtent: extent > 0 ? extent : 1000,
    }
    try {
      event.currentTarget.setPointerCapture(event.pointerId)
    } catch {
      // Synthetic pointer events in test environments may not have active pointer capture.
    }
    setDragging(true)
  }

  const handleDividerPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!dragStateRef.current) return
    applyDeltaFromDrag(isHorizontal ? event.clientX : event.clientY)
  }

  const handleDividerPointerUp = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!dragStateRef.current) return
    try {
      if (event.currentTarget.hasPointerCapture(event.pointerId)) {
        event.currentTarget.releasePointerCapture(event.pointerId)
      }
    } catch {
      // Ignore release errors on synthetic events.
    }
    dragStateRef.current = null
    setDragging(false)
  }

  const handleDividerDoubleClick = () => {
    if (isPrimaryCollapsed) setPrimaryCollapsed(false)
    if (isSecondaryCollapsed) setSecondaryCollapsed(false)
    commitSize(defaultSize)
  }

  const handleDividerKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const deltaStep = event.shiftKey ? largeStep : step
    const sign = resizablePane === 'primary' ? 1 : -1

    if (isHorizontal && event.key === 'ArrowLeft') {
      event.preventDefault()
      commitSize(currentSize - deltaStep * sign)
    } else if (isHorizontal && event.key === 'ArrowRight') {
      event.preventDefault()
      commitSize(currentSize + deltaStep * sign)
    } else if (!isHorizontal && event.key === 'ArrowUp') {
      event.preventDefault()
      commitSize(currentSize - deltaStep * sign)
    } else if (!isHorizontal && event.key === 'ArrowDown') {
      event.preventDefault()
      commitSize(currentSize + deltaStep * sign)
    } else if (event.key === 'Home') {
      event.preventDefault()
      commitSize(minSize)
    } else if (event.key === 'End') {
      event.preventDefault()
      commitSize(maxSize)
    } else if (event.key === 'Enter') {
      event.preventDefault()
      commitSize(defaultSize)
    }
  }

  const sizeCss = unit === 'percent' ? `${currentSize}%` : `${currentSize}px`
  const primaryStyle =
    !isPrimaryCollapsed && !isSecondaryCollapsed && resizablePane === 'primary'
      ? isHorizontal
        ? { width: sizeCss }
        : { height: sizeCss }
      : undefined
  const secondaryStyle =
    !isPrimaryCollapsed && !isSecondaryCollapsed && resizablePane === 'secondary'
      ? isHorizontal
        ? { width: sizeCss }
        : { height: sizeCss }
      : undefined

  const showDivider = !(isPrimaryCollapsed && isSecondaryCollapsed)
  const resolvedAriaLabel = dividerAriaLabel ?? messages.workbench.resizeHandle

  return (
    <div
      ref={containerRef}
      data-orientation={orientation}
      data-dragging={dragging ? 'true' : undefined}
      className={cn(
        'flex min-h-0 min-w-0 h-full w-full overflow-hidden',
        isHorizontal ? 'flex-row' : 'flex-col',
        dragging && 'select-none',
        className,
      )}
    >
      {!isPrimaryCollapsed && (
        <div
          data-slot="split-primary"
          style={primaryStyle}
          className={cn(
            'min-h-0 min-w-0 overflow-hidden',
            resizablePane === 'primary' && !isSecondaryCollapsed ? 'shrink-0' : 'flex-1',
            primaryClassName,
          )}
        >
          {primary}
        </div>
      )}

      {showDivider && (
        <div
          role="separator"
          tabIndex={0}
          aria-orientation={isHorizontal ? 'vertical' : 'horizontal'}
          aria-valuemin={minSize}
          aria-valuemax={maxSize}
          aria-valuenow={Math.round(currentSize)}
          aria-label={resolvedAriaLabel}
          onPointerDown={handleDividerPointerDown}
          onPointerMove={handleDividerPointerMove}
          onPointerUp={handleDividerPointerUp}
          onPointerCancel={handleDividerPointerUp}
          onDoubleClick={handleDividerDoubleClick}
          onKeyDown={handleDividerKeyDown}
          className={cn(
            'group relative z-10 flex shrink-0 items-center justify-center bg-[var(--app-border)] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--app-ring)]',
            isHorizontal ? 'w-1.5 cursor-col-resize flex-col' : 'h-1.5 cursor-row-resize flex-row',
            dragging ? 'bg-[var(--app-primary)]' : 'hover:bg-[var(--app-primary-border)]',
            (isPrimaryCollapsed || isSecondaryCollapsed) && 'cursor-default',
            dividerClassName,
          )}
        >
          <span
            aria-hidden="true"
            className={cn(
              'pointer-events-none rounded-full bg-[var(--app-border-strong)] transition-colors group-hover:bg-[var(--app-primary)]',
              isHorizontal ? 'h-8 w-0.5' : 'h-0.5 w-8',
              dragging && 'bg-[var(--app-primary)]',
            )}
          />

          {(collapsiblePrimary || collapsibleSecondary) && (
            <div
              className={cn(
                'absolute flex items-center gap-0.5 rounded-full border border-[var(--app-border)] bg-[var(--app-surface-raised)] p-0.5 shadow-xs',
                isHorizontal ? 'flex-col' : 'flex-row',
              )}
              onPointerDown={(e) => e.stopPropagation()}
              onDoubleClick={(e) => e.stopPropagation()}
            >
              {collapsiblePrimary && (
                <AppActionTooltip
                  content={isPrimaryCollapsed ? messages.common.expand : messages.common.collapse}
                  side={isHorizontal ? 'right' : 'bottom'}
                >
                  <button
                    type="button"
                    aria-label={isPrimaryCollapsed ? messages.common.expand : messages.common.collapse}
                    onClick={() => setPrimaryCollapsed(!isPrimaryCollapsed)}
                    className="inline-flex h-5 w-5 items-center justify-center rounded-full text-[var(--app-fg-muted)] hover:bg-[var(--app-surface-muted)] hover:text-[var(--app-fg)] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--app-ring)]"
                  >
                    {isHorizontal ? (
                      isPrimaryCollapsed ? (
                        <ChevronRight className="h-3 w-3" aria-hidden="true" />
                      ) : (
                        <ChevronLeft className="h-3 w-3" aria-hidden="true" />
                      )
                    ) : isPrimaryCollapsed ? (
                      <ChevronDown className="h-3 w-3" aria-hidden="true" />
                    ) : (
                      <ChevronUp className="h-3 w-3" aria-hidden="true" />
                    )}
                  </button>
                </AppActionTooltip>
              )}
              {collapsibleSecondary && (
                <AppActionTooltip
                  content={isSecondaryCollapsed ? messages.common.expand : messages.common.collapse}
                  side={isHorizontal ? 'left' : 'top'}
                >
                  <button
                    type="button"
                    aria-label={isSecondaryCollapsed ? messages.common.expand : messages.common.collapse}
                    onClick={() => setSecondaryCollapsed(!isSecondaryCollapsed)}
                    className="inline-flex h-5 w-5 items-center justify-center rounded-full text-[var(--app-fg-muted)] hover:bg-[var(--app-surface-muted)] hover:text-[var(--app-fg)] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--app-ring)]"
                  >
                    {isHorizontal ? (
                      isSecondaryCollapsed ? (
                        <ChevronLeft className="h-3 w-3" aria-hidden="true" />
                      ) : (
                        <ChevronRight className="h-3 w-3" aria-hidden="true" />
                      )
                    ) : isSecondaryCollapsed ? (
                      <ChevronUp className="h-3 w-3" aria-hidden="true" />
                    ) : (
                      <ChevronDown className="h-3 w-3" aria-hidden="true" />
                    )}
                  </button>
                </AppActionTooltip>
              )}
            </div>
          )}
        </div>
      )}

      {!isSecondaryCollapsed && (
        <div
          data-slot="split-secondary"
          style={secondaryStyle}
          className={cn(
            'min-h-0 min-w-0 overflow-hidden',
            resizablePane === 'secondary' && !isPrimaryCollapsed ? 'shrink-0' : 'flex-1',
            secondaryClassName,
          )}
        >
          {secondary}
        </div>
      )}
    </div>
  )
}
