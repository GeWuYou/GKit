import { useMemo, useState, type ReactNode } from 'react'
import { Bell, Check, CheckCheck } from 'lucide-react'
import { formatCalendarDate, formatTimeOnly, shiftCalendarDate, toValidDate } from '../../format/index.js'
import { cn } from '../../lib/cn.js'
import { useWorkbenchUi } from '../../provider/WorkbenchUiProvider.js'
import { AppScrollArea } from './AppScrollArea.js'
import { Badge, type BadgeProps } from './Badge.js'
import { Button } from './Button.js'
import { EmptyState, Switch } from './Controls.js'
import { AppDrawer } from './Dialog.js'

export type AppNotificationTone = 'neutral' | 'info' | 'success' | 'warning' | 'danger'

export interface AppNotificationItem {
  id: string
  title: ReactNode
  description?: ReactNode
  createdAt?: string | number | Date
  read?: boolean
  tone?: AppNotificationTone
  category?: string
  actionLabel?: string
  onAction?: () => void
}

export interface AppNotificationGroup {
  id: string
  label: ReactNode
  items: readonly AppNotificationItem[]
}

export interface AppNotificationDrawerProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Flat list of notifications (auto-grouped by date when `groupByDate` is `true` and `groups` is omitted). */
  items?: readonly AppNotificationItem[]
  /** Explicit pre-grouped notification sections (takes precedence over flat `items`). */
  groups?: readonly AppNotificationGroup[]
  /** Automatically bucket flat `items` into Today / Yesterday / Earlier. Defaults to `true`. */
  groupByDate?: boolean
  /** Controlled unread-only filter state. */
  unreadOnly?: boolean
  onUnreadOnlyChange?: (unreadOnly: boolean) => void
  onMarkRead?: (id: string) => void
  onMarkAllRead?: () => void
  title?: ReactNode
  description?: ReactNode
  emptyTitle?: string
  footer?: ReactNode
  renderItem?: (item: AppNotificationItem) => ReactNode
  timeZone?: string
  side?: 'left' | 'right' | 'bottom'
  size?: 'sm' | 'md' | 'lg' | 'xl'
  /** Optional `data-testid` applied to the notification list container. */
  listTestId?: string
  className?: string
}

const TONE_BADGE_VARIANT: Record<AppNotificationTone, BadgeProps['variant']> = {
  neutral: 'neutral',
  info: 'info',
  success: 'success',
  warning: 'warning',
  danger: 'danger',
}

function dayKeyInTimeZone(date: Date, timeZone?: string): string {
  return formatCalendarDate(date, timeZone)
}

function groupNotificationsByDate(
  items: readonly AppNotificationItem[],
  labels: { today: string; yesterday: string; earlier: string },
  timeZone?: string,
): AppNotificationGroup[] {
  const now = new Date()
  const todayKey = dayKeyInTimeZone(now, timeZone)
  const yesterdayKey = todayKey ? shiftCalendarDate(todayKey, -1) : ''

  const todayItems: AppNotificationItem[] = []
  const yesterdayItems: AppNotificationItem[] = []
  const earlierItems: AppNotificationItem[] = []

  for (const item of items) {
    const parsed = toValidDate(item.createdAt)
    if (!parsed) {
      earlierItems.push(item)
      continue
    }
    const key = dayKeyInTimeZone(parsed, timeZone)
    if (key === todayKey) todayItems.push(item)
    else if (key === yesterdayKey) yesterdayItems.push(item)
    else earlierItems.push(item)
  }

  const result: AppNotificationGroup[] = []
  if (todayItems.length > 0) result.push({ id: 'today', label: labels.today, items: todayItems })
  if (yesterdayItems.length > 0) result.push({ id: 'yesterday', label: labels.yesterday, items: yesterdayItems })
  if (earlierItems.length > 0) result.push({ id: 'earlier', label: labels.earlier, items: earlierItems })
  return result
}

/**
 * Slide-over notification center drawer built on `<AppDrawer>` + `<AppScrollArea>`,
 * supporting date-bucketed or custom groups, unread-only filtering, per-item mark-read,
 * and bulk mark-all-read actions.
 */
