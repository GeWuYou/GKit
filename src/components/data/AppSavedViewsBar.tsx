import { useState, type FormEvent, type ReactNode } from 'react'
import { Bookmark, BookmarkPlus, Trash2, X } from 'lucide-react'
import { cn } from '../../lib/cn.js'
import { formatUiMessage, useWorkbenchUi } from '../../provider/WorkbenchUiProvider.js'
import { Badge } from '../ui/Badge.js'
import { Button } from '../ui/Button.js'
import { Input } from '../ui/Controls.js'
import type { SavedViewRecord } from './useSavedViews.js'

export interface BuiltInSavedView<TId extends string = string> {
  readonly id: TId
  readonly label: string
  readonly count?: number
  readonly icon?: ReactNode
}

export interface AppSavedViewsBarProps<TFilter = Record<string, unknown>, TBuiltInId extends string = string> {
  /** Built-in filter view pills (e.g. All, Active, Flagged). */
  builtInViews: readonly BuiltInSavedView<TBuiltInId>[]
  /** Currently active view id (either a built-in id or a custom view id). */
  activeViewId: string
  /** User-saved custom views. */
  customViews?: readonly SavedViewRecord<TFilter>[]
  /** Invoked when a built-in view pill is clicked. */
  onSelectBuiltIn: (viewId: TBuiltInId) => void
  /** Invoked when a custom saved view pill is clicked. */
  onSelectCustom?: (view: SavedViewRecord<TFilter>) => void
  /** Invoked when the user submits a new view name to save the current filter state. */
  onSaveCustom?: (name: string) => void
  /** Invoked when the user clicks the delete button on a custom view pill. */
  onDeleteCustom?: (view: SavedViewRecord<TFilter>) => void
  /** Accessible group label override. */
  barLabel?: string
  /** Save button label override. */
  saveLabel?: string
  /** Input placeholder override. */
  savePlaceholder?: string
  /** Hide the save-current-view action even when `onSaveCustom` is provided. */
  canSave?: boolean
  testId?: string
  className?: string
}

/**
 * Reusable saved filter views bar supporting built-in views with optional counts,
 * user-saved custom views with sibling delete buttons (never nested interactive buttons),
 * and an inline validated "Save view" form.
 */
export function AppSavedViewsBar<TFilter = Record<string, unknown>, TBuiltInId extends string = string>({
  builtInViews,
  activeViewId,
  customViews = [],
  onSelectBuiltIn,
  onSelectCustom,
  onSaveCustom,
  onDeleteCustom,
  barLabel,
  saveLabel,
  savePlaceholder,
  canSave = true,
  testId = 'saved-views-bar',
  className,
}: AppSavedViewsBarProps<TFilter, TBuiltInId>) {
  const { messages } = useWorkbenchUi()
  const t = messages.savedViews
  const [savingOpen, setSavingOpen] = useState(false)
  const [viewName, setViewName] = useState('')
  const [nameError, setNameError] = useState<string | null>(null)

  const handleSaveSubmit = (event: FormEvent) => {
    event.preventDefault()
    const trimmed = viewName.trim()
    if (!trimmed) {
      setNameError(t.nameRequired)
      return
    }
    onSaveCustom?.(trimmed)
    setViewName('')
    setNameError(null)
    setSavingOpen(false)
  }

  return (
    <div
      data-testid={testId}
      className={cn(
        'flex flex-col gap-2 rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)] px-3 py-2.5',
        className,
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div role="group" aria-label={barLabel ?? t.barLabel} className="flex min-w-0 flex-wrap items-center gap-1.5">
          {builtInViews.map((view) => {
            const active = activeViewId === view.id
            const showCount = typeof view.count === 'number' && view.count > 0
            return (
              <Button
                key={view.id}
                type="button"
                size="sm"
                variant={active ? 'secondary' : 'ghost'}
                aria-pressed={active}
                data-testid={`${testId}-view-${view.id}`}
                onClick={() => onSelectBuiltIn(view.id)}
                className="h-7 px-2.5 text-xs"
              >
                {view.icon}
                <span>{view.label}</span>
                {showCount && (
                  <Badge variant={active ? 'primary' : 'neutral'} className="px-1.5 py-0 font-mono text-[11px]">
                    {view.count}
                  </Badge>
                )}
              </Button>
            )
          })}

          {customViews.map((custom) => {
            const active = activeViewId === custom.id
            return (
              <div
                key={custom.id}
                className={cn(
                  'inline-flex items-center rounded-lg border transition-colors',
                  active
                    ? 'border-[var(--app-primary-border)] bg-[var(--app-primary-soft)]'
                    : 'border-[var(--app-border)] bg-[var(--app-surface-muted)]/40',
                )}
              >
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  aria-pressed={active}
                  data-testid={`${testId}-custom-${custom.id}`}
                  onClick={() => onSelectCustom?.(custom)}
                  className={cn('h-7 px-2 text-xs', onDeleteCustom && 'rounded-r-none')}
                >
                  <Bookmark className="h-3 w-3" aria-hidden="true" />
                  <span>{custom.name}</span>
                </Button>
                {onDeleteCustom && (
                  <Button
                    type="button"
                    size="iconSm"
                    variant="ghost"
                    aria-label={formatUiMessage(t.deleteAria, { name: custom.name })}
                    data-testid={`${testId}-delete-${custom.id}`}
                    onClick={() => onDeleteCustom(custom)}
                    className="h-7 w-7 rounded-l-none text-[var(--app-fg-muted)] hover:text-[var(--app-danger)]"
                  >
                    <Trash2 className="h-3 w-3" aria-hidden="true" />
                  </Button>
                )}
              </div>
            )
          })}
        </div>

        {onSaveCustom && canSave && (
          <Button
            type="button"
            size="sm"
            variant="outline"
            data-testid={`${testId}-save-open`}
            onClick={() => {
              setSavingOpen((prev) => !prev)
              setNameError(null)
            }}
            className="h-7 shrink-0 px-2.5 text-xs"
          >
            <BookmarkPlus className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{saveLabel ?? t.saveCurrent}</span>
          </Button>
        )}
      </div>

      {savingOpen && onSaveCustom && (
        <form
          onSubmit={handleSaveSubmit}
          data-testid={`${testId}-save-form`}
          className="flex flex-wrap items-start gap-2 border-t border-[var(--app-border)]/70 pt-2"
        >
          <div className="min-w-[12rem] flex-1 space-y-1">
            <Input
              value={viewName}
              onChange={(e) => {
                setViewName(e.target.value)
                if (nameError) setNameError(null)
              }}
              placeholder={savePlaceholder ?? t.savePlaceholder}
              aria-label={savePlaceholder ?? t.savePlaceholder}
              aria-invalid={nameError ? true : undefined}
              data-testid={`${testId}-save-input`}
              className="h-8 text-xs"
            />
            {nameError && (
              <p role="alert" className="m-0 text-xs text-[var(--app-danger)]">
                {nameError}
              </p>
            )}
          </div>
          <Button type="submit" size="sm" className="h-8 px-3 text-xs" data-testid={`${testId}-save-confirm`}>
            {t.saveConfirm}
          </Button>
          <Button
            type="button"
            size="iconSm"
            variant="ghost"
            aria-label={messages.common.cancel}
            onClick={() => {
              setSavingOpen(false)
              setNameError(null)
            }}
            className="h-8 w-8"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </Button>
        </form>
      )}
    </div>
  )
}
