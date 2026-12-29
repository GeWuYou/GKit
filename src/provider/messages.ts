import { DEFAULT_EN_MESSAGES, DEFAULT_ZH_CN_MESSAGES } from './defaultMessages.js'

export { DEFAULT_EN_MESSAGES, DEFAULT_ZH_CN_MESSAGES }

export type WorkbenchUiLocale = 'en' | 'zh-CN' | (string & {})

export interface WorkbenchUiMessages {
  common: {
    close: string
    cancel: string
    confirm: string
    reset: string
    retry: string
    copy: string
    copied: string
    copyFailed: string
    loading: string
    refresh: string
    moreActions: string
    clearSelection: string
    back: string
    clear: string
    apply: string
    done: string
    search: string
    noResults: string
    expand: string
    collapse: string
    save: string
    discard: string
  }
  identifier: {
    view: string
    copy: string
    copied: string
    copyFailed: string
  }
  error: {
    details: string
    diagnosticId: string
  }
  batchBar: {
    moreActions: string
    clear: string
  }
  refresh: {
    action: string
    pending: string
    degraded: string
  }
  pagination: {
    navLabel: string
    total: string
    perPage: string
    pageSizeLabel: string
    prev: string
    next: string
    pageLabel: string
    jumpTo: string
    jumpInputLabel: string
  }
  dataTable: {
    columnsButton: string
    columnsTitle: string
    columnsHint: string
    columnsPinned: string
    columnsMoveUp: string
    columnsMoveDown: string
    columnsReset: string
    appliedFiltersLabel: string
    resetFilters: string
    searchPlaceholder: string
    allOption: string
    showingCount: string
    errorTitle: string
    retry: string
    emptyTitle: string
    selectAll: string
    selectRow: string
    expandRow: string
    collapseRow: string
    filtersButton: string
    filtersApply: string
    sortAscending: string
    sortDescending: string
  }
  filters: {
    label: string
    activeCount: string
    searchFields: string
    searchOptions: string
    clearAll: string
    resetField: string
    noMatchingFields: string
    editFilter: string
  }
  workspaceTabs: {
    ariaLabel: string
    closeTab: string
    pinTab: string
    unpinTab: string
    closeCurrent: string
    closeLeft: string
    closeRight: string
    closeOthers: string
    closeAll: string
    reopenClosed: string
    actionsMenu: string
  }
  appearance: {
    title: string
    mode: string
    light: string
    dark: string
    system: string
    accent: string
    pageTabs: string
    surface: string
    surfaceDefault: string
    surfaceCalibrated: string
    presets: {
      cobalt: string
      sakura: string
      astral: string
      emerald: string
    }
  }
  commandPalette: {
    title: string
    placeholder: string
    empty: string
  }
  codeBlock: {
    copyCode: string
    copied: string
  }
  tagInput: {
    add: string
    remove: string
    placeholder: string
    duplicate: string
    length: string
    limit: string
    suggestions: string
  }
  errorBoundary: {
    title: string
    retry: string
  }
  shortcuts: {
    title: string
    description: string
    empty: string
    enabled: string
    searchPlaceholder: string
    allGroups: string
    record: string
    recording: string
    recordingHint: string
    unbind: string
    restore: string
    restoreAll: string
    invalidKey: string
    conflictWarning: string
    unassigned: string
    removeKey: string
  }
  shell: {
    navigation: string
    more: string
    collapseSidebar: string
    expandSidebar: string
    commandSearch: string
    skipToContent: string
  }
  toast: {
    dismiss: string
    regionLabel: string
  }
  releaseUpdate: {
    title: string
    description: string
    currentVersion: string
    latestVersion: string
    commit: string
    channel: string
    stable: string
    beta: string
    checkNow: string
    checking: string
    statusAvailable: string
    statusUpToDate: string
    statusCached: string
    statusCheckFailed: string
    statusUnknown: string
    manifestVerified: string
    manifestUnverified: string
    releaseNotes: string
    viewRelease: string
    showMoreLines: string
    showLessLines: string
    applyNow: string
    applying: string
    restarting: string
    reconnecting: string
    succeeded: string
    failed: string
    assetSha256: string
    manualTitle: string
    manualDesc: string
    reloadNow: string
  }
  conflict: {
    title: string
    body: string
    keepLocal: string
    reloadSource: string
  }
  media: {
    sideBySide: string
    split: string
    onionSkin: string
    pixelDiff: string
    flicker: string
    before: string
    after: string
    noBaseline: string
    diffUnavailable: string
    backdropDark: string
    backdropMid: string
    backdropLight: string
    backdropWhite: string
    backdropClay: string
    backdropChecker: string
    pixelMode: string
    smoothMode: string
    fit: string
    actualSize: string
    zoomIn: string
    zoomOut: string
    prevFrame: string
    nextFrame: string
    opacity: string
  }
  activityQueue: {
    title: string
    empty: string
    cancel: string
    retry: string
    clearCompleted: string
    logs: string
  }
  workbench: {
    toggleLeftRail: string
    toggleRightInspector: string
    zenMode: string
    exitZenMode: string
    resizeHandle: string
    resetSplit: string
    leftRailLabel: string
    rightInspectorLabel: string
  }
  draft: {
    toolbarLabel: string
    undo: string
    redo: string
    saved: string
    unsaved: string
    conflict: string
    saving: string
  }
  dateRange: {
    placeholder: string
    prevMonth: string
    nextMonth: string
  }
  scrubber: {
    ariaLabel: string
  }
}

