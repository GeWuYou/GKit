import { useId, useMemo, useState, type ReactNode, type Ref } from 'react'
import { useMediaQuery } from '../../hooks/useMediaQuery.js'
import { cn } from '../../lib/cn.js'
import { AppScrollArea } from '../ui/AppScrollArea.js'
import { SkipLink } from '../ui/SkipLink.js'
import { AppShellHeader } from './AppShellHeader.js'
import { AppShellMobileBottomNav } from './AppShellMobileBottomNav.js'
import { AppShellMoreSheet } from './AppShellMoreSheet.js'
import {
  AppShellSidebar,
  type ShellLinkRenderProps,
  type ShellNavGroup,
  type ShellNavItem,
  type ShellSidebarSlot,
} from './AppShellSidebar.js'

export interface AppWorkbenchShellProps {
  navGroups: readonly ShellNavGroup[]
  pathname: string
  pageTitle: ReactNode
  brand?: ShellSidebarSlot
  sidebarFooter?: ShellSidebarSlot
  headerLeading?: ReactNode
  headerTrailing?: ReactNode
  tabStrip?: ReactNode
  moreSheetFooter?: ReactNode
  sidebarCollapsed?: boolean
  onToggleSidebar?: () => void
  onOpenCommandPalette?: () => void
  commandPaletteShortcut?: string
  hasMoreIndicator?: boolean
  maxMobileBottomItems?: number
  renderLink?: (props: ShellLinkRenderProps) => ReactNode
  onNavigate?: (to: string, item: ShellNavItem) => void
  mainViewportRef?: Ref<HTMLDivElement>
  /** Explicit ID for the `<main>` landmark targeted by the built-in `<SkipLink>`. */
  mainId?: string
  /** Optional custom label for the built-in `<SkipLink>`. */
  skipLinkLabel?: string
  /** Mount the built-in keyboard `<SkipLink>` targeting `<main>`. Defaults to `true`. */
  showSkipLink?: boolean
  mainClassName?: string
  className?: string
  children: ReactNode
}

/**
 * Router-agnostic responsive workbench shell combining collapsible desktop/tablet sidebar,
 * sticky glass header, optional workspace tab strip, bounded `<AppScrollArea>` main stage,
 * mobile bottom navigation, and mobile "More" drawer sheet.
 */
export function AppWorkbenchShell({
  navGroups,
  pathname,
  pageTitle,
  brand,
  sidebarFooter,
  headerLeading,
  headerTrailing,
  tabStrip,
  moreSheetFooter,
  sidebarCollapsed = false,
  onToggleSidebar,
  onOpenCommandPalette,
  commandPaletteShortcut,
  hasMoreIndicator = false,
  maxMobileBottomItems = 4,
  renderLink,
  onNavigate,
  mainViewportRef,
  mainId,
  skipLinkLabel,
  showSkipLink = true,
  mainClassName,
  className,
  children,
}: AppWorkbenchShellProps) {
  const generatedMainId = useId()
  const resolvedMainId = mainId ?? `workbench-main-${generatedMainId}`
  const isDesktop = useMediaQuery('(min-width: 1024px)', true)
  const [tabletExpanded, setTabletExpanded] = useState(false)
  const [moreSheetOpen, setMoreSheetOpen] = useState(false)

  const railCollapsed = isDesktop ? sidebarCollapsed : !tabletExpanded

  const handleToggleSidebar = () => {
    if (isDesktop) {
      onToggleSidebar?.()
    } else {
      setTabletExpanded((prev) => !prev)
    }
  }

  const mobileBottomItems = useMemo(() => {
    const all = navGroups.flatMap((g) => g.items)
    const explicit = all.filter((i) => i.mobilePrimary)
    const pool = explicit.length > 0 ? explicit : all
    return pool.slice(0, Math.max(1, maxMobileBottomItems))
  }, [navGroups, maxMobileBottomItems])

  return (
    <div className={cn('flex h-dvh w-full overflow-hidden app-canvas-bg text-[var(--app-fg)]', className)}>
      {showSkipLink && <SkipLink targetId={resolvedMainId} label={skipLinkLabel} />}
      <AppShellSidebar
        navGroups={navGroups}
        pathname={pathname}
        collapsed={railCollapsed}
        brand={brand}
        footer={sidebarFooter}
        renderLink={renderLink}
        onNavigate={onNavigate}
      />

      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        <AppShellHeader
          title={pageTitle}
          sidebarCollapsed={railCollapsed}
          onToggleSidebar={onToggleSidebar || !isDesktop ? handleToggleSidebar : undefined}
          onOpenCommandPalette={onOpenCommandPalette}
          commandPaletteShortcut={commandPaletteShortcut}
          leading={headerLeading}
          trailing={headerTrailing}
        />

        {tabStrip}

        <main
          id={resolvedMainId}
          tabIndex={-1}
          className="flex min-h-0 flex-1 flex-col overflow-hidden focus:outline-none"
        >
          <AppScrollArea className="min-h-0 flex-1" viewportRef={mainViewportRef}>
            <div
              className={cn(
                '@container/main mx-auto w-full max-w-[var(--app-page-wide)] px-3 py-4 sm:px-6 sm:py-6 lg:px-8',
                mainClassName,
              )}
            >
              {children}
            </div>
          </AppScrollArea>
        </main>

        <AppShellMobileBottomNav
          items={mobileBottomItems}
          pathname={pathname}
          hasMoreIndicator={hasMoreIndicator}
          moreOpen={moreSheetOpen}
          onOpenMore={() => setMoreSheetOpen(true)}
          renderLink={renderLink}
          onNavigate={onNavigate}
        />
      </div>

      <AppShellMoreSheet
        open={moreSheetOpen}
        onOpenChange={setMoreSheetOpen}
        navGroups={navGroups}
        pathname={pathname}
        footer={moreSheetFooter}
        renderLink={renderLink}
        onNavigate={onNavigate}
      />
    </div>
  )
}
