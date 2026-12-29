import { useEffect, useSyncExternalStore } from 'react'
import type { WorkbenchUiLocale } from '../../provider/messages.js'
import {
  applyAppearanceToElement,
  resolveThemePreference,
  type DensityMode,
  type ResolvedTheme,
  type SurfaceMode,
  type ThemePreference,
} from '../../theme/bootstrap.js'
import type { AccentPreset } from '../ui/AppAppearanceMenu.js'

const VALID_ACCENTS: readonly AccentPreset[] = ['cobalt', 'sakura', 'astral', 'emerald']

export interface AppearanceControllerSnapshot {
  theme: ThemePreference
  resolvedTheme: ResolvedTheme
  accent: AccentPreset
  surface: SurfaceMode
  density: DensityMode
  pageTabsEnabled: boolean
  sidebarCollapsed: boolean
  locale: WorkbenchUiLocale
}

export interface AppearanceControllerOptions {
  storagePrefix?: string
  defaultTheme?: ThemePreference
  defaultAccent?: AccentPreset
  defaultSurface?: SurfaceMode
  defaultDensity?: DensityMode
  defaultPageTabsEnabled?: boolean
  defaultSidebarCollapsed?: boolean
  defaultLocale?: WorkbenchUiLocale
  /** Optional custom storage (defaults to `window.localStorage`). */
  storage?: Storage | null
  /** Target element for `data-theme`/`data-accent`/etc. Defaults to `document.documentElement`. */
  targetElement?: HTMLElement | null
  /** Whether to apply attributes to DOM immediately and on changes. Defaults to `true`. */
  syncDom?: boolean
}

export interface AppearanceController {
  getSnapshot: () => AppearanceControllerSnapshot
  subscribe: (listener: () => void) => () => void
  setTheme: (theme: ThemePreference) => void
  toggleTheme: () => void
  setAccent: (accent: AccentPreset) => void
  setSurface: (surface: SurfaceMode) => void
  setDensity: (density: DensityMode) => void
  setPageTabsEnabled: (enabled: boolean) => void
  togglePageTabs: () => void
  setSidebarCollapsed: (collapsed: boolean) => void
  toggleSidebar: () => void
  setLocale: (locale: WorkbenchUiLocale) => void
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

/**
 * Headless, zero-dependency workbench appearance & layout preference controller.
 * Supports `'light' | 'dark' | 'system'` theme resolution, accent presets, calibrated neutral surfaces,
 * density, workspace page tabs, sidebar collapse, and locale sync.
 */
export function createAppearanceController(options: AppearanceControllerOptions = {}): AppearanceController {
  const prefix = options.storagePrefix ?? 'gkit'
  const storage =
    options.storage !== undefined ? options.storage : typeof window !== 'undefined' ? window.localStorage : null
  const syncDom = options.syncDom ?? true

  const keys = {
    theme: `${prefix}_theme`,
    accent: `${prefix}_accent`,
    surface: `${prefix}_surface`,
    density: `${prefix}_density`,
    pageTabs: `${prefix}_page_tabs_enabled`,
    sidebar: `${prefix}_sidebar_collapsed`,
    locale: `${prefix}_locale`,
  }

  const savedTheme = safeGet(storage, keys.theme)
  const initialTheme: ThemePreference =
    savedTheme === 'light' || savedTheme === 'dark' || savedTheme === 'system'
      ? savedTheme
      : (options.defaultTheme ?? 'system')

  const savedAccent = safeGet(storage, keys.accent)
  const initialAccent: AccentPreset =
    savedAccent && (VALID_ACCENTS as readonly string[]).includes(savedAccent)
      ? (savedAccent as AccentPreset)
      : (options.defaultAccent ?? 'cobalt')

  const savedSurface = safeGet(storage, keys.surface)
  const initialSurface: SurfaceMode =
    savedSurface === 'calibrated' || savedSurface === 'default' ? savedSurface : (options.defaultSurface ?? 'default')

  const savedDensity = safeGet(storage, keys.density)
  const initialDensity: DensityMode =
    savedDensity === 'compact' || savedDensity === 'comfortable' || savedDensity === 'spacious'
      ? savedDensity
      : (options.defaultDensity ?? 'comfortable')

  const savedPageTabs = safeGet(storage, keys.pageTabs)
  const initialPageTabs = savedPageTabs === null ? (options.defaultPageTabsEnabled ?? true) : savedPageTabs !== 'false'

  const savedSidebar = safeGet(storage, keys.sidebar)
  const initialSidebar = savedSidebar === null ? (options.defaultSidebarCollapsed ?? false) : savedSidebar === 'true'

  const savedLocale = safeGet(storage, keys.locale)
  const initialLocale: WorkbenchUiLocale = savedLocale ?? detectInitialLocale(options.defaultLocale ?? 'en')

  let snapshot: AppearanceControllerSnapshot = {
    theme: initialTheme,
    resolvedTheme: resolveThemePreference(initialTheme),
    accent: initialAccent,
    surface: initialSurface,
    density: initialDensity,
    pageTabsEnabled: initialPageTabs,
    sidebarCollapsed: initialSidebar,
    locale: initialLocale,
  }

  const listeners = new Set<() => void>()

  const syncToDom = (next: AppearanceControllerSnapshot) => {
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
  }

  const update = (patch: Partial<AppearanceControllerSnapshot>) => {
    const nextTheme = patch.theme ?? snapshot.theme
    const nextResolved = patch.resolvedTheme ?? resolveThemePreference(nextTheme)
    snapshot = {
      ...snapshot,
      ...patch,
      theme: nextTheme,
      resolvedTheme: nextResolved,
    }
    syncToDom(snapshot)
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

  const controller: AppearanceController = {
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
      safeSet(storage, keys.accent, accent)
      update({ accent })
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
    },
  }

  return controller
}

/**
 * React hook subscribing to an `AppearanceController` instance via `useSyncExternalStore`.
 */
export function useAppearanceController(controller: AppearanceController): AppearanceControllerSnapshot {
  const snapshot = useSyncExternalStore(controller.subscribe, controller.getSnapshot, controller.getSnapshot)
  useEffect(() => {
    // Ensure DOM attributes stay synchronized if the component remounts.
    return undefined
  }, [controller])
  return snapshot
}
