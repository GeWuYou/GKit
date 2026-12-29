import { ariaShortcut, matchesChord, parseBinding, shortcutIdentity, shortcutPlatform } from './keys.js'
import type {
  CommandDefinition,
  ParsedBinding,
  ParsedChord,
  RegisteredBinding,
  RegisteredCommand,
  ResolveBindingsOptions,
  ShortcutBinding,
  ShortcutConflict,
  ShortcutOverrides,
  ShortcutRuntime,
  ShortcutRuntimeOptions,
  ShortcutScope,
  ShortcutScopeKind,
} from './types.js'

const SCOPE_PRECEDENCE: Record<ShortcutScopeKind, number> = { global: 0, page: 1000, local: 2000, overlay: 3000 }
const DEFAULT_SEQUENCE_TIMEOUT_MS = 900
const MODIFIER_ONLY_KEYS = new Set(['Shift', 'Control', 'Alt', 'Meta'])

interface RegistrationRecord {
  order: number
  scope: ShortcutScope
  commands: readonly CommandDefinition[]
  bindings: readonly ShortcutBinding[]
}

interface CandidateBinding {
  order: number
  priority: number
  scope: ShortcutScope
  command: CommandDefinition
  binding: ShortcutBinding
  keys: readonly string[]
  parsedBindings: readonly ParsedBinding[]
}

interface PendingSequence {
  firstChord: ParsedChord
  timer: ReturnType<typeof setTimeout> | null
}

function computeDomDepth(element: Element | null | undefined): number {
  let depth = 0
  let current = element?.parentElement ?? null
  while (current && depth < 999) {
    depth += 1
    current = current.parentElement
  }
  return depth
}

function computeScopePriority(scope: ShortcutScope): number {
  return SCOPE_PRECEDENCE[scope.kind] + computeDomDepth(scope.root?.() ?? null)
}

function isScopeActive(scope: ShortcutScope): boolean {
  if (scope.active && !scope.active()) return false
  const rootEl = scope.root?.()
  return !rootEl || rootEl.isConnected
}

function isImeOrIgnoredEvent(event: KeyboardEvent): boolean {
  return (
    event.isComposing ||
    event.keyCode === 229 ||
    event.key === 'Process' ||
    event.key === 'Dead' ||
    event.key === 'AltGraph'
  )
}

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false
  if (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT') return true
  if (target instanceof HTMLElement && target.isContentEditable) return true
  const editableAttr = target.closest('[contenteditable]')?.getAttribute('contenteditable')
  if (editableAttr === '' || editableAttr === 'true') return true
  const role = target.getAttribute('role')
  return role === 'textbox' || role === 'searchbox' || role === 'combobox'
}

function isWithinScopeRoot(scope: ShortcutScope, event: KeyboardEvent): boolean {
  if (!scope.withinRoot) return true
  const rootEl = scope.root?.()
  if (!rootEl) return true
  if (event.target instanceof Node && rootEl.contains(event.target)) return true
  const activeEl = rootEl.ownerDocument?.activeElement ?? null
  return activeEl instanceof Node && rootEl.contains(activeEl)
}

function isHigherRank(aPriority: number, aOrder: number, bPriority: number, bOrder: number): boolean {
  return aPriority > bPriority || (aPriority === bPriority && aOrder > bOrder)
}

function chordsEqual(a: ParsedChord, b: ParsedChord): boolean {
  return a.key === b.key && a.ctrl === b.ctrl && a.meta === b.meta && a.alt === b.alt && a.shift === b.shift
}

