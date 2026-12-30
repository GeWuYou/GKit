import {
  useMemo,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react'
import { AppContextMenu } from '../ui/AppContextMenu.js'
import { menuSections, type MenuAction } from '../ui/menuActions.js'
import { useTouchLongPressContextMenu } from '../ui/useTouchLongPressContextMenu.js'
import { isInteractiveDescendant } from './listPanelModeContext.js'
import type { DataTableRowKey } from './useDataTableSelection.js'

export interface AppDataTableRowContextMenu<T> {
  getActions: (row: T, index: number) => readonly MenuAction[]
  label: string | ((row: T, index: number) => string)
  onSelect?: (key: string, action: MenuAction, row: T, index: number) => void
  enableTouchLongPress?: boolean
}

interface RowContextTarget<T> {
  row: T
  index: number
  key: DataTableRowKey
}

export interface DataTableRowInteractionProps {
  tabIndex?: number
  onClick?: (event: ReactMouseEvent<HTMLTableRowElement>) => void
  onContextMenu?: (event: ReactMouseEvent<HTMLTableRowElement>) => void
  onKeyDown?: (event: ReactKeyboardEvent<HTMLTableRowElement>) => void
  onPointerDown?: (event: ReactPointerEvent<HTMLTableRowElement>) => void
  onPointerMove?: (event: ReactPointerEvent<HTMLTableRowElement>) => void
  onPointerUp?: () => void
  onPointerCancel?: () => void
  onPointerLeave?: () => void
  onClickCapture?: (event: ReactMouseEvent<HTMLTableRowElement>) => void
}

export function useDataTableRowContext<T>(rowContextMenu?: AppDataTableRowContextMenu<T>) {
  const ctrl = useTouchLongPressContextMenu<RowContextTarget<T>>({
    enableTouchLongPress: rowContextMenu?.enableTouchLongPress ?? false,
  })
  const activeTarget = ctrl.menu?.target

  const activeActions = useMemo(
    () => (rowContextMenu && activeTarget ? rowContextMenu.getActions(activeTarget.row, activeTarget.index) : []),
    [rowContextMenu, activeTarget],
  )
  const activeHasItems = useMemo(() => menuSections(activeActions).length > 0, [activeActions])
  const activeLabel = useMemo(() => {
    if (!rowContextMenu || !activeTarget) return ''
    return typeof rowContextMenu.label === 'function'
      ? rowContextMenu.label(activeTarget.row, activeTarget.index)
      : rowContextMenu.label
  }, [rowContextMenu, activeTarget])

  const enableTouch = Boolean(rowContextMenu?.enableTouchLongPress)

  const isRowContextOpen = (key: DataTableRowKey): boolean =>
    Boolean(rowContextMenu && activeHasItems && activeTarget?.key === key)

  const getRowInteractionProps = (
    row: T,
    rowIndex: number,
    key: DataTableRowKey,
    onRowClick?: (row: T, index: number) => void,
  ): DataTableRowInteractionProps => ({
    tabIndex: onRowClick || rowContextMenu ? 0 : undefined,
    onClick: onRowClick
      ? (event) => {
          if (!isInteractiveDescendant(event)) onRowClick(row, rowIndex)
        }
      : undefined,
    onContextMenu: rowContextMenu
      ? (event) => {
          if (menuSections(rowContextMenu.getActions(row, rowIndex)).length > 0) {
            ctrl.open(event, { row, index: rowIndex, key })
          }
        }
      : undefined,
    onKeyDown:
      onRowClick || rowContextMenu
        ? (event) => {
            if (rowContextMenu && (event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10'))) {
              if (menuSections(rowContextMenu.getActions(row, rowIndex)).length > 0) {
                ctrl.open(event, { row, index: rowIndex, key })
              }
              return
            }
            if (onRowClick && event.target === event.currentTarget && (event.key === 'Enter' || event.key === ' ')) {
              event.preventDefault()
              onRowClick(row, rowIndex)
            }
          }
        : undefined,
    onPointerDown:
      enableTouch && rowContextMenu
        ? (event) => {
            if (menuSections(rowContextMenu.getActions(row, rowIndex)).length > 0) {
              ctrl.pointerDown(event, { row, index: rowIndex, key })
            }
          }
        : undefined,
    onPointerMove: enableTouch ? ctrl.pointerMove : undefined,
    onPointerUp: enableTouch ? ctrl.cancelPress : undefined,
    onPointerCancel: enableTouch ? ctrl.cancelPress : undefined,
    onPointerLeave: enableTouch ? ctrl.cancelPress : undefined,
    onClickCapture: enableTouch ? ctrl.suppressClick : undefined,
  })

  const menuElement = rowContextMenu ? (
    <AppContextMenu
      menu={ctrl.menu}
      actions={activeActions}
      label={activeLabel}
      onClose={ctrl.close}
      onSelect={
        rowContextMenu.onSelect && activeTarget
          ? (actionKey, action) => rowContextMenu.onSelect?.(actionKey, action, activeTarget.row, activeTarget.index)
          : undefined
      }
    />
  ) : null

  return {
    isRowContextOpen,
    getRowInteractionProps,
    menuElement,
  }
}
