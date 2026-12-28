import { createContext, useContext, useMemo, type ReactNode } from 'react'
import {
  DEFAULT_EN_MESSAGES,
  DEFAULT_ZH_CN_MESSAGES,
  type WorkbenchUiLocale,
  type WorkbenchUiMessages,
  type WorkbenchUiMessagesOverride,
} from './messages.js'

export {
  DEFAULT_EN_MESSAGES,
  DEFAULT_ZH_CN_MESSAGES,
  type WorkbenchUiLocale,
  type WorkbenchUiMessages,
  type WorkbenchUiMessagesOverride,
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
