export type ThemePreference = 'light' | 'dark' | 'system'
export type ResolvedTheme = 'light' | 'dark'
export type SurfaceMode = 'default' | 'calibrated'
export type DensityMode = 'compact' | 'comfortable' | 'spacious'

export type FaviconHrefResolver<TAccent extends string = string> = (theme: ResolvedTheme, accent: TAccent) => string

export interface SyncAppearanceFaviconOptions {
  /** DOM `id` assigned to the canonical `<link rel="icon">` element. Defaults to `'app-favicon'`. */
  linkId?: string
  /** Optional `type` attribute (auto-detects `'image/svg+xml'` when `href` ends with `.svg`). */
  type?: string
  /** Target document (defaults to `document`). */
  doc?: Document | null
}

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
  /**
   * Optional theme+accent favicon resolver (`(theme, accent) => '/favicons/' + theme + '-' + accent + '.svg'`)
   * or template string containing `{theme}` / `{accent}`. Synchronized before first paint and on updates.
   */
  faviconHref?: string | FaviconHrefResolver<string>
  /** DOM `id` for the synchronized favicon `<link>` tag. Defaults to `'app-favicon'`. */
  faviconLinkId?: string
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

/**
 * Synchronizes a single canonical `<link rel="icon">` element in `<head>` and strips stray
 * alternate icon links so dynamic theme/accent favicons stay crisp and duplicate-free.
 */
export function syncAppearanceFavicon(href: string, options: SyncAppearanceFaviconOptions = {}): void {
  const doc = options.doc !== undefined ? options.doc : typeof document !== 'undefined' ? document : null
  if (!doc?.head || !href) return

  const linkId = options.linkId ?? 'app-favicon'
  const existingById = doc.getElementById(linkId)
  let link = existingById && existingById.tagName.toLowerCase() === 'link' ? (existingById as HTMLLinkElement) : null

  const iconLinks = Array.from(
    doc.head.querySelectorAll<HTMLLinkElement>('link[rel="icon"], link[rel="shortcut icon"]'),
  )
  if (!link) {
    link = iconLinks[0] ?? null
  }

  for (const candidate of iconLinks) {
    if (candidate !== link) {
      candidate.remove()
    }
  }

  if (!link) {
    link = doc.createElement('link')
    doc.head.appendChild(link)
  }

  link.id = linkId
  link.rel = 'icon'
  const resolvedType = options.type ?? (/\.svg(?:[?#].*)?$/i.test(href) ? 'image/svg+xml' : undefined)
  if (resolvedType) {
    link.type = resolvedType
  } else {
    link.removeAttribute('type')
  }
  if (link.getAttribute('href') !== href) {
    link.setAttribute('href', href)
  }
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

function buildFaviconBootstrapSnippet(
  faviconHref: AppearanceBootstrapOptions['faviconHref'],
  validAccents: readonly string[],
  defaultAccent: string,
  linkId: string,
): string {
  if (!faviconHref) return ''
  const accents = [...new Set([...validAccents, defaultAccent])]
  const map: Record<string, string> = {}
  for (const theme of ['light', 'dark'] as const) {
    for (const accent of accents) {
      const href =
        typeof faviconHref === 'function'
          ? faviconHref(theme, accent)
          : faviconHref.replace(/\{theme\}/g, theme).replace(/\{accent\}/g, accent)
      if (href) {
        map[`${theme}:${accent}`] = href
      }
    }
  }
  const serializedMap = JSON.stringify(map)
  const serializedId = JSON.stringify(linkId)
  return `var fMap=${serializedMap};var fHref=fMap[theme+':'+accent];if(fHref&&document.head){var fId=${serializedId};var fLink=document.getElementById(fId);if(!fLink||fLink.tagName.toLowerCase()!=='link'){fLink=document.head.querySelector('link[rel="icon"],link[rel="shortcut icon"]');}var fAll=document.head.querySelectorAll('link[rel="icon"],link[rel="shortcut icon"]');for(var fi=0;fi<fAll.length;fi++){if(fAll[fi]!==fLink){fAll[fi].remove();}}if(!fLink){fLink=document.createElement('link');document.head.appendChild(fLink);}fLink.id=fId;fLink.rel='icon';if(/\\.svg(?:[?#].*)?$/i.test(fHref)){fLink.type='image/svg+xml';}else{fLink.removeAttribute('type');}fLink.setAttribute('href',fHref);}`
}

/**
 * Generates a synchronous, zero-FOUC inline bootstrap IIFE suitable for `<head><script>...</script></head>`.
 * Reads persisted theme (`'light' | 'dark' | 'system'`), accent, surface, density, and optional locale
 * from `localStorage` and applies `data-theme`, `data-accent`, `data-surface`, `data-density`, `.dark`,
 * optional `html[lang]`, and optional themed favicon `<link>` before first paint.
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
  const faviconLinkId = options.faviconLinkId ?? 'app-favicon'

  const localeSnippet = setHtmlLang
    ? `var rawL=s.getItem(${JSON.stringify(localeKey)});var loc=rawL||(${detectBrowserLocale ? `(typeof navigator!=='undefined'&&navigator.language&&navigator.language.toLowerCase().indexOf('zh')===0?'zh-CN':${JSON.stringify(defaultLocale)})` : JSON.stringify(defaultLocale)});if(loc){r.lang=loc;}`
    : ''

  const faviconSnippet = buildFaviconBootstrapSnippet(options.faviconHref, validAccents, defaultAccent, faviconLinkId)

  return `(function(){try{var r=document.documentElement;var s=window.localStorage;var rawT=s.getItem(${JSON.stringify(themeKey)});var pref=rawT==='light'||rawT==='dark'||rawT==='system'?rawT:${JSON.stringify(defaultTheme)};var dark=pref==='dark'||(pref==='system'&&typeof window.matchMedia==='function'&&window.matchMedia('(prefers-color-scheme: dark)').matches);var theme=dark?'dark':'light';r.dataset.theme=theme;r.dataset.themePreference=pref;${applyDarkClass ? `r.classList.toggle('dark',dark);` : ''}var accents=${JSON.stringify(validAccents)};var rawA=s.getItem(${JSON.stringify(accentKey)});var accent=rawA&&accents.indexOf(rawA)!==-1?rawA:${JSON.stringify(defaultAccent)};r.dataset.accent=accent;var rawS=s.getItem(${JSON.stringify(surfaceKey)});var surface=rawS==='calibrated'||rawS==='default'?rawS:${JSON.stringify(defaultSurface)};if(surface!=='default'){r.dataset.surface=surface;}else{delete r.dataset.surface;}var rawD=s.getItem(${JSON.stringify(densityKey)});var density=rawD==='compact'||rawD==='comfortable'||rawD==='spacious'?rawD:${JSON.stringify(defaultDensity)};if(density!=='comfortable'){r.dataset.density=density;}else{delete r.dataset.density;}${localeSnippet}${faviconSnippet}}catch(e){}})();`
}
