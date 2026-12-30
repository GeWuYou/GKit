import { useCallback, useEffect, useMemo, useReducer } from 'react'
import { getCloseImpact, type WorkbenchTabCloseAction, type WorkbenchTabCloseImpact } from './workbenchTabsImpact.js'

export { getCloseImpact, type WorkbenchTabCloseAction, type WorkbenchTabCloseImpact }

export const DEFAULT_MAX_WORKBENCH_TABS = 18
export const DEFAULT_MAX_CLOSED_HISTORY = 20

export interface WorkbenchTabRecord {
  id: string
  path: string
  label: string
  shortLabel?: string
  search?: string
  pinned?: boolean
  closable?: boolean
  /** Prevents unpinning or closing this tab (e.g., permanent home/overview tabs). */
  locked?: boolean
  dirty?: boolean
  meta?: Readonly<Record<string, unknown>>
}

export interface WorkbenchTabsState {
  tabs: readonly WorkbenchTabRecord[]
  activeId: string | null
  closedHistory: readonly WorkbenchTabRecord[]
}

export interface WorkbenchTabsOptions {
  maxTabs?: number
  maxClosedHistory?: number
  pinnedFirst?: boolean
  homeTab?: WorkbenchTabRecord
  initialTabs?: readonly WorkbenchTabRecord[]
  storageKey?: string
  storage?: Storage | null
}

export type WorkbenchTabsAction =
  | { type: 'open'; tab: Omit<WorkbenchTabRecord, 'id'> & { id?: string } }
  | { type: 'focus'; id: string }
  | { type: 'close'; id: string }
  | { type: 'closeLeft'; id: string }
  | { type: 'closeRight'; id: string }
  | { type: 'closeOthers'; id: string }
  | { type: 'closeAll' }
  | { type: 'reopenLastClosed' }
  | { type: 'togglePin'; id: string }
  | { type: 'setDirty'; id: string; dirty: boolean }
  | { type: 'reconcile'; allowedIds: readonly string[] }
  | { type: 'reset' }

function isClosable(tab: WorkbenchTabRecord): boolean {
  if (tab.pinned || tab.locked) return false
  return tab.closable ?? true
}

function orderTabs(tabs: readonly WorkbenchTabRecord[], pinnedFirst: boolean): WorkbenchTabRecord[] {
  if (!pinnedFirst) return [...tabs]
  return [...tabs].sort((a, b) => Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)))
}

function pushClosedHistory(
  history: readonly WorkbenchTabRecord[],
  closed: readonly WorkbenchTabRecord[],
  maxClosedHistory: number,
): WorkbenchTabRecord[] {
  if (closed.length === 0) return [...history]
  const closedIds = new Set(closed.map((t) => t.id))
  const sanitized = closed.map(({ dirty: _dirty, pinned: _pinned, ...rest }) => rest)
  const kept = history.filter((t) => !closedIds.has(t.id))
  return [...sanitized, ...kept].slice(0, maxClosedHistory)
}

function normalizeTabId(path: string, explicitId?: string): string {
  return explicitId ?? (path.split('?')[0] || '/')
}

export function createInitialWorkbenchTabsState(options: WorkbenchTabsOptions = {}): WorkbenchTabsState {
  const maxTabs = Math.max(1, options.maxTabs ?? DEFAULT_MAX_WORKBENCH_TABS)
  const pinnedFirst = options.pinnedFirst ?? true
  let loaded: WorkbenchTabRecord[] = options.initialTabs ? [...options.initialTabs] : []

  const store = options.storage ?? (typeof window !== 'undefined' ? window.sessionStorage : null)
  if (options.storageKey && store) {
    try {
      const raw = store.getItem(options.storageKey)
      if (raw) {
        const parsed = JSON.parse(raw) as unknown
        if (Array.isArray(parsed)) {
          loaded = parsed.filter(
            (item): item is WorkbenchTabRecord =>
              Boolean(item) &&
              typeof item === 'object' &&
              typeof (item as WorkbenchTabRecord).id === 'string' &&
              typeof (item as WorkbenchTabRecord).path === 'string' &&
              typeof (item as WorkbenchTabRecord).label === 'string',
          )
        }
      }
    } catch {
      // Ignore storage read errors.
    }
  }

  if (options.homeTab && !loaded.some((t) => t.id === options.homeTab!.id)) {
    loaded = [options.homeTab, ...loaded]
  }

  const deduped: WorkbenchTabRecord[] = []
  const seen = new Set<string>()
  for (const tab of loaded) {
    if (seen.has(tab.id)) continue
    seen.add(tab.id)
    deduped.push(tab)
  }

  const ordered = orderTabs(deduped, pinnedFirst).slice(0, maxTabs)
  return {
    tabs: ordered,
    activeId: ordered[0]?.id ?? null,
    closedHistory: [],
  }
}

