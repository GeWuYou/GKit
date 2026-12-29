import { useCallback, useId, useMemo, useState, useSyncExternalStore, type KeyboardEvent } from 'react'
import { AlertTriangle, RotateCcw, Search, X } from 'lucide-react'
import { AppActionTooltip } from '../../components/ui/AppActionTooltip.js'
import { Button } from '../../components/ui/Button.js'
import { Input, Switch, Tabs, TabsList, TabsTrigger } from '../../components/ui/Controls.js'
import { cn } from '../../lib/cn.js'
import { useWorkbenchUi } from '../../provider/WorkbenchUiProvider.js'
import { ariaShortcut, formatShortcut, shortcutIdentity, shortcutPlatform } from './keys.js'
import { useOptionalShortcutRuntime, useShortcutBoundary } from './react.js'
import type { ShortcutOverrides, ShortcutPlatform, ShortcutScopeKind } from './types.js'

export interface ShortcutSettingEntry {
  readonly id: string
  readonly label: string
  readonly group?: string
  readonly description?: string
  readonly scopeKind?: ShortcutScopeKind
  readonly defaultKeys: readonly string[]
}

export interface AppShortcutSettingsProps {
  /** Explicit shortcut entries; if omitted, reads registered commands/bindings from `<ShortcutProvider>`. */
  entries?: readonly ShortcutSettingEntry[]
  /** Controlled overrides map; if omitted, syncs directly with `<ShortcutProvider>` or local state. */
  overrides?: ShortcutOverrides
  onOverridesChange?: (overrides: ShortcutOverrides) => void
  /** Controlled enabled flag; if omitted, syncs directly with `<ShortcutProvider>` or local state. */
  enabled?: boolean
  onEnabledChange?: (enabled: boolean) => void
  onResetAll?: () => void
  platform?: ShortcutPlatform
  defaultGroupLabel?: string
  className?: string
}

const MODIFIER_ONLY_KEYS = new Set(['Control', 'Meta', 'Alt', 'Shift'])
const RESERVED_MOD_CHORD_KEYS = new Set(['C', 'V', 'X', 'Z', 'Y', 'T', 'W', 'N', 'R', 'L'])

function normalizeRecordedKey(rawKey: string): string {
  if (rawKey === ' ') return 'Space'
  if (rawKey.length === 1 && /^[a-z]$/i.test(rawKey)) return rawKey.toUpperCase()
  return rawKey
}

/**
 * Returns `true` for OS/browser/editing fundamentals that must never be rebound by application settings:
 * `Tab`, and `Mod+C/V/X/Z/Y/T/W/N/R/L` (without Alt).
 */
export function isReservedShortcutChord(
  event: Pick<KeyboardEvent, 'key' | 'ctrlKey' | 'metaKey' | 'altKey' | 'shiftKey'>,
): boolean {
  const key = normalizeRecordedKey(event.key)
  return key === 'Tab' || ((event.ctrlKey || event.metaKey) && !event.altKey && RESERVED_MOD_CHORD_KEYS.has(key))
}

function scopesOverlap(left: ShortcutScopeKind = 'global', right: ShortcutScopeKind = 'global'): boolean {
  return left === right || left === 'global' || right === 'global'
}

/** Detects conflicting command IDs whose effective shortcuts collide within overlapping scopes. */
export function detectShortcutConflicts(
  entries: readonly ShortcutSettingEntry[],
  overrides: ShortcutOverrides,
  platform: ShortcutPlatform,
): ReadonlySet<string> {
  const conflicting = new Set<string>()
  const effective = entries.map((entry) => ({
    entry,
    identities: (overrides[entry.id] ?? entry.defaultKeys)
      .map((key) => shortcutIdentity(key, platform))
      .filter(Boolean),
  }))

  for (let i = 0; i < effective.length; i += 1) {
    const a = effective[i]
    for (let j = i + 1; j < effective.length; j += 1) {
      const b = effective[j]
      if (!scopesOverlap(a.entry.scopeKind, b.entry.scopeKind)) continue
      if (a.identities.some((idA) => b.identities.includes(idA))) {
        conflicting.add(a.entry.id)
        conflicting.add(b.entry.id)
      }
    }
  }
  return conflicting
}

/**
 * Interactive keyboard shortcut settings editor & key recorder with reserved OS/browser chord
 * blocklist, IME/repeat filtering, overlapping-scope conflict detection, group tabs, search,
 * per-command unbind/restore, enable toggle, and reset-all.
 */
