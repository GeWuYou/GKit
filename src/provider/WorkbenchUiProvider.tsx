import { createContext, useContext, useMemo, type ReactNode } from 'react'

export type WorkbenchUiLocale = 'en' | 'zh-CN'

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
    accent: string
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
}

export type WorkbenchUiMessagesOverride = {
  common?: Partial<WorkbenchUiMessages['common']>
  identifier?: Partial<WorkbenchUiMessages['identifier']>
  error?: Partial<WorkbenchUiMessages['error']>
  batchBar?: Partial<WorkbenchUiMessages['batchBar']>
  refresh?: Partial<WorkbenchUiMessages['refresh']>
  pagination?: Partial<WorkbenchUiMessages['pagination']>
  dataTable?: Partial<WorkbenchUiMessages['dataTable']>
  workspaceTabs?: Partial<WorkbenchUiMessages['workspaceTabs']>
  appearance?: Omit<Partial<WorkbenchUiMessages['appearance']>, 'presets'> & {
    presets?: Partial<WorkbenchUiMessages['appearance']['presets']>
  }
  commandPalette?: Partial<WorkbenchUiMessages['commandPalette']>
  codeBlock?: Partial<WorkbenchUiMessages['codeBlock']>
  tagInput?: Partial<WorkbenchUiMessages['tagInput']>
  errorBoundary?: Partial<WorkbenchUiMessages['errorBoundary']>
}

export const DEFAULT_EN_MESSAGES: WorkbenchUiMessages = {
  common: {
    close: 'Close',
    cancel: 'Cancel',
    confirm: 'Confirm',
    reset: 'Reset',
    retry: 'Retry',
    copy: 'Copy',
    copied: 'Copied',
    copyFailed: 'Failed to copy',
    loading: 'Loading...',
    refresh: 'Refresh',
    moreActions: 'More actions',
    clearSelection: 'Clear selection',
  },
  identifier: {
    view: 'View full identifier',
    copy: 'Copy',
    copied: 'Copied to clipboard',
    copyFailed: 'Unable to copy to clipboard',
  },
  error: {
    details: 'Error details',
    diagnosticId: 'Diagnostic ID',
  },
  batchBar: {
    moreActions: 'More actions',
    clear: 'Clear selection',
  },
  refresh: {
    action: 'Refresh',
    pending: 'Refreshing...',
    degraded: 'Showing cached data; refresh failed',
  },
  pagination: {
    navLabel: 'Pagination',
    total: '{total} total',
    perPage: '{size} / page',
    pageSizeLabel: 'Items per page',
    prev: 'Previous page',
    next: 'Next page',
    pageLabel: 'Page {page}',
    jumpTo: 'Go to',
    jumpInputLabel: 'Jump to page number',
  },
  dataTable: {
    columnsButton: 'Columns',
    columnsTitle: 'Customize columns & order',
    columnsHint: 'Toggle visible columns and adjust order. Preferences are saved locally.',
    columnsPinned: 'Pinned',
    columnsMoveUp: 'Move {column} up',
    columnsMoveDown: 'Move {column} down',
    columnsReset: 'Reset',
    appliedFiltersLabel: 'Active filters',
    resetFilters: 'Reset filters',
    searchPlaceholder: 'Search...',
    allOption: 'All',
    showingCount: '{filtered} / {total}',
    errorTitle: 'Failed to load records. Please try again.',
    retry: 'Retry',
    emptyTitle: 'No records found',
  },
  workspaceTabs: {
    ariaLabel: 'Open workspace tabs',
    closeTab: 'Close {label} tab',
    pinTab: 'Pin {label} tab',
    unpinTab: 'Unpin {label} tab',
    closeCurrent: 'Close current tab',
    closeLeft: 'Close tabs to the left',
    closeRight: 'Close tabs to the right',
    closeOthers: 'Close other tabs',
    closeAll: 'Close all tabs',
    reopenClosed: 'Reopen closed tab',
    actionsMenu: 'Tab bar actions',
  },
  appearance: {
    title: 'Appearance',
    mode: 'Theme mode',
    light: 'Light',
    dark: 'Dark',
    accent: 'Accent color',
    presets: {
      cobalt: 'Cobalt',
      sakura: 'Sakura',
      astral: 'Astral',
      emerald: 'Emerald',
    },
  },
  commandPalette: {
    title: 'Command palette',
    placeholder: 'Search pages, workspaces, or actions...',
    empty: 'No matching commands',
  },
  codeBlock: {
    copyCode: 'Copy code',
    copied: 'Copied to clipboard',
  },
  tagInput: {
    add: 'Add',
    remove: 'Remove {tag}',
    placeholder: 'Type and press Enter...',
    duplicate: 'Tag already exists',
    length: 'Tag exceeds maximum length',
    limit: 'Maximum number of tags reached',
    suggestions: 'Suggested tags',
  },
  errorBoundary: {
    title: 'Something went wrong',
    retry: 'Try again',
  },
}

