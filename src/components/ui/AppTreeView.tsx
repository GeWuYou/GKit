import {
  useCallback,
  useId,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent,
  type ReactNode,
} from 'react'
import { ChevronDown, ChevronRight, ChevronsDownUp, ChevronsUpDown, Search } from 'lucide-react'
import { cn } from '../../lib/cn.js'
import { useWorkbenchUi } from '../../provider/WorkbenchUiProvider.js'
import { Button } from './Button.js'
import { EmptyState, Input } from './Controls.js'

export interface AppTreeNode {
  id: string
  label: string
  icon?: ReactNode
  children?: readonly AppTreeNode[]
  disabled?: boolean
  metadata?: unknown
}

export interface AppTreeNodeRenderContext {
  depth: number
  expanded: boolean
  selected: boolean
  hasChildren: boolean
}

export interface AppTreeViewProps {
  nodes: readonly AppTreeNode[]
  expandedIds?: ReadonlySet<string> | readonly string[]
  defaultExpandedIds?: readonly string[]
  onExpandedIdsChange?: (ids: string[]) => void
  selectedId?: string | null
  defaultSelectedId?: string | null
  onSelect?: (id: string, node: AppTreeNode) => void
  searchable?: boolean
  searchPlaceholder?: string
  showToolbar?: boolean
  renderNode?: (node: AppTreeNode, context: AppTreeNodeRenderContext) => ReactNode
  ariaLabel?: string
  emptyLabel?: string
  className?: string
}

interface FlattenedTreeItem {
  node: AppTreeNode
  depth: number
  parentId: string | null
  hasChildren: boolean
  expanded: boolean
  posInSet: number
  setSize: number
}

function collectBranchIds(nodes: readonly AppTreeNode[], out: Set<string> = new Set()): Set<string> {
  for (const node of nodes) {
    if (node.children && node.children.length > 0) {
      out.add(node.id)
      collectBranchIds(node.children, out)
    }
  }
  return out
}

function filterTreeNodes(
  nodes: readonly AppTreeNode[],
  query: string,
  autoExpand: Set<string>,
): readonly AppTreeNode[] {
  const result: AppTreeNode[] = []
  for (const node of nodes) {
    const matchesSelf = node.label.toLowerCase().includes(query)
    const filteredChildren = node.children ? filterTreeNodes(node.children, query, autoExpand) : []
    if (matchesSelf || filteredChildren.length > 0) {
      if (filteredChildren.length > 0) {
        autoExpand.add(node.id)
      }
      result.push({
        ...node,
        children: matchesSelf && filteredChildren.length === 0 ? node.children : filteredChildren,
      })
    }
  }
  return result
}

function flattenVisibleTree(
  nodes: readonly AppTreeNode[],
  expandedSet: ReadonlySet<string>,
  depth = 1,
  parentId: string | null = null,
  out: FlattenedTreeItem[] = [],
): FlattenedTreeItem[] {
  const setSize = nodes.length
  for (let i = 0; i < setSize; i += 1) {
    const node = nodes[i]!
    const hasChildren = Boolean(node.children && node.children.length > 0)
    const expanded = hasChildren && expandedSet.has(node.id)
    out.push({ node, depth, parentId, hasChildren, expanded, posInSet: i + 1, setSize })
    if (expanded && node.children) {
      flattenVisibleTree(node.children, expandedSet, depth + 1, node.id, out)
    }
  }
  return out
}

function normalizeIdSet(value?: ReadonlySet<string> | readonly string[]): Set<string> {
  if (!value) return new Set()
  return value instanceof Set ? new Set(value) : new Set(value)
}

/**
 * Accessible WAI-ARIA `role="tree"` / `role="treeitem"` hierarchy viewer with full
 * Arrow/Home/End keyboard navigation, optional search filtering, and expand/collapse controls.
 */
