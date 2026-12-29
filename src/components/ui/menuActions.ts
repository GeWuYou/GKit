import type { ReactNode } from 'react'

export interface MenuActionGroup {
  readonly key: string
  readonly order: number
}

export const MENU_GROUPS = {
  primary: { key: 'primary', order: 10 },
  edit: { key: 'edit', order: 20 },
  organize: { key: 'organize', order: 30 },
  share: { key: 'share', order: 40 },
  danger: { key: 'danger', order: 50 },
} as const satisfies Record<string, MenuActionGroup>

/** Reusable semantic action ranks across consumers; domain-specific keys stay with the caller. */
export const MENU_ACTION_ORDER = {
  open: 10,
  create: 20,
  refresh: 30,
  rename: 10,
  moveUp: 10,
  moveDown: 20,
  moveTo: 30,
  remove: 90,
} as const

export interface MenuAction {
  readonly key: string
  readonly group: MenuActionGroup
  readonly order: number
  readonly label: ReactNode
  readonly icon?: ReactNode
  readonly hint?: ReactNode
  readonly visible?: boolean
  readonly disabled?: boolean
  readonly busy?: boolean
  readonly destructive?: boolean
  readonly onSelect?: () => void
  readonly children?: readonly MenuAction[]
}

export interface MenuActionSection {
  readonly group: MenuActionGroup
  readonly actions: readonly MenuAction[]
}

const compareKeys = (left: string, right: string): number => (left < right ? -1 : left > right ? 1 : 0)

export function menuSections(actions: readonly MenuAction[]): MenuActionSection[] {
  const groups = new Map<string, { group: MenuActionGroup; actions: MenuAction[] }>()

  for (const action of actions) {
    if (action.visible === false) continue
    const children = action.children && menuSections(action.children).flatMap((section) => section.actions)
    if (children?.length === 0) continue

    const entry = groups.get(action.group.key) ?? { group: action.group, actions: [] }
    entry.actions.push(children ? { ...action, children } : action)
    groups.set(action.group.key, entry)
  }

  return [...groups.values()]
    .sort((a, b) => a.group.order - b.group.order || compareKeys(a.group.key, b.group.key))
    .map(({ group, actions: entries }) => ({
      group,
      actions: entries.sort((a, b) => a.order - b.order || compareKeys(a.key, b.key)),
    }))
}

export function findMenuAction(actions: readonly MenuAction[], key: string): MenuAction | undefined {
  for (const action of actions) {
    if (action.visible === false || action.disabled || action.busy) continue
    if (action.key === key) return action
    const child = action.children && findMenuAction(action.children, key)
    if (child) return child
  }
  return undefined
}
