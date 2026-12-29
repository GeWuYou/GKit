import { createContext, useContext, type MouseEvent } from 'react'

export type ListPanelDisplayMode = 'table' | 'cards'

export interface AppListPanelModeContextValue {
  /** Container-measured display mode published by a child `AppDataTable`, or `null` when unmeasured/standalone. */
  mode: ListPanelDisplayMode | null
  setMode: (mode: ListPanelDisplayMode | null) => void
}

export const AppListPanelModeContext = createContext<AppListPanelModeContextValue | null>(null)

export function useAppListPanelMode(): ListPanelDisplayMode | null {
  return useContext(AppListPanelModeContext)?.mode ?? null
}

export interface AppDataTableDisplayContextValue {
  compact: boolean
}

export const DEFAULT_DISPLAY_CONTEXT: AppDataTableDisplayContextValue = { compact: false }
export const COMPACT_DISPLAY_CONTEXT: AppDataTableDisplayContextValue = { compact: true }

export const AppDataTableDisplayContext = createContext<AppDataTableDisplayContextValue>(DEFAULT_DISPLAY_CONTEXT)

export function useAppDataTableCompact(): boolean {
  return useContext(AppDataTableDisplayContext).compact
}

export type RowDataAttributes = Record<string, string | number | boolean | undefined>

const INTERACTIVE_CHILD_SELECTOR =
  'button, a[href], input, textarea, select, label, [role="button"], [role="checkbox"], [role="switch"], [role="menuitem"], [role="option"], [contenteditable="true"], [data-row-click-ignore="true"]'

export function isInteractiveDescendant(event: MouseEvent<HTMLTableRowElement>): boolean {
  const target = event.target
  if (!(target instanceof Element)) return false
  const interactive = target.closest(INTERACTIVE_CHILD_SELECTOR)
  return Boolean(interactive && interactive !== event.currentTarget && event.currentTarget.contains(interactive))
}

export function hasUnclippedMaxWidth(cls?: string): boolean {
  return Boolean(cls && /\bmax-w-/.test(cls) && !/\boverflow-/.test(cls))
}

export function normalizeDataAttributes(attrs?: RowDataAttributes): Record<string, string> {
  if (!attrs) return {}
  const normalized: Record<string, string> = {}
  for (const [key, value] of Object.entries(attrs)) {
    if (value !== undefined) normalized[key.startsWith('data-') ? key : `data-${key}`] = String(value)
  }
  return normalized
}
