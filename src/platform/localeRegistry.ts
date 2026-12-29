import { useSyncExternalStore } from 'react'

export type LocaleStorage = Pick<Storage, 'getItem' | 'setItem'>

export interface LocaleRegistryOptions<TLocale extends string, TMessages> {
  /** Allowlisted locale tags supported by the application (e.g. `['en', 'zh-CN', 'zh-TW']`). */
  readonly supportedLocales: readonly TLocale[]
  /** Fallback locale used when storage, browser detection, or requested tags do not match the allowlist. */
  readonly defaultLocale: TLocale
  /** Synchronously available initial catalogs (at minimum, provide the default locale if sync reads are expected). */
  readonly initialCatalogs?: Readonly<Partial<Record<TLocale, TMessages>>>
  /** Lazy dynamic-import loaders for each locale. Concurrent loads for the same locale are deduplicated. */
  readonly loaders?: Readonly<Partial<Record<TLocale, () => Promise<TMessages | { default: TMessages }>>>>
  /** Optional persistence key in `storage` (defaults to `'gkit_locale'`). Pass `null` to disable persistence. */
  readonly storageKey?: string | null
  /** Optional storage backend (defaults to `window.localStorage` when available). Pass `null` to disable. */
  readonly storage?: LocaleStorage | null
  /** Detect initial locale from `navigator.languages` / `navigator.language` when storage is empty. Defaults to `true`. */
  readonly detectBrowserLocale?: boolean
  /** Override browser languages list (useful for SSR or tests). */
  readonly navigatorLanguages?: readonly string[]
  /** Keep `document.documentElement.lang` synchronized with the active locale. Defaults to `true`. */
  readonly syncDocumentLang?: boolean
  /** Target element for `lang` synchronization (defaults to `document.documentElement`). */
  readonly targetElement?: HTMLElement | null
}

export interface LocaleRegistrySnapshot<TLocale extends string, TMessages> {
  readonly locale: TLocale
  readonly messages: TMessages | undefined
  readonly loading: boolean
  readonly loadedLocales: readonly TLocale[]
}

export interface LocaleRegistry<TLocale extends string, TMessages> {
  readonly supportedLocales: readonly TLocale[]
  readonly defaultLocale: TLocale
  isSupportedLocale: (candidate: unknown) => candidate is TLocale
  normalizeLocale: (candidate: unknown) => TLocale | null
  getLocale: () => TLocale
  getMessages: (locale?: TLocale) => TMessages | undefined
  getSnapshot: () => LocaleRegistrySnapshot<TLocale, TMessages>
  loadLocale: (locale: TLocale) => Promise<TMessages>
  setLocale: (locale: string) => Promise<TLocale>
  subscribe: (listener: () => void) => () => void
}

function canonicalTag(raw: string): string {
  return raw.trim().replace(/_/g, '-').toLowerCase()
}

function unwrapCatalogModule<TMessages>(loaded: TMessages | { default: TMessages }): TMessages {
  if (loaded && typeof loaded === 'object' && 'default' in loaded && loaded.default !== undefined) {
    return loaded.default
  }
  return loaded as TMessages
}

/**
 * Creates a product-neutral locale registry with allowlist normalization, browser language
 * detection, deduplicated lazy catalog loading, `localStorage` persistence, and `html[lang]` sync.
 */
