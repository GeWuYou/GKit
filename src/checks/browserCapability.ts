import fs from 'node:fs'
import path from 'node:path'
import {
  collectScopedFiles,
  isExemptPath,
  isTestOrGeneratedFile,
  lineNumberAtOffset,
  normalizeRelPath,
  stripJsComments,
  type ScopedCheckOptions,
} from './shared.js'

export type BrowserCapabilityRuleId =
  | 'window-ui'
  | 'file-picker'
  | 'native-picker'
  | 'system-share'
  | 'pointer-lock'
  | 'picture-in-picture'
  | 'permission-api'
  | 'local-fonts'
  | 'fullscreen'
  | 'notification-constructor'
  | 'notification-permission'
  | 'notification-global'
  | 'service-worker-notification'

export interface BrowserCapabilityViolation {
  rule: BrowserCapabilityRuleId
  file: string
  line: number
  message: string
}

export interface BrowserCapabilityGovernanceOptions extends ScopedCheckOptions {
  /**
   * Map from relative adapter file path (or pattern) to the rule IDs permitted in that adapter
   * (or `['*']` to allow all browser-capability rules in that file).
   * Defaults to allowing `'fullscreen'` in `src/platform/browser.ts` & `src/platform/browser/fullscreen.ts`,
   * and `'local-fonts'` in `src/platform/browser/localFonts.ts`.
   */
  approvedAdapters?: Readonly<Record<string, readonly string[]>>
  /** Enable browser Notification API rules (`notification-*` and `service-worker-notification`). Defaults to `true`. */
  checkNotifications?: boolean
  /** Optional rule IDs to disable. */
  disabledRules?: readonly BrowserCapabilityRuleId[]
}

interface CapabilityRuleSpec {
  readonly rule: BrowserCapabilityRuleId
  readonly pattern: RegExp
  readonly message: string
  readonly isNotification?: boolean
}

