import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { Maximize2, Minimize2, PanelLeft, PanelRight } from 'lucide-react'
import { useMediaQuery } from '../../hooks/useMediaQuery.js'
import { cn } from '../../lib/cn.js'
import { useWorkbenchUi } from '../../provider/WorkbenchUiProvider.js'
import { AppActionTooltip } from '../ui/AppActionTooltip.js'
import { Button } from '../ui/Button.js'
import { ResizableSplitPane } from '../ui/ResizableSplitPane.js'

export interface AppSplitWorkbenchShellProps {
  /** Optional custom header replacing the built-in title/chrome bar (hidden in Zen mode). */
  header?: ReactNode
  /** Built-in header title when `header` is not provided. */
  title?: ReactNode
  /** Extra actions rendered in the built-in header alongside rail & Zen toggles. */
  headerActions?: ReactNode
  /** Optional secondary toolbar rendered beneath the header (hidden in Zen mode). */
  toolbar?: ReactNode
  /** Collapsible, resizable left rail content. */
  leftRail?: ReactNode
  /** Collapsible, resizable right inspector content. */
  rightInspector?: ReactNode
  /** Viewport-locked center stage content. */
  children: ReactNode
  defaultLeftSize?: number
  minLeftSize?: number
  maxLeftSize?: number
  defaultRightSize?: number
  minRightSize?: number
  maxRightSize?: number
  leftOpen?: boolean
  defaultLeftOpen?: boolean
  onLeftOpenChange?: (open: boolean) => void
  rightOpen?: boolean
  defaultRightOpen?: boolean
  onRightOpenChange?: (open: boolean) => void
  zenMode?: boolean
  defaultZenMode?: boolean
  onZenModeChange?: (zen: boolean) => void
  /** Whether to show the built-in Zen mode toggle button and Escape exit shortcut. Defaults to `true`. */
  enableZenMode?: boolean
  /** Responsive desktop breakpoint media query. Defaults to `'(min-width: 1024px)'`. */
  desktopMediaQuery?: string
  /** Optional `localStorage` prefix for persisting split widths. */
  storageKey?: string
  className?: string
  stageClassName?: string
  leftRailClassName?: string
  rightInspectorClassName?: string
}

/**
 * Pro split-pane workbench shell with collapsible/resizable left rail and right inspector,
 * viewport-locked center stage (`min-h-0 overflow-hidden`), Zen mode with Escape exit,
 * responsive narrow-viewport auto-collapse, and optional `localStorage` split persistence.
 */
