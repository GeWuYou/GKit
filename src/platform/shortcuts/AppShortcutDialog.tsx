import { useCallback, useId, useMemo, useState, useSyncExternalStore } from 'react'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '../../components/ui/Dialog.js'
import { formatShortcut, parseBinding } from './keys.js'
import { useCommandBindings, useOptionalShortcutRuntime, useShortcutBoundary } from './react.js'
import type { ResolvedShortcut, ShortcutPlatform } from './types.js'

export interface AppShortcutDialogProps {
  open?: boolean
  onOpenChange?: (open: boolean) => void
  triggerKey?: string | false
  title?: string
  description?: string
  emptyText?: string
  defaultGroup?: string
}

const EMPTY_SHORTCUTS: readonly ResolvedShortcut[] = []

function renderKeyBadge(rawKey: string, platform: ShortcutPlatform) {
  const parsed = parseBinding(rawKey, platform)
  if (parsed.isSequence) {
    const tokens = rawKey.trim().split(/\s+/).filter(Boolean)
    return (
      <span className="inline-flex items-center gap-1">
        {tokens.map((token, idx) => (
          <span key={`${token}-${idx}`} className="inline-flex items-center gap-1">
            {idx > 0 && <span className="text-[11px] text-[var(--app-fg-muted)]">then</span>}
            <kbd className="inline-flex min-w-6 items-center justify-center rounded-md border border-[var(--app-border)] bg-[var(--app-surface-muted)] px-1.5 py-0.5 font-mono text-xs font-medium text-[var(--app-fg)] shadow-2xs">
              {formatShortcut(token, platform)}
            </kbd>
          </span>
        ))}
      </span>
    )
  }

  return (
    <kbd className="inline-flex min-w-6 items-center justify-center rounded-md border border-[var(--app-border)] bg-[var(--app-surface-muted)] px-1.5 py-0.5 font-mono text-xs font-medium text-[var(--app-fg)] shadow-2xs">
      {formatShortcut(rawKey, platform)}
    </kbd>
  )
}

export function AppShortcutDialog({
  open: controlledOpen,
  onOpenChange,
  triggerKey = '?',
  title = 'Keyboard Shortcuts',
  description = 'Available keyboard shortcuts for the current view.',
  emptyText = 'No keyboard shortcuts registered.',
  defaultGroup = 'General',
}: AppShortcutDialogProps) {
  const runtime = useOptionalShortcutRuntime()
  const boundaryId = `shortcut-dialog-boundary-${useId()}`
  const commandId = `shortcut-dialog-toggle-${useId()}`
  const [uncontrolledOpen, setUncontrolledOpen] = useState(false)

  const isControlled = controlledOpen !== undefined
  const isOpen = isControlled ? controlledOpen : uncontrolledOpen

  const setOpen = useCallback(
    (nextOpen: boolean) => {
      if (!isControlled) {
        setUncontrolledOpen(nextOpen)
      }
      onOpenChange?.(nextOpen)
    },
    [isControlled, onOpenChange],
  )

  useShortcutBoundary({
    id: boundaryId,
    active: isOpen,
    blocking: true,
  })

  const triggerBindings = useMemo(
    () =>
      triggerKey
        ? [
            {
              command: commandId,
              keys: [triggerKey],
              category: 'essential' as const,
            },
          ]
        : [],
    [commandId, triggerKey],
  )

  const triggerCommands = useMemo(
    () =>
      triggerKey
        ? [
            {
              id: commandId,
              label: title,
              group: defaultGroup,
              execute: () => {
                setOpen(!isOpen)
              },
            },
          ]
        : [],
    [commandId, defaultGroup, isOpen, setOpen, title, triggerKey],
  )

  useCommandBindings(
    {
      id: `${commandId}:scope`,
      kind: 'global',
    },
    triggerCommands,
    triggerBindings,
  )

  const version = useSyncExternalStore(
    useCallback(
      (onStoreChange: () => void) => {
        if (!runtime) return () => {}
        let rev = 0
        return runtime.subscribe(() => {
          rev += 1
          void rev
          onStoreChange()
        })
      },
      [runtime],
    ),
    () => {
      if (!runtime) return ''
      return runtime
        .resolveBindings({ ignoreScopeId: boundaryId, includeBlocked: true })
        .map((item) => `${item.command.id}:${item.keys.join(',')}`)
        .join('|')
    },
    () => '',
  )

  const resolvedShortcuts = useMemo<readonly ResolvedShortcut[]>(() => {
    void version
    if (!runtime) return EMPTY_SHORTCUTS
    return runtime.resolveBindings({ ignoreScopeId: boundaryId, includeBlocked: true })
  }, [runtime, boundaryId, version])

  const grouped = useMemo(() => {
    const groups = new Map<string, ResolvedShortcut[]>()
    const seenCommands = new Set<string>()

    for (const item of resolvedShortcuts) {
      if (seenCommands.has(item.command.id)) continue
      seenCommands.add(item.command.id)
      const groupName = item.command.group || defaultGroup
      const existing = groups.get(groupName)
      if (existing) {
        existing.push(item)
      } else {
        groups.set(groupName, [item])
      }
    }

    return Array.from(groups.entries())
  }, [resolvedShortcuts, defaultGroup])

  const platform = runtime?.getPlatform() ?? 'linux'

  return (
    <Dialog open={isOpen} onOpenChange={setOpen}>
      {isOpen && (
        <DialogContent size="md" data-slot="shortcut-dialog">
          <DialogHeader>
            <DialogTitle>{title}</DialogTitle>
            <DialogDescription>{description}</DialogDescription>
          </DialogHeader>

          {grouped.length === 0 ? (
            <p className="py-6 text-center text-sm text-[var(--app-fg-muted)]">{emptyText}</p>
          ) : (
            <div className="mt-4 space-y-5">
              {grouped.map(([groupName, items]) => (
                <section key={groupName} className="space-y-2">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--app-fg-muted)]">
                    {groupName}
                  </h3>
                  <ul className="divide-y divide-[var(--app-border)] rounded-lg border border-[var(--app-border)] bg-[var(--app-surface)]">
                    {items.map((item) => (
                      <li
                        key={`${item.scope.id}:${item.command.id}`}
                        className="flex items-center justify-between gap-4 px-3 py-2.5 text-sm"
                      >
                        <div className="min-w-0">
                          <div className="font-medium text-[var(--app-fg)]">{item.command.label}</div>
                          {item.command.description && (
                            <div className="text-xs text-[var(--app-fg-muted)]">{item.command.description}</div>
                          )}
                        </div>
                        <div className="flex shrink-0 flex-wrap items-center justify-end gap-1.5">
                          {item.keys.map((rawKey, idx) => (
                            <span key={`${rawKey}-${idx}`}>{renderKeyBadge(rawKey, platform)}</span>
                          ))}
                        </div>
                      </li>
                    ))}
                  </ul>
                </section>
              ))}
            </div>
          )}
        </DialogContent>
      )}
    </Dialog>
  )
}