const CAPABILITY_RULES: readonly CapabilityRuleSpec[] = [
  {
    rule: 'window-ui',
    pattern:
      /\b(?:window|globalThis|self)\s*(?:\?\.\s*|\.\s*)(?:open|print)\s*\(|\b(?:window|globalThis|self)\s*\[\s*['"](?:open|print)['"]\s*\]\s*\(/gu,
    message:
      'Browser window UI (open/print) is forbidden in feature code; use a semantic link/router or a reviewed browser adapter',
  },
  {
    rule: 'file-picker',
    pattern:
      /\b(?:showOpenFilePicker|showSaveFilePicker|showDirectoryPicker)\s*\(|\b(?:window|globalThis|self)\s*(?:(?:\?\.|\.)\s*|\[\s*['"])(?:showOpenFilePicker|showSaveFilePicker|showDirectoryPicker)(?:['"]\s*\])?\s*\(/gu,
    message:
      'Direct File System Access pickers are forbidden in feature code; use a design-system upload component or a reviewed browser adapter',
  },
  {
    rule: 'native-picker',
    pattern: /\.\s*showPicker\s*\(/gu,
    message:
      'Native showPicker API calls are forbidden in feature code; use a design-system control or a reviewed browser adapter',
  },
  {
    rule: 'system-share',
    pattern:
      /\b(?:navigator|window\.navigator|globalThis\.navigator)\s*(?:(?:\?\.|\.)\s*share|\[\s*['"]share['"]\s*\])\s*\(/gu,
    message: 'System share API is forbidden in feature code; route through a reviewed browser adapter',
  },
  {
    rule: 'pointer-lock',
    pattern: /\.\s*requestPointerLock\s*\(/gu,
    message: 'Pointer Lock API is forbidden in feature code; route through a reviewed browser adapter',
  },
  {
    rule: 'picture-in-picture',
    pattern: /\.\s*requestPictureInPicture\s*\(/gu,
    message: 'Picture-in-Picture API is forbidden in feature code; route through a reviewed browser adapter',
  },
  {
    rule: 'permission-api',
    pattern:
      /\b(?:navigator|window\.navigator|globalThis\.navigator)\s*(?:\?\.|\.)\s*(?:geolocation|permissions)\b|\bgetUserMedia\s*\(/gu,
    message:
      'Browser permission prompts (geolocation/permissions/getUserMedia) are forbidden in feature code; use a reviewed adapter with explicit user intent',
  },
  {
    rule: 'local-fonts',
    pattern: /\bqueryLocalFonts\s*(?:\?\.)?\s*!?\s*\(/gu,
    message: 'Local font access must use a registered user-triggered browser adapter',
  },
  {
    rule: 'fullscreen',
    pattern: /\.\s*(?:requestFullscreen|exitFullscreen|webkitRequestFullscreen|webkitExitFullscreen)\s*\(/gu,
    message: 'Fullscreen APIs are forbidden in feature code; use a registered fullscreen browser adapter',
  },
  {
    rule: 'notification-constructor',
    pattern: /\bnew\s+(?:(?:window|globalThis|self)\s*(?:\?\.\s*|\.\s*))?Notification\s*\(/gu,
    message: 'Browser Notification constructor is forbidden; use an in-app notification provider or reviewed adapter',
    isNotification: true,
  },
  {
    rule: 'notification-permission',
    pattern: /\b(?:(?:window|globalThis|self)\s*(?:\?\.\s*|\.\s*))?Notification\s*\.\s*requestPermission\s*\(/gu,
    message:
      'Browser notification permission prompts are forbidden; use an in-app notification provider or reviewed adapter',
    isNotification: true,
  },
  {
    rule: 'notification-global',
    pattern:
      /\b(?:window|globalThis|self)\s*(?:(?:\?\.|\.)\s*Notification|\[\s*['"]Notification['"]\s*\])(?![\w$]|\s*\.)/gu,
    message: 'Direct browser Notification global access is forbidden; use an in-app notification provider',
    isNotification: true,
  },
  {
    rule: 'service-worker-notification',
    pattern:
      /\b(?:ServiceWorkerRegistration|registration|serviceWorkerRegistration)\s*(?:(?:\?\.|\.)\s*showNotification|\[\s*['"]showNotification['"]\s*\])\s*\(/gu,
    message:
      'ServiceWorker showNotification() is forbidden in feature code; use an in-app notification provider or reviewed adapter',
    isNotification: true,
  },
]

const DEFAULT_APPROVED_ADAPTERS: Readonly<Record<string, readonly string[]>> = {
  'src/platform/browser.ts': ['fullscreen', 'local-fonts'],
  'src/platform/browser/fullscreen.ts': ['fullscreen'],
  'src/platform/browser/localFonts.ts': ['local-fonts'],
}

function isRuleApprovedForFile(
  normalizedPath: string,
  rule: BrowserCapabilityRuleId,
  adapters: Readonly<Record<string, readonly string[]>>,
): boolean {
  for (const [adapterPattern, allowedRules] of Object.entries(adapters)) {
    if (!isExemptPath(normalizedPath, [adapterPattern])) continue
    if (allowedRules.includes('*') || allowedRules.includes(rule)) {
      return true
    }
  }
  return false
}

export function checkBrowserCapabilityFile(
  relPath: string,
  content: string,
  options: BrowserCapabilityGovernanceOptions = {},
): BrowserCapabilityViolation[] {
  const normalized = normalizeRelPath(relPath)
  if (!/\.(?:[cm]?[jt]sx?|vue)$/.test(normalized)) return []
  if (isTestOrGeneratedFile(normalized) || isExemptPath(normalized, options.exemptFiles ?? [])) return []

  const adapters = options.approvedAdapters ?? DEFAULT_APPROVED_ADAPTERS
  const checkNotifications = options.checkNotifications ?? true
  const disabled = new Set<BrowserCapabilityRuleId>(options.disabledRules ?? [])

  const stripped = stripJsComments(content)
  const violations: BrowserCapabilityViolation[] = []

  for (const spec of CAPABILITY_RULES) {
    if (spec.isNotification && !checkNotifications) continue
    if (disabled.has(spec.rule)) continue
    if (isRuleApprovedForFile(normalized, spec.rule, adapters)) continue

    spec.pattern.lastIndex = 0
    for (const match of stripped.matchAll(spec.pattern)) {
      violations.push({
        rule: spec.rule,
        file: normalized,
        line: lineNumberAtOffset(stripped, match.index ?? 0),
        message: spec.message,
      })
    }
  }

  return violations.sort((a, b) => a.line - b.line || a.rule.localeCompare(b.rule))
}

export function checkBrowserCapabilityGovernance(
  frontendRoot: string,
  options: BrowserCapabilityGovernanceOptions = {},
): BrowserCapabilityViolation[] {
  const files = collectScopedFiles(frontendRoot, 'src', {
    extensions: ['.ts', '.tsx', '.js', '.jsx', '.vue'],
    files: options.files,
  })
  const violations: BrowserCapabilityViolation[] = []
  for (const abs of files) {
    const rel = normalizeRelPath(path.relative(frontendRoot, abs))
    violations.push(...checkBrowserCapabilityFile(rel, fs.readFileSync(abs, 'utf8'), options))
  }
  return violations
}