export function AppTreeView({
  nodes,
  expandedIds,
  defaultExpandedIds = [],
  onExpandedIdsChange,
  selectedId,
  defaultSelectedId = null,
  onSelect,
  searchable = false,
  searchPlaceholder,
  showToolbar,
  renderNode,
  ariaLabel,
  emptyLabel,
  className,
}: AppTreeViewProps) {
  const { messages } = useWorkbenchUi()
  const t = messages.tree
  const treeId = useId()

  const [query, setQuery] = useState('')
  const [internalExpanded, setInternalExpanded] = useState<Set<string>>(() => new Set(defaultExpandedIds))
  const [internalSelected, setInternalSelected] = useState<string | null>(defaultSelectedId)
  const [focusedId, setFocusedId] = useState<string | null>(null)
  const itemRefs = useRef<Map<string, HTMLLIElement | null>>(new Map())

  const isControlledExpanded = expandedIds !== undefined
  const baseExpandedSet = useMemo(
    () => (isControlledExpanded ? normalizeIdSet(expandedIds) : internalExpanded),
    [isControlledExpanded, expandedIds, internalExpanded],
  )
  const currentSelectedId = selectedId !== undefined ? selectedId : internalSelected

  const updateExpanded = useCallback(
    (nextSet: Set<string>) => {
      if (!isControlledExpanded) {
        setInternalExpanded(nextSet)
      }
      onExpandedIdsChange?.([...nextSet])
    },
    [isControlledExpanded, onExpandedIdsChange],
  )

  const trimmedQuery = query.trim().toLowerCase()

  const { visibleNodes, effectiveExpanded } = useMemo(() => {
    if (!trimmedQuery) {
      return { visibleNodes: nodes, effectiveExpanded: baseExpandedSet }
    }
    const autoExpand = new Set<string>()
    const filtered = filterTreeNodes(nodes, trimmedQuery, autoExpand)
    const merged = new Set(baseExpandedSet)
    for (const id of autoExpand) merged.add(id)
    return { visibleNodes: filtered, effectiveExpanded: merged }
  }, [nodes, trimmedQuery, baseExpandedSet])

  const flatItems = useMemo(
    () => flattenVisibleTree(visibleNodes, effectiveExpanded),
    [visibleNodes, effectiveExpanded],
  )

  const allBranchIds = useMemo(() => collectBranchIds(nodes), [nodes])

  const activeFocusId = useMemo(() => {
    if (focusedId && flatItems.some((item) => item.node.id === focusedId)) return focusedId
    if (currentSelectedId && flatItems.some((item) => item.node.id === currentSelectedId)) return currentSelectedId
    return flatItems[0]?.node.id ?? null
  }, [focusedId, currentSelectedId, flatItems])

  const focusNode = useCallback((id: string) => {
    setFocusedId(id)
    itemRefs.current.get(id)?.focus()
  }, [])

  const toggleExpand = useCallback(
    (id: string) => {
      const next = new Set(baseExpandedSet)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      updateExpanded(next)
    },
    [baseExpandedSet, updateExpanded],
  )

  const selectNode = useCallback(
    (node: AppTreeNode) => {
      if (node.disabled) return
      if (selectedId === undefined) {
        setInternalSelected(node.id)
      }
      onSelect?.(node.id, node)
    },
    [selectedId, onSelect],
  )

  const handleItemKeyDown = (event: KeyboardEvent<HTMLLIElement>, item: FlattenedTreeItem, index: number) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      const next = flatItems[index + 1]
      if (next) focusNode(next.node.id)
      return
    }
    if (event.key === 'ArrowUp') {
      event.preventDefault()
      const prev = flatItems[index - 1]
      if (prev) focusNode(prev.node.id)
      return
    }
    if (event.key === 'Home') {
      event.preventDefault()
      const first = flatItems[0]
      if (first) focusNode(first.node.id)
      return
    }
    if (event.key === 'End') {
      event.preventDefault()
      const last = flatItems[flatItems.length - 1]
      if (last) focusNode(last.node.id)
      return
    }
    if (event.key === 'ArrowRight') {
      event.preventDefault()
      if (item.hasChildren) {
        if (!item.expanded) {
          toggleExpand(item.node.id)
        } else {
          const firstChild = flatItems[index + 1]
          if (firstChild && firstChild.parentId === item.node.id) {
            focusNode(firstChild.node.id)
          }
        }
      }
      return
    }
    if (event.key === 'ArrowLeft') {
      event.preventDefault()
      if (item.hasChildren && item.expanded) {
        toggleExpand(item.node.id)
      } else if (item.parentId) {
        focusNode(item.parentId)
      }
      return
    }
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault()
      selectNode(item.node)
    }
  }

  const handleItemClick = (event: MouseEvent<HTMLLIElement>, item: FlattenedTreeItem) => {
    const target = event.target as HTMLElement | null
    if (target?.closest('[data-tree-chevron="true"]') && item.hasChildren) {
      event.stopPropagation()
      focusNode(item.node.id)
      toggleExpand(item.node.id)
      return
    }
    focusNode(item.node.id)
    selectNode(item.node)
  }

  const shouldShowToolbar = showToolbar ?? searchable

  return (
    <div data-slot="tree-view" className={cn('space-y-2 min-w-0', className)}>
      {shouldShowToolbar && (
        <div className="flex flex-wrap items-center gap-2">
          {searchable && (
            <div className="relative min-w-0 flex-1">
              <Search
                className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--app-fg-faint)]"
                aria-hidden="true"
              />
              <Input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder={searchPlaceholder ?? t.searchPlaceholder}
                aria-label={searchPlaceholder ?? t.searchPlaceholder}
                className="h-8 pl-8 text-xs"
              />
            </div>
          )}

          {allBranchIds.size > 0 && (
            <div className="flex items-center gap-1 shrink-0">
              <Button
                type="button"
                variant="ghost"
                size="iconSm"
                aria-label={t.expandAll}
                onClick={() => updateExpanded(new Set(allBranchIds))}
              >
                <ChevronsUpDown className="h-3.5 w-3.5" aria-hidden="true" />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="iconSm"
                aria-label={t.collapseAll}
                onClick={() => updateExpanded(new Set())}
              >
                <ChevronsDownUp className="h-3.5 w-3.5" aria-hidden="true" />
              </Button>
            </div>
          )}
        </div>
      )}

      {flatItems.length === 0 ? (
        <EmptyState title={emptyLabel ?? t.empty} size="sm" minimal />
      ) : (
        <ul id={treeId} role="tree" aria-label={ariaLabel ?? t.ariaLabel} className="m-0 list-none space-y-0.5 p-0">
          {flatItems.map((item, index) => {
            const isSelected = currentSelectedId === item.node.id
            const isFocusable = activeFocusId === item.node.id

            return (
              <li
                key={item.node.id}
                ref={(el) => {
                  if (el) itemRefs.current.set(item.node.id, el)
                  else itemRefs.current.delete(item.node.id)
                }}
                role="treeitem"
                aria-level={item.depth}
                aria-setsize={item.setSize}
                aria-posinset={item.posInSet}
                aria-selected={isSelected}
                aria-expanded={item.hasChildren ? item.expanded : undefined}
                aria-disabled={item.node.disabled || undefined}
                tabIndex={isFocusable ? 0 : -1}
                data-selected={isSelected ? 'true' : undefined}
                onClick={(event) => handleItemClick(event, item)}
                onKeyDown={(event) => handleItemKeyDown(event, item, index)}
                onFocus={() => setFocusedId(item.node.id)}
                style={{ paddingInlineStart: `${(item.depth - 1) * 16 + 8}px` }}
                className={cn(
                  'flex items-center gap-1.5 rounded-lg py-1.5 pr-2.5 text-sm transition-colors select-none cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--app-ring)]',
                  item.node.disabled && 'opacity-50 cursor-not-allowed',
                  isSelected
                    ? 'bg-[var(--app-primary-soft)] text-[var(--app-primary-text)] font-medium'
                    : 'text-[var(--app-fg)] hover:bg-[var(--app-surface-hover)]',
                )}
              >
                <span
                  data-tree-chevron={item.hasChildren ? 'true' : undefined}
                  aria-hidden="true"
                  className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded text-[var(--app-fg-muted)]"
                >
                  {item.hasChildren ? (
                    item.expanded ? (
                      <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                    ) : (
                      <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                    )
                  ) : null}
                </span>

                {item.node.icon && (
                  <span className="shrink-0 text-[var(--app-fg-muted)]" aria-hidden="true">
                    {item.node.icon}
                  </span>
                )}

                <span className="min-w-0 flex-1 truncate">
                  {renderNode
                    ? renderNode(item.node, {
                        depth: item.depth,
                        expanded: item.expanded,
                        selected: isSelected,
                        hasChildren: item.hasChildren,
                      })
                    : item.node.label}
                </span>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
