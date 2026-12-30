import { useEffect, useSyncExternalStore } from 'react'
import {
  AUTO_TIMEZONE,
  normalizeDisplayTimezonePreference,
  type DisplayTimezonePreference,
} from '../../format/displayTimezone.js'
import type { WorkbenchUiLocale } from '../../provider/messages.js'
import {
  applyAppearanceToElement,
  resolveThemePreference,
  syncAppearanceFavicon,
  type DensityMode,
  type FaviconHrefResolver,
  type ResolvedTheme,
  type SurfaceMode,
  type ThemePreference,
} from '../../theme/bootstrap.js'
import type { AccentPreset } from '../ui/AppAppearanceMenu.js'

const DEFAULT_VALID_ACCENTS: readonly AccentPreset[] = ['cobalt', 'sakura', 'astral', 'emerald']

export interface AppearanceControllerSnapshot<TAccent extends string = AccentPreset> {
  theme: ThemePreference
  resolvedTheme: ResolvedTheme
  accent: TAccent
  surface: SurfaceMode
  density: DensityMode
  pageTabsEnabled: boolean
  sidebarCollapsed: boolean
  locale: WorkbenchUiLocale
  displayTimezone: DisplayTimezonePreference
}

export interface AppearanceControllerOptions<TAccent extends string = AccentPreset> {
  storagePrefix?: string
  defaultTheme?: ThemePreference
  defaultAccent?: TAccent
  /** Allowed accent identifiers when hydrating from storage or setting accents. Defaults to the 4 GKit presets. */
  validAccents?: readonly TAccent[]
  defaultSurface?: SurfaceMode
  defaultDensity?: DensityMode
  defaultPageTabsEnabled?: boolean
  defaultSidebarCollapsed?: boolean
  defaultLocale?: WorkbenchUiLocale
  defaultDisplayTimezone?: DisplayTimezonePreference
  /** Optional custom storage (defaults to `window.localStorage`). */
  storage?: Storage | null
  /** Target element for `data-theme`/`data-accent`/etc. Defaults to `document.documentElement`. */
  targetElement?: HTMLElement | null
  /** Whether to apply attributes to DOM immediately and on changes. Defaults to `true`. */
  syncDom?: boolean
  /** Synchronize persisted appearance keys across browser tabs via `window` `storage` events. Defaults to `true`. */
  syncCrossTab?: boolean
  /** Optional dynamic favicon resolver invoked whenever resolved theme or accent changes. */
  faviconHref?: FaviconHrefResolver<TAccent>
  /** DOM `id` for the synchronized favicon `<link>` element. Defaults to `'app-favicon'`. */
  faviconLinkId?: string
  /** Optional observer invoked whenever the snapshot changes (local setters, system media, or cross-tab sync). */
  onChange?: (snapshot: AppearanceControllerSnapshot<TAccent>, previous: AppearanceControllerSnapshot<TAccent>) => void
}

export interface AppearanceController<TAccent extends string = AccentPreset> {
  getSnapshot: () => AppearanceControllerSnapshot<TAccent>
  subscribe: (listener: () => void) => () => void
  setTheme: (theme: ThemePreference) => void
  toggleTheme: () => void
  setAccent: (accent: TAccent) => void
  setSurface: (surface: SurfaceMode) => void
  setDensity: (density: DensityMode) => void
  setPageTabsEnabled: (enabled: boolean) => void
  togglePageTabs: () => void
  setSidebarCollapsed: (collapsed: boolean) => void
  toggleSidebar: () => void
  setLocale: (locale: WorkbenchUiLocale) => void
  setDisplayTimezone: (timezone: DisplayTimezonePreference) => boolean
  dispose: () => void
}

function safeGet(storage: Storage | null, key: string): string | null {
  try {
    return storage?.getItem(key) ?? null
  } catch {
    return null
  }
}

function safeSet(storage: Storage | null, key: string, value: string): void {
  try {
    storage?.setItem(key, value)
  } catch {
    // Ignore private-mode or quota errors.
  }
}

