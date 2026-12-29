export interface DraftHistoryEntry<T> {
  id: string
  label?: string
  timestamp: number
  snapshot: T
}

export interface DraftHistoryState<T> {
  draft: T | null
  past: DraftHistoryEntry<T>[]
  future: DraftHistoryEntry<T>[]
}

export type DraftHistoryAction<T> =
  | { type: 'RESET'; draft: T | null }
  | { type: 'SET_DRAFT'; draft: T; pushPast?: DraftHistoryEntry<T>; clearFuture?: boolean; maxHistory: number }
  | { type: 'PUSH_PAST'; entry: DraftHistoryEntry<T>; maxHistory: number }
  | {
      type: 'UNDO'
      pendingEntry: DraftHistoryEntry<T> | null
      currentEntryId: string
      timestamp: number
      maxHistory: number
      clone: (value: T) => T
      hash: (value: T) => string
    }
  | {
      type: 'REDO'
      currentEntryId: string
      timestamp: number
      maxHistory: number
      clone: (value: T) => T
    }
  | {
      type: 'RESTORE_ENTRY'
      entryId: string
      currentEntryId: string
      timestamp: number
      maxHistory: number
      clone: (value: T) => T
    }
  | { type: 'CLEAR_HISTORY' }

/**
 * Pure, React StrictMode-safe atomic reducer for draft undo/redo/restore history.
 * Never mutates refs or invokes nested state setters.
 */
export function draftHistoryReducer<T>(
  state: DraftHistoryState<T>,
  action: DraftHistoryAction<T>,
): DraftHistoryState<T> {
  switch (action.type) {
    case 'RESET':
      return { draft: action.draft, past: [], future: [] }

    case 'SET_DRAFT': {
      const limit = Math.max(1, action.maxHistory)
      const nextPast = action.pushPast ? [...state.past.slice(-(limit - 1)), action.pushPast] : state.past
      const nextFuture = action.pushPast || action.clearFuture ? [] : state.future
      return { draft: action.draft, past: nextPast, future: nextFuture }
    }

    case 'PUSH_PAST': {
      const limit = Math.max(1, action.maxHistory)
      return {
        ...state,
        past: [...state.past.slice(-(limit - 1)), action.entry],
        future: [],
      }
    }

    case 'UNDO': {
      if (state.draft === null) return state
      const limit = Math.max(1, action.maxHistory)
      if (action.pendingEntry && action.hash(action.pendingEntry.snapshot) !== action.hash(state.draft)) {
        const futureEntry: DraftHistoryEntry<T> = {
          id: action.currentEntryId,
          label: action.pendingEntry.label,
          timestamp: action.timestamp,
          snapshot: action.clone(state.draft),
        }
        return {
          draft: action.clone(action.pendingEntry.snapshot),
          past: state.past,
          future: [futureEntry, ...state.future].slice(0, limit),
        }
      }
      if (state.past.length === 0) return state
      const previous = state.past[state.past.length - 1]!
      const futureEntry: DraftHistoryEntry<T> = {
        id: action.currentEntryId,
        label: previous.label,
        timestamp: action.timestamp,
        snapshot: action.clone(state.draft),
      }
      return {
        draft: action.clone(previous.snapshot),
        past: state.past.slice(0, -1),
        future: [futureEntry, ...state.future].slice(0, limit),
      }
    }

    case 'REDO': {
      if (state.draft === null || state.future.length === 0) return state
      const limit = Math.max(1, action.maxHistory)
      const [nextEntry, ...rest] = state.future
      const pastEntry: DraftHistoryEntry<T> = {
        id: action.currentEntryId,
        label: nextEntry!.label,
        timestamp: action.timestamp,
        snapshot: action.clone(state.draft),
      }
      return {
        draft: action.clone(nextEntry!.snapshot),
        past: [...state.past.slice(-(limit - 1)), pastEntry],
        future: rest,
      }
    }

    case 'RESTORE_ENTRY': {
      if (state.draft === null) return state
      const limit = Math.max(1, action.maxHistory)
      const pastIdx = state.past.findIndex((entry) => entry.id === action.entryId)
      if (pastIdx >= 0) {
        const target = state.past[pastIdx]!
        const skipped = state.past.slice(pastIdx + 1)
        const currentEntry: DraftHistoryEntry<T> = {
          id: action.currentEntryId,
          timestamp: action.timestamp,
          snapshot: action.clone(state.draft),
        }
        return {
          draft: action.clone(target.snapshot),
          past: state.past.slice(0, pastIdx),
          future: [...skipped, currentEntry, ...state.future].slice(0, limit),
        }
      }
      const futureIdx = state.future.findIndex((entry) => entry.id === action.entryId)
      if (futureIdx >= 0) {
        const target = state.future[futureIdx]!
        const skipped = state.future.slice(0, futureIdx)
        const currentEntry: DraftHistoryEntry<T> = {
          id: action.currentEntryId,
          timestamp: action.timestamp,
          snapshot: action.clone(state.draft),
        }
        return {
          draft: action.clone(target.snapshot),
          past: [...state.past, currentEntry, ...skipped].slice(-limit),
          future: state.future.slice(futureIdx + 1),
        }
      }
      return state
    }

    case 'CLEAR_HISTORY':
      return { ...state, past: [], future: [] }
  }
}