/**
 * Pure headless reducer managing workbench page tabs: open/update, dirty tracking,
 * close/closeLeft/closeRight/closeOthers/closeAll, closed history + reopen, pinned-first ordering,
 * bounded MAX_TABS eviction, and RBAC/route reconciliation.
 */
export function createWorkbenchTabsReducer(options: WorkbenchTabsOptions = {}) {
  const maxTabs = Math.max(1, options.maxTabs ?? DEFAULT_MAX_WORKBENCH_TABS)
  const maxClosedHistory = Math.max(1, options.maxClosedHistory ?? DEFAULT_MAX_CLOSED_HISTORY)
  const pinnedFirst = options.pinnedFirst ?? true
  const homeTab = options.homeTab

  return function workbenchTabsReducer(state: WorkbenchTabsState, action: WorkbenchTabsAction): WorkbenchTabsState {
    switch (action.type) {
      case 'open': {
        const id = normalizeTabId(action.tab.path, action.tab.id)
        const existing = state.tabs.find((t) => t.id === id)
        const nextHistory = state.closedHistory.filter((t) => t.id !== id)

        if (existing) {
          const updated: WorkbenchTabRecord = {
            ...existing,
            ...action.tab,
            id,
            label: action.tab.label || existing.label,
            pinned: action.tab.pinned ?? existing.pinned,
            closable: action.tab.closable ?? existing.closable,
            locked: action.tab.locked ?? existing.locked,
            dirty: action.tab.dirty ?? existing.dirty,
          }
          return {
            tabs: orderTabs(
              state.tabs.map((t) => (t.id === id ? updated : t)),
              pinnedFirst,
            ),
            activeId: id,
            closedHistory: nextHistory,
          }
        }

        const created: WorkbenchTabRecord = {
          ...action.tab,
          id,
          pinned: Boolean(action.tab.pinned),
          locked: Boolean(action.tab.locked),
          closable: action.tab.closable ?? (!action.tab.pinned && !action.tab.locked),
          dirty: Boolean(action.tab.dirty),
        }

        let next = orderTabs([...state.tabs, created], pinnedFirst)
        if (next.length > maxTabs) {
          const evictIdx = next.findIndex((t) => isClosable(t) && !t.dirty && t.id !== id)
          if (evictIdx >= 0) {
            next = [...next.slice(0, evictIdx), ...next.slice(evictIdx + 1)]
          } else {
            const fallbackIdx = next.findIndex((t) => isClosable(t) && t.id !== id)
            if (fallbackIdx >= 0) {
              next = [...next.slice(0, fallbackIdx), ...next.slice(fallbackIdx + 1)]
            } else {
              next = next.slice(-maxTabs)
            }
          }
        }

        return { tabs: next, activeId: id, closedHistory: nextHistory }
      }

      case 'focus':
        return state.tabs.some((t) => t.id === action.id) ? { ...state, activeId: action.id } : state

      case 'close': {
        const idx = state.tabs.findIndex((t) => t.id === action.id)
        if (idx < 0) return state
        const target = state.tabs[idx]!
        if (!isClosable(target)) return state
        const next = state.tabs.filter((t) => t.id !== action.id)
        let nextActiveId = state.activeId
        if (state.activeId === action.id) {
          const fallback = next[Math.min(idx, next.length - 1)] ?? next[0] ?? null
          nextActiveId = fallback?.id ?? null
        }
        return {
          tabs: next,
          activeId: nextActiveId,
          closedHistory: pushClosedHistory(state.closedHistory, [target], maxClosedHistory),
        }
      }

      case 'closeLeft': {
        const idx = state.tabs.findIndex((t) => t.id === action.id)
        if (idx <= 0) return state
        const closed = state.tabs.slice(0, idx).filter(isClosable)
        if (closed.length === 0) return state
        const closedIds = new Set(closed.map((t) => t.id))
        const next = state.tabs.filter((t) => !closedIds.has(t.id))
        const activeRemoved = state.activeId !== null && closedIds.has(state.activeId)
        return {
          tabs: next,
          activeId: activeRemoved ? (next.find((t) => t.id === action.id)?.id ?? next[0]?.id ?? null) : state.activeId,
          closedHistory: pushClosedHistory(state.closedHistory, closed, maxClosedHistory),
        }
      }

      case 'closeRight': {
        const idx = state.tabs.findIndex((t) => t.id === action.id)
        if (idx < 0 || idx >= state.tabs.length - 1) return state
        const closed = state.tabs.slice(idx + 1).filter(isClosable)
        if (closed.length === 0) return state
        const closedIds = new Set(closed.map((t) => t.id))
        const next = state.tabs.filter((t) => !closedIds.has(t.id))
        const activeRemoved = state.activeId !== null && closedIds.has(state.activeId)
        return {
          tabs: next,
          activeId: activeRemoved
            ? (next.find((t) => t.id === action.id)?.id ?? next[next.length - 1]?.id ?? null)
            : state.activeId,
          closedHistory: pushClosedHistory(state.closedHistory, closed, maxClosedHistory),
        }
      }

      case 'closeOthers': {
        const closed = state.tabs.filter((t) => t.id !== action.id && isClosable(t))
        if (closed.length === 0) return state
        const closedIds = new Set(closed.map((t) => t.id))
        const next = state.tabs.filter((t) => !closedIds.has(t.id))
        return {
          tabs: next,
          activeId: next.find((t) => t.id === action.id)?.id ?? next[0]?.id ?? null,
          closedHistory: pushClosedHistory(state.closedHistory, closed, maxClosedHistory),
        }
      }

      case 'closeAll': {
        const protectedTabs = state.tabs.filter((t) => !isClosable(t))
        const fallbackKeep =
          protectedTabs.length === 0 ? (state.tabs.find((t) => t.id === state.activeId) ?? state.tabs[0] ?? null) : null
        const keepIds = new Set<string>([...protectedTabs.map((t) => t.id), ...(fallbackKeep ? [fallbackKeep.id] : [])])
        const closed = state.tabs.filter((t) => !keepIds.has(t.id))
        if (closed.length === 0) return state
        const next = state.tabs.filter((t) => keepIds.has(t.id))
        const activeRemoved = state.activeId !== null && !keepIds.has(state.activeId)
        return {
          tabs: next,
          activeId: activeRemoved ? (next[0]?.id ?? null) : state.activeId,
          closedHistory: pushClosedHistory(state.closedHistory, closed, maxClosedHistory),
        }
      }

      case 'reopenLastClosed': {
        if (state.closedHistory.length === 0) return state
        const [latest, ...rest] = state.closedHistory
        if (!latest) return state
        const reopened = workbenchTabsReducer({ ...state, closedHistory: rest }, { type: 'open', tab: latest })
        return reopened
      }

      case 'togglePin': {
        const target = state.tabs.find((t) => t.id === action.id)
        if (!target || target.id === homeTab?.id || target.locked === true) return state
        const next = orderTabs(
          state.tabs.map((t) =>
            t.id === action.id ? { ...t, pinned: !t.pinned, closable: t.pinned ? true : false } : t,
          ),
          pinnedFirst,
        )
        return { ...state, tabs: next }
      }

      case 'setDirty': {
        const id = normalizeTabId(action.id)
        const next = state.tabs.map((t) => (t.id === action.id || t.id === id ? { ...t, dirty: action.dirty } : t))
        return { ...state, tabs: next }
      }

      case 'reconcile': {
        const allowed = new Set<string>(action.allowedIds)
        if (homeTab) allowed.add(homeTab.id)
        const next = state.tabs.filter((t) => t.pinned || t.locked || allowed.has(t.id))
        if (next.length === state.tabs.length) return state
        const activeStillPresent = state.activeId !== null && next.some((t) => t.id === state.activeId)
        return {
          ...state,
          tabs: next,
          activeId: activeStillPresent ? state.activeId : (next[0]?.id ?? null),
        }
      }

      case 'reset':
        return {
          tabs: homeTab ? [homeTab] : [],
          activeId: homeTab?.id ?? null,
          closedHistory: [],
        }

      default:
        return state
    }
  }
}

