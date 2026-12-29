export type ThemePreference = 'light' | 'dark' | 'system'
export type ResolvedTheme = 'light' | 'dark'
export type SurfaceMode = 'default' | 'calibrated'
export type DensityMode = 'compact' | 'comfortable' | 'spacious'

export interface AppearanceBootstrapOptions {
  /** Storage key prefix (e.g. `'gkit'`, `'app'`). Ignored if individual keys are provided. */
  storagePrefix?: string
  themeKey?: string
  accentKey?: string
  surfaceKey?: string
  densityKey?: string
  localeKey?: string
  defaultTheme?: ThemePreference
  defaultAccent?: string
  defaultSurface?: SurfaceMode
  defaultDensity?: DensityMode
  defaultLocale?: string
  /** Fall back to `navigator.language` when no persisted locale is stored. Defaults to `false`. */
  detectBrowserLocale?: boolean
  /** Apply resolved locale to `document.documentElement.lang`. Defaults to `true` when any locale option is specified. */
  setHtmlLang?: boolean
  validAccents?: readonly string[]
  /** Also toggle `.dark` class on `document.documentElement`. Defaults to `true`. */
  applyDarkClass?: boolean
}

export interface AppearanceState {
  theme: ResolvedTheme
  themePreference?: ThemePreference
  accent?: string
  surface?: SurfaceMode
  density?: DensityMode
}

export function resolveThemePreference(preference: ThemePreference, systemPrefersDark?: boolean): ResolvedTheme {
  if (preference === 'dark') return 'dark'
  if (preference === 'light') return 'light'
  if (typeof systemPrefersDark === 'boolean') {
    return systemPrefersDark ? 'dark' : 'light'
  }
  if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
  }
  return 'light'
}

export function applyAppearanceToElement(element: HTMLElement, state: AppearanceState, applyDarkClass = true): void {
  element.dataset.theme = state.theme
  if (state.themePreference) {
    element.dataset.themePreference = state.themePreference
  }
  if (state.accent) {
    element.dataset.accent = state.accent
  }
  if (state.surface) {
    if (state.surface === 'default') {
      delete element.dataset.surface
    } else {
      element.dataset.surface = state.surface
    }
  }
  if (state.density) {
    if (state.density === 'comfortable') {
      delete element.dataset.density
    } else {
      element.dataset.density = state.density
    }
  }
  if (applyDarkClass) {
    element.classList.toggle('dark', state.theme === 'dark')
  }
}

/**
 * Generates a synchronous, zero-FOUC inline bootstrap IIFE suitable for `<head><script>...</script></head>`.
 * Reads persisted theme (`'light' | 'dark' | 'system'`), accent, surface, density, and optional locale
 * from `localStorage` and applies `data-theme`, `data-accent`, `data-surface`, `data-density`, `.dark`,
 * and optional `html[lang]` before first paint.
 */
export function createAppearanceBootstrapScript(options: AppearanceBootstrapOptions = {}): string {
  const prefix = options.storagePrefix ?? 'gkit'
  const themeKey = options.themeKey ?? `${prefix}_theme`
  const accentKey = options.accentKey ?? `${prefix}_accent`
  const surfaceKey = options.surfaceKey ?? `${prefix}_surface`
  const densityKey = options.densityKey ?? `${prefix}_density`
  const localeKey = options.localeKey ?? `${prefix}_locale`
  const defaultTheme = options.defaultTheme ?? 'system'
  const defaultAccent = options.defaultAccent ?? 'cobalt'
  const defaultSurface = options.defaultSurface ?? 'default'
  const defaultDensity = options.defaultDensity ?? 'comfortable'
  const defaultLocale = options.defaultLocale ?? 'en'
  const detectBrowserLocale = options.detectBrowserLocale ?? false
  const hasLocaleOption = Boolean(options.localeKey || options.defaultLocale || options.detectBrowserLocale)
  const setHtmlLang = options.setHtmlLang ?? hasLocaleOption
  const validAccents = options.validAccents ?? ['cobalt', 'sakura', 'astral', 'emerald']
  const applyDarkClass = options.applyDarkClass ?? true

  const localeSnippet = setHtmlLang
    ? `var rawL=s.getItem(${JSON.stringify(localeKey)});var loc=rawL||(${detectBrowserLocale ? `(typeof navigator!=='undefined'&&navigator.language&&navigator.language.toLowerCase().indexOf('zh')===0?'zh-CN':${JSON.stringify(defaultLocale)})` : JSON.stringify(defaultLocale)});if(loc){r.lang=loc;}`
    : ''

  return `(function(){try{var r=document.documentElement;var s=window.localStorage;var rawT=s.getItem(${JSON.stringify(themeKey)});var pref=rawT==='light'||rawT==='dark'||rawT==='system'?rawT:${JSON.stringify(defaultTheme)};var dark=pref==='dark'||(pref==='system'&&typeof window.matchMedia==='function'&&window.matchMedia('(prefers-color-scheme: dark)').matches);var theme=dark?'dark':'light';r.dataset.theme=theme;r.dataset.themePreference=pref;${applyDarkClass ? `r.classList.toggle('dark',dark);` : ''}var accents=${JSON.stringify(validAccents)};var rawA=s.getItem(${JSON.stringify(accentKey)});var accent=rawA&&accents.indexOf(rawA)!==-1?rawA:${JSON.stringify(defaultAccent)};r.dataset.accent=accent;var rawS=s.getItem(${JSON.stringify(surfaceKey)});var surface=rawS==='calibrated'||rawS==='default'?rawS:${JSON.stringify(defaultSurface)};if(surface!=='default'){r.dataset.surface=surface;}else{delete r.dataset.surface;}var rawD=s.getItem(${JSON.stringify(densityKey)});var density=rawD==='compact'||rawD==='comfortable'||rawD==='spacious'?rawD:${JSON.stringify(defaultDensity)};if(density!=='comfortable'){r.dataset.density=density;}else{delete r.dataset.density;}${localeSnippet}}catch(e){}})();`
}
