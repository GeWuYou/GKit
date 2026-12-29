import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'

export interface UnsavedChangesEntry {
  id: string
  label?: string
}

export type UnsavedChangesGuard = () => boolean | Promise<boolean>

export interface UnsavedChangesContextValue {
  hasUnsavedChanges: boolean
  dirtyEntries: readonly UnsavedChangesEntry[]
  confirmNavigation: (guard?: UnsavedChangesGuard) => Promise<boolean>
}

interface UnsavedChangesInternalContextValue extends UnsavedChangesContextValue {
  setEntry: (id: string, dirty: boolean, label?: string) => void
}

const DEFAULT_CONFIRM_MESSAGE = 'You have unsaved changes. Leave anyway?'

const DEFAULT_CONTEXT: UnsavedChangesInternalContextValue = {
  hasUnsavedChanges: false,
  dirtyEntries: [],
  confirmNavigation: async () => true,
  setEntry: () => {},
}

const UnsavedChangesContext = createContext<UnsavedChangesInternalContextValue>(DEFAULT_CONTEXT)

export interface UnsavedChangesProviderProps {
  children: ReactNode
  onConfirmNavigation?: (entries: readonly UnsavedChangesEntry[]) => boolean | Promise<boolean>
  warnOnBeforeUnload?: boolean
}

export function UnsavedChangesProvider({
  children,
  onConfirmNavigation,
  warnOnBeforeUnload = true,
}: UnsavedChangesProviderProps) {
  const entriesRef = useRef<Map<string, UnsavedChangesEntry>>(new Map())
  const onConfirmRef = useRef(onConfirmNavigation)
  onConfirmRef.current = onConfirmNavigation

  const [dirtyEntries, setDirtyEntries] = useState<readonly UnsavedChangesEntry[]>([])

  const syncEntries = useCallback((): void => {
    setDirtyEntries(Array.from(entriesRef.current.values()))
  }, [])

  const setEntry = useCallback(
    (id: string, dirty: boolean, label?: string): void => {
      const map = entriesRef.current
      if (!dirty) {
        if (map.delete(id)) {
          syncEntries()
        }
        return
      }

      const existing = map.get(id)
      if (existing && existing.label === label) {
        return
      }

      map.set(id, label === undefined ? { id } : { id, label })
      syncEntries()
    },
    [syncEntries],
  )

  const confirmNavigation = useCallback(async (guard?: UnsavedChangesGuard): Promise<boolean> => {
    const currentEntries = Array.from(entriesRef.current.values())
    if (currentEntries.length === 0) {
      return true
    }

    if (guard) {
      return Boolean(await guard())
    }

    if (onConfirmRef.current) {
      return Boolean(await onConfirmRef.current(currentEntries))
    }

    if (typeof window !== 'undefined' && typeof window.confirm === 'function') {
      return window.confirm(DEFAULT_CONFIRM_MESSAGE)
    }

    return false
  }, [])

  const hasUnsavedChanges = dirtyEntries.length > 0

  useEffect(() => {
    if (!warnOnBeforeUnload || !hasUnsavedChanges || typeof window === 'undefined') {
      return
    }

    const onBeforeUnload = (event: BeforeUnloadEvent): void => {
      event.preventDefault()
      event.returnValue = ''
    }

    window.addEventListener('beforeunload', onBeforeUnload)
    return () => {
      window.removeEventListener('beforeunload', onBeforeUnload)
    }
  }, [warnOnBeforeUnload, hasUnsavedChanges])

  const value = useMemo<UnsavedChangesInternalContextValue>(
    () => ({
      hasUnsavedChanges,
      dirtyEntries,
      confirmNavigation,
      setEntry,
    }),
    [hasUnsavedChanges, dirtyEntries, confirmNavigation, setEntry],
  )

  return <UnsavedChangesContext.Provider value={value}>{children}</UnsavedChangesContext.Provider>
}

export function useUnsavedChanges(): UnsavedChangesContextValue {
  const { hasUnsavedChanges, dirtyEntries, confirmNavigation } = useContext(UnsavedChangesContext)
  return { hasUnsavedChanges, dirtyEntries, confirmNavigation }
}

export function useRegisterUnsavedChanges(id: string, dirty: boolean, label?: string): void {
  const { setEntry } = useContext(UnsavedChangesContext)

  useEffect(() => {
    setEntry(id, dirty, label)
  }, [setEntry, id, dirty, label])

  useEffect(() => {
    return () => {
      setEntry(id, false)
    }
  }, [setEntry, id])
}