export interface UseWorkbenchTabsResult {
  tabs: readonly WorkbenchTabRecord[]
  activeId: string | null
  activeTab: WorkbenchTabRecord | null
  closedHistory: readonly WorkbenchTabRecord[]
  canReopenClosed: boolean
  getCloseImpact: (action: WorkbenchTabCloseAction) => WorkbenchTabCloseImpact
  openTab: (tab: Omit<WorkbenchTabRecord, 'id'> & { id?: string }) => void
  focusTab: (id: string) => void
  closeTab: (id: string) => void
  closeLeftTabs: (id: string) => void
  closeRightTabs: (id: string) => void
  closeOtherTabs: (id: string) => void
  closeAllClosableTabs: () => void
  reopenLastClosed: () => void
  togglePinTab: (id: string) => void
  setTabDirty: (id: string, dirty: boolean) => void
  reconcileTabs: (allowedIds: readonly string[]) => void
  resetTabs: () => void
}

export function useWorkbenchTabs(options: WorkbenchTabsOptions = {}): UseWorkbenchTabsResult {
  const reducer = useMemo(
    () =>
      createWorkbenchTabsReducer({
        maxTabs: options.maxTabs,
        maxClosedHistory: options.maxClosedHistory,
        pinnedFirst: options.pinnedFirst,
        homeTab: options.homeTab,
      }),
    [options.maxTabs, options.maxClosedHistory, options.pinnedFirst, options.homeTab],
  )

  const [state, dispatch] = useReducer(reducer, options, createInitialWorkbenchTabsState)

  useEffect(() => {
    const store = options.storage ?? (typeof window !== 'undefined' ? window.sessionStorage : null)
    if (!options.storageKey || !store) return
    try {
      const clean = state.tabs.map(({ dirty: _dirty, ...rest }) => rest)
      store.setItem(options.storageKey, JSON.stringify(clean))
    } catch {
      // Ignore storage quota or private-mode errors.
    }
  }, [options.storage, options.storageKey, state.tabs])

  const openTab = useCallback((tab: Omit<WorkbenchTabRecord, 'id'> & { id?: string }) => {
    dispatch({ type: 'open', tab })
  }, [])
  const focusTab = useCallback((id: string) => dispatch({ type: 'focus', id }), [])
  const closeTab = useCallback((id: string) => dispatch({ type: 'close', id }), [])
  const closeLeftTabs = useCallback((id: string) => dispatch({ type: 'closeLeft', id }), [])
  const closeRightTabs = useCallback((id: string) => dispatch({ type: 'closeRight', id }), [])
  const closeOtherTabs = useCallback((id: string) => dispatch({ type: 'closeOthers', id }), [])
  const closeAllClosableTabs = useCallback(() => dispatch({ type: 'closeAll' }), [])
  const reopenLastClosed = useCallback(() => dispatch({ type: 'reopenLastClosed' }), [])
  const togglePinTab = useCallback((id: string) => dispatch({ type: 'togglePin', id }), [])
  const setTabDirty = useCallback((id: string, dirty: boolean) => dispatch({ type: 'setDirty', id, dirty }), [])
  const reconcileTabs = useCallback((allowedIds: readonly string[]) => dispatch({ type: 'reconcile', allowedIds }), [])
  const resetTabs = useCallback(() => dispatch({ type: 'reset' }), [])

  const activeTab = useMemo(
    () => (state.activeId ? (state.tabs.find((t) => t.id === state.activeId) ?? null) : null),
    [state.activeId, state.tabs],
  )
  const previewCloseImpact = useCallback((action: WorkbenchTabCloseAction) => getCloseImpact(state, action), [state])

  return {
    tabs: state.tabs,
    activeId: state.activeId,
    activeTab,
    closedHistory: state.closedHistory,
    canReopenClosed: state.closedHistory.length > 0,
    getCloseImpact: previewCloseImpact,
    openTab,
    focusTab,
    closeTab,
    closeLeftTabs,
    closeRightTabs,
    closeOtherTabs,
    closeAllClosableTabs,
    reopenLastClosed,
    togglePinTab,
    setTabDirty,
    reconcileTabs,
    resetTabs,
  }
}
