export type OptionalVendorKey = 'tanstack' | 'router' | 'charts' | 'three' | 'state'

export type ManualChunkMatcher = string | RegExp | ((id: string, packageName: string | undefined) => boolean)

export interface ManualChunkRule {
  name: string
  match: readonly ManualChunkMatcher[] | ManualChunkMatcher
}

export interface WorkbenchManualChunksOptions {
  extraChunks?: readonly ManualChunkRule[] | Record<string, readonly ManualChunkMatcher[]>
  includeOptionalVendors?: boolean | readonly OptionalVendorKey[]
  /** Split `@gewuyou/gkit-ui` dist subpaths into dedicated chunks (`vendor-gkit-charts`, `vendor-gkit-media`, etc.). Defaults to `false`. */
  splitGKitSubpaths?: boolean
  /** Split `@gewuyou/gkit-ui` UI primitives into `vendor-gkit-overlays`, `vendor-gkit-forms`, `vendor-gkit-release`, and `vendor-gkit-core` tiers. Defaults to `false`. */
  splitGKitUiByTier?: boolean
  /** Split `@radix-ui/*` into `vendor-radix-overlays` and `vendor-radix-core` tiers. Defaults to `false`. */
  splitRadixByTier?: boolean
  fallbackChunk?: string | false
}

const ALL_OPTIONAL_VENDORS: readonly OptionalVendorKey[] = ['tanstack', 'router', 'charts', 'three', 'state']

const REACT_PACKAGES = new Set(['react', 'react-dom', 'scheduler'])
const ROUTER_PACKAGES = new Set(['react-router', 'react-router-dom', '@remix-run/router'])
const CHARTS_PACKAGES = new Set(['echarts', 'zrender'])
const RADIX_OVERLAY_PACKAGES = new Set([
  '@radix-ui/react-dialog',
  '@radix-ui/react-alert-dialog',
  '@radix-ui/react-popover',
  '@radix-ui/react-dropdown-menu',
  '@radix-ui/react-select',
  '@radix-ui/react-tooltip',
  '@radix-ui/react-context-menu',
  '@radix-ui/react-hover-card',
  '@radix-ui/react-menubar',
  '@radix-ui/react-navigation-menu',
])

const GKIT_SUBPATH_CHUNKS: ReadonlyArray<readonly [string, string]> = [
  ['/dist/charts/', 'vendor-gkit-charts'],
  ['/dist/media/', 'vendor-gkit-media'],
  ['/dist/editor/', 'vendor-gkit-editor'],
  ['/dist/components/data/', 'vendor-gkit-data'],
  ['/dist/components/shell/', 'vendor-gkit-shell'],
  ['/dist/realtime/', 'vendor-gkit-realtime'],
  ['/dist/platform/', 'vendor-gkit-platform'],
  ['/dist/format/', 'vendor-gkit-format'],
  ['/dist/theme/', 'vendor-gkit-theme'],
  ['/dist/overlays/', 'vendor-gkit-overlays'],
  ['/dist/forms/', 'vendor-gkit-forms'],
  ['/dist/release/', 'vendor-gkit-release'],
]

const GKIT_OVERLAY_MODULES = new Set([
  'Dialog',
  'ConfirmDialog',
  'DropdownMenu',
  'AppActionMenu',
  'AppContextMenu',
  'AppHoverPopover',
  'AppCommandPalette',
  'AppNotificationDrawer',
  'AppNotificationTrigger',
  'ActivityQueueDrawer',
  'AppActionTooltip',
  'menuActions',
  'useTouchLongPressContextMenu',
])

const GKIT_FORM_MODULES = new Set([
  'AppSelect',
  'AppCombobox',
  'AppDateRangePicker',
  'AppDateTimeRangePicker',
  'AppTimeInput',
  'AppTagInput',
  'AppCheckbox',
  'AppSlider',
  'AppRadioGroup',
  'AppKeyValueEditor',
  'AppSchemaForm',
  'AppDropzone',
  'AppInlineEditInput',
  'AppResizableTextarea',
  'NumberScrubberInput',
  'FormField',
  'StickyFormSaveBar',
  'SettingSwitchList',
  'AppFormValidationFeedback',
])

const GKIT_RELEASE_MODULES = new Set([
  'AppReleaseNotes',
  'AppReleaseUpdateDialog',
  'useReleaseUpdateController',
  'useVersionArrivalPoll',
])

function extractModuleStem(normalizedId: string): string | undefined {
  const filename = normalizedId.split('/').pop()
  if (!filename) return undefined
  return filename.replace(/\.(?:[cm]?js|tsx?)$/, '')
}

function resolveGKitTierChunk(normalizedId: string): string | undefined {
  if (normalizedId.includes('/dist/overlays/')) return 'vendor-gkit-overlays'
  if (normalizedId.includes('/dist/forms/')) return 'vendor-gkit-forms'
  if (normalizedId.includes('/dist/release/')) return 'vendor-gkit-release'
  const stem = extractModuleStem(normalizedId)
  if (!stem) return undefined
  if (GKIT_OVERLAY_MODULES.has(stem)) return 'vendor-gkit-overlays'
  if (GKIT_FORM_MODULES.has(stem)) return 'vendor-gkit-forms'
  if (GKIT_RELEASE_MODULES.has(stem)) return 'vendor-gkit-release'
  return undefined
}

