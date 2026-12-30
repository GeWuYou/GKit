import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useOptionalConfirm } from '../components/ui/ConfirmDialog.js'
import { useWorkbenchUi } from '../provider/WorkbenchUiProvider.js'

export type UnsavedChangesRisk = 'confirm' | 'auto-persist'

export interface UnsavedChangesEntry {
  id: string
  label?: string
  message?: string | (() => string)
  discard?: () => void
  /** Optional synchronous flush callback invoked on `pagehide` and before navigation checks. */
  flush?: () => void
  /** `'auto-persist'` flushes silently without blocking leave prompts; defaults to `'confirm'`. */
  risk?: UnsavedChangesRisk
}

export interface RegisterUnsavedChangesOptions {
  label?: string
  message?: string | (() => string)
  discard?: () => void
  flush?: () => void
  risk?: UnsavedChangesRisk
}

export type UnsavedChangesGuard = () => boolean | Promise<boolean>

export interface UnsavedChangesContextValue {
  hasUnsavedChanges: boolean
  dirtyEntries: readonly UnsavedChangesEntry[]
  isDirtyEntry: (id: string) => boolean
  confirmNavigation: (guard?: UnsavedChangesGuard) => Promise<boolean>
  confirmEntries: (ids: readonly string[], guard?: UnsavedChangesGuard) => Promise<boolean>
  discardEntries: (ids: readonly string[]) => void
}

interface UnsavedChangesInternalContextValue extends UnsavedChangesContextValue {
  setEntry: (id: string, dirty: boolean, options?: RegisterUnsavedChangesOptions) => void
}

const DEFAULT_CONTEXT: UnsavedChangesInternalContextValue = {
  hasUnsavedChanges: false,
  dirtyEntries: [],
  isDirtyEntry: () => false,
  confirmNavigation: async () => true,
  confirmEntries: async () => true,
  discardEntries: () => {},
  setEntry: () => {},
}

const UnsavedChangesContext = createContext<UnsavedChangesInternalContextValue>(DEFAULT_CONTEXT)

export interface UnsavedChangesProviderProps {
  children: ReactNode
  onConfirmNavigation?: (entries: readonly UnsavedChangesEntry[]) => boolean | Promise<boolean>
  warnOnBeforeUnload?: boolean
}

function resolveEntryMessage(entry: UnsavedChangesEntry | undefined): string | undefined {
  if (!entry?.message) return undefined
  return typeof entry.message === 'function' ? entry.message() : entry.message
}

function runDiscardHandlers(entries: readonly UnsavedChangesEntry[]): void {
  for (const entry of entries) {
    entry.discard?.()
  }
}