export const DEFAULT_ZH_CN_MESSAGES: WorkbenchUiMessages = {
  common: {
    close: '关闭',
    cancel: '取消',
    confirm: '确认',
    reset: '重置',
    retry: '重试',
    copy: '复制',
    copied: '已复制',
    copyFailed: '复制失败',
    loading: '加载中...',
    refresh: '刷新',
    moreActions: '更多操作',
    clearSelection: '清除选择',
  },
  identifier: {
    view: '查看完整标识',
    copy: '复制',
    copied: '已复制到剪贴板',
    copyFailed: '无法复制到剪贴板',
  },
  error: {
    details: '错误详情',
    diagnosticId: '诊断标识',
  },
  batchBar: {
    moreActions: '更多操作',
    clear: '清除选择',
  },
  refresh: {
    action: '刷新',
    pending: '正在刷新...',
    degraded: '当前显示缓存数据，刷新失败',
  },
  pagination: {
    navLabel: '分页导航',
    total: '共 {total} 条',
    perPage: '{size} 条 / 页',
    pageSizeLabel: '每页条数',
    prev: '上一页',
    next: '下一页',
    pageLabel: '第 {page} 页',
    jumpTo: '跳至',
    jumpInputLabel: '输入页码并按回车跳转',
  },
  dataTable: {
    columnsButton: '列设置',
    columnsTitle: '自定义展示列与顺序',
    columnsHint: '勾选要显示的列并调整顺序，设置会自动保存在本地浏览器。',
    columnsPinned: '固定',
    columnsMoveUp: '上移 {column}',
    columnsMoveDown: '下移 {column}',
    columnsReset: '恢复默认',
    appliedFiltersLabel: '当前筛选',
    resetFilters: '重置筛选',
    searchPlaceholder: '搜索...',
    allOption: '全部',
    showingCount: '{filtered} / {total}',
    errorTitle: '数据加载失败，请重试。',
    retry: '重试',
    emptyTitle: '暂无数据',
  },
  workspaceTabs: {
    ariaLabel: '已打开的工作台标签',
    closeTab: '关闭标签 {label}',
    pinTab: '固定标签 {label}',
    unpinTab: '取消固定标签 {label}',
    closeCurrent: '关闭当前标签',
    closeLeft: '关闭左侧标签',
    closeRight: '关闭右侧标签',
    closeOthers: '关闭其他标签',
    closeAll: '关闭全部可关闭标签',
    reopenClosed: '重新打开已关闭标签',
    actionsMenu: '标签栏操作',
  },
  appearance: {
    title: '外观与主题',
    mode: '显示模式',
    light: '浅色',
    dark: '深色',
    accent: '强调色',
    presets: {
      cobalt: '钴蓝',
      sakura: '樱粉',
      astral: '星紫',
      emerald: '翠绿',
    },
  },
  commandPalette: {
    title: '快捷命令',
    placeholder: '搜索页面、工作区或操作...',
    empty: '没有匹配的命令',
  },
  codeBlock: {
    copyCode: '复制代码',
    copied: '已复制到剪贴板',
  },
  tagInput: {
    add: '添加',
    remove: '移除 {tag}',
    placeholder: '输入内容后按回车添加...',
    duplicate: '该标签已存在',
    length: '标签长度超出限制',
    limit: '已达到最大标签数量',
    suggestions: '推荐标签',
  },
  errorBoundary: {
    title: '页面渲染出现异常',
    retry: '重试',
  },
}

export interface WorkbenchUiContextValue {
  locale: WorkbenchUiLocale
  messages: WorkbenchUiMessages
}

const DEFAULT_CONTEXT_VALUE: WorkbenchUiContextValue = {
  locale: 'en',
  messages: DEFAULT_EN_MESSAGES,
}

const WorkbenchUiContext = createContext<WorkbenchUiContextValue>(DEFAULT_CONTEXT_VALUE)

export interface WorkbenchUiProviderProps {
  locale?: WorkbenchUiLocale
  messages?: WorkbenchUiMessagesOverride
  children: ReactNode
}

function mergeMessages(base: WorkbenchUiMessages, override?: WorkbenchUiMessagesOverride): WorkbenchUiMessages {
  if (!override) return base
  return {
    common: { ...base.common, ...override.common },
    identifier: { ...base.identifier, ...override.identifier },
    error: { ...base.error, ...override.error },
    batchBar: { ...base.batchBar, ...override.batchBar },
    refresh: { ...base.refresh, ...override.refresh },
    pagination: { ...base.pagination, ...override.pagination },
    dataTable: { ...base.dataTable, ...override.dataTable },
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
  }
}

export function WorkbenchUiProvider({ locale = 'en', messages, children }: WorkbenchUiProviderProps) {
  const value = useMemo<WorkbenchUiContextValue>(() => {
    const base = locale === 'zh-CN' ? DEFAULT_ZH_CN_MESSAGES : DEFAULT_EN_MESSAGES
    return {
      locale,
      messages: mergeMessages(base, messages),
    }
  }, [locale, messages])

  return <WorkbenchUiContext.Provider value={value}>{children}</WorkbenchUiContext.Provider>
}

export function useWorkbenchUi(): WorkbenchUiContextValue {
  return useContext(WorkbenchUiContext)
}

export function formatUiMessage(template: string, params: Record<string, string | number>): string {
  return template.replace(/\{([A-Za-z0-9_]+)\}/g, (full, key: string) =>
    Object.prototype.hasOwnProperty.call(params, key) ? String(params[key]) : full,
  )
}