export function createShortcutRuntime(options: ShortcutRuntimeOptions = {}): ShortcutRuntime {
  const platform = options.platform ?? shortcutPlatform()
  const sequenceTimeoutMs = options.sequenceTimeoutMs ?? DEFAULT_SEQUENCE_TIMEOUT_MS
  const warnOnConflict = options.warnOnConflict ?? true
  const onConflict = options.onConflict

  let enabled = options.enabled ?? true
  let overrides: ShortcutOverrides = { ...(options.overrides ?? {}) }
  let registrationCounter = 0

  const registrations = new Set<RegistrationRecord>()
  const subscribers = new Set<() => void>()
  const pendingCommands = new Set<string>()
  const reportedConflictKeys = new Set<string>()
  const handledEvents = new WeakSet<KeyboardEvent>()
  let pendingSequence: PendingSequence | null = null

  const notifySubscribers = (): void => {
    for (const listener of subscribers) listener()
  }

  const clearPendingSequence = (): void => {
    if (pendingSequence?.timer) clearTimeout(pendingSequence.timer)
    pendingSequence = null
  }

  const armPendingSequence = (firstChord: ParsedChord): void => {
    clearPendingSequence()
    pendingSequence = {
      firstChord,
      timer: setTimeout(() => {
        pendingSequence = null
      }, sequenceTimeoutMs),
    }
  }

  const effectiveKeysFor = (binding: ShortcutBinding): readonly string[] => overrides[binding.command] ?? binding.keys

  const computeConflicts = (): ShortcutConflict[] => {
    const buckets = new Map<
      string,
      { identity: string; scopeKind: ShortcutScopeKind; scopeIds: Set<string>; commandIds: Set<string> }
    >()
    for (const record of registrations) {
      if (!isScopeActive(record.scope)) continue
      for (const binding of record.bindings) {
        for (const rawKey of effectiveKeysFor(binding)) {
          const identity = shortcutIdentity(rawKey, platform)
          if (!identity) continue
          const key = `${record.scope.kind}::${identity}`
          let bucket = buckets.get(key)
          if (!bucket) {
            bucket = { identity, scopeKind: record.scope.kind, scopeIds: new Set(), commandIds: new Set() }
            buckets.set(key, bucket)
          }
          bucket.scopeIds.add(record.scope.id)
          bucket.commandIds.add(binding.command)
        }
      }
    }
    const conflicts: ShortcutConflict[] = []
    for (const b of buckets.values()) {
      if (b.commandIds.size > 1) {
        conflicts.push({
          identity: b.identity,
          scopeKind: b.scopeKind,
          scopeIds: Array.from(b.scopeIds),
          commandIds: Array.from(b.commandIds),
        })
      }
    }
    return conflicts
  }

  const reportNewConflicts = (): void => {
    const activeKeys = new Set<string>()
    for (const conflict of computeConflicts()) {
      const sig = `${conflict.scopeKind}::${conflict.identity}::${[...conflict.commandIds].sort().join(',')}`
      activeKeys.add(sig)
      if (!reportedConflictKeys.has(sig)) {
        reportedConflictKeys.add(sig)
        if (onConflict) onConflict(conflict)
        else if (warnOnConflict) {
          console.warn(
            `[gkit/shortcuts] Conflict on "${conflict.identity}" in "${conflict.scopeKind}" scope: ${conflict.commandIds.join(', ')}`,
          )
        }
      }
    }
    for (const oldKey of Array.from(reportedConflictKeys)) {
      if (!activeKeys.has(oldKey)) reportedConflictKeys.delete(oldKey)
    }
  }

  const collectCandidates = (resolveOptions?: ResolveBindingsOptions): CandidateBinding[] => {
    const ignoreId = resolveOptions?.ignoreScopeId
    const includeBlocked = resolveOptions?.includeBlocked === true
    let blocking: { record: RegistrationRecord; priority: number } | null = null
    if (!includeBlocked) {
      for (const record of registrations) {
        if ((ignoreId && record.scope.id === ignoreId) || !record.scope.blocking || !isScopeActive(record.scope))
          continue
        const priority = computeScopePriority(record.scope)
        if (!blocking || isHigherRank(priority, record.order, blocking.priority, blocking.record.order)) {
          blocking = { record, priority }
        }
      }
    }

    const blockingRoot = blocking?.record.scope.root?.() ?? null
    const activeRecords: { record: RegistrationRecord; priority: number }[] = []
    for (const record of registrations) {
      if ((ignoreId && record.scope.id === ignoreId) || !isScopeActive(record.scope)) continue
      const priority = computeScopePriority(record.scope)
      const allowed =
        !blocking ||
        record === blocking.record ||
        record.scope.id === blocking.record.scope.id ||
        isHigherRank(priority, record.order, blocking.priority, blocking.record.order) ||
        Boolean(blockingRoot && record.scope.root?.() && blockingRoot.contains(record.scope.root()!))
      if (allowed) activeRecords.push({ record, priority })
    }

    const commandMap = new Map<string, { command: CommandDefinition; priority: number; order: number }>()
    for (const { record, priority } of activeRecords) {
      for (const command of record.commands) {
        const prev = commandMap.get(command.id)
        if (!prev || isHigherRank(priority, record.order, prev.priority, prev.order)) {
          commandMap.set(command.id, { command, priority, order: record.order })
        }
      }
    }

    const candidates: CandidateBinding[] = []
    for (const { record, priority } of activeRecords) {
      for (const binding of record.bindings) {
        const resolved = commandMap.get(binding.command)
        if (!resolved) continue
        const keys = effectiveKeysFor(binding)
        const parsedBindings = keys.map((k) => parseBinding(k, platform)).filter((p) => p.chords.length > 0)
        if (parsedBindings.length === 0) continue
        candidates.push({
          order: record.order,
          priority,
          scope: record.scope,
          command: resolved.command,
          binding,
          keys,
          parsedBindings,
        })
      }
    }
    return candidates.sort((a, b) => (b.priority !== a.priority ? b.priority - a.priority : b.order - a.order))
  }

  const executeCandidate = (candidate: CandidateBinding, event: KeyboardEvent): boolean => {
    if (candidate.binding.consume !== false) {
      event.preventDefault()
      event.stopPropagation()
    }
    const commandId = candidate.command.id
    if (pendingCommands.has(commandId)) return true

    const result = candidate.command.execute()
    if (result && typeof (result as PromiseLike<unknown>).then === 'function') {
      pendingCommands.add(commandId)
      const release = (): void => {
        pendingCommands.delete(commandId)
      }
      Promise.resolve(result).then(release, release)
    }
    return true
  }

  const dispatchWithPhase = (event: KeyboardEvent, phase: 'all' | 'capture' | 'bubble'): boolean => {
    if (!enabled || handledEvents.has(event) || isImeOrIgnoredEvent(event)) return false
    if (MODIFIER_ONLY_KEYS.has(event.key)) {
      if (pendingSequence && event.key !== 'Shift') clearPendingSequence()
      return false
    }
    if (pendingSequence && event.key === 'Escape') {
      clearPendingSequence()
      handledEvents.add(event)
      return true
    }

    const editable = isEditableTarget(event.target)
    const candidates = collectCandidates().filter((c) => {
      if (phase === 'capture' && !c.binding.capture) return false
      if (phase === 'bubble' && c.binding.capture) return false
      if (editable && !c.binding.allowInput) return false
      if (event.repeat && !c.binding.repeat) return false
      if (!isWithinScopeRoot(c.scope, event)) return false
      return !c.command.canExecute || c.command.canExecute()
    })

    if (pendingSequence) {
      const { firstChord } = pendingSequence
      for (const candidate of candidates) {
        const matched = candidate.parsedBindings.some(
          (p) => p.chords.length === 2 && chordsEqual(p.chords[0], firstChord) && matchesChord(event, p.chords[1]),
        )
        if (matched) {
          clearPendingSequence()
          handledEvents.add(event)
          return executeCandidate(candidate, event)
        }
      }
      if (phase !== 'capture') clearPendingSequence()
    }

    let bestSingle: CandidateBinding | null = null
    let bestPrefix: { candidate: CandidateBinding; firstChord: ParsedChord } | null = null
    for (const candidate of candidates) {
      if (
        !bestSingle &&
        candidate.parsedBindings.some((p) => p.chords.length === 1 && matchesChord(event, p.chords[0]))
      ) {
        bestSingle = candidate
      }
      if (!bestPrefix) {
        const seq = candidate.parsedBindings.find((p) => p.chords.length === 2 && matchesChord(event, p.chords[0]))
        if (seq) bestPrefix = { candidate, firstChord: seq.chords[0] }
      }
    }

    if (
      bestSingle &&
      (!bestPrefix ||
        !isHigherRank(bestPrefix.candidate.priority, bestPrefix.candidate.order, bestSingle.priority, bestSingle.order))
    ) {
      handledEvents.add(event)
      return executeCandidate(bestSingle, event)
    }

    if (bestPrefix) {
      if (bestPrefix.candidate.binding.consume !== false) event.preventDefault()
      armPendingSequence(bestPrefix.firstChord)
      handledEvents.add(event)
      return true
    }
    return false
  }

  return {
    register(scope, commands, bindings = []) {
      const record: RegistrationRecord = { order: ++registrationCounter, scope, commands, bindings }
      registrations.add(record)
      reportNewConflicts()
      notifySubscribers()
      let active = true
      return () => {
        if (!active) return
        active = false
        registrations.delete(record)
        reportNewConflicts()
        notifySubscribers()
      }
    },

    install(target) {
      const eventTarget = target ?? (typeof document !== 'undefined' ? document : undefined)
      if (!eventTarget) return () => {}
      const doc = 'visibilityState' in eventTarget ? eventTarget : typeof document !== 'undefined' ? document : null
      const win = 'defaultView' in eventTarget ? eventTarget.defaultView : typeof window !== 'undefined' ? window : null

      const isKeyEvent = (e: Event): e is KeyboardEvent =>
        (typeof KeyboardEvent !== 'undefined' && e instanceof KeyboardEvent) || 'key' in e
      const onCapture = (e: Event): void => {
        if (isKeyEvent(e)) dispatchWithPhase(e, 'capture')
      }
      const onBubble = (e: Event): void => {
        if (isKeyEvent(e)) dispatchWithPhase(e, 'bubble')
      }
      const onBlur = (): void => clearPendingSequence()
      const onVisibility = (): void => {
        if (doc?.visibilityState === 'hidden') clearPendingSequence()
      }

      eventTarget.addEventListener('keydown', onCapture, true)
      eventTarget.addEventListener('keydown', onBubble, false)
      win?.addEventListener('blur', onBlur)
      doc?.addEventListener('visibilitychange', onVisibility)

      return () => {
        eventTarget.removeEventListener('keydown', onCapture, true)
        eventTarget.removeEventListener('keydown', onBubble, false)
        win?.removeEventListener('blur', onBlur)
        doc?.removeEventListener('visibilitychange', onVisibility)
        clearPendingSequence()
      }
    },

    dispatch: (event) => dispatchWithPhase(event, 'all'),

    listCommands() {
      const list: RegisteredCommand[] = []
      for (const r of registrations) for (const command of r.commands) list.push({ scope: r.scope, command })
      return list
    },

    listBindings() {
      const list: RegisteredBinding[] = []
      for (const r of registrations) {
        for (const binding of r.bindings)
          list.push({ scope: r.scope, binding, effectiveKeys: effectiveKeysFor(binding) })
      }
      return list
    },

    resolveBindings: (resolveOptions) =>
      collectCandidates(resolveOptions).map(({ command, scope, binding, keys, priority }) => ({
        command,
        scope,
        binding,
        keys,
        priority,
      })),

    getAriaKeyShortcuts(commandId) {
      let keys = collectCandidates().find((c) => c.command.id === commandId)?.keys
      if (!keys) {
        for (const r of registrations) {
          const found = r.bindings.find((b) => b.command === commandId)
          if (found) {
            keys = effectiveKeysFor(found)
            break
          }
        }
      }
      const formatted = (keys ?? []).map((k) => ariaShortcut(k, platform)).filter(Boolean)
      return formatted.length > 0 ? formatted.join(' ') : undefined
    },

    setEnabled(nextEnabled) {
      if (enabled === nextEnabled) return
      enabled = nextEnabled
      if (!enabled) clearPendingSequence()
      notifySubscribers()
    },
    isEnabled: () => enabled,
    setOverrides(nextOverrides) {
      overrides = { ...nextOverrides }
      reportNewConflicts()
      notifySubscribers()
    },
    getOverrides: () => ({ ...overrides }),
    getConflicts: () => computeConflicts(),
    subscribe(listener) {
      subscribers.add(listener)
      return () => subscribers.delete(listener)
    },
    getPlatform: () => platform,
    resetSequence: () => clearPendingSequence(),
  }
}