export type WorkbenchUiMessagesOverride = {
  common?: Partial<WorkbenchUiMessages['common']>
  identifier?: Partial<WorkbenchUiMessages['identifier']>
  error?: Partial<WorkbenchUiMessages['error']>
  batchBar?: Partial<WorkbenchUiMessages['batchBar']>
  refresh?: Partial<WorkbenchUiMessages['refresh']>
  pagination?: Partial<WorkbenchUiMessages['pagination']>
  dataTable?: Partial<WorkbenchUiMessages['dataTable']>
  filters?: Partial<WorkbenchUiMessages['filters']>
  workspaceTabs?: Partial<WorkbenchUiMessages['workspaceTabs']>
  appearance?: Omit<Partial<WorkbenchUiMessages['appearance']>, 'presets'> & {
    presets?: Partial<WorkbenchUiMessages['appearance']['presets']>
  }
  commandPalette?: Partial<WorkbenchUiMessages['commandPalette']>
  codeBlock?: Partial<WorkbenchUiMessages['codeBlock']>
  tagInput?: Partial<WorkbenchUiMessages['tagInput']>
  errorBoundary?: Partial<WorkbenchUiMessages['errorBoundary']>
  shortcuts?: Partial<WorkbenchUiMessages['shortcuts']>
  shell?: Partial<WorkbenchUiMessages['shell']>
  toast?: Partial<WorkbenchUiMessages['toast']>
  releaseUpdate?: Partial<WorkbenchUiMessages['releaseUpdate']>
  conflict?: Partial<WorkbenchUiMessages['conflict']>
  media?: Partial<WorkbenchUiMessages['media']>
  activityQueue?: Partial<WorkbenchUiMessages['activityQueue']>
  workbench?: Partial<WorkbenchUiMessages['workbench']>
  draft?: Partial<WorkbenchUiMessages['draft']>
  dateRange?: Partial<WorkbenchUiMessages['dateRange']>
  scrubber?: Partial<WorkbenchUiMessages['scrubber']>
}

export function mergeWorkbenchMessages(
  base: WorkbenchUiMessages,
  override?: WorkbenchUiMessagesOverride,
): WorkbenchUiMessages {
  if (!override) return base
  return {
    common: { ...base.common, ...override.common },
    identifier: { ...base.identifier, ...override.identifier },
    error: { ...base.error, ...override.error },
    batchBar: { ...base.batchBar, ...override.batchBar },
    refresh: { ...base.refresh, ...override.refresh },
    pagination: { ...base.pagination, ...override.pagination },
    dataTable: { ...base.dataTable, ...override.dataTable },
    filters: { ...base.filters, ...override.filters },
    workspaceTabs: { ...base.workspaceTabs, ...override.workspaceTabs },
    appearance: {
      ...base.appearance,
      ...override.appearance,
      presets: { ...base.appearance.presets, ...override.appearance?.presets },
    },
    commandPalette: { ...base.commandPalette, ...override.commandPalette },
    codeBlock: { ...base.codeBlock, ...override.codeBlock },
    tagInput: { ...base.tagInput, ...override.tagInput },
    errorBoundary: { ...base.errorBoundary, ...override.errorBoundary },
    shortcuts: { ...base.shortcuts, ...override.shortcuts },
    shell: { ...base.shell, ...override.shell },
    toast: { ...base.toast, ...override.toast },
    releaseUpdate: { ...base.releaseUpdate, ...override.releaseUpdate },
    conflict: { ...base.conflict, ...override.conflict },
    media: { ...base.media, ...override.media },
    activityQueue: { ...base.activityQueue, ...override.activityQueue },
    workbench: { ...base.workbench, ...override.workbench },
    draft: { ...base.draft, ...override.draft },
    dateRange: { ...base.dateRange, ...override.dateRange },
    scrubber: { ...base.scrubber, ...override.scrubber },
  }
}

const localeRegistry = new Map<string, WorkbenchUiMessages>([
  ['en', DEFAULT_EN_MESSAGES],
  ['zh-cn', DEFAULT_ZH_CN_MESSAGES],
  ['zh', DEFAULT_ZH_CN_MESSAGES],
])

function normalizeLocaleTag(locale: string): string {
  return locale.trim().replace(/_/g, '-').toLowerCase()
}

/**
 * Registers or extends a BCP-47 locale catalog in the global GKit workbench registry.
 */
export function registerWorkbenchLocale(
  locale: string,
  catalog: WorkbenchUiMessagesOverride,
  base: WorkbenchUiMessages = DEFAULT_EN_MESSAGES,
): void {
  const key = normalizeLocaleTag(locale)
  if (!key) return
  localeRegistry.set(key, mergeWorkbenchMessages(base, catalog))
}

export function getRegisteredWorkbenchLocales(): string[] {
  return [...localeRegistry.keys()]
}

export function resolveWorkbenchMessages(
  locale: string,
  localCatalogs?: Readonly<Record<string, WorkbenchUiMessagesOverride>>,
): WorkbenchUiMessages {
  const normalized = normalizeLocaleTag(locale || 'en')
  const baseTag = normalized.split('-')[0] ?? 'en'

  let resolved = localeRegistry.get(normalized) ?? localeRegistry.get(baseTag) ?? DEFAULT_EN_MESSAGES

  if (localCatalogs) {
    for (const [tag, override] of Object.entries(localCatalogs)) {
      const candidate = normalizeLocaleTag(tag)
      if (candidate === normalized || candidate === baseTag) {
        resolved = mergeWorkbenchMessages(resolved, override)
        if (candidate === normalized) break
      }
    }
  }

  return resolved
}