export function createLocaleRegistry<TLocale extends string, TMessages>(
  options: LocaleRegistryOptions<TLocale, TMessages>,
): LocaleRegistry<TLocale, TMessages> {
  const supported = [...options.supportedLocales]
  const defaultLocale = options.defaultLocale
  const storageKey = options.storageKey === undefined ? 'gkit_locale' : options.storageKey
  const syncDocumentLang = options.syncDocumentLang ?? true
  const detectBrowserLocale = options.detectBrowserLocale ?? true

  const exactMap = new Map<string, TLocale>()
  const baseMap = new Map<string, TLocale>()
  for (const loc of supported) {
    const canon = canonicalTag(loc)
    exactMap.set(canon, loc)
    const base = canon.split('-')[0]
    if (base && !baseMap.has(base)) {
      baseMap.set(base, loc)
    }
  }

  const normalizeLocale = (candidate: unknown): TLocale | null => {
    if (typeof candidate !== 'string') return null
    const canon = canonicalTag(candidate)
    if (!canon) return null
    const exact = exactMap.get(canon)
    if (exact) return exact

    // Script-aware zh matching (zh-Hant -> zh-TW/zh-HK if allowlisted; zh-Hans -> zh-CN if allowlisted)
    if (canon.startsWith('zh-hant')) {
      const trad = exactMap.get('zh-tw') ?? exactMap.get('zh-hk')
      if (trad) return trad
    } else if (canon.startsWith('zh-hans')) {
      const simp = exactMap.get('zh-cn') ?? exactMap.get('zh-sg')
      if (simp) return simp
    }

    const base = canon.split('-')[0]
    return base ? (baseMap.get(base) ?? null) : null
  }

  const isSupportedLocale = (candidate: unknown): candidate is TLocale =>
    typeof candidate === 'string' && supported.includes(candidate as TLocale)

  const resolveStorage = (): LocaleStorage | null => {
    if (options.storage === null || storageKey === null) return null
    if (options.storage !== undefined) return options.storage
    try {
      return typeof window !== 'undefined' ? window.localStorage : null
    } catch {
      return null
    }
  }

  const readStoredLocale = (): TLocale | null => {
    const store = resolveStorage()
    if (!store || storageKey === null) return null
    try {
      return normalizeLocale(store.getItem(storageKey))
    } catch {
      return null
    }
  }

  const writeStoredLocale = (locale: TLocale): void => {
    const store = resolveStorage()
    if (!store || storageKey === null) return
    try {
      store.setItem(storageKey, locale)
    } catch {
      // Persistence failures must not break locale switching.
    }
  }

  const detectFromBrowser = (): TLocale | null => {
    if (!detectBrowserLocale) return null
    const candidates =
      options.navigatorLanguages ??
      (typeof navigator !== 'undefined'
        ? navigator.languages && navigator.languages.length > 0
          ? navigator.languages
          : navigator.language
            ? [navigator.language]
            : []
        : [])
    for (const candidate of candidates) {
      const matched = normalizeLocale(candidate)
      if (matched) return matched
    }
    return null
  }

  const syncHtmlLang = (locale: TLocale): void => {
    if (!syncDocumentLang) return
    const target = options.targetElement ?? (typeof document !== 'undefined' ? document.documentElement : null)
    if (target) {
      target.lang = locale
    }
  }

  const catalogs = new Map<TLocale, TMessages>()
  if (options.initialCatalogs) {
    for (const loc of supported) {
      const initial = options.initialCatalogs[loc]
      if (initial !== undefined) {
        catalogs.set(loc, initial)
      }
    }
  }

  const inflight = new Map<TLocale, Promise<TMessages>>()
  const listeners = new Set<() => void>()

  let activeLocale: TLocale = readStoredLocale() ?? detectFromBrowser() ?? defaultLocale
  let loadingCount = 0
  let snapshot: LocaleRegistrySnapshot<TLocale, TMessages> = {
    locale: activeLocale,
    messages: catalogs.get(activeLocale) ?? catalogs.get(defaultLocale),
    loading: false,
    loadedLocales: [...catalogs.keys()],
  }

  syncHtmlLang(activeLocale)

  const emit = (): void => {
    snapshot = {
      locale: activeLocale,
      messages: catalogs.get(activeLocale) ?? catalogs.get(defaultLocale),
      loading: loadingCount > 0,
      loadedLocales: [...catalogs.keys()],
    }
    for (const listener of listeners) {
      listener()
    }
  }

  const loadLocale = (locale: TLocale): Promise<TMessages> => {
    const existing = catalogs.get(locale)
    if (existing !== undefined) {
      return Promise.resolve(existing)
    }

    const pending = inflight.get(locale)
    if (pending) {
      return pending
    }

    const loader = options.loaders?.[locale]
    if (!loader) {
      const fallback = catalogs.get(defaultLocale)
      if (fallback !== undefined) {
        return Promise.resolve(fallback)
      }
      return Promise.reject(new Error(`No locale loader or catalog registered for "${locale}"`))
    }

    loadingCount += 1
    emit()

    const request = Promise.resolve()
      .then(() => loader())
      .then((mod) => {
        const resolved = unwrapCatalogModule(mod)
        catalogs.set(locale, resolved)
        return resolved
      })
      .finally(() => {
        inflight.delete(locale)
        loadingCount = Math.max(0, loadingCount - 1)
        emit()
      })

    inflight.set(locale, request)
    return request
  }

  const setLocale = async (candidate: string): Promise<TLocale> => {
    const resolved = normalizeLocale(candidate) ?? defaultLocale
    if (!catalogs.has(resolved) && options.loaders?.[resolved]) {
      await loadLocale(resolved)
    }
    activeLocale = resolved
    writeStoredLocale(resolved)
    syncHtmlLang(resolved)
    emit()
    return resolved
  }

  return {
    supportedLocales: supported,
    defaultLocale,
    isSupportedLocale,
    normalizeLocale,
    getLocale: () => activeLocale,
    getMessages: (locale?: TLocale) => catalogs.get(locale ?? activeLocale) ?? catalogs.get(defaultLocale),
    getSnapshot: () => snapshot,
    loadLocale,
    setLocale,
    subscribe: (listener) => {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
  }
}

/**
 * Subscribes a React component to a `LocaleRegistry` snapshot via `useSyncExternalStore`.
 */
export function useLocaleRegistry<TLocale extends string, TMessages>(
  registry: LocaleRegistry<TLocale, TMessages>,
): LocaleRegistrySnapshot<TLocale, TMessages> {
  return useSyncExternalStore(registry.subscribe, registry.getSnapshot, registry.getSnapshot)
}
