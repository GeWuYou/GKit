import { useState } from 'react'
import { fireEvent, render, renderHook, screen, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { AppDataTable, computeNextTableSort, type AppDataTableSort } from '../src/components/data/AppDataTable.js'
import { AppTableColumnSettings } from '../src/components/data/AppTableColumnSettings.js'
import { sortRowsByAccessor } from '../src/components/data/sortRows.js'
import {
  DEFAULT_TABLE_COLUMN_STORAGE_PREFIX,
  useTableColumnSettings,
  type DataTableColumn,
} from '../src/components/data/useTableColumnSettings.js'
import { AppScrollArea } from '../src/components/ui/AppScrollArea.js'
import { MENU_GROUPS, type MenuAction } from '../src/components/ui/menuActions.js'
import { AppTextDiff } from '../src/editor/AppTextDiff.js'
import { WorkbenchUiProvider } from '../src/provider/WorkbenchUiProvider.js'

interface DemoRow {
  id: string
  time: number | null
  kind: string
  score?: number
}

const DEMO_ROWS: DemoRow[] = [
  { id: '1', time: 100, kind: 'beta', score: 20 },
  { id: '2', time: 300, kind: 'alpha', score: 10 },
  { id: '3', time: 200, kind: 'gamma', score: 30 },
]

describe('AppScrollArea & defense-in-depth max-h', () => {
  it('applies flex-col on Root and flex-1 min-h-0 max-h-[inherit] + viewportStyle on Viewport', () => {
    const { container } = render(
      <AppScrollArea className="max-h-60" viewportStyle={{ maxHeight: '14rem' }} data-testid="scroll-root">
        <div>Scrollable body</div>
      </AppScrollArea>,
    )

    const root = screen.getByTestId('scroll-root')
    expect(root.className).toContain('flex')
    expect(root.className).toContain('flex-col')

    const viewport = container.querySelector('[data-radix-scroll-area-viewport]') as HTMLElement | null
    expect(viewport).not.toBeNull()
    expect(viewport!.className).toContain('flex-1')
    expect(viewport!.className).toContain('min-h-0')
    expect(viewport!.className).toContain('max-h-[inherit]')
    expect(viewport!.style.maxHeight).toBe('14rem')
  })

  it('passes popover max-h to Viewport (not Root) in AppTableColumnSettings and renders 9+ columns cleanly', () => {
    const columns: DataTableColumn<DemoRow>[] = Array.from({ length: 10 }, (_, idx) => ({
      key: idx === 0 ? 'id' : idx === 9 ? 'actions' : `col-${idx}`,
      label: idx === 0 ? 'ID' : idx === 9 ? 'Actions' : `Column ${idx}`,
      required: idx === 0,
      render: (r) => r.id,
    }))

    function Harness() {
      const controller = useTableColumnSettings('nine-plus-cols', columns)
      return (
        <WorkbenchUiProvider>
          <AppTableColumnSettings controller={controller} />
        </WorkbenchUiProvider>
      )
    }

    render(<Harness />)
    fireEvent.click(screen.getByRole('button', { name: 'Columns' }))

    const viewport = document.querySelector('[data-radix-scroll-area-viewport]') as HTMLElement | null
    expect(viewport).not.toBeNull()
    expect(viewport!.className).toContain('max-h-[var(--app-table-column-popover-max-h)]')

    const scrollRoot = viewport!.parentElement as HTMLElement
    expect(scrollRoot.className).not.toContain('max-h-[var(--app-table-column-popover-max-h)]')

    for (let i = 1; i <= 8; i++) {
      expect(screen.getByText(`Column ${i}`)).toBeInTheDocument()
    }
    expect(screen.getByText('ID')).toBeInTheDocument()
    expect(screen.getByText('Actions')).toBeInTheDocument()
  })

  it('passes maxHeight via viewportStyle rather than Root style in AppTextDiff', () => {
    const { container } = render(
      <WorkbenchUiProvider>
        <AppTextDiff before="line 1\nline 2" after="line 1\nline 3" maxHeight={240} />
      </WorkbenchUiProvider>,
    )

    const viewport = container.querySelector('[data-radix-scroll-area-viewport]') as HTMLElement | null
    expect(viewport).not.toBeNull()
    expect(viewport!.style.maxHeight).toBe('240px')
    expect(viewport).toHaveAttribute('tabindex', '0')
    expect((viewport!.parentElement as HTMLElement).style.maxHeight).toBe('')
  })
})

describe('useTableColumnSettings v0.12 fixes', () => {
  const columns: DataTableColumn<DemoRow>[] = [
    { key: 'id', label: 'ID', required: true, render: (r) => r.id },
    { key: 'alpha', label: 'Alpha', render: (r) => r.kind },
    { key: 'midPinned', label: 'Mid Pinned', pinned: true, render: (r) => r.id },
    { key: 'beta', label: 'Beta', render: (r) => r.kind },
    { key: 'gamma', label: 'Gamma', render: (r) => r.kind },
    { key: 'actions', label: 'Actions', render: () => null },
  ]

  it('deduplicates corrupt localStorage.order and preserves middle pinned column placement', () => {
    window.localStorage.setItem(
      `${DEFAULT_TABLE_COLUMN_STORAGE_PREFIX}corrupt-table`,
      JSON.stringify({
        order: ['id', 'gamma', 'gamma', 'beta', 'alpha', 'beta', 'midPinned', 'actions'],
        visibleKeys: ['id', 'gamma', 'beta', 'alpha', 'midPinned', 'actions'],
      }),
    )

    const { result } = renderHook(() => useTableColumnSettings('corrupt-table', columns))
    expect(result.current.visibleColumns.map((c) => c.key)).toEqual([
      'id',
      'gamma',
      'midPinned',
      'beta',
      'alpha',
      'actions',
    ])
    expect(new Set(result.current.settingsItems.map((i) => i.key)).size).toBe(6)
  })

  it('honors hidePinnedActionsInSettings while keeping actions rendered in visibleColumns', () => {
    const colsWithAction: DataTableColumn<DemoRow>[] = [
      { key: 'id', label: 'ID', required: true, render: (r) => r.id },
      { key: 'alpha', label: 'Alpha', render: (r) => r.kind },
      { key: 'action', label: 'Action', pinned: true, render: () => null },
      { key: 'actions', label: 'Actions', render: () => null },
    ]

    const { result: hiddenResult } = renderHook(() =>
      useTableColumnSettings('hide-actions', colsWithAction, { hidePinnedActionsInSettings: true }),
    )
    expect(hiddenResult.current.settingsItems.map((i) => i.key)).toEqual(['id', 'alpha'])
    expect(hiddenResult.current.visibleColumns.map((c) => c.key)).toEqual(['id', 'alpha', 'action', 'actions'])

    const { result: defaultResult } = renderHook(() => useTableColumnSettings('show-actions', colsWithAction))
    expect(defaultResult.current.settingsItems.map((i) => i.key)).toEqual(['id', 'alpha', 'action', 'actions'])
  })
})

describe('computeNextTableSort & AppDataTable tri-state sorting', () => {
  it('computes tri-state and binary sort transitions cleanly', () => {
    const defaultSort: AppDataTableSort = { key: 'time', direction: 'desc' }

    // Default column toggles default -> opposite -> default
    expect(computeNextTableSort('time', 'desc', defaultSort, defaultSort, 'tri-state')).toEqual({
      key: 'time',
      direction: 'asc',
    })
    expect(computeNextTableSort('time', 'desc', { key: 'time', direction: 'asc' }, defaultSort, 'tri-state')).toEqual(
      defaultSort,
    )

    // Default column with mismatched colDefaultDir still flips cleanly from defaultSort
    expect(computeNextTableSort('time', 'asc', defaultSort, defaultSort, 'tri-state')).toEqual({
      key: 'time',
      direction: 'asc',
    })
    expect(computeNextTableSort('time', 'asc', { key: 'time', direction: 'asc' }, defaultSort, 'tri-state')).toEqual(
      defaultSort,
    )

    // Non-default column cycles firstDir -> opposite -> defaultSort
    expect(computeNextTableSort('kind', 'asc', defaultSort, defaultSort, 'tri-state')).toEqual({
      key: 'kind',
      direction: 'asc',
    })
    expect(computeNextTableSort('kind', 'asc', { key: 'kind', direction: 'asc' }, defaultSort, 'tri-state')).toEqual({
      key: 'kind',
      direction: 'desc',
    })
    expect(computeNextTableSort('kind', 'asc', { key: 'kind', direction: 'desc' }, defaultSort, 'tri-state')).toEqual(
      defaultSort,
    )

    // Without defaultSort (null): cycles firstDir -> opposite -> null
    expect(computeNextTableSort('role', undefined, null, null, 'tri-state')).toEqual({ key: 'role', direction: 'asc' })
    expect(computeNextTableSort('role', undefined, { key: 'role', direction: 'asc' }, null, 'tri-state')).toEqual({
      key: 'role',
      direction: 'desc',
    })
    expect(computeNextTableSort('role', undefined, { key: 'role', direction: 'desc' }, null, 'tri-state')).toBeNull()

    // Binary mode never clears
    expect(computeNextTableSort('role', undefined, null, null, 'binary')).toEqual({ key: 'role', direction: 'asc' })
    expect(computeNextTableSort('role', undefined, { key: 'role', direction: 'desc' }, null, 'binary')).toEqual({
      key: 'role',
      direction: 'asc',
    })
  })

  it('cycles tri-state sort with defaultSort, without defaultSort, and keeps legacy binary onSortChange', () => {
    const columns: DataTableColumn<DemoRow>[] = [
      { key: 'time', label: 'Time', sortable: true, defaultSortDirection: 'desc', render: (r) => r.time ?? '-' },
      { key: 'kind', label: 'Kind', sortable: true, defaultSortDirection: 'asc', render: (r) => r.kind },
    ]

    const defaultSort: AppDataTableSort = { key: 'time', direction: 'desc' }

    function TriStateWithDefaultHarness() {
      const [sort, setSort] = useState<AppDataTableSort | null>(defaultSort)
      return (
        <WorkbenchUiProvider>
          <span data-testid="current-sort">{sort ? `${sort.key}:${sort.direction}` : 'none'}</span>
          <AppDataTable
            viewMode="table"
            columns={columns}
            rows={DEMO_ROWS}
            rowKey={(r) => r.id}
            renderMobileCard={(r) => <div>{r.kind}</div>}
            mobileCardsTestId="sort-mobile"
            sort={sort}
            defaultSort={defaultSort}
            onSortModelChange={setSort}
          />
        </WorkbenchUiProvider>
      )
    }

    const { unmount } = render(<TriStateWithDefaultHarness />)
    const timeBtn = screen.getByRole('button', { name: /Time/ })
    const kindBtn = screen.getByRole('button', { name: /Kind/ })

    expect(timeBtn).not.toHaveAttribute('title')
    expect(timeBtn).toHaveTextContent('Sort ascending')

    // Click default column: time:desc -> time:asc -> time:desc
    fireEvent.click(timeBtn)
    expect(screen.getByTestId('current-sort')).toHaveTextContent('time:asc')
    expect(timeBtn).toHaveTextContent('Reset to default sort')
    fireEvent.click(timeBtn)
    expect(screen.getByTestId('current-sort')).toHaveTextContent('time:desc')

    // Click non-default column: kind:asc -> kind:desc -> reset to time:desc
    fireEvent.click(kindBtn)
    expect(screen.getByTestId('current-sort')).toHaveTextContent('kind:asc')
    fireEvent.click(kindBtn)
    expect(screen.getByTestId('current-sort')).toHaveTextContent('kind:desc')
    expect(kindBtn).toHaveTextContent('Reset to default sort')
    fireEvent.click(kindBtn)
    expect(screen.getByTestId('current-sort')).toHaveTextContent('time:desc')
    unmount()

    // Tri-state with defaultSort=null clears on 3rd click without invoking onSortChange
    const onSortChange = vi.fn()
    const onSortModelChange = vi.fn()
    function ClearableHarness() {
      const [sort, setSort] = useState<AppDataTableSort | null>(null)
      return (
        <WorkbenchUiProvider>
          <span data-testid="clearable-sort">{sort ? `${sort.key}:${sort.direction}` : 'null'}</span>
          <AppDataTable
            viewMode="table"
            columns={columns}
            rows={DEMO_ROWS}
            rowKey={(r) => r.id}
            renderMobileCard={(r) => <div>{r.kind}</div>}
            mobileCardsTestId="clear-mobile"
            sort={sort}
            defaultSort={null}
            onSortChange={onSortChange}
            onSortModelChange={(next) => {
              onSortModelChange(next)
              setSort(next)
            }}
          />
        </WorkbenchUiProvider>
      )
    }

    const { unmount: unmountClearable } = render(<ClearableHarness />)
    const clearKindBtn = screen.getByRole('button', { name: /Kind/ })
    fireEvent.click(clearKindBtn)
    fireEvent.click(clearKindBtn)
    expect(clearKindBtn).toHaveTextContent('Clear sort')
    fireEvent.click(clearKindBtn)
    expect(screen.getByTestId('clearable-sort')).toHaveTextContent('null')
    expect(onSortModelChange).toHaveBeenLastCalledWith(null)
    expect(onSortChange).toHaveBeenCalledTimes(2)
    unmountClearable()

    // Legacy onSortChange without defaultSort or onSortModelChange defaults to binary
    const legacySpy = vi.fn()
    render(
      <WorkbenchUiProvider>
        <AppDataTable
          viewMode="table"
          columns={columns}
          rows={DEMO_ROWS}
          rowKey={(r) => r.id}
          renderMobileCard={(r) => <div>{r.kind}</div>}
          mobileCardsTestId="legacy-mobile"
          sort={{ key: 'kind', direction: 'desc' }}
          onSortChange={legacySpy}
        />
      </WorkbenchUiProvider>,
    )
    fireEvent.click(screen.getByRole('button', { name: /Kind/ }))
    expect(legacySpy).toHaveBeenCalledWith('kind', 'asc')
  })
})

describe('sortRowsByAccessor', () => {
  interface MetricRow {
    id: string
    value: number | null | undefined
    createdAt?: Date
    label: string
  }

  const rows: MetricRow[] = [
    { id: 'a', value: null, label: 'same' },
    { id: 'b', value: 30, label: 'same' },
    { id: 'c', value: Number.NaN, label: 'alpha' },
    { id: 'd', value: 10, label: 'same' },
    { id: 'e', value: undefined, label: 'zeta' },
    { id: 'f', value: 20, label: 'beta' },
  ]

  it('always places null, undefined, and NaN at the bottom in both asc and desc while preserving stability', () => {
    const asc = sortRowsByAccessor(rows, { key: 'value', direction: 'asc' }, { value: (r) => r.value })
    expect(asc.map((r) => r.id)).toEqual(['d', 'f', 'b', 'a', 'c', 'e'])

    const desc = sortRowsByAccessor(rows, { key: 'value', direction: 'desc' }, { value: (r) => r.value })
    expect(desc.map((r) => r.id)).toEqual(['b', 'f', 'd', 'a', 'c', 'e'])

    // Equal values preserve relative order
    const byLabel = sortRowsByAccessor(rows, { key: 'label', direction: 'asc' }, { label: (r) => r.label })
    expect(byLabel.filter((r) => r.label === 'same').map((r) => r.id)).toEqual(['a', 'b', 'd'])

    // Null sort returns shallow copy without mutating input
    const unsorted = sortRowsByAccessor(rows, null, { value: (r) => r.value })
    expect(unsorted).toEqual(rows)
    expect(unsorted).not.toBe(rows)

    // Dates (including invalid Date) and booleans
    const dated = [
      { id: 'bad', ts: new Date('invalid'), active: false },
      { id: 'new', ts: new Date('2026-02-01T00:00:00Z'), active: true },
      { id: 'old', ts: new Date('2026-01-01T00:00:00Z'), active: false },
    ]
    expect(sortRowsByAccessor(dated, { key: 'ts', direction: 'asc' }, { ts: (r) => r.ts }).map((r) => r.id)).toEqual([
      'old',
      'new',
      'bad',
    ])
    expect(sortRowsByAccessor(dated, { key: 'ts', direction: 'desc' }, { ts: (r) => r.ts }).map((r) => r.id)).toEqual([
      'new',
      'old',
      'bad',
    ])
    expect(
      sortRowsByAccessor(dated, { key: 'active', direction: 'desc' }, { active: (r) => r.active }).map((r) => r.id),
    ).toEqual(['new', 'bad', 'old'])
  })
})

describe('AppDataTable rowContextMenu', () => {
  const columns: DataTableColumn<DemoRow>[] = [
    { key: 'id', label: 'ID', required: true, render: (r) => r.id },
    { key: 'kind', label: 'Kind', render: (r) => r.kind },
  ]

  it('opens on right-click and Shift+F10, highlights row with data-context-open, keeps Enter onRowClick, and preserves native menu when empty', () => {
    const onRowClick = vi.fn()
    const onSelect = vi.fn()
    const onInspect = vi.fn()

    const getActions = (row: DemoRow): MenuAction[] => {
      if (row.id === '3') {
        return [{ key: 'hidden', group: MENU_GROUPS.primary, order: 10, label: 'Hidden', visible: false }]
      }
      return [
        {
          key: 'inspect',
          group: MENU_GROUPS.primary,
          order: 10,
          label: `Inspect ${row.kind}`,
          onSelect: () => onInspect(row.id),
        },
      ]
    }

    render(
      <WorkbenchUiProvider>
        <AppDataTable
          viewMode="table"
          columns={columns}
          rows={DEMO_ROWS}
          rowKey={(r) => r.id}
          renderMobileCard={(r) => <div>{r.kind}</div>}
          mobileCardsTestId="ctx-mobile"
          onRowClick={onRowClick}
          rowContextMenu={{
            getActions,
            label: (row) => `Actions for ${row.kind}`,
            onSelect,
          }}
        />
      </WorkbenchUiProvider>,
    )

    const table = screen.getByRole('table')
    const tableRows = within(table).getAllByRole('row')
    const firstDataRow = tableRows[1]!
    const secondDataRow = tableRows[2]!
    const thirdDataRow = tableRows[3]!

    // Right-click row 1 opens menu and sets data-context-open="true"
    fireEvent.contextMenu(firstDataRow, { clientX: 120, clientY: 80 })
    expect(firstDataRow).toHaveAttribute('data-context-open', 'true')
    expect(firstDataRow.className).toContain('ring-1')

    const menu = screen.getByRole('menu', { name: 'Actions for beta' })
    expect(table.contains(menu)).toBe(false)
    fireEvent.click(within(menu).getByRole('menuitem', { name: 'Inspect beta' }))
    expect(onInspect).toHaveBeenCalledWith('1')
    expect(onSelect).toHaveBeenCalledWith('inspect', expect.objectContaining({ key: 'inspect' }), DEMO_ROWS[0], 0)
    expect(firstDataRow).not.toHaveAttribute('data-context-open')

    // Shift+F10 opens menu on row 2 without firing onRowClick
    fireEvent.keyDown(secondDataRow, { key: 'F10', shiftKey: true })
    expect(secondDataRow).toHaveAttribute('data-context-open', 'true')
    expect(screen.getByRole('menu', { name: 'Actions for alpha' })).toBeInTheDocument()
    expect(onRowClick).not.toHaveBeenCalled()

    // Close menu with Escape, then Enter on row 2 still triggers onRowClick
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.queryByRole('menu')).toBeNull()
    fireEvent.keyDown(secondDataRow, { key: 'Enter' })
    expect(onRowClick).toHaveBeenCalledWith(DEMO_ROWS[1], 1)

    // Empty / all-hidden actions on row 3 does NOT preventDefault, preserving native context menu
    const nativeEvent = new MouseEvent('contextmenu', { bubbles: true, cancelable: true })
    const notPrevented = thirdDataRow.dispatchEvent(nativeEvent)
    expect(notPrevented).toBe(true)
    expect(nativeEvent.defaultPrevented).toBe(false)
    expect(screen.queryByRole('menu')).toBeNull()
  })
})
