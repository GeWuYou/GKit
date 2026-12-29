import { useCallback, useEffect, useRef, useState } from 'react'

export interface SavedViewRecord<TFilter = Record<string, unknown>> {
  readonly id: string
  readonly name: string
  readonly filters: TFilter
  readonly createdAt?: string
}

export interface UseSavedViewsOptions<TFilter> {
  /** LocalStorage key used to persist custom saved views. */
  storageKey: string
  /** Optional custom storage backend (defaults to `window.localStorage`). Pass `null` to keep in-memory only. */
  storage?: Pick<Storage, 'getItem' | 'setItem'> | null
  /** Initial active view id (defaults to `'all'`). */
  defaultActiveId?: string
  /** Optional validator/normalizer invoked when hydrating persisted filter payloads. Return `null` to drop invalid entries. */
  parseFilters?: (raw: unknown) => TFilter | null
  /** Optional callback fired after saving a new custom view. */
  onSave?: (view: SavedViewRecord<TFilter>) => void
  /** Optional callback fired after deleting a custom view. */
  onDelete?: (view: SavedViewRecord<TFilter>) => void
}

export interface UseSavedViewsResult<TFilter> {
  customViews: readonly SavedViewRecord<TFilter>[]
  activeViewId: string
  setActiveViewId: (id: string) => void
  saveView: (name: string, filters: TFilter) => SavedViewRecord<TFilter> | null
  deleteView: (id: string) => SavedViewRecord<TFilter> | null
  updateView: (id: string, patch: Partial<Pick<SavedViewRecord<TFilter>, 'name' | 'filters'>>) => void
  clearCustomViews: () => void
}

/**
 * Generates a unique deterministic `custom:<slug>` identifier for a user-saved filter view.
 */
export function buildSavedViewSlug(name: string, existingIds: ReadonlySet<string>): string {
  const baseSlug =
    name
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9\u4e00-\u9fff]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'view'
  const prefix = `custom:${baseSlug}`
  if (!existingIds.has(prefix)) return prefix
  let suffix = 2
  while (existingIds.has(`${prefix}-${suffix}`)) {
    suffix += 1
  }
  return `${prefix}-${suffix}`
}

function resolveStorage(
  customStorage: Pick<Storage, 'getItem' | 'setItem'> | null | undefined,
): Pick<Storage, 'getItem' | 'setItem'> | null {
  if (customStorage === null) return null
  if (customStorage !== undefined) return customStorage
  try {
    return typeof window !== 'undefined' ? window.localStorage : null
  } catch {
    return null
  }
}

export function loadSavedViews<TFilter>(
  storageKey: string,
  storage?: Pick<Storage, 'getItem' | 'setItem'> | null,
  parseFilters?: (raw: unknown) => TFilter | null,
): SavedViewRecord<TFilter>[] {
  const store = resolveStorage(storage)
  if (!store) return []
  try {
    const raw = store.getItem(storageKey)
    if (!raw) return []
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    const out: SavedViewRecord<TFilter>[] = []
    for (const entry of parsed) {
      if (!entry || typeof entry !== 'object') continue
      const rec = entry as Record<string, unknown>
      if (typeof rec.id !== 'string' || typeof rec.name !== 'string') continue
      const name = rec.name.trim()
      if (!name || !('filters' in rec)) continue
      const filters = parseFilters ? parseFilters(rec.filters) : (rec.filters as TFilter)
      if (filters === null) continue
      out.push({
        id: rec.id,
        name,
        filters,
        ...(typeof rec.createdAt === 'string' ? { createdAt: rec.createdAt } : {}),
      })
    }
    return out
  } catch {
    return []
  }
}

export function persistSavedViews<TFilter>(
  storageKey: string,
  views: readonly SavedViewRecord<TFilter>[],
  storage?: Pick<Storage, 'getItem' | 'setItem'> | null,
): void {
  const store = resolveStorage(storage)
  if (!store) return
  try {
    store.setItem(storageKey, JSON.stringify(views))
  } catch {
    // Ignore storage quota or private-mode errors.
  }
}

/**
 * Product-neutral localStorage-backed saved filter views state hook.
 */
export function useSavedViews<TFilter = Record<string, unknown>>({
  storageKey,
  storage,
  defaultActiveId = 'all',
  parseFilters,
  onSave,
  onDelete,
}: UseSavedViewsOptions<TFilter>): UseSavedViewsResult<TFilter> {
  const [customViews, setCustomViews] = useState<SavedViewRecord<TFilter>[]>(() =>
    loadSavedViews<TFilter>(storageKey, storage, parseFilters),
  )
  const [activeViewId, setActiveViewId] = useState<string>(defaultActiveId)

  const customViewsRef = useRef<SavedViewRecord<TFilter>[]>(customViews)
  customViewsRef.current = customViews

  const onSaveRef = useRef(onSave)
  onSaveRef.current = onSave
  const onDeleteRef = useRef(onDelete)
  onDeleteRef.current = onDelete

  useEffect(() => {
    const loaded = loadSavedViews<TFilter>(storageKey, storage, parseFilters)
    customViewsRef.current = loaded
    setCustomViews(loaded)
  }, [storageKey, storage, parseFilters])

  const saveView = useCallback(
    (name: string, filters: TFilter): SavedViewRecord<TFilter> | null => {
      const trimmed = name.trim()
      if (!trimmed) return null
      const prev = customViewsRef.current
      const id = buildSavedViewSlug(trimmed, new Set(prev.map((v) => v.id)))
      const created: SavedViewRecord<TFilter> = {
        id,
        name: trimmed,
        filters,
        createdAt: new Date().toISOString(),
      }
      const next = [...prev, created]
      customViewsRef.current = next
      setCustomViews(next)
      persistSavedViews(storageKey, next, storage)
      setActiveViewId(created.id)
      onSaveRef.current?.(created)
      return created
    },
    [storage, storageKey],
  )

  const deleteView = useCallback(
    (id: string): SavedViewRecord<TFilter> | null => {
      const prev = customViewsRef.current
      const removed = prev.find((v) => v.id === id) ?? null
      if (!removed) return null
      const next = prev.filter((v) => v.id !== id)
      customViewsRef.current = next
      setCustomViews(next)
      persistSavedViews(storageKey, next, storage)
      setActiveViewId((current) => (current === id ? defaultActiveId : current))
      onDeleteRef.current?.(removed)
      return removed
    },
    [defaultActiveId, storage, storageKey],
  )

  const updateView = useCallback(
    (id: string, patch: Partial<Pick<SavedViewRecord<TFilter>, 'name' | 'filters'>>) => {
      const prev = customViewsRef.current
      const next = prev.map((view) => {
        if (view.id !== id) return view
        const nextName = patch.name !== undefined ? patch.name.trim() || view.name : view.name
        return {
          ...view,
          name: nextName,
          ...(patch.filters !== undefined ? { filters: patch.filters } : {}),
        }
      })
      customViewsRef.current = next
      setCustomViews(next)
      persistSavedViews(storageKey, next, storage)
    },
    [storage, storageKey],
  )

  const clearCustomViews = useCallback(() => {
    customViewsRef.current = []
    setCustomViews([])
    persistSavedViews(storageKey, [], storage)
    setActiveViewId(defaultActiveId)
  }, [defaultActiveId, storage, storageKey])

  return {
    customViews,
    activeViewId,
    setActiveViewId,
    saveView,
    deleteView,
    updateView,
    clearCustomViews,
  }
}