function detectInitialLocale(fallback: WorkbenchUiLocale): WorkbenchUiLocale {
  if (typeof navigator !== 'undefined' && navigator.language?.toLowerCase().startsWith('zh')) {
    return 'zh-CN'
  }
  return fallback
}

function parseThemeValue(raw: string | null, fallback: ThemePreference): ThemePreference {
  return raw === 'light' || raw === 'dark' || raw === 'system' ? raw : fallback
}

function parseSurfaceValue(raw: string | null, fallback: SurfaceMode): SurfaceMode {
  return raw === 'calibrated' || raw === 'default' ? raw : fallback
}

function parseDensityValue(raw: string | null, fallback: DensityMode): DensityMode {
  return raw === 'compact' || raw === 'comfortable' || raw === 'spacious' ? raw : fallback
}

/**
 * Headless, zero-dependency workbench appearance & layout preference controller.
 * Supports `'light' | 'dark' | 'system'` theme resolution, custom `validAccents`,
 * calibrated neutral surfaces, density, workspace page tabs, sidebar collapse,
 * locale sync, `onChange` notifications, and cross-tab `storage` synchronization.
 */
export function createAppearanceController<TAccent extends string = AccentPreset>(
  options: AppearanceControllerOptions<TAccent> = {},
): AppearanceController<TAccent> {
  const prefix = options.storagePrefix ?? 'gkit'
  const storage =
    options.storage !== undefined ? options.storage : typeof window !== 'undefined' ? window.localStorage : null
  const syncDom = options.syncDom ?? true
  const syncCrossTab = options.syncCrossTab ?? true
  const validAccents = (options.validAccents ?? DEFAULT_VALID_ACCENTS) as readonly TAccent[]
  const defaultTheme = options.defaultTheme ?? 'system'
  const defaultAccent = (options.defaultAccent ?? validAccents[0] ?? ('cobalt' as TAccent)) as TAccent
  const defaultSurface = options.defaultSurface ?? 'default'
  const defaultDensity = options.defaultDensity ?? 'comfortable'
  const defaultPageTabsEnabled = options.defaultPageTabsEnabled ?? true
  const defaultSidebarCollapsed = options.defaultSidebarCollapsed ?? false
  const defaultLocale = options.defaultLocale ?? 'en'
  const defaultDisplayTimezone = normalizeDisplayTimezonePreference(options.defaultDisplayTimezone) ?? AUTO_TIMEZONE

  const keys = {
    theme: `${prefix}_theme`,
    accent: `${prefix}_accent`,
    surface: `${prefix}_surface`,
    density: `${prefix}_density`,
    pageTabs: `${prefix}_page_tabs_enabled`,
    sidebar: `${prefix}_sidebar_collapsed`,
    locale: `${prefix}_locale`,
    displayTimezone: `${prefix}_display_timezone`,
  }

  const parseAccent = (raw: string | null): TAccent =>
    raw && (validAccents as readonly string[]).includes(raw) ? (raw as TAccent) : defaultAccent
  const parseDisplayTimezone = (raw: string | null): DisplayTimezonePreference =>
    normalizeDisplayTimezonePreference(raw) ?? defaultDisplayTimezone

  const initialTheme = parseThemeValue(safeGet(storage, keys.theme), defaultTheme)
  const savedPageTabs = safeGet(storage, keys.pageTabs)
  const savedSidebar = safeGet(storage, keys.sidebar)
  const savedLocale = safeGet(storage, keys.locale)
  const savedDisplayTimezone = safeGet(storage, keys.displayTimezone)

  let snapshot: AppearanceControllerSnapshot<TAccent> = {
    theme: initialTheme,
    resolvedTheme: resolveThemePreference(initialTheme),
    accent: parseAccent(safeGet(storage, keys.accent)),
    surface: parseSurfaceValue(safeGet(storage, keys.surface), defaultSurface),
    density: parseDensityValue(safeGet(storage, keys.density), defaultDensity),
    pageTabsEnabled: savedPageTabs === null ? defaultPageTabsEnabled : savedPageTabs !== 'false',
    sidebarCollapsed: savedSidebar === null ? defaultSidebarCollapsed : savedSidebar === 'true',
    locale: savedLocale ?? detectInitialLocale(defaultLocale),
    displayTimezone: parseDisplayTimezone(savedDisplayTimezone),
  }

  const listeners = new Set<() => void>()

  const syncToDom = (next: AppearanceControllerSnapshot<TAccent>) => {
    if (!syncDom) return
    const el = options.targetElement ?? (typeof document !== 'undefined' ? document.documentElement : null)
    if (!el) return
    applyAppearanceToElement(el, {
      theme: next.resolvedTheme,
      themePreference: next.theme,
      accent: next.accent,
      surface: next.surface,
      density: next.density,
    })
    el.lang = next.locale
    if (options.faviconHref) {
      const href = options.faviconHref(next.resolvedTheme, next.accent)
      if (href) {
        syncAppearanceFavicon(href, {
          linkId: options.faviconLinkId,
          doc: el.ownerDocument,
        })
      }
    }
  }

  const update = (patch: Partial<AppearanceControllerSnapshot<TAccent>>) => {
    const previous = snapshot
    const nextTheme = patch.theme ?? previous.theme
    const nextResolved = patch.resolvedTheme ?? resolveThemePreference(nextTheme)
    const next: AppearanceControllerSnapshot<TAccent> = {
      ...previous,
      ...patch,
      theme: nextTheme,
      resolvedTheme: nextResolved,
    }
    const unchanged =
      next.theme === previous.theme &&
      next.resolvedTheme === previous.resolvedTheme &&
      next.accent === previous.accent &&
      next.surface === previous.surface &&
      next.density === previous.density &&
      next.pageTabsEnabled === previous.pageTabsEnabled &&
      next.sidebarCollapsed === previous.sidebarCollapsed &&
      next.locale === previous.locale &&
      next.displayTimezone === previous.displayTimezone
    if (unchanged) return

    snapshot = next
    syncToDom(snapshot)
    options.onChange?.(snapshot, previous)
    for (const listener of listeners) listener()
  }

  syncToDom(snapshot)

  let mql: MediaQueryList | null = null
  const onMediaChange = (event: MediaQueryListEvent) => {
    if (snapshot.theme === 'system') {
      update({ resolvedTheme: event.matches ? 'dark' : 'light' })
    }
  }

  if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
    mql = window.matchMedia('(prefers-color-scheme: dark)')
    if (typeof mql.addEventListener === 'function') {
      mql.addEventListener('change', onMediaChange)
    } else if (typeof mql.addListener === 'function') {
      mql.addListener(onMediaChange)
    }
  }

  const onStorage = (event: StorageEvent) => {
    if (event.storageArea && storage && event.storageArea !== storage) return
    if (event.key === null) {
      const nextTheme = parseThemeValue(safeGet(storage, keys.theme), defaultTheme)
      update({
        theme: nextTheme,
        resolvedTheme: resolveThemePreference(nextTheme),
        accent: parseAccent(safeGet(storage, keys.accent)),
        surface: parseSurfaceValue(safeGet(storage, keys.surface), defaultSurface),
        density: parseDensityValue(safeGet(storage, keys.density), defaultDensity),
        pageTabsEnabled:
          safeGet(storage, keys.pageTabs) === null
            ? defaultPageTabsEnabled
            : safeGet(storage, keys.pageTabs) !== 'false',
        sidebarCollapsed:
          safeGet(storage, keys.sidebar) === null ? defaultSidebarCollapsed : safeGet(storage, keys.sidebar) === 'true',
        locale: safeGet(storage, keys.locale) ?? detectInitialLocale(defaultLocale),
        displayTimezone: parseDisplayTimezone(safeGet(storage, keys.displayTimezone)),
      })
      return
    }
    switch (event.key) {
      case keys.theme: {
        const nextTheme = parseThemeValue(event.newValue, defaultTheme)
        update({ theme: nextTheme, resolvedTheme: resolveThemePreference(nextTheme) })
        break
      }
      case keys.accent:
        update({ accent: parseAccent(event.newValue) })
        break
      case keys.surface:
        update({ surface: parseSurfaceValue(event.newValue, defaultSurface) })
        break
      case keys.density:
        update({ density: parseDensityValue(event.newValue, defaultDensity) })
        break
      case keys.pageTabs:
        update({ pageTabsEnabled: event.newValue === null ? defaultPageTabsEnabled : event.newValue !== 'false' })
        break
      case keys.sidebar:
        update({ sidebarCollapsed: event.newValue === null ? defaultSidebarCollapsed : event.newValue === 'true' })
        break
      case keys.locale:
        update({ locale: event.newValue ?? detectInitialLocale(defaultLocale) })
        break
      case keys.displayTimezone:
        update({ displayTimezone: parseDisplayTimezone(event.newValue) })
        break
    }
  }

  if (syncCrossTab && typeof window !== 'undefined') {
    window.addEventListener('storage', onStorage)
  }

  const controller: AppearanceController<TAccent> = {
    getSnapshot: () => snapshot,
    subscribe: (listener) => {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    setTheme: (theme) => {
      safeSet(storage, keys.theme, theme)
      update({ theme, resolvedTheme: resolveThemePreference(theme) })
    },
    toggleTheme: () => {
      const next: ThemePreference = snapshot.resolvedTheme === 'dark' ? 'light' : 'dark'
      controller.setTheme(next)
    },
    setAccent: (accent) => {
      const resolved = parseAccent(accent)
      safeSet(storage, keys.accent, resolved)
      update({ accent: resolved })
    },
    setSurface: (surface) => {
      safeSet(storage, keys.surface, surface)
      update({ surface })
    },
    setDensity: (density) => {
      safeSet(storage, keys.density, density)
      update({ density })
    },
    setPageTabsEnabled: (enabled) => {
      safeSet(storage, keys.pageTabs, String(enabled))
      update({ pageTabsEnabled: enabled })
    },
    togglePageTabs: () => {
      controller.setPageTabsEnabled(!snapshot.pageTabsEnabled)
    },
    setSidebarCollapsed: (collapsed) => {
      safeSet(storage, keys.sidebar, String(collapsed))
      update({ sidebarCollapsed: collapsed })
    },
    toggleSidebar: () => {
      controller.setSidebarCollapsed(!snapshot.sidebarCollapsed)
    },
    setLocale: (locale) => {
      safeSet(storage, keys.locale, locale)
      update({ locale })
    },
    setDisplayTimezone: (timezone) => {
      const normalized = normalizeDisplayTimezonePreference(timezone)
      if (!normalized) return false
      safeSet(storage, keys.displayTimezone, normalized)
      update({ displayTimezone: normalized })
      return true
    },
    dispose: () => {
      listeners.clear()
      if (mql) {
        if (typeof mql.removeEventListener === 'function') {
          mql.removeEventListener('change', onMediaChange)
        } else if (typeof mql.removeListener === 'function') {
          mql.removeListener(onMediaChange)
        }
        mql = null
      }
      if (syncCrossTab && typeof window !== 'undefined') {
        window.removeEventListener('storage', onStorage)
      }
    },
  }

  return controller
}

/**
 * React hook subscribing to an `AppearanceController` instance via `useSyncExternalStore`.
 */
export function useAppearanceController<TAccent extends string = AccentPreset>(
  controller: AppearanceController<TAccent>,
): AppearanceControllerSnapshot<TAccent> {
  const snapshot = useSyncExternalStore(controller.subscribe, controller.getSnapshot, controller.getSnapshot)
  useEffect(() => {
    return undefined
  }, [controller])
  return snapshot
}