export function AppShortcutSettings({
  entries: explicitEntries,
  overrides: controlledOverrides,
  onOverridesChange,
  enabled: controlledEnabled,
  onEnabledChange,
  onResetAll,
  platform: explicitPlatform,
  defaultGroupLabel = 'General',
  className,
}: AppShortcutSettingsProps) {
  const { messages } = useWorkbenchUi()
  const t = messages.shortcuts
  const runtime = useOptionalShortcutRuntime()
  const boundaryId = `shortcut-settings-record-${useId()}`

  const [uncontrolledOverrides, setUncontrolledOverrides] = useState<ShortcutOverrides>({})
  const [uncontrolledEnabled, setUncontrolledEnabled] = useState(true)
  const [search, setSearch] = useState('')
  const [activeGroup, setActiveGroup] = useState('all')
  const [recordingId, setRecordingId] = useState<string | null>(null)
  const [invalidKeyWarning, setInvalidKeyWarning] = useState(false)

  useShortcutBoundary({ id: boundaryId, active: recordingId !== null, blocking: true })

  const runtimeSnapshot = useSyncExternalStore(
    useCallback((onChange: () => void) => (runtime ? runtime.subscribe(onChange) : () => {}), [runtime]),
    () => {
      if (!runtime) return ''
      const cmds = runtime
        .listCommands()
        .map((c) => c.command.id)
        .join(',')
      const binds = runtime
        .listBindings()
        .map((b) => `${b.binding.command}:${b.effectiveKeys.join('|')}`)
        .join(',')
      return `${runtime.isEnabled()}|${cmds}|${binds}`
    },
    () => '',
  )

  const platform = explicitPlatform ?? runtime?.getPlatform() ?? shortcutPlatform()

  const resolvedEntries = useMemo<readonly ShortcutSettingEntry[]>(() => {
    void runtimeSnapshot
    if (explicitEntries) return explicitEntries
    if (!runtime) return []
    const bindings = runtime.listBindings()
    const seen = new Set<string>()
    const result: ShortcutSettingEntry[] = []
    for (const item of runtime.listCommands()) {
      if (seen.has(item.command.id)) continue
      seen.add(item.command.id)
      const matched = bindings.find((b) => b.binding.command === item.command.id)
      result.push({
        id: item.command.id,
        label: item.command.label,
        group: item.command.group,
        description: item.command.description,
        scopeKind: item.scope.kind,
        defaultKeys: matched ? matched.binding.keys : [],
      })
    }
    return result
  }, [explicitEntries, runtime, runtimeSnapshot])

  const overrides: ShortcutOverrides = controlledOverrides ?? (runtime ? runtime.getOverrides() : uncontrolledOverrides)
  const enabled: boolean = controlledEnabled ?? (runtime ? runtime.isEnabled() : uncontrolledEnabled)

  const updateOverrides = useCallback(
    (next: ShortcutOverrides) => {
      if (controlledOverrides === undefined) {
        if (runtime) runtime.setOverrides(next)
        else setUncontrolledOverrides(next)
      }
      onOverridesChange?.(next)
    },
    [controlledOverrides, runtime, onOverridesChange],
  )

  const updateEnabled = useCallback(
    (next: boolean) => {
      if (controlledEnabled === undefined) {
        if (runtime) runtime.setEnabled(next)
        else setUncontrolledEnabled(next)
      }
      onEnabledChange?.(next)
    },
    [controlledEnabled, runtime, onEnabledChange],
  )

  const effectiveKeysOf = useCallback(
    (entry: ShortcutSettingEntry): readonly string[] => overrides[entry.id] ?? entry.defaultKeys,
    [overrides],
  )
  const conflicts = useMemo(
    () => detectShortcutConflicts(resolvedEntries, overrides, platform),
    [resolvedEntries, overrides, platform],
  )
  const groups = useMemo(
    () => Array.from(new Set(resolvedEntries.map((entry) => entry.group || defaultGroupLabel))),
    [resolvedEntries, defaultGroupLabel],
  )

  const sections = useMemo(() => {
    const needle = search.trim().toLocaleLowerCase()
    const map = new Map<string, ShortcutSettingEntry[]>()
    for (const entry of resolvedEntries) {
      const groupName = entry.group || defaultGroupLabel
      if (activeGroup !== 'all' && groupName !== activeGroup) continue
      if (
        needle &&
        !entry.label.toLocaleLowerCase().includes(needle) &&
        !entry.id.toLocaleLowerCase().includes(needle) &&
        !(entry.description?.toLocaleLowerCase().includes(needle) ?? false) &&
        !groupName.toLocaleLowerCase().includes(needle)
      ) {
        continue
      }
      const list = map.get(groupName)
      if (list) list.push(entry)
      else map.set(groupName, [entry])
    }
    return Array.from(map.entries())
  }, [resolvedEntries, activeGroup, search, defaultGroupLabel])

  const handleRecordKeyDown = (event: KeyboardEvent<HTMLButtonElement>, entry: ShortcutSettingEntry) => {
    if (recordingId !== entry.id) return
    if (
      event.nativeEvent.isComposing ||
      event.keyCode === 229 ||
      event.key === 'Process' ||
      event.key === 'Dead' ||
      event.repeat
    ) {
      return
    }
    event.preventDefault()
    event.stopPropagation()

    if (event.key === 'Escape') {
      setRecordingId(null)
      setInvalidKeyWarning(false)
      return
    }
    if (MODIFIER_ONLY_KEYS.has(event.key)) return
    if (isReservedShortcutChord(event)) {
      setInvalidKeyWarning(true)
      return
    }

    const chord = [
      ...(event.ctrlKey || event.metaKey ? ['Mod'] : []),
      ...(event.altKey ? ['Alt'] : []),
      ...(event.shiftKey ? ['Shift'] : []),
      normalizeRecordedKey(event.key),
    ].join('+')

    const nextId = shortcutIdentity(chord, platform)
    if (!nextId) {
      setInvalidKeyWarning(true)
      return
    }

    const existing = effectiveKeysOf(entry)
    const hasDuplicate = existing.some((k) => shortcutIdentity(k, platform) === nextId)
    updateOverrides({ ...overrides, [entry.id]: hasDuplicate ? [...existing] : [...existing, chord] })
    setInvalidKeyWarning(false)
    setRecordingId(null)
  }

  const hasAnyOverride = Object.keys(overrides).length > 0

  return (
    <section aria-label={t.title} className={cn('grid gap-4 min-w-0', className)}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-base font-semibold text-[var(--app-fg)]">{t.title}</h2>
          <p className="text-xs text-[var(--app-fg-muted)]">{t.description}</p>
        </div>
        <div className="flex items-center gap-3">
          <label className="inline-flex items-center gap-2 text-xs font-medium text-[var(--app-fg)] cursor-pointer">
            <span>{t.enabled}</span>
            <Switch checked={enabled} onCheckedChange={updateEnabled} aria-label={t.enabled} />
          </label>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={!hasAnyOverride && enabled}
            onClick={() => {
              setRecordingId(null)
              setInvalidKeyWarning(false)
              updateOverrides({})
              updateEnabled(true)
              onResetAll?.()
            }}
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{t.restoreAll}</span>
          </Button>
        </div>
      </div>

      <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 min-w-0">
        <div className="relative flex-1 sm:max-w-xs min-w-0">
          <Search
            className="h-4 w-4 text-[var(--app-fg-faint)] absolute left-3 top-2.5 pointer-events-none"
            aria-hidden="true"
          />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t.searchPlaceholder}
            aria-label={t.searchPlaceholder}
            className={cn('pl-9', search && 'pr-8')}
          />
          {search && (
            <button
              type="button"
              onClick={() => setSearch('')}
              aria-label={messages.common.clear}
              className="absolute right-1 top-1/2 -translate-y-1/2 inline-flex h-7 w-7 items-center justify-center rounded-md text-[var(--app-fg-faint)] hover:text-[var(--app-fg)] hover:bg-[var(--app-surface-muted)] cursor-pointer"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          )}
        </div>

        {groups.length > 1 && (
          <Tabs value={activeGroup} onValueChange={setActiveGroup} className="min-w-0">
            <TabsList aria-label={t.allGroups}>
              <TabsTrigger value="all">{t.allGroups}</TabsTrigger>
              {groups.map((group) => (
                <TabsTrigger key={group} value={group}>
                  {group}
                </TabsTrigger>
              ))}
            </TabsList>
          </Tabs>
        )}
      </div>

      {recordingId && (
        <p role="status" className="m-0 text-xs text-[var(--app-primary-text)]">
          {t.recordingHint}
        </p>
      )}
      {invalidKeyWarning && (
        <div
          role="alert"
          className="flex items-center gap-2 rounded-lg border border-[var(--app-warning-border)] bg-[var(--app-warning-soft)] px-3 py-2 text-xs text-[var(--app-fg)]"
        >
          <AlertTriangle className="h-4 w-4 shrink-0 text-[var(--app-warning)]" aria-hidden="true" />
          <span>{t.invalidKey}</span>
        </div>
      )}
      {conflicts.size > 0 && (
        <div
          role="alert"
          className="flex items-center gap-2 rounded-lg border border-[var(--app-danger-border)] bg-[var(--app-danger-soft)] px-3 py-2 text-xs text-[var(--app-fg)]"
        >
          <AlertTriangle className="h-4 w-4 shrink-0 text-[var(--app-danger)]" aria-hidden="true" />
          <span>{t.conflictWarning}</span>
        </div>
      )}

      {sections.length === 0 ? (
        <p className="py-6 text-center text-sm text-[var(--app-fg-muted)]">{t.empty}</p>
      ) : (
        <div className="grid gap-5 min-w-0">
          {sections.map(([groupName, groupEntries]) => (
            <section
              key={groupName}
              data-shortcut-group={groupName}
              aria-label={groupName}
              className="grid gap-2 min-w-0"
            >
              <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--app-fg-muted)]">{groupName}</h3>
              <div className="divide-y divide-[var(--app-border)] rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)]">
                {groupEntries.map((entry) => {
                  const keys = effectiveKeysOf(entry)
                  const isRecording = recordingId === entry.id
                  const isConflicting = conflicts.has(entry.id)
                  const isOverridden = Object.prototype.hasOwnProperty.call(overrides, entry.id)

                  return (
                    <div
                      key={entry.id}
                      role="group"
                      aria-label={entry.label}
                      data-command-id={entry.id}
                      data-conflict={isConflicting ? 'true' : undefined}
                      className={cn(
                        'flex flex-wrap items-center justify-between gap-3 px-3.5 py-2.5 text-sm',
                        isConflicting && 'bg-[var(--app-danger-soft)]/50',
                      )}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="font-medium text-[var(--app-fg)]">{entry.label}</div>
                        {entry.description && (
                          <div className="text-xs text-[var(--app-fg-muted)]">{entry.description}</div>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        {keys.length > 0 ? (
                          keys.map((key) => (
                            <span
                              key={key}
                              className="inline-flex items-center gap-1 rounded-md border border-[var(--app-border)] bg-[var(--app-surface-muted)] pl-2 pr-1 py-0.5"
                            >
                              <kbd className="font-mono text-xs font-medium text-[var(--app-fg)]">
                                {formatShortcut(key, platform)}
                              </kbd>
                              <AppActionTooltip content={t.removeKey}>
                                <button
                                  type="button"
                                  aria-label={`${t.removeKey} ${ariaShortcut(key, platform)}`}
                                  onClick={() =>
                                    updateOverrides({ ...overrides, [entry.id]: keys.filter((k) => k !== key) })
                                  }
                                  className="inline-flex h-5 w-5 items-center justify-center rounded text-[var(--app-fg-muted)] hover:bg-[var(--app-surface-hover)] hover:text-[var(--app-fg)] cursor-pointer"
                                >
                                  <X className="h-3 w-3" aria-hidden="true" />
                                </button>
                              </AppActionTooltip>
                            </span>
                          ))
                        ) : (
                          <span className="text-xs text-[var(--app-fg-faint)] px-1">{t.unassigned}</span>
                        )}

                        <Button
                          type="button"
                          variant={isRecording ? 'default' : 'outline'}
                          size="sm"
                          aria-pressed={isRecording}
                          onClick={() => {
                            setInvalidKeyWarning(false)
                            setRecordingId((prev) => (prev === entry.id ? null : entry.id))
                          }}
                          onKeyDown={(e) => handleRecordKeyDown(e, entry)}
                          onBlur={() => {
                            if (isRecording) setRecordingId(null)
                          }}
                        >
                          {isRecording ? t.recording : t.record}
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          disabled={keys.length === 0}
                          onClick={() => {
                            setInvalidKeyWarning(false)
                            updateOverrides({ ...overrides, [entry.id]: [] })
                          }}
                        >
                          {t.unbind}
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          disabled={!isOverridden}
                          onClick={() => {
                            setInvalidKeyWarning(false)
                            const next = { ...overrides }
                            delete next[entry.id]
                            updateOverrides(next)
                          }}
                        >
                          {t.restore}
                        </Button>
                      </div>
                    </div>
                  )
                })}
              </div>
            </section>
          ))}
        </div>
      )}
    </section>
  )
}
