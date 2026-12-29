import { createContext, useContext, useEffect, useMemo, type ReactNode } from 'react'
import * as TooltipPrimitive from '@radix-ui/react-tooltip'
import { installPressFeedback } from '../platform/pressFeedback.js'
import {
  DEFAULT_EN_MESSAGES,
  DEFAULT_ZH_CN_MESSAGES,
  getRegisteredWorkbenchLocales,
  mergeWorkbenchMessages,
  registerWorkbenchLocale,
  resolveWorkbenchMessages,
  type WorkbenchUiLocale,
  type WorkbenchUiMessages,
  type WorkbenchUiMessagesOverride,
} from './messages.js'

export {
  DEFAULT_EN_MESSAGES,
  DEFAULT_ZH_CN_MESSAGES,
  getRegisteredWorkbenchLocales,
  mergeWorkbenchMessages,
  registerWorkbenchLocale,
  resolveWorkbenchMessages,
  type WorkbenchUiLocale,
  type WorkbenchUiMessages,
  type WorkbenchUiMessagesOverride,
}

export interface WorkbenchUiContextValue {
  locale: WorkbenchUiLocale
  messages: WorkbenchUiMessages
  storagePrefix: string
}

const DEFAULT_CONTEXT_VALUE: WorkbenchUiContextValue = {
  locale: 'en',
  messages: DEFAULT_EN_MESSAGES,
  storagePrefix: 'gkit',
}

const WorkbenchUiContext = createContext<WorkbenchUiContextValue>(DEFAULT_CONTEXT_VALUE)

export interface WorkbenchUiProviderProps {
  /** Active BCP-47 locale tag (e.g. `'en'`, `'zh-CN'`, `'ja-JP'`). Defaults to `'en'`. */
  locale?: WorkbenchUiLocale
  /** Per-provider partial overrides merged on top of the resolved locale catalog. */
  messages?: WorkbenchUiMessagesOverride
  /** Optional provider-scoped BCP-47 locale catalogs merged before `messages`. */
  localeCatalogs?: Readonly<Record<string, WorkbenchUiMessagesOverride>>
  /** Storage key prefix shared by persisted workbench controls. Defaults to `'gkit'`. */
  storagePrefix?: string
  /** Auto-install the multi-pointer press feedback runtime (`[data-app-pressing]`). Defaults to `true`. */
  enablePressFeedback?: boolean
  /** Shared Radix TooltipProvider delay duration in ms. Defaults to `200`. */
  tooltipDelayDuration?: number
  /** Skip mounting the internal `<TooltipProvider>` when an outer provider already wraps the app. */
  disableTooltipProvider?: boolean
  children: ReactNode
}

function stableSerializeKey(value: unknown): string {
  if (value === undefined) return ''
  try {
    return JSON.stringify(value)
  } catch {
    return String(value)
  }
}

export function WorkbenchUiProvider({
  locale = 'en',
  messages,
  localeCatalogs,
  storagePrefix = 'gkit',
  enablePressFeedback = true,
  tooltipDelayDuration = 200,
  disableTooltipProvider = false,
  children,
}: WorkbenchUiProviderProps) {
  useEffect(() => {
    if (!enablePressFeedback) return
    return installPressFeedback()
  }, [enablePressFeedback])

  const messagesKey = stableSerializeKey(messages)
  const catalogsKey = stableSerializeKey(localeCatalogs)

  const value = useMemo<WorkbenchUiContextValue>(() => {
    const parsedCatalogs = catalogsKey
      ? (JSON.parse(catalogsKey) as Readonly<Record<string, WorkbenchUiMessagesOverride>>)
      : undefined
    const parsedMessages = messagesKey ? (JSON.parse(messagesKey) as WorkbenchUiMessagesOverride) : undefined
    const base = resolveWorkbenchMessages(locale, parsedCatalogs)
    return {
      locale,
      messages: mergeWorkbenchMessages(base, parsedMessages),
      storagePrefix,
    }
  }, [locale, catalogsKey, messagesKey, storagePrefix])

  const content = disableTooltipProvider ? (
    children
  ) : (
    <TooltipPrimitive.Provider delayDuration={tooltipDelayDuration}>{children}</TooltipPrimitive.Provider>
  )

  return <WorkbenchUiContext.Provider value={value}>{content}</WorkbenchUiContext.Provider>
}

export function useWorkbenchUi(): WorkbenchUiContextValue {
  return useContext(WorkbenchUiContext)
}

export function formatUiMessage(template: string, params: Record<string, string | number>): string {
  return template.replace(/\{([A-Za-z0-9_]+)\}/g, (full, key: string) =>
    Object.prototype.hasOwnProperty.call(params, key) ? String(params[key]) : full,
  )
}
