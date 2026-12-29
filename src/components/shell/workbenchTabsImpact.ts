import type { WorkbenchTabRecord, WorkbenchTabsState } from './workbenchTabs.js'

export type WorkbenchTabCloseAction =
  | { type: 'close'; id: string }
  | { type: 'closeLeft'; id: string }
  | { type: 'closeRight'; id: string }
  | { type: 'closeOthers'; id: string }
  | { type: 'closeAll' }

export interface WorkbenchTabCloseImpact {
  readonly closedTabs: readonly WorkbenchTabRecord[]
  readonly closedDirtyTabs: readonly WorkbenchTabRecord[]
  readonly nextActiveId: string | null
  readonly nextActiveTab: WorkbenchTabRecord | null
}

function isTabClosable(tab: WorkbenchTabRecord): boolean {
  if (tab.pinned) return false
  return tab.closable ?? true
}

/**
 * Pure preview helper computing which tabs (and specifically which dirty tabs) would be closed
 * and which tab would become active for a close action, without mutating state.
 */
export function getCloseImpact(state: WorkbenchTabsState, action: WorkbenchTabCloseAction): WorkbenchTabCloseImpact {
  let closedTabs: WorkbenchTabRecord[] = []
  let nextTabs: readonly WorkbenchTabRecord[] = state.tabs
  let nextActiveId: string | null = state.activeId

  switch (action.type) {
    case 'close': {
      const idx = state.tabs.findIndex((t) => t.id === action.id)
      if (idx >= 0 && isTabClosable(state.tabs[idx]!)) {
        const target = state.tabs[idx]!
        closedTabs = [target]
        nextTabs = state.tabs.filter((t) => t.id !== action.id)
        if (state.activeId === action.id) {
          const fallback = nextTabs[Math.min(idx, nextTabs.length - 1)] ?? nextTabs[0] ?? null
          nextActiveId = fallback?.id ?? null
        }
      }
      break
    }
    case 'closeLeft': {
      const idx = state.tabs.findIndex((t) => t.id === action.id)
      if (idx > 0) {
        closedTabs = state.tabs.slice(0, idx).filter(isTabClosable)
        if (closedTabs.length > 0) {
          const closedIds = new Set(closedTabs.map((t) => t.id))
          nextTabs = state.tabs.filter((t) => !closedIds.has(t.id))
          const activeRemoved = state.activeId !== null && closedIds.has(state.activeId)
          nextActiveId = activeRemoved
            ? (nextTabs.find((t) => t.id === action.id)?.id ?? nextTabs[0]?.id ?? null)
            : state.activeId
        }
      }
      break
    }
    case 'closeRight': {
      const idx = state.tabs.findIndex((t) => t.id === action.id)
      if (idx >= 0 && idx < state.tabs.length - 1) {
        closedTabs = state.tabs.slice(idx + 1).filter(isTabClosable)
        if (closedTabs.length > 0) {
          const closedIds = new Set(closedTabs.map((t) => t.id))
          nextTabs = state.tabs.filter((t) => !closedIds.has(t.id))
          const activeRemoved = state.activeId !== null && closedIds.has(state.activeId)
          nextActiveId = activeRemoved
            ? (nextTabs.find((t) => t.id === action.id)?.id ?? nextTabs[nextTabs.length - 1]?.id ?? null)
            : state.activeId
        }
      }
      break
    }
    case 'closeOthers': {
      closedTabs = state.tabs.filter((t) => t.id !== action.id && isTabClosable(t))
      if (closedTabs.length > 0) {
        const closedIds = new Set(closedTabs.map((t) => t.id))
        nextTabs = state.tabs.filter((t) => !closedIds.has(t.id))
        nextActiveId = nextTabs.find((t) => t.id === action.id)?.id ?? nextTabs[0]?.id ?? null
      }
      break
    }
    case 'closeAll': {
      const protectedTabs = state.tabs.filter((t) => !isTabClosable(t))
      const fallbackKeep =
        protectedTabs.length === 0 ? (state.tabs.find((t) => t.id === state.activeId) ?? state.tabs[0] ?? null) : null
      const keepIds = new Set<string>([...protectedTabs.map((t) => t.id), ...(fallbackKeep ? [fallbackKeep.id] : [])])
      closedTabs = state.tabs.filter((t) => !keepIds.has(t.id))
      if (closedTabs.length > 0) {
        nextTabs = state.tabs.filter((t) => keepIds.has(t.id))
        const activeRemoved = state.activeId !== null && !keepIds.has(state.activeId)
        nextActiveId = activeRemoved ? (nextTabs[0]?.id ?? null) : state.activeId
      }
      break
    }
  }

  return {
    closedTabs,
    closedDirtyTabs: closedTabs.filter((t) => Boolean(t.dirty)),
    nextActiveId,
    nextActiveTab: nextActiveId ? (nextTabs.find((t) => t.id === nextActiveId) ?? null) : null,
  }
}
