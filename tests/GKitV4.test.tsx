import fs from 'node:fs'
import path from 'node:path'
import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { checkA11yFile } from '../src/checks/index.js'
import {
  AppListFilterToolbar,
  AppTableColumnSettings,
  Dialog,
  DialogContent,
  DialogTitle,
  TooltipProvider,
  useTableColumnSettings,
  type DataTableColumn,
} from '../src/index.js'

interface DemoRow {
  id: string
  owner: string
  notes: string
}

const PINNED_ONLY_COLUMNS: DataTableColumn<DemoRow>[] = [
  { key: 'id', label: 'ID', required: true, render: (r) => r.id },
  { key: 'actions', label: 'Actions', render: () => null },
]

const TOGGLEABLE_COLUMNS: DataTableColumn<DemoRow>[] = [
  { key: 'id', label: 'ID', required: true, render: (r) => r.id },
  { key: 'owner', label: 'Owner', render: (r) => r.owner },
  { key: 'notes', label: 'Notes', defaultHidden: true, render: (r) => r.notes },
  { key: 'actions', label: 'Actions', render: () => null },
]

function ColumnSettingsHarness({
  columns,
  showLabel,
}: {
  columns: readonly DataTableColumn<DemoRow>[]
  showLabel?: boolean
}) {
  const controller = useTableColumnSettings('v4-table', columns)
  return (
    <TooltipProvider>
      <AppTableColumnSettings controller={controller} showLabel={showLabel} />
    </TooltipProvider>
  )
}

describe('GKit v0.4.0 Dialog sheetBreakpoint, ColumnSettings, and FilterToolbar', () => {
  it('supports DialogContent sheetBreakpoint="md" with md-scoped classes and sheet handle', () => {
    render(
      <Dialog open onOpenChange={() => {}}>
        <DialogContent mobileSheet sheetBreakpoint="md" showSheetHandle size="lg">
          <DialogTitle>Filter Sheet</DialogTitle>
          <div>Body</div>
        </DialogContent>
      </Dialog>,
    )

    const dialog = screen.getByRole('dialog')
    expect(dialog.className).toContain('app-sheet-motion-md')
    expect(dialog.className).toContain('md:max-w-xl')
    expect(dialog.className).toContain('md:rounded-2xl')

    const handle = dialog.querySelector('[aria-hidden="true"]')
    expect(handle?.className).toContain('md:hidden')
  })

  it('returns null from AppTableColumnSettings when all columns are pinned, defaults to icon-only trigger, and opens popover', () => {
    const { container, rerender } = render(<ColumnSettingsHarness columns={PINNED_ONLY_COLUMNS} />)
    expect(container.firstChild).toBeNull()

    rerender(<ColumnSettingsHarness columns={TOGGLEABLE_COLUMNS} />)
    const trigger = screen.getByRole('button', { name: 'Columns' })
    expect(trigger.className).toContain('h-9')
    expect(trigger.className).toContain('w-9')
    expect(trigger).toHaveTextContent('')

    fireEvent.click(trigger)
    expect(screen.getByText('Customize columns & order')).toBeInTheDocument()
    const notesCheckbox = screen.getByRole('checkbox', { name: 'Notes' })
    fireEvent.click(notesCheckbox)

    // Corner changed indicator dot appears after modifying columns
    expect(trigger.querySelector('.rounded-full')).toBeInTheDocument()

    rerender(<ColumnSettingsHarness columns={TOGGLEABLE_COLUMNS} showLabel />)
    expect(screen.getByRole('button', { name: 'Columns' })).toHaveTextContent('Columns')
  })

  it('removes nested TooltipProvider from AppTableColumnSettings, WorkbenchTabStrip, and AppActionTooltip', () => {
    const root = path.resolve(import.meta.dirname, '..')
    for (const relPath of [
      'src/components/data/AppTableColumnSettings.tsx',
      'src/components/ui/WorkbenchTabStrip.tsx',
      'src/components/ui/AppActionTooltip.tsx',
    ]) {
      const content = fs.readFileSync(path.join(root, relPath), 'utf8')
      const violations = checkA11yFile(relPath, content, { forbidNestedTooltipProvider: true })
      expect(violations).toEqual([])
    }
  })

  it('supports scrollableQuickFilters and mobileFilterSheet in AppListFilterToolbar', () => {
    const onQuickFilterChange = vi.fn()
    const onReset = vi.fn()

    const { container, rerender } = render(
      <AppListFilterToolbar
        searchValue=""
        onSearchChange={vi.fn()}
        filters={<span data-testid="inline-filter">Status Select</span>}
        quickFilters={[
          { id: 'all', label: 'All (10)' },
          { id: 'open', label: 'Open (4)' },
        ]}
        activeQuickFilter="all"
        onQuickFilterChange={onQuickFilterChange}
        mobileFilterSheet={{
          title: 'Filter Records',
          activeCount: 2,
          content: <div data-testid="sheet-filter-body">Sheet controls</div>,
          onReset,
        }}
      />,
    )

    // Quick filters wrapped in AppHorizontalScroll by default
    expect(container.querySelector('[data-horizontal-scroll]')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Open (4)' }))
    expect(onQuickFilterChange).toHaveBeenCalledWith('open')

    // Inline filters hidden below lg when mobileFilterSheet is provided
    expect(screen.getByTestId('inline-filter').parentElement?.className).toContain('hidden lg:flex')

    // Mobile filter trigger shows numeric badge and opens Dialog sheet
    const filterBtn = screen.getByRole('button', { name: /Filters/ })
    expect(filterBtn).toHaveTextContent('2')
    fireEvent.click(filterBtn)

    const dialog = screen.getByRole('dialog')
    expect(dialog.className).toContain('app-sheet-motion-md')
    expect(screen.getByTestId('sheet-filter-body')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Reset filters' }))
    expect(onReset).toHaveBeenCalledTimes(1)

    fireEvent.click(screen.getByRole('button', { name: 'Done' }))
    expect(screen.queryByRole('dialog')).toBeNull()

    // scrollableQuickFilters={false} renders plain wrapping group without horizontal scroll
    rerender(
      <AppListFilterToolbar
        quickFilters={[{ id: 'all', label: 'All' }]}
        activeQuickFilter="all"
        onQuickFilterChange={onQuickFilterChange}
        scrollableQuickFilters={false}
      />,
    )
    expect(container.querySelector('[data-horizontal-scroll]')).toBeNull()
  })
})
