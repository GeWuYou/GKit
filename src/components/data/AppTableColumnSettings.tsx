import { useState } from 'react'
import { ArrowDown, ArrowUp, Columns3, RotateCcw } from 'lucide-react'
import { cn } from '../../lib/cn.js'
import { formatUiMessage, useWorkbenchUi } from '../../provider/WorkbenchUiProvider.js'
import { AppCheckbox } from '../ui/AppCheckbox.js'
import { AppScrollArea } from '../ui/AppScrollArea.js'
import { Button } from '../ui/Button.js'
import { Popover, PopoverContent, PopoverTrigger, Tooltip } from '../ui/Controls.js'
import { useAppListPanelMode } from './listPanelModeContext.js'
import type { TableColumnSettingsController } from './useTableColumnSettings.js'

export interface AppTableColumnSettingsProps<T> {
  controller: TableColumnSettingsController<T>
  align?: 'start' | 'center' | 'end'
  hideBelow?: 'md' | 'lg'
  /** Show text label alongside the icon. Defaults to `false` (icon-only square trigger). */
  showLabel?: boolean
}

export function AppTableColumnSettings<T>({
  controller,
  align = 'end',
  hideBelow,
  showLabel = false,
}: AppTableColumnSettingsProps<T>) {
  const { messages } = useWorkbenchUi()
  const t = messages.dataTable
  const [open, setOpen] = useState(false)
  const panelMode = useAppListPanelMode()

  if (controller.settingsItems.every((item) => item.pinned)) {
    return null
  }

  if (panelMode === 'cards') {
    return null
  }

  const useStandaloneHideBelow = panelMode === null

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <Tooltip content={t.columnsButton} side="bottom" disabled={open}>
        <PopoverTrigger asChild>
          <Button
            type="button"
            variant="outline"
            size={showLabel ? 'sm' : 'icon'}
            aria-label={t.columnsButton}
            className={cn(
              'relative shrink-0',
              showLabel ? 'h-9' : 'h-9 w-9',
              useStandaloneHideBelow && hideBelow === 'lg' && 'hidden lg:inline-flex',
              useStandaloneHideBelow && hideBelow === 'md' && 'hidden md:inline-flex',
            )}
          >
            <Columns3 className="h-4 w-4" aria-hidden="true" />
            {showLabel && <span className="hidden sm:inline">{t.columnsButton}</span>}
            {controller.changed && (
              <span
                className={cn(
                  'h-1.5 w-1.5 rounded-full bg-[var(--app-primary)]',
                  showLabel ? 'shrink-0' : 'absolute top-1.5 right-1.5',
                )}
                aria-hidden="true"
              />
            )}
          </Button>
        </PopoverTrigger>
      </Tooltip>
      <PopoverContent align={align} className="w-[var(--app-table-column-popover-w)] p-3.5 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="text-xs font-semibold text-[var(--app-fg)]">{t.columnsTitle}</div>
            <p className="text-[11px] text-[var(--app-fg-muted)] mt-0.5 leading-snug">{t.columnsHint}</p>
          </div>
          {controller.changed && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-7 px-2 text-xs shrink-0"
              onClick={controller.reset}
            >
              <RotateCcw className="h-3 w-3" />
              <span>{t.columnsReset}</span>
            </Button>
          )}
        </div>

        <AppScrollArea viewportClassName="max-h-[var(--app-table-column-popover-max-h)]">
          <ul className="space-y-1 m-0 p-0 list-none pr-1">
            {controller.settingsItems.map((item) => (
              <li
                key={item.key}
                className="flex items-center justify-between gap-2 rounded-lg px-2 py-1.5 hover:bg-[var(--app-surface-hover)] transition-colors"
              >
                <label className="flex items-center gap-2 min-w-0 flex-1 cursor-pointer select-none">
                  <AppCheckbox
                    checked={item.visible}
                    disabled={item.pinned}
                    ariaLabel={item.label}
                    onCheckedChange={(checked) => controller.setVisible(item.key, checked)}
                  />
                  <span className="text-xs text-[var(--app-fg)] truncate">{item.label}</span>
                  {item.pinned && (
                    <span className="text-[10px] text-[var(--app-fg-faint)] shrink-0">{t.columnsPinned}</span>
                  )}
                </label>

                {!item.pinned && (
                  <div className="inline-flex items-center gap-0.5 shrink-0">
                    <Button
                      type="button"
                      variant="ghost"
                      size="iconSm"
                      className="h-8 w-8"
                      disabled={!item.canMoveUp}
                      aria-label={formatUiMessage(t.columnsMoveUp, { column: item.label })}
                      onClick={() => controller.move(item.key, -1)}
                    >
                      <ArrowUp className="h-3.5 w-3.5" />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="iconSm"
                      className="h-8 w-8"
                      disabled={!item.canMoveDown}
                      aria-label={formatUiMessage(t.columnsMoveDown, { column: item.label })}
                      onClick={() => controller.move(item.key, 1)}
                    >
                      <ArrowDown className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        </AppScrollArea>
      </PopoverContent>
    </Popover>
  )
}
