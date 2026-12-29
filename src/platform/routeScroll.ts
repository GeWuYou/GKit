import { useCallback, useEffect, useLayoutEffect, useRef, type RefObject } from 'react'

export interface ScrollPosition {
  top: number
  left: number
}

export interface RouteScrollStorage {
  get(key: string): ScrollPosition | undefined
  set(key: string, position: ScrollPosition): void
  delete?(key: string): void
  clear?(): void
}

export interface RouteScrollCoordinatorOptions {
  routeKey: string
  viewportRef: RefObject<HTMLElement | null>
  storage?: RouteScrollStorage | Storage
  storageKey?: string
  restoreOnPop?: boolean
  navigationType?: 'push' | 'replace' | 'pop'
  maxEntries?: number
  enabled?: boolean
}

export interface RouteScrollCoordinatorHandle {
  saveNow: () => void
  restoreNow: () => void
  reset: () => void
  getSavedPosition: (key?: string) => ScrollPosition | undefined
}

const DEFAULT_MAX_ENTRIES = 50
const DEFAULT_STORAGE_KEY = 'gkit:route-scroll'

const useIsomorphicLayoutEffect = typeof window !== 'undefined' ? useLayoutEffect : useEffect

function isWebStorage(value: RouteScrollStorage | Storage | undefined): value is Storage {
  return (
    value !== undefined &&
    typeof (value as Storage).getItem === 'function' &&
    typeof (value as Storage).setItem === 'function'
  )
}

function normalizePosition(position: ScrollPosition): ScrollPosition {
  return {
    top: Number.isFinite(position.top) && position.top > 0 ? position.top : 0,
    left: Number.isFinite(position.left) && position.left > 0 ? position.left : 0,
  }
}

export function createRouteScrollStore(maxEntries = DEFAULT_MAX_ENTRIES): RouteScrollStorage {
  const limit = Math.max(1, Math.floor(maxEntries))
  const map = new Map<string, ScrollPosition>()

  return {
    get(key: string): ScrollPosition | undefined {
      const existing = map.get(key)
      if (!existing) return undefined
      map.delete(key)
      map.set(key, existing)
      return { ...existing }
    },
    set(key: string, position: ScrollPosition): void {
      if (map.has(key)) {
        map.delete(key)
      }
      map.set(key, normalizePosition(position))
      while (map.size > limit) {
        const oldestKey = map.keys().next().value
        if (oldestKey === undefined) break
        map.delete(oldestKey)
      }
    },
    delete(key: string): void {
      map.delete(key)
    },
    clear(): void {
      map.clear()
    },
  }
}

function createWebStorageAdapter(storage: Storage, storageKey: string, maxEntries: number): RouteScrollStorage {
  const limit = Math.max(1, Math.floor(maxEntries))

  const readEntries = (): [string, ScrollPosition][] => {
    try {
      const raw = storage.getItem(storageKey)
      if (!raw) return []
      const parsed: unknown = JSON.parse(raw)
      if (!Array.isArray(parsed)) return []
      const entries: [string, ScrollPosition][] = []
      for (const item of parsed) {
        if (
          Array.isArray(item) &&
          typeof item[0] === 'string' &&
          item[1] &&
          typeof item[1] === 'object' &&
          typeof (item[1] as ScrollPosition).top === 'number' &&
          typeof (item[1] as ScrollPosition).left === 'number'
        ) {
          entries.push([item[0], normalizePosition(item[1] as ScrollPosition)])
        }
      }
      return entries
    } catch {
      return []
    }
  }

  const writeEntries = (entries: [string, ScrollPosition][]): void => {
    try {
      storage.setItem(storageKey, JSON.stringify(entries))
    } catch {
      // Ignore quota or privacy mode errors.
    }
  }

  return {
    get(key: string): ScrollPosition | undefined {
      const entries = readEntries()
      const idx = entries.findIndex(([entryKey]) => entryKey === key)
      if (idx === -1) return undefined
      const [found] = entries.splice(idx, 1)
      entries.push(found)
      writeEntries(entries)
      return { ...found[1] }
    },
    set(key: string, position: ScrollPosition): void {
      const entries = readEntries().filter(([entryKey]) => entryKey !== key)
      entries.push([key, normalizePosition(position)])
      while (entries.length > limit) {
        entries.shift()
      }
      writeEntries(entries)
    },
    delete(key: string): void {
      const entries = readEntries().filter(([entryKey]) => entryKey !== key)
      writeEntries(entries)
    },
    clear(): void {
      try {
        storage.removeItem(storageKey)
      } catch {
        // Ignore storage errors.
      }
    },
  }
}

