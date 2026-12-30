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
    autoRefresh: string
    autoRefreshOff: string
    autoRefreshEvery: string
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
    sortResetToDefault: string
    sortClear: string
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
    refreshTab: string
    copyTabUrl: string
    openInNewTab: string
    tabContextMenu: string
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
    prevAsset: string
    nextAsset: string
    opacity: string
  }
  activityQueue: {
    title: string
    empty: string
    cancel: string
    retry: string
    clearCompleted: string
    logs: string
    jumpToLatest: string
    newLogsAvailable: string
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
  notifications: {
    title: string
    triggerLabel: string
    triggerUnreadLabel: string
    unreadOnly: string
    markRead: string
    markAllRead: string
    emptyTitle: string
    emptyUnreadTitle: string
    groupToday: string
    groupYesterday: string
    groupEarlier: string
  }
  editor: {
    codeAriaLabel: string
    diagnosticsSummary: string
    noDiagnostics: string
    lineNumber: string
    tabIndentHint: string
    tabEscapeActive: string
    diffBefore: string
    diffAfter: string
    diffUnified: string
    diffSplit: string
    diffAdded: string
    diffRemoved: string
    diffUnchanged: string
    diffNoChanges: string
    diffCollapsed: string
  }
  keyValue: {
    keyLabel: string
    valueLabel: string
    keyPlaceholder: string
    valuePlaceholder: string
    addEntry: string
    removeEntry: string
    empty: string
    duplicateKey: string
    emptyKey: string
  }
  schemaForm: {
    requiredField: string
    invalidNumber: string
    invalidInteger: string
    minValue: string
    maxValue: string
    minLength: string
    maxLength: string
    invalidEnum: string
    addItem: string
    removeItem: string
  }
  tree: {
    ariaLabel: string
    searchPlaceholder: string
    expandAll: string
    collapseAll: string
    empty: string
    expandNode: string
    collapseNode: string
  }
  dropzone: {
    label: string
    description: string
    browse: string
    rejectedTooLarge: string
    rejectedInvalidType: string
    rejectedTooMany: string
  }
  expandable: {
    showMore: string
    showLess: string
  }
  tableExport: {
    exportLabel: string
    exportCsv: string
    exportJson: string
  }
  unsavedChanges: {
    title: string
    description: string
    leaveAction: string
    stayAction: string
  }
  ansiLog: {
    showLogs: string
    hideLogs: string
    copyLogs: string
    copied: string
    searchPlaceholder: string
    empty: string
    noMatches: string
    matchCount: string
  }
  savedViews: {
    barLabel: string
    saveCurrent: string
    savePlaceholder: string
    saveConfirm: string
    nameRequired: string
    deleteAria: string
  }
  dateTimeRange: {
    startDate: string
    endDate: string
    startTime: string
    endTime: string
    modeLocal: string
    modeUtc: string
    timezoneModeLabel: string
    invalidOrder: string
    presetsLabel: string
    customRange: string
    selectRange: string
  }
  personalization: {
    title: string
    description: string
    presets: string
    accentColor: string
    customColor: string
    fontFamily: string
    systemDefaultFont: string
    loadLocalFonts: string
    resetDefaults: string
    undo: string
    storageFailed: string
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
  notifications?: Partial<WorkbenchUiMessages['notifications']>
  editor?: Partial<WorkbenchUiMessages['editor']>
  keyValue?: Partial<WorkbenchUiMessages['keyValue']>
  schemaForm?: Partial<WorkbenchUiMessages['schemaForm']>
  tree?: Partial<WorkbenchUiMessages['tree']>
  dropzone?: Partial<WorkbenchUiMessages['dropzone']>
  expandable?: Partial<WorkbenchUiMessages['expandable']>
  tableExport?: Partial<WorkbenchUiMessages['tableExport']>
  unsavedChanges?: Partial<WorkbenchUiMessages['unsavedChanges']>
  ansiLog?: Partial<WorkbenchUiMessages['ansiLog']>
  savedViews?: Partial<WorkbenchUiMessages['savedViews']>
  dateTimeRange?: Partial<WorkbenchUiMessages['dateTimeRange']>
  personalization?: Partial<WorkbenchUiMessages['personalization']>
}
