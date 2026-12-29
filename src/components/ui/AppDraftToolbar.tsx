import type { ReactNode } from 'react'
import { Loader2, Redo2, RotateCcw, Save, Undo2 } from 'lucide-react'
import type { DraftSyncStatus } from '../../hooks/useDraftState.js'
import { cn } from '../../lib/cn.js'
import { useWorkbenchUi } from '../../provider/WorkbenchUiProvider.js'
import { AppActionTooltip } from './AppActionTooltip.js'
import { Badge } from './Badge.js'
import { Button } from './Button.js'

export interface AppDraftToolbarProps {
  /** Current sync status (defaults to `'dirty'` when `isDirty` is true, else `'clean'`). */
  status?: DraftSyncStatus
  isDirty?: boolean
  canUndo?: boolean
  canRedo?: boolean
  saving?: boolean
  disabled?: boolean
  onUndo?: () => void
  onRedo?: () => void
  onDiscard?: () => void
  onSave?: () => void
  /** Optional custom status badge/text overriding the default clean/dirty/conflict pill. */
  statusLabel?: ReactNode
  undoLabel?: string
  redoLabel?: string
  discardLabel?: string
  saveLabel?: string
  savingLabel?: string
  /** Optional shortcut hints appended to action tooltips (e.g. `'⌘Z'`). */
  undoShortcut?: string
  redoShortcut?: string
  saveShortcut?: string
  leading?: ReactNode
  trailing?: ReactNode
  ariaLabel?: string
  className?: string
}

/**
 * Product-neutral draft editing toolbar combining Undo/Redo controls, sync-status badge,
 * Discard action, and Save action — designed to pair directly with `useDraftState()`.
 */
export function AppDraftToolbar({
  status,
  isDirty = false,
  canUndo = false,
  canRedo = false,
  saving = false,
  disabled = false,
  onUndo,
  onRedo,
  onDiscard,
  onSave,
  statusLabel,
  undoLabel,
  redoLabel,
  discardLabel,
  saveLabel,
  savingLabel,
  undoShortcut,
  redoShortcut,
  saveShortcut,
  leading,
  trailing,
  ariaLabel,
  className,
}: AppDraftToolbarProps) {
  const { messages } = useWorkbenchUi()
  const t = messages.draft
  const resolvedStatus: DraftSyncStatus = status ?? (isDirty ? 'dirty' : 'clean')
  const dirty = isDirty || resolvedStatus === 'dirty' || resolvedStatus === 'conflict'

  const resolvedUndoLabel = undoLabel ?? t.undo
  const resolvedRedoLabel = redoLabel ?? t.redo
  const resolvedDiscardLabel = discardLabel ?? messages.common.discard
  const resolvedSaveLabel = saveLabel ?? messages.common.save
  const resolvedSavingLabel = savingLabel ?? t.saving

  const undoTooltip = undoShortcut ? `${resolvedUndoLabel} (${undoShortcut})` : resolvedUndoLabel
  const redoTooltip = redoShortcut ? `${resolvedRedoLabel} (${redoShortcut})` : resolvedRedoLabel
  const saveTooltip = saveShortcut ? `${resolvedSaveLabel} (${saveShortcut})` : undefined

  const defaultBadge =
    resolvedStatus === 'conflict' ? (
      <Badge variant="warning" dot>
        {t.conflict}
      </Badge>
    ) : dirty ? (
      <Badge variant="primary" dot>
        {t.unsaved}
      </Badge>
    ) : (
      <Badge variant="neutral">{t.saved}</Badge>
    )

  const saveButton = onSave ? (
    <Button type="button" size="sm" disabled={disabled || saving || !dirty} onClick={onSave}>
      {saving ? (
        <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
      ) : (
        <Save className="h-3.5 w-3.5" aria-hidden="true" />
      )}
      <span>{saving ? resolvedSavingLabel : resolvedSaveLabel}</span>
    </Button>
  ) : null

  return (
    <div
      role="toolbar"
      aria-label={ariaLabel ?? t.toolbarLabel}
      data-slot="draft-toolbar"
      data-draft-status={resolvedStatus}
      className={cn(
        'inline-flex flex-wrap items-center gap-1.5 rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)] px-2.5 py-1.5',
        className,
      )}
    >
      {leading}

      {(onUndo || onRedo) && (
        <div className="inline-flex items-center gap-1">
          {onUndo && (
            <AppActionTooltip content={undoTooltip} side="bottom">
              <Button
                type="button"
                variant="ghost"
                size="iconSm"
                aria-label={resolvedUndoLabel}
                disabled={disabled || saving || !canUndo}
                onClick={onUndo}
              >
                <Undo2 className="h-4 w-4" aria-hidden="true" />
              </Button>
            </AppActionTooltip>
          )}
          {onRedo && (
            <AppActionTooltip content={redoTooltip} side="bottom">
              <Button
                type="button"
                variant="ghost"
                size="iconSm"
                aria-label={resolvedRedoLabel}
                disabled={disabled || saving || !canRedo}
                onClick={onRedo}
              >
                <Redo2 className="h-4 w-4" aria-hidden="true" />
              </Button>
            </AppActionTooltip>
          )}
        </div>
      )}

      <div className="inline-flex items-center px-1">{statusLabel ?? defaultBadge}</div>

      {onDiscard && (
        <Button type="button" variant="outline" size="sm" disabled={disabled || saving || !dirty} onClick={onDiscard}>
          <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
          <span>{resolvedDiscardLabel}</span>
        </Button>
      )}

      {saveButton &&
        (saveTooltip ? (
          <AppActionTooltip content={saveTooltip} side="bottom">
            {saveButton}
          </AppActionTooltip>
        ) : (
          saveButton
        ))}

      {trailing}
    </div>
  )
}
