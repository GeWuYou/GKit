import { createContext, useContext, useMemo, type ReactNode } from 'react'

export type WorkbenchUiLocale = 'en' | 'zh-CN'

export interface WorkbenchUiMessages {
  common: {
    close: string
    cancel: string
    confirm: string
    reset: string
    retry: string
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
}

export type WorkbenchUiMessagesOverride = {
  common?: Partial<WorkbenchUiMessages['common']>
  pagination?: Partial<WorkbenchUiMessages['pagination']>
  dataTable?: Partial<WorkbenchUiMessages['dataTable']>
  workspaceTabs?: Partial<WorkbenchUiMessages['workspaceTabs']>
}

export const DEFAULT_EN_MESSAGES: WorkbenchUiMessages = {
  common: {
    close: 'Close',
    cancel: 'Cancel',
    confirm: 'Confirm',
    reset: 'Reset',
    retry: 'Retry',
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
}

export const DEFAULT_ZH_CN_MESSAGES: WorkbenchUiMessages = {
  common: {
    close: '关闭',
    cancel: '取消',
    confirm: '确认',
    reset: '重置',
    retry: '重试',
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
    pagination: { ...base.pagination, ...override.pagination },
    dataTable: { ...base.dataTable, ...override.dataTable },
    workspaceTabs: { ...base.workspaceTabs, ...override.workspaceTabs },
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