export function AppNotificationDrawer({
  open,
  onOpenChange,
  items = [],
  groups,
  groupByDate = true,
  unreadOnly,
  onUnreadOnlyChange,
  onMarkRead,
  onMarkAllRead,
  title,
  description,
  emptyTitle,
  footer,
  renderItem,
  timeZone,
  side = 'right',
  size = 'md',
  listTestId,
  className,
}: AppNotificationDrawerProps) {
  const { locale, messages } = useWorkbenchUi()
  const t = messages.notifications
  const [internalUnreadOnly, setInternalUnreadOnly] = useState(false)

  const effectiveUnreadOnly = unreadOnly ?? internalUnreadOnly
  const handleToggleUnread = (next: boolean) => {
    if (unreadOnly === undefined) {
      setInternalUnreadOnly(next)
    }
    onUnreadOnlyChange?.(next)
  }

  const allItems = useMemo(() => {
    if (groups) return groups.flatMap((group) => group.items)
    return items
  }, [groups, items])

  const unreadCount = useMemo(() => allItems.filter((item) => !item.read).length, [allItems])

  const resolvedGroups = useMemo<readonly AppNotificationGroup[]>(() => {
    const filterFn = (list: readonly AppNotificationItem[]) =>
      effectiveUnreadOnly ? list.filter((item) => !item.read) : list

    if (groups) {
      return groups
        .map((group) => ({ ...group, items: filterFn(group.items) }))
        .filter((group) => group.items.length > 0)
    }

    const filtered = filterFn(items)
    if (filtered.length === 0) return []
    if (!groupByDate) {
      return [{ id: 'all', label: null, items: filtered }]
    }
    return groupNotificationsByDate(
      filtered,
      { today: t.groupToday, yesterday: t.groupYesterday, earlier: t.groupEarlier },
      timeZone,
    )
  }, [groups, items, effectiveUnreadOnly, groupByDate, t.groupToday, t.groupYesterday, t.groupEarlier, timeZone])

  const resolvedEmptyTitle = emptyTitle ?? (effectiveUnreadOnly ? t.emptyUnreadTitle : t.emptyTitle)

  return (
    <AppDrawer
      open={open}
      onOpenChange={onOpenChange}
      side={side}
      size={size}
      title={title ?? t.title}
      description={description}
      footer={footer}
      scrollable={false}
      bodyClassName="flex flex-col p-0 sm:px-0"
      className={className}
    >
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-[var(--app-border)] bg-[var(--app-surface-raised)] px-4 py-2.5 sm:px-6">
        <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-[var(--app-fg-muted)]">
          <Switch checked={effectiveUnreadOnly} onCheckedChange={handleToggleUnread} aria-label={t.unreadOnly} />
          <span>{t.unreadOnly}</span>
        </label>

        {onMarkAllRead && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={unreadCount === 0}
            onClick={onMarkAllRead}
            className="h-7 px-2 text-xs"
          >
            <CheckCheck className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{t.markAllRead}</span>
          </Button>
        )}
      </div>

      <AppScrollArea className="flex-1 min-h-0" viewportClassName="px-4 py-3.5 sm:px-6">
        <div data-testid={listTestId}>
          {resolvedGroups.length === 0 ? (
            <EmptyState icon={Bell} title={resolvedEmptyTitle} size="sm" />
          ) : (
            <div className="space-y-4">
              {resolvedGroups.map((group) => (
                <section
                  key={group.id}
                  aria-label={typeof group.label === 'string' ? group.label : undefined}
                  className="space-y-2"
                >
                  {group.label && (
                    <h3 className="m-0 text-[11px] font-semibold uppercase tracking-wide text-[var(--app-fg-muted)]">
                      {group.label}
                    </h3>
                  )}
                  <ul className="m-0 list-none space-y-2 p-0">
                    {group.items.map((item) => {
                      if (renderItem) {
                        return <li key={item.id}>{renderItem(item)}</li>
                      }

                      const timestamp =
                        item.createdAt !== undefined
                          ? formatTimeOnly(item.createdAt, { locale, timeZone, includeSeconds: false })
                          : null

                      return (
                        <li
                          key={item.id}
                          data-slot="notification-item"
                          data-read={item.read ? 'true' : 'false'}
                          className={cn(
                            'rounded-xl border p-3 transition-colors',
                            item.read
                              ? 'border-[var(--app-border)] bg-[var(--app-surface)]'
                              : 'border-[var(--app-primary-border)] bg-[var(--app-primary-soft)]/50',
                          )}
                        >
                          <div className="flex items-start gap-2.5">
                            <span
                              aria-hidden="true"
                              className={cn(
                                'mt-1.5 h-2 w-2 shrink-0 rounded-full',
                                item.read ? 'bg-transparent' : 'bg-[var(--app-primary)]',
                              )}
                            />
                            <div className="min-w-0 flex-1 space-y-1">
                              <div className="flex items-start justify-between gap-2">
                                <div className="min-w-0 text-sm font-medium text-[var(--app-fg)]">{item.title}</div>
                                {timestamp && (
                                  <span className="shrink-0 font-mono text-[11px] tabular-nums text-[var(--app-fg-muted)]">
                                    {timestamp}
                                  </span>
                                )}
                              </div>

                              {item.description && (
                                <div className="text-xs leading-relaxed text-[var(--app-fg-muted)]">
                                  {item.description}
                                </div>
                              )}

                              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                                <div className="flex items-center gap-1.5">
                                  {item.category && (
                                    <Badge variant={TONE_BADGE_VARIANT[item.tone ?? 'neutral']}>{item.category}</Badge>
                                  )}
                                </div>

                                <div className="flex items-center gap-1.5">
                                  {item.actionLabel && item.onAction && (
                                    <Button
                                      type="button"
                                      variant="soft"
                                      size="sm"
                                      onClick={item.onAction}
                                      className="h-7 px-2.5 text-xs"
                                    >
                                      {item.actionLabel}
                                    </Button>
                                  )}
                                  {!item.read && onMarkRead && (
                                    <Button
                                      type="button"
                                      variant="ghost"
                                      size="sm"
                                      onClick={() => onMarkRead(item.id)}
                                      className="h-7 px-2 text-xs"
                                    >
                                      <Check className="h-3.5 w-3.5" aria-hidden="true" />
                                      <span>{t.markRead}</span>
                                    </Button>
                                  )}
                                </div>
                              </div>
                            </div>
                          </div>
                        </li>
                      )
                    })}
                  </ul>
                </section>
              ))}
            </div>
          )}
        </div>
      </AppScrollArea>
    </AppDrawer>
  )
}
