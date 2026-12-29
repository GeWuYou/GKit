import { createContext, useContext, useEffect, useId, useMemo, useRef, type ReactNode, type RefObject } from 'react'
import { createShortcutRuntime } from './runtime.js'
import type {
  CommandDefinition,
  ShortcutBinding,
  ShortcutConflict,
  ShortcutOverrides,
  ShortcutPlatform,
  ShortcutRuntime,
  ShortcutScope,
} from './types.js'

const ShortcutRuntimeContext = createContext<ShortcutRuntime | null>(null)

export interface ShortcutProviderProps {
  children: ReactNode
  runtime?: ShortcutRuntime
  platform?: ShortcutPlatform
  sequenceTimeoutMs?: number
  enabled?: boolean
  overrides?: ShortcutOverrides
  onConflict?: (conflict: ShortcutConflict) => void
  warnOnConflict?: boolean
  target?: Document | Window
}

export function ShortcutProvider({
  children,
  runtime: externalRuntime,
  platform,
  sequenceTimeoutMs,
  enabled = true,
  overrides,
  onConflict,
  warnOnConflict,
  target,
}: ShortcutProviderProps) {
  const onConflictRef = useRef(onConflict)
  onConflictRef.current = onConflict

  const internalRuntime = useMemo<ShortcutRuntime | null>(() => {
    if (externalRuntime) return null
    return createShortcutRuntime({
      platform,
      sequenceTimeoutMs,
      enabled,
      overrides,
      warnOnConflict,
      onConflict: onConflict ? (conflict) => onConflictRef.current?.(conflict) : undefined,
    })
    // Intentionally construct runtime once per platform/timeout/warn configuration.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [externalRuntime, platform, sequenceTimeoutMs, warnOnConflict])

  const runtime = externalRuntime ?? internalRuntime!

  useEffect(() => {
    runtime.setEnabled(enabled)
  }, [runtime, enabled])

  useEffect(() => {
    if (overrides !== undefined) {
      runtime.setOverrides(overrides)
    }
  }, [runtime, overrides])

  useEffect(() => {
    return runtime.install(target)
  }, [runtime, target])

  return <ShortcutRuntimeContext.Provider value={runtime}>{children}</ShortcutRuntimeContext.Provider>
}

export function useOptionalShortcutRuntime(): ShortcutRuntime | null {
  return useContext(ShortcutRuntimeContext)
}

export function useShortcutRuntime(): ShortcutRuntime {
  const runtime = useContext(ShortcutRuntimeContext)
  if (!runtime) {
    throw new Error('useShortcutRuntime must be used within a <ShortcutProvider>.')
  }
  return runtime
}

function buildRegistrationSignature(
  scope: ShortcutScope,
  commands: readonly CommandDefinition[],
  bindings: readonly ShortcutBinding[],
): string {
  const scopePart = `${scope.id}|${scope.kind}|${Boolean(scope.blocking)}|${Boolean(scope.withinRoot)}`
  const commandsPart = commands
    .map((command) => `${command.id}:${command.label}:${command.group ?? ''}:${command.description ?? ''}`)
    .join(',')
  const bindingsPart = bindings
    .map(
      (binding) =>
        `${binding.command}:${binding.keys.join('|')}:${binding.category ?? ''}:${Boolean(binding.allowInput)}:${Boolean(binding.capture)}:${binding.consume !== false}:${Boolean(binding.repeat)}`,
    )
    .join(',')
  return `${scopePart}#${commandsPart}#${bindingsPart}`
}

export function useCommandBindings(
  scope: ShortcutScope,
  commands: readonly CommandDefinition[],
  bindings: readonly ShortcutBinding[] = [],
): void {
  const runtime = useOptionalShortcutRuntime()
  const latestRef = useRef({ scope, commands, bindings })
  latestRef.current = { scope, commands, bindings }

  const signature = buildRegistrationSignature(scope, commands, bindings)

  useEffect(() => {
    if (!runtime) return

    const current = latestRef.current
    const wrappedScope: ShortcutScope = {
      id: current.scope.id,
      kind: current.scope.kind,
      blocking: current.scope.blocking,
      withinRoot: current.scope.withinRoot,
      active: () => (latestRef.current.scope.active ? latestRef.current.scope.active() : true),
      root: () => (latestRef.current.scope.root ? latestRef.current.scope.root() : null),
    }

    const wrappedCommands: CommandDefinition[] = current.commands.map((command, index) => ({
      id: command.id,
      label: command.label,
      group: command.group,
      description: command.description,
      canExecute: () => {
        const latestCommand = latestRef.current.commands[index]
        return latestCommand?.canExecute ? latestCommand.canExecute() : true
      },
      execute: () => {
        const latestCommand = latestRef.current.commands[index]
        return latestCommand?.execute()
      },
    }))

    return runtime.register(wrappedScope, wrappedCommands, current.bindings)
  }, [runtime, signature])
}

export interface ShortcutBoundaryOptions {
  id?: string
  active?: boolean
  blocking?: boolean
  root?: () => Element | null
}

export function useShortcutBoundary(options: ShortcutBoundaryOptions = {}): void {
  const runtime = useOptionalShortcutRuntime()
  const generatedId = useId()
  const id = options.id ?? `shortcut-boundary-${generatedId}`
  const active = options.active ?? true
  const blocking = options.blocking ?? true

  const latestRef = useRef({ active, root: options.root })
  latestRef.current = { active, root: options.root }

  useEffect(() => {
    if (!runtime) return

    const scope: ShortcutScope = {
      id,
      kind: 'overlay',
      blocking,
      active: () => latestRef.current.active,
      root: () => (latestRef.current.root ? latestRef.current.root() : null),
    }

    return runtime.register(scope, [], [])
  }, [runtime, id, blocking, active])
}

export interface SubmitShortcutOptions {
  onSubmit: () => void | Promise<unknown>
  enabled?: boolean
  ref?: RefObject<Element | null>
  id?: string
  label?: string
}

export function useSubmitShortcut(options: SubmitShortcutOptions): void {
  const runtime = useOptionalShortcutRuntime()
  const generatedId = useId()
  const id = options.id ?? `submit-shortcut-${generatedId}`
  const enabled = options.enabled ?? true
  const label = options.label ?? 'Submit'
  const hasRef = options.ref !== undefined

  const latestRef = useRef(options)
  latestRef.current = options

  useEffect(() => {
    if (!runtime || !enabled) return

    const scope: ShortcutScope = {
      id: `${id}:scope`,
      kind: 'local',
      withinRoot: hasRef,
      active: () => latestRef.current.enabled !== false,
      root: () => latestRef.current.ref?.current ?? null,
    }

    const command: CommandDefinition = {
      id,
      label,
      canExecute: () => latestRef.current.enabled !== false,
      execute: () => latestRef.current.onSubmit(),
    }

    const binding: ShortcutBinding = {
      command: id,
      keys: ['Mod+Enter'],
      category: 'action',
      allowInput: true,
    }

    return runtime.register(scope, [command], [binding])
  }, [runtime, id, enabled, label, hasRef])
}
