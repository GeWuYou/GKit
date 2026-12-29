export type ShortcutPlatform = 'mac' | 'windows' | 'linux'

export type ShortcutScopeKind = 'global' | 'page' | 'local' | 'overlay'

export type ShortcutCategory = 'essential' | 'navigation' | 'action' | 'custom'

export interface ShortcutScope {
  id: string
  kind: ShortcutScopeKind
  blocking?: boolean
  active?: () => boolean
  root?: () => Element | null
  withinRoot?: boolean
}

export interface CommandDefinition {
  id: string
  label: string
  group?: string
  description?: string
  canExecute?: () => boolean
  execute: () => void | boolean | Promise<unknown>
}

export interface ShortcutBinding {
  command: string
  keys: readonly string[]
  category?: ShortcutCategory
  allowInput?: boolean
  capture?: boolean
  consume?: boolean
  repeat?: boolean
}

export interface ParsedChord {
  key: string
  ctrl: boolean
  meta: boolean
  alt: boolean
  shift: boolean
  hasExplicitShift: boolean
}

export interface ParsedBinding {
  raw: string
  chords: readonly ParsedChord[]
  isSequence: boolean
}

export interface ShortcutConflict {
  identity: string
  scopeKind: ShortcutScopeKind
  scopeIds: readonly string[]
  commandIds: readonly string[]
}

export interface RegisteredCommand {
  scope: ShortcutScope
  command: CommandDefinition
}

export interface RegisteredBinding {
  scope: ShortcutScope
  binding: ShortcutBinding
  effectiveKeys: readonly string[]
}

export interface ResolvedShortcut {
  command: CommandDefinition
  scope: ShortcutScope
  binding: ShortcutBinding
  keys: readonly string[]
  priority: number
}

export type ShortcutOverrides = Record<string, readonly string[]>

export interface ResolveBindingsOptions {
  ignoreScopeId?: string
  includeBlocked?: boolean
}

export interface ShortcutRuntimeOptions {
  platform?: ShortcutPlatform
  sequenceTimeoutMs?: number
  enabled?: boolean
  overrides?: ShortcutOverrides
  onConflict?: (conflict: ShortcutConflict) => void
  warnOnConflict?: boolean
}

export interface ShortcutRuntime {
  register: (
    scope: ShortcutScope,
    commands: readonly CommandDefinition[],
    bindings?: readonly ShortcutBinding[],
  ) => () => void
  install: (target?: Document | Window) => () => void
  dispatch: (event: KeyboardEvent) => boolean
  listCommands: () => readonly RegisteredCommand[]
  listBindings: () => readonly RegisteredBinding[]
  resolveBindings: (options?: ResolveBindingsOptions) => readonly ResolvedShortcut[]
  getAriaKeyShortcuts: (commandId: string) => string | undefined
  setEnabled: (enabled: boolean) => void
  isEnabled: () => boolean
  setOverrides: (overrides: ShortcutOverrides) => void
  getOverrides: () => ShortcutOverrides
  getConflicts: () => readonly ShortcutConflict[]
  subscribe: (listener: () => void) => () => void
  getPlatform: () => ShortcutPlatform
  resetSequence: () => void
}