export function UnsavedChangesProvider({
  children,
  onConfirmNavigation,
  warnOnBeforeUnload = true,
}: UnsavedChangesProviderProps) {
  const { messages } = useWorkbenchUi()
  const optionalConfirm = useOptionalConfirm()

  const entriesRef = useRef<Map<string, UnsavedChangesEntry>>(new Map())
  const onConfirmRef = useRef(onConfirmNavigation)
  onConfirmRef.current = onConfirmNavigation
  const optionalConfirmRef = useRef(optionalConfirm)
  optionalConfirmRef.current = optionalConfirm
  const messagesRef = useRef(messages.unsavedChanges)
  messagesRef.current = messages.unsavedChanges

  const [dirtyEntries, setDirtyEntries] = useState<readonly UnsavedChangesEntry[]>([])

  const syncEntries = useCallback((): void => {
    setDirtyEntries(Array.from(entriesRef.current.values()))
  }, [])

  const setEntry = useCallback(
    (id: string, dirty: boolean, options?: RegisterUnsavedChangesOptions): void => {
      const map = entriesRef.current
      if (!dirty) {
        if (map.delete(id)) {
          syncEntries()
        }
        return
      }

      const existing = map.get(id)
      const label = options?.label
      const message = options?.message
      const discard = options?.discard
      const flush = options?.flush
      const risk = options?.risk

      if (
        existing &&
        existing.label === label &&
        existing.message === message &&
        existing.discard === discard &&
        existing.flush === flush &&
        existing.risk === risk
      ) {
        return
      }

      const nextEntry: UnsavedChangesEntry = {
        id,
        ...(label !== undefined ? { label } : {}),
        ...(message !== undefined ? { message } : {}),
        ...(discard !== undefined ? { discard } : {}),
        ...(flush !== undefined ? { flush } : {}),
        ...(risk !== undefined ? { risk } : {}),
      }
      map.set(id, nextEntry)
      syncEntries()
    },
    [syncEntries],
  )

  const confirmTargetEntries = useCallback(
    async (targetEntries: readonly UnsavedChangesEntry[], guard?: UnsavedChangesGuard): Promise<boolean> => {
      if (targetEntries.length === 0) {
        return true
      }

      for (const entry of targetEntries) {
        entry.flush?.()
      }

      const blockingEntries = targetEntries.filter((entry) => entry.risk !== 'auto-persist')
      if (blockingEntries.length === 0) {
        return true
      }

      let confirmed = false
      if (guard) {
        confirmed = Boolean(await guard())
      } else if (onConfirmRef.current) {
        confirmed = Boolean(await onConfirmRef.current(blockingEntries))
      } else if (optionalConfirmRef.current) {
        const copy = messagesRef.current
        const customMessage = resolveEntryMessage(blockingEntries[0])
        confirmed = await optionalConfirmRef.current({
          title: copy.title,
          description: customMessage ?? copy.description,
          confirmLabel: copy.leaveAction,
          cancelLabel: copy.stayAction,
          danger: true,
        })
      } else if (typeof window !== 'undefined' && typeof window.confirm === 'function') {
        const customMessage = resolveEntryMessage(blockingEntries[0])
        confirmed = window.confirm(customMessage ?? messagesRef.current.description)
      }

      if (confirmed) {
        runDiscardHandlers(blockingEntries)
      }
      return confirmed
    },
    [],
  )

  const confirmNavigation = useCallback(
    (guard?: UnsavedChangesGuard): Promise<boolean> => {
      return confirmTargetEntries(Array.from(entriesRef.current.values()), guard)
    },
    [confirmTargetEntries],
  )

  const confirmEntries = useCallback(
    (ids: readonly string[], guard?: UnsavedChangesGuard): Promise<boolean> => {
      const seen = new Set<string>()
      const matched: UnsavedChangesEntry[] = []
      for (const id of ids) {
        if (seen.has(id)) continue
        seen.add(id)
        const entry = entriesRef.current.get(id)
        if (entry) matched.push(entry)
      }
      return confirmTargetEntries(matched, guard)
    },
    [confirmTargetEntries],
  )

  const discardEntries = useCallback((ids: readonly string[]): void => {
    const seen = new Set<string>()
    for (const id of ids) {
      if (seen.has(id)) continue
      seen.add(id)
      entriesRef.current.get(id)?.discard?.()
    }
  }, [])

  const isDirtyEntry = useCallback((id: string): boolean => entriesRef.current.has(id), [])

  const hasUnsavedChanges = dirtyEntries.length > 0
  const hasBlockingUnsavedChanges = dirtyEntries.some((entry) => entry.risk !== 'auto-persist')

  useEffect(() => {
    if (!hasUnsavedChanges || typeof window === 'undefined') {
      return
    }
    const onPageHide = (): void => {
      for (const entry of entriesRef.current.values()) {
        entry.flush?.()
      }
    }
    window.addEventListener('pagehide', onPageHide)
    return () => {
      window.removeEventListener('pagehide', onPageHide)
    }
  }, [hasUnsavedChanges])

  useEffect(() => {
    if (!warnOnBeforeUnload || !hasBlockingUnsavedChanges || typeof window === 'undefined') {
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
  }, [warnOnBeforeUnload, hasBlockingUnsavedChanges])

  const value = useMemo<UnsavedChangesInternalContextValue>(
    () => ({
      hasUnsavedChanges,
      dirtyEntries,
      isDirtyEntry,
      confirmNavigation,
      confirmEntries,
      discardEntries,
      setEntry,
    }),
    [hasUnsavedChanges, dirtyEntries, isDirtyEntry, confirmNavigation, confirmEntries, discardEntries, setEntry],
  )

  return <UnsavedChangesContext.Provider value={value}>{children}</UnsavedChangesContext.Provider>
}

export function useUnsavedChanges(): UnsavedChangesContextValue {
  const { hasUnsavedChanges, dirtyEntries, isDirtyEntry, confirmNavigation, confirmEntries, discardEntries } =
    useContext(UnsavedChangesContext)
  return { hasUnsavedChanges, dirtyEntries, isDirtyEntry, confirmNavigation, confirmEntries, discardEntries }
}

export function useRegisterUnsavedChanges(
  id: string,
  dirty: boolean,
  labelOrOptions?: string | RegisterUnsavedChangesOptions,
): void {
  const { setEntry } = useContext(UnsavedChangesContext)
  const label = typeof labelOrOptions === 'string' ? labelOrOptions : labelOrOptions?.label
  const message = typeof labelOrOptions === 'object' ? labelOrOptions?.message : undefined
  const discard = typeof labelOrOptions === 'object' ? labelOrOptions?.discard : undefined
  const flush = typeof labelOrOptions === 'object' ? labelOrOptions?.flush : undefined
  const risk = typeof labelOrOptions === 'object' ? labelOrOptions?.risk : undefined

  const discardRef = useRef(discard)
  discardRef.current = discard
  const stableDiscard = useCallback(() => {
    discardRef.current?.()
  }, [])
  const hasDiscard = typeof discard === 'function'

  const flushRef = useRef(flush)
  flushRef.current = flush
  const stableFlush = useCallback(() => {
    flushRef.current?.()
  }, [])
  const hasFlush = typeof flush === 'function'

  useEffect(() => {
    setEntry(id, dirty, {
      ...(label !== undefined ? { label } : {}),
      ...(message !== undefined ? { message } : {}),
      ...(hasDiscard ? { discard: stableDiscard } : {}),
      ...(hasFlush ? { flush: stableFlush } : {}),
      ...(risk !== undefined ? { risk } : {}),
    })
  }, [setEntry, id, dirty, label, message, hasDiscard, stableDiscard, hasFlush, stableFlush, risk])

  useEffect(() => {
    return () => {
      setEntry(id, false)
    }
  }, [setEntry, id])
}