export function useRouteScrollCoordinator(options: RouteScrollCoordinatorOptions): RouteScrollCoordinatorHandle {
  const {
    routeKey,
    viewportRef,
    storage,
    storageKey = DEFAULT_STORAGE_KEY,
    restoreOnPop = true,
    navigationType,
    maxEntries = DEFAULT_MAX_ENTRIES,
    enabled = true,
  } = options

  const fallbackStoreRef = useRef<{ limit: number; store: RouteScrollStorage } | null>(null)
  if (!fallbackStoreRef.current || fallbackStoreRef.current.limit !== maxEntries) {
    fallbackStoreRef.current = {
      limit: maxEntries,
      store: createRouteScrollStore(maxEntries),
    }
  }

  const webAdapterRef = useRef<{
    storage: Storage
    storageKey: string
    maxEntries: number
    adapter: RouteScrollStorage
  } | null>(null)

  const resolveStore = useCallback((): RouteScrollStorage => {
    if (isWebStorage(storage)) {
      if (
        !webAdapterRef.current ||
        webAdapterRef.current.storage !== storage ||
        webAdapterRef.current.storageKey !== storageKey ||
        webAdapterRef.current.maxEntries !== maxEntries
      ) {
        webAdapterRef.current = {
          storage,
          storageKey,
          maxEntries,
          adapter: createWebStorageAdapter(storage, storageKey, maxEntries),
        }
      }
      return webAdapterRef.current.adapter
    }
    return storage ?? fallbackStoreRef.current!.store
  }, [storage, storageKey, maxEntries])

  const activeRouteKeyRef = useRef<string>(routeKey)
  const previousRouteKeyRef = useRef<string | null>(null)
  const pendingPopRef = useRef<boolean>(false)

  useEffect(() => {
    if (!enabled || typeof window === 'undefined') return
    const onPopState = (): void => {
      pendingPopRef.current = true
    }
    window.addEventListener('popstate', onPopState)
    return () => {
      window.removeEventListener('popstate', onPopState)
    }
  }, [enabled])

  const saveForKey = useCallback(
    (key: string): void => {
      const viewport = viewportRef.current
      if (!viewport) return
      resolveStore().set(key, {
        top: viewport.scrollTop,
        left: viewport.scrollLeft,
      })
    },
    [resolveStore, viewportRef],
  )

  const applyPosition = useCallback(
    (position: ScrollPosition): void => {
      const viewport = viewportRef.current
      if (!viewport) return
      viewport.scrollTop = position.top
      viewport.scrollLeft = position.left
    },
    [viewportRef],
  )

  useEffect(() => {
    if (!enabled) return
    const viewport = viewportRef.current
    if (!viewport) return

    const onScroll = (): void => {
      resolveStore().set(activeRouteKeyRef.current, {
        top: viewport.scrollTop,
        left: viewport.scrollLeft,
      })
    }

    viewport.addEventListener('scroll', onScroll, { passive: true })
    return () => {
      viewport.removeEventListener('scroll', onScroll)
    }
  }, [enabled, resolveStore, viewportRef, routeKey])

  useIsomorphicLayoutEffect(() => {
    if (!enabled) {
      activeRouteKeyRef.current = routeKey
      previousRouteKeyRef.current = routeKey
      return
    }

    const prevKey = previousRouteKeyRef.current
    if (prevKey !== null && prevKey !== routeKey) {
      saveForKey(prevKey)
    }

    activeRouteKeyRef.current = routeKey
    previousRouteKeyRef.current = routeKey

    const wasPop = pendingPopRef.current || navigationType === 'pop'
    pendingPopRef.current = false

    const store = resolveStore()
    const saved = store.get(routeKey)

    const shouldRestore =
      restoreOnPop && saved !== undefined && (wasPop || (navigationType !== 'push' && navigationType !== 'replace'))

    if (shouldRestore && saved) {
      applyPosition(saved)
    } else {
      applyPosition({ top: 0, left: 0 })
    }
  }, [enabled, routeKey, restoreOnPop, navigationType, resolveStore, saveForKey, applyPosition])

  const saveNow = useCallback((): void => {
    saveForKey(activeRouteKeyRef.current)
  }, [saveForKey])

  const restoreNow = useCallback((): void => {
    const saved = resolveStore().get(activeRouteKeyRef.current)
    applyPosition(saved ?? { top: 0, left: 0 })
  }, [applyPosition, resolveStore])

  const reset = useCallback((): void => {
    applyPosition({ top: 0, left: 0 })
  }, [applyPosition])

  const getSavedPosition = useCallback(
    (key?: string): ScrollPosition | undefined => {
      return resolveStore().get(key ?? activeRouteKeyRef.current)
    },
    [resolveStore],
  )

  return {
    saveNow,
    restoreNow,
    reset,
    getSavedPosition,
  }
}
