export {
  DEFAULT_MAX_CLOSED_HISTORY,
  DEFAULT_MAX_WORKBENCH_TABS,
  createInitialWorkbenchTabsState,
  createWorkbenchTabsReducer,
  getCloseImpact,
  useWorkbenchTabs,
  type UseWorkbenchTabsResult,
  type WorkbenchTabCloseAction,
  type WorkbenchTabCloseImpact,
  type WorkbenchTabRecord,
  type WorkbenchTabsAction,
  type WorkbenchTabsOptions,
  type WorkbenchTabsState,
} from './workbenchTabs.js'
export {
  createAppearanceController,
  useAppearanceController,
  type AppearanceController,
  type AppearanceControllerOptions,
  type AppearanceControllerSnapshot,
} from './appearanceController.js'
export { AppCompactAppearanceControls, type AppCompactAppearanceControlsProps } from './AppCompactAppearanceControls.js'
export {
  AppShellSidebar,
  isShellRouteActive,
  type AppShellSidebarProps,
  type ShellLinkRenderProps,
  type ShellNavGroup,
  type ShellNavItem,
  type ShellSidebarSlot,
} from './AppShellSidebar.js'
export { AppShellHeader, type AppShellHeaderProps } from './AppShellHeader.js'
export { AppShellMobileBottomNav, type AppShellMobileBottomNavProps } from './AppShellMobileBottomNav.js'
export { AppShellMoreSheet, type AppShellMoreSheetProps } from './AppShellMoreSheet.js'
export { AppWorkbenchShell, type AppWorkbenchShellProps } from './AppWorkbenchShell.js'
export {
  AppSplitWorkbenchShell,
  type AppSplitWorkbenchShellProps,
  type SplitWorkbenchHeaderControls,
} from './AppSplitWorkbenchShell.js'
export { SkipLink, type SkipLinkProps } from '../ui/SkipLink.js'
export { AppSidePanelTransition, type AppSidePanelTransitionProps } from '../ui/AppSidePanelTransition.js'
