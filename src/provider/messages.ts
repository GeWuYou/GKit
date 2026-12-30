import { DEFAULT_EN_MESSAGES, DEFAULT_ZH_CN_MESSAGES } from './defaultMessages.js'
import type { WorkbenchUiLocale, WorkbenchUiMessages, WorkbenchUiMessagesOverride } from './messageTypes.js'

export { DEFAULT_EN_MESSAGES, DEFAULT_ZH_CN_MESSAGES }
export type { WorkbenchUiLocale, WorkbenchUiMessages, WorkbenchUiMessagesOverride }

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
    notifications: { ...base.notifications, ...override.notifications },
    editor: { ...base.editor, ...override.editor },
    keyValue: { ...base.keyValue, ...override.keyValue },
    schemaForm: { ...base.schemaForm, ...override.schemaForm },
    tree: { ...base.tree, ...override.tree },
    dropzone: { ...base.dropzone, ...override.dropzone },
    expandable: { ...base.expandable, ...override.expandable },
    tableExport: { ...base.tableExport, ...override.tableExport },
    unsavedChanges: { ...base.unsavedChanges, ...override.unsavedChanges },
    ansiLog: { ...base.ansiLog, ...override.ansiLog },
    savedViews: { ...base.savedViews, ...override.savedViews },
    dateTimeRange: { ...base.dateTimeRange, ...override.dateTimeRange },
    personalization: { ...base.personalization, ...override.personalization },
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