export function AppSplitWorkbenchShell({
  header,
  title,
  headerActions,
  toolbar,
  leftRail,
  rightInspector,
  children,
  defaultLeftSize = 260,
  minLeftSize = 180,
  maxLeftSize = 480,
  defaultRightSize = 320,
  minRightSize = 220,
  maxRightSize = 560,
  leftOpen: controlledLeftOpen,
  defaultLeftOpen = true,
  onLeftOpenChange,
  rightOpen: controlledRightOpen,
  defaultRightOpen = true,
  onRightOpenChange,
  zenMode: controlledZenMode,
  defaultZenMode = false,
  onZenModeChange,
  enableZenMode = true,
  desktopMediaQuery = '(min-width: 1024px)',
  storageKey,
  className,
  stageClassName,
  leftRailClassName,
  rightInspectorClassName,
}: AppSplitWorkbenchShellProps) {
  const { messages } = useWorkbenchUi()
  const isDesktop = useMediaQuery(desktopMediaQuery, true)

  const [uncontrolledLeftOpen, setUncontrolledLeftOpen] = useState(defaultLeftOpen)
  const [uncontrolledRightOpen, setUncontrolledRightOpen] = useState(defaultRightOpen)
  const [narrowLeftOpen, setNarrowLeftOpen] = useState(false)
  const [narrowRightOpen, setNarrowRightOpen] = useState(false)
  const [uncontrolledZenMode, setUncontrolledZenMode] = useState(defaultZenMode)

  const isZen = controlledZenMode ?? uncontrolledZenMode

  const isLeftOpen = isDesktop ? (controlledLeftOpen ?? uncontrolledLeftOpen) : narrowLeftOpen
  const isRightOpen = isDesktop ? (controlledRightOpen ?? uncontrolledRightOpen) : narrowRightOpen

  const setZen = useCallback(
    (next: boolean) => {
      if (controlledZenMode === undefined) {
        setUncontrolledZenMode(next)
      }
      onZenModeChange?.(next)
    },
    [controlledZenMode, onZenModeChange],
  )

  const toggleLeft = useCallback(() => {
    if (isDesktop) {
      const next = !(controlledLeftOpen ?? uncontrolledLeftOpen)
      if (controlledLeftOpen === undefined) setUncontrolledLeftOpen(next)
      onLeftOpenChange?.(next)
    } else {
      setNarrowLeftOpen((prev) => !prev)
    }
  }, [controlledLeftOpen, isDesktop, onLeftOpenChange, uncontrolledLeftOpen])

  const toggleRight = useCallback(() => {
    if (isDesktop) {
      const next = !(controlledRightOpen ?? uncontrolledRightOpen)
      if (controlledRightOpen === undefined) setUncontrolledRightOpen(next)
      onRightOpenChange?.(next)
    } else {
      setNarrowRightOpen((prev) => !prev)
    }
  }, [controlledRightOpen, isDesktop, onRightOpenChange, uncontrolledRightOpen])

  useEffect(() => {
    if (!enableZenMode || !isZen) return
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !event.defaultPrevented) {
        event.preventDefault()
        setZen(false)
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [enableZenMode, isZen, setZen])

  const hasLeft = leftRail !== undefined && leftRail !== null
  const hasRight = rightInspector !== undefined && rightInspector !== null
  const showBuiltInHeader = !header && (title || headerActions || hasLeft || hasRight || enableZenMode)

  const stageElement = (
    <main
      data-slot="workbench-stage"
      className={cn(
        'relative flex h-full w-full min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-[var(--app-bg)]',
        stageClassName,
      )}
    >
      {children}
      {isZen && enableZenMode && (
        <div className="absolute top-3 right-3 z-[var(--app-z-sticky)]">
          <AppActionTooltip content={messages.workbench.exitZenMode} side="left">
            <Button
              type="button"
              variant="outline"
              size="sm"
              aria-label={messages.workbench.exitZenMode}
              onClick={() => setZen(false)}
              className="shadow-[var(--app-shadow-floating)]"
            >
              <Minimize2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{messages.workbench.exitZenMode}</span>
            </Button>
          </AppActionTooltip>
        </div>
      )}
    </main>
  )

  const centerWithRight =
    hasRight && !isZen ? (
      <ResizableSplitPane
        orientation="horizontal"
        unit="px"
        resizablePane="secondary"
        defaultSize={defaultRightSize}
        minSize={minRightSize}
        maxSize={maxRightSize}
        secondaryCollapsed={!isRightOpen}
        storageKey={storageKey ? `${storageKey}:right` : undefined}
        primary={stageElement}
        secondary={
          <aside
            data-slot="workbench-right-inspector"
            className={cn(
              'flex h-full w-full min-h-0 min-w-0 flex-col overflow-hidden border-l border-[var(--app-border)] bg-[var(--app-surface)]',
              rightInspectorClassName,
            )}
          >
            {rightInspector}
          </aside>
        }
      />
    ) : (
      stageElement
    )

  const workspaceBody =
    hasLeft && !isZen ? (
      <ResizableSplitPane
        orientation="horizontal"
        unit="px"
        resizablePane="primary"
        defaultSize={defaultLeftSize}
        minSize={minLeftSize}
        maxSize={maxLeftSize}
        primaryCollapsed={!isLeftOpen}
        storageKey={storageKey ? `${storageKey}:left` : undefined}
        primary={
          <aside
            data-slot="workbench-left-rail"
            className={cn(
              'flex h-full w-full min-h-0 min-w-0 flex-col overflow-hidden border-r border-[var(--app-border)] bg-[var(--app-surface)]',
              leftRailClassName,
            )}
          >
            {leftRail}
          </aside>
        }
        secondary={centerWithRight}
      />
    ) : (
      centerWithRight
    )

  return (
    <div
      data-slot="split-workbench-shell"
      data-zen={isZen ? 'true' : undefined}
      className={cn(
        'flex h-dvh w-full min-h-0 min-w-0 flex-col overflow-hidden bg-[var(--app-bg)] text-[var(--app-fg)]',
        className,
      )}
    >
      {!isZen && header}

      {!isZen && showBuiltInHeader && (
        <header className="flex h-12 shrink-0 items-center justify-between gap-2 border-b border-[var(--app-border)] bg-[var(--app-header-bg)] px-3 backdrop-blur-sm">
          <div className="flex min-w-0 items-center gap-2">
            {hasLeft && (
              <AppActionTooltip content={messages.workbench.toggleLeftRail} side="bottom">
                <Button
                  type="button"
                  variant={isLeftOpen ? 'secondary' : 'ghost'}
                  size="iconSm"
                  aria-label={messages.workbench.toggleLeftRail}
                  aria-pressed={isLeftOpen}
                  onClick={toggleLeft}
                >
                  <PanelLeft className="h-4 w-4" aria-hidden="true" />
                </Button>
              </AppActionTooltip>
            )}
            {title && <div className="min-w-0 truncate text-sm font-semibold text-[var(--app-fg)]">{title}</div>}
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            {headerActions}
            {enableZenMode && (
              <AppActionTooltip content={messages.workbench.zenMode} side="bottom">
                <Button
                  type="button"
                  variant="ghost"
                  size="iconSm"
                  aria-label={messages.workbench.zenMode}
                  aria-pressed={isZen}
                  onClick={() => setZen(true)}
                >
                  <Maximize2 className="h-4 w-4" aria-hidden="true" />
                </Button>
              </AppActionTooltip>
            )}
            {hasRight && (
              <AppActionTooltip content={messages.workbench.toggleRightInspector} side="bottom">
                <Button
                  type="button"
                  variant={isRightOpen ? 'secondary' : 'ghost'}
                  size="iconSm"
                  aria-label={messages.workbench.toggleRightInspector}
                  aria-pressed={isRightOpen}
                  onClick={toggleRight}
                >
                  <PanelRight className="h-4 w-4" aria-hidden="true" />
                </Button>
              </AppActionTooltip>
            )}
          </div>
        </header>
      )}

      {!isZen && toolbar && (
        <div
          data-slot="workbench-toolbar"
          className="shrink-0 border-b border-[var(--app-border)] bg-[var(--app-surface)] px-3 py-2"
        >
          {toolbar}
        </div>
      )}

      <div className="flex min-h-0 min-w-0 flex-1 overflow-hidden">{workspaceBody}</div>
    </div>
  )
}