function resolveGKitChunk(normalizedId: string, splitSubpaths: boolean, splitUiByTier: boolean): string {
  if (splitUiByTier) {
    const tierChunk = resolveGKitTierChunk(normalizedId)
    if (tierChunk) return tierChunk
  }
  if (splitSubpaths) {
    for (const [fragment, chunkName] of GKIT_SUBPATH_CHUNKS) {
      if (normalizedId.includes(fragment)) return chunkName
    }
    return 'vendor-gkit-core'
  }
  return splitUiByTier ? 'vendor-gkit-core' : 'vendor-gkit'
}

function normalizeModuleId(id: string): string {
  return id.replace(/\\/g, '/')
}

export function extractNodeModulePackageName(id: string): string | undefined {
  const normalized = normalizeModuleId(id)
  const marker = '/node_modules/'
  const markerIndex = normalized.lastIndexOf(marker)
  if (markerIndex === -1) return undefined

  const remainder = normalized.slice(markerIndex + marker.length)
  if (!remainder) return undefined

  const segments = remainder.split('/')
  if (segments[0]?.startsWith('@')) {
    if (segments.length < 2 || !segments[1]) return undefined
    return `${segments[0]}/${segments[1]}`
  }

  return segments[0] || undefined
}

function matchesPattern(matcher: ManualChunkMatcher, normalizedId: string, packageName: string | undefined): boolean {
  if (typeof matcher === 'function') {
    return matcher(normalizedId, packageName)
  }

  if (matcher instanceof RegExp) {
    return matcher.test(normalizedId) || (packageName !== undefined && matcher.test(packageName))
  }

  if (matcher.endsWith('/')) {
    return (
      (packageName !== undefined && packageName.startsWith(matcher)) ||
      normalizedId.includes(`/node_modules/${matcher}`)
    )
  }

  if (packageName !== undefined && (packageName === matcher || packageName.startsWith(`${matcher}/`))) {
    return true
  }

  return normalizedId.includes(`/node_modules/${matcher}/`)
}

function normalizeExtraRules(extraChunks: WorkbenchManualChunksOptions['extraChunks']): readonly ManualChunkRule[] {
  if (!extraChunks) return []
  if (Array.isArray(extraChunks)) {
    return extraChunks
  }
  return Object.entries(extraChunks).map(([name, match]) => ({ name, match }))
}

function resolveOptionalVendors(
  includeOptionalVendors: WorkbenchManualChunksOptions['includeOptionalVendors'],
): ReadonlySet<OptionalVendorKey> {
  if (!includeOptionalVendors) return new Set()
  if (includeOptionalVendors === true) return new Set(ALL_OPTIONAL_VENDORS)
  return new Set(includeOptionalVendors)
}

export function createWorkbenchManualChunks(
  options: WorkbenchManualChunksOptions = {},
): (id: string) => string | undefined {
  const extraRules = normalizeExtraRules(options.extraChunks)
  const optionalVendors = resolveOptionalVendors(options.includeOptionalVendors)
  const splitGKitSubpaths = options.splitGKitSubpaths ?? false
  const splitGKitUiByTier = options.splitGKitUiByTier ?? false
  const splitRadixByTier = options.splitRadixByTier ?? false
  const fallbackChunk = options.fallbackChunk

  return (id: string): string | undefined => {
    const normalizedId = normalizeModuleId(id)
    const packageName = extractNodeModulePackageName(normalizedId)

    for (const rule of extraRules) {
      const matchers = Array.isArray(rule.match) ? rule.match : [rule.match]
      if (matchers.some((matcher) => matchesPattern(matcher, normalizedId, packageName))) {
        return rule.name
      }
    }

    if (!packageName) {
      return undefined
    }

    if (REACT_PACKAGES.has(packageName)) {
      return 'vendor-react'
    }

    if (packageName.startsWith('@radix-ui/')) {
      if (splitRadixByTier) {
        return RADIX_OVERLAY_PACKAGES.has(packageName) ? 'vendor-radix-overlays' : 'vendor-radix-core'
      }
      return 'vendor-radix'
    }

    if (packageName === 'lucide-react') {
      return 'vendor-lucide'
    }

    if (packageName === '@gewuyou/gkit-ui') {
      return resolveGKitChunk(normalizedId, splitGKitSubpaths, splitGKitUiByTier)
    }

    if (optionalVendors.has('tanstack') && packageName.startsWith('@tanstack/')) {
      return 'vendor-tanstack'
    }

    if (optionalVendors.has('router') && ROUTER_PACKAGES.has(packageName)) {
      return 'vendor-router'
    }

    if (optionalVendors.has('charts') && CHARTS_PACKAGES.has(packageName)) {
      return 'vendor-charts'
    }

    if (optionalVendors.has('three') && packageName === 'three') {
      return 'vendor-three'
    }

    if (optionalVendors.has('state') && packageName === 'zustand') {
      return 'vendor-state'
    }

    return fallbackChunk || undefined
  }
}
