import { useCallback, useMemo, useState, type ReactNode } from 'react'
import { Maximize2, Minimize2, PanelLeft, PanelRight } from 'lucide-react'
import { useMediaQuery } from '../../hooks/useMediaQuery.js'
import { cn } from '../../lib/cn.js'
import { useEscapeCommand } from '../../platform/shortcuts/react.js'
import { useWorkbenchUi } from '../../provider/WorkbenchUiProvider.js'
import { AppActionTooltip } from '../ui/AppActionTooltip.js'
import { Button } from '../ui/Button.js'
import { ResizableSplitPane } from '../ui/ResizableSplitPane.js'

export interface SplitWorkbenchHeaderControls {
  leftOpen: boolean
  rightOpen: boolean
  zen: boolean
  toggleLeft: () => void
  toggleRight: () => void
  toggleZen: () => void
}

export interface AppSplitWorkbenchShellProps {
  /** Optional custom header replacing the built-in title/chrome bar (hidden in Zen mode). */
  header?: ReactNode
  /** Optional render-prop header receiving live rail/zen toggle controls (takes precedence over `header`). */
  renderHeader?: (controls: SplitWorkbenchHeaderControls) => ReactNode
  /** Built-in header title when neither `renderHeader` nor `header` is provided. */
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
  /** Stage landmark element tag. Pass `'div'` when nested inside `<AppWorkbenchShell>`. Defaults to `'main'`. */
  mainElement?: 'main' | 'div'
  /** Accessible `aria-label` for the left `<aside>` rail landmark. */
  leftLabel?: string
  /** Accessible `aria-label` for the right `<aside>` inspector landmark. */
  rightLabel?: string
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
  /** Optional `localStorage` prefix for persisting split widths and uncontrolled open/collapsed states. */
  storageKey?: string
  className?: string
  stageClassName?: string
  leftRailClassName?: string
  rightInspectorClassName?: string
}

function readStoredBoolean(key: string | undefined, fallback: boolean): boolean {
  if (!key || typeof window === 'undefined') return fallback
  try {
    const raw = window.localStorage.getItem(key)
    if (raw === 'true') return true
    if (raw === 'false') return false
    return fallback
  } catch {
    return fallback
  }
}

function writeStoredBoolean(key: string | undefined, value: boolean): void {
  if (!key || typeof window === 'undefined') return
  try {
    window.localStorage.setItem(key, value ? 'true' : 'false')
  } catch {
    // Ignore storage quota or private-mode failures.
  }
}

/**
 * Pro split-pane workbench shell with collapsible/resizable left rail and right inspector,
 * viewport-locked center stage (`min-h-0 overflow-hidden`), Zen mode with Escape exit,
 * responsive narrow-viewport auto-collapse, unique `<aside>` landmark labels,
 * optional `renderHeader` controls, and optional `localStorage` split persistence.
 */
export function AppSplitWorkbenchShell({
  header,
  renderHeader,
  title,
  headerActions,
  toolbar,
  leftRail,
  rightInspector,
  children,
  mainElement = 'main',
  leftLabel,
  rightLabel,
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

  const leftOpenKey = storageKey ? `${storageKey}:leftOpen` : undefined
  const rightOpenKey = storageKey ? `${storageKey}:rightOpen` : undefined

  const [uncontrolledLeftOpen, setUncontrolledLeftOpen] = useState(() =>
    readStoredBoolean(leftOpenKey, defaultLeftOpen),
  )
  const [uncontrolledRightOpen, setUncontrolledRightOpen] = useState(() =>
    readStoredBoolean(rightOpenKey, defaultRightOpen),
  )
  const [narrowLeftOpen, setNarrowLeftOpen] = useState(false)
  const [narrowRightOpen, setNarrowRightOpen] = useState(false)
  const [uncontrolledZenMode, setUncontrolledZenMode] = useState(defaultZenMode)

  const isZen = controlledZenMode ?? uncontrolledZenMode

  const isLeftOpen =
    controlledLeftOpen !== undefined ? controlledLeftOpen : isDesktop ? uncontrolledLeftOpen : narrowLeftOpen
  const isRightOpen =
    controlledRightOpen !== undefined ? controlledRightOpen : isDesktop ? uncontrolledRightOpen : narrowRightOpen

  const setZen = useCallback(
    (next: boolean) => {
      if (controlledZenMode === undefined) {
        setUncontrolledZenMode(next)
      }
      onZenModeChange?.(next)
    },
    [controlledZenMode, onZenModeChange],
  )

  const toggleZen = useCallback(() => {
    setZen(!isZen)
  }, [isZen, setZen])

  const toggleLeft = useCallback(() => {
    const next = !isLeftOpen
    if (controlledLeftOpen === undefined) {
      if (isDesktop) {
        setUncontrolledLeftOpen(next)
        writeStoredBoolean(leftOpenKey, next)
      } else {
        setNarrowLeftOpen(next)
      }
    } else if (isDesktop) {
      writeStoredBoolean(leftOpenKey, next)
    }
    onLeftOpenChange?.(next)
  }, [controlledLeftOpen, isDesktop, isLeftOpen, leftOpenKey, onLeftOpenChange])

  const toggleRight = useCallback(() => {
    const next = !isRightOpen
    if (controlledRightOpen === undefined) {
      if (isDesktop) {
        setUncontrolledRightOpen(next)
        writeStoredBoolean(rightOpenKey, next)
      } else {
        setNarrowRightOpen(next)
      }
    } else if (isDesktop) {
      writeStoredBoolean(rightOpenKey, next)
    }
    onRightOpenChange?.(next)
  }, [controlledRightOpen, isDesktop, isRightOpen, onRightOpenChange, rightOpenKey])

  useEscapeCommand({
    id: 'split-workbench.exit-zen',
    label: messages.workbench.exitZenMode,
    scopeKind: 'page',
    enabled: enableZenMode && isZen,
    allowInput: true,
    onEscape: () => setZen(false),
  })

  const headerControls = useMemo<SplitWorkbenchHeaderControls>(
    () => ({
      leftOpen: isLeftOpen,
      rightOpen: isRightOpen,
      zen: isZen,
      toggleLeft,
      toggleRight,
      toggleZen,
    }),
    [isLeftOpen, isRightOpen, isZen, toggleLeft, toggleRight, toggleZen],
  )

  const hasLeft = leftRail !== undefined && leftRail !== null
  const hasRight = rightInspector !== undefined && rightInspector !== null
  const hasCustomHeader = Boolean(renderHeader || header)
  const showBuiltInHeader = !hasCustomHeader && (title || headerActions || hasLeft || hasRight || enableZenMode)

  const StageTag = mainElement
  const stageElement = (
    <StageTag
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
    </StageTag>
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
            aria-label={rightLabel ?? messages.workbench.rightInspectorLabel}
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
            aria-label={leftLabel ?? messages.workbench.leftRailLabel}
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
      {!isZen && (renderHeader ? renderHeader(headerControls) : header)}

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
