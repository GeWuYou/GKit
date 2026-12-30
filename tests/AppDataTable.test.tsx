import { useState } from 'react'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { AppDataTable, WorkbenchUiProvider, type DataTableColumn, type DataTableRowKey } from '../src/index.js'

interface RowItem {
  id: string
  name: string
  status: string
}

const ROWS: RowItem[] = [
  { id: '1', name: 'Alpha', status: 'ready' },
  { id: '2', name: 'Beta', status: 'paused' },
  { id: '3', name: 'Gamma', status: 'ready' },
]

const COLUMNS: DataTableColumn<RowItem>[] = [
  { key: 'name', label: 'Name', required: true, render: (r) => r.name },
  { key: 'status', label: 'Status', render: (r) => r.status },
]

describe('AppDataTable', () => {
  it('renders loading skeletons with data-slot="skeleton"', () => {
    const { container } = render(
      <AppDataTable
        columns={COLUMNS}
        rows={[]}
        rowKey={(r) => r.id}
        renderMobileCard={(r) => <div>{r.name}</div>}
        mobileCardsTestId="items-mobile-cards"
        loading
        loadingRows={4}
      />,
    )
    expect(container.querySelectorAll('[data-slot="skeleton"]')).toHaveLength(4)
  })

  it('renders error alert with retry callback and empty state fallback', () => {
    const onRetry = vi.fn()
    const { rerender } = render(
      <AppDataTable
        columns={COLUMNS}
        rows={[]}
        rowKey={(r) => r.id}
        renderMobileCard={(r) => <div>{r.name}</div>}
        mobileCardsTestId="items-mobile-cards"
        error="Network timeout"
        onRetry={onRetry}
      />,
    )

    expect(screen.getByRole('alert')).toHaveTextContent('Network timeout')
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }))
    expect(onRetry).toHaveBeenCalledTimes(1)

    rerender(
      <AppDataTable
        columns={COLUMNS}
        rows={[]}
        rowKey={(r) => r.id}
        renderMobileCard={(r) => <div>{r.name}</div>}
        mobileCardsTestId="items-mobile-cards"
      />,
    )
    expect(screen.getByText('No records found')).toBeInTheDocument()
  })

  it('suppresses empty state flash while pending is true and dims rows during fetching', () => {
    const { rerender, container } = render(
      <AppDataTable
        columns={COLUMNS}
        rows={[]}
        rowKey={(r) => r.id}
        renderMobileCard={(r) => <div>{r.name}</div>}
        mobileCardsTestId="items-mobile-cards"
        pending
      />,
    )
    expect(screen.getByTestId('data-table-pending')).toBeInTheDocument()
    expect(screen.queryByText('No records found')).toBeNull()

    rerender(
      <AppDataTable
        columns={COLUMNS}
        rows={ROWS}
        rowKey={(r) => r.id}
        renderMobileCard={(r) => <div>{r.name}</div>}
        mobileCardsTestId="items-mobile-cards"
        fetching
      />,
    )
    expect(container.querySelector('tbody')?.className).toContain('opacity-65')
  })

  it('slices client pagination, mounts single DOM branch (table or cards), and guards interactive children onRowClick', () => {
    const onRowClick = vi.fn()
    const onPageChange = vi.fn()
    const onInlineAction = vi.fn()

    const colsWithBtn: DataTableColumn<RowItem>[] = [
      ...COLUMNS,
      {
        key: 'act',
        label: 'Action',
        render: (r) => (
          <button type="button" onClick={() => onInlineAction(r.id)}>
            Inspect {r.name}
          </button>
        ),
      },
    ]

    const { rerender } = render(
      <AppDataTable
        columns={colsWithBtn}
        rows={ROWS}
        rowKey={(r) => r.id}
        renderMobileCard={(r) => <div>Mobile {r.name}</div>}
        mobileCardsTestId="items-mobile-cards"
        onRowClick={onRowClick}
        getRowClassName={(r) => (r.status === 'paused' ? 'row-paused' : undefined)}
        getRowDataAttributes={(r) => ({ 'row-id': r.id, 'data-status': r.status })}
        pagination={{
          mode: 'client',
          page: 1,
          pageSize: 2,
          onPageChange,
        }}
      />,
    )

    // Desktop table mode does NOT dual-mount mobile cards
    expect(screen.queryByTestId('items-mobile-cards')).toBeNull()

    const rows = screen.getAllByRole('row')
    // 1 header row + 2 data rows
    expect(rows).toHaveLength(3)
    expect(rows[2]).toHaveClass('row-paused')
    expect(rows[2]).toHaveAttribute('data-row-id', '2')
    expect(rows[2]).toHaveAttribute('data-status', 'paused')

    // Clicking an inline button inside a cell must NOT fire onRowClick
    fireEvent.click(screen.getByRole('button', { name: 'Inspect Beta' }))
    expect(onInlineAction).toHaveBeenCalledWith('2')
    expect(onRowClick).not.toHaveBeenCalled()

    // Clicking the row itself fires onRowClick
    fireEvent.click(rows[2]!)
    expect(onRowClick).toHaveBeenCalledWith(ROWS[1], 1)

    // Cards mode mounts ONLY mobile cards and NOT desktop table
    rerender(
      <AppDataTable
        viewMode="cards"
        columns={colsWithBtn}
        rows={ROWS}
        rowKey={(r) => r.id}
        renderMobileCard={(r) => <div>Mobile {r.name}</div>}
        mobileCardsTestId="items-mobile-cards"
        pagination={{
          mode: 'client',
          page: 1,
          pageSize: 2,
          onPageChange,
        }}
      />,
    )
    expect(screen.queryByRole('table')).toBeNull()
    expect(screen.getByTestId('items-mobile-cards')).toHaveTextContent('Mobile Alpha')
    expect(screen.getByTestId('items-mobile-cards')).not.toHaveTextContent('Mobile Gamma')
  })

  it('supports selection with tri-state header, Shift-range, rowCheckable, preserveOffPage, and mobile select-all strip', () => {
    const onRowClick = vi.fn()
    const rows: RowItem[] = [
      { id: '1', name: 'Alpha', status: 'ready' },
      { id: '2', name: 'Beta', status: 'locked' },
      { id: '3', name: 'Gamma', status: 'ready' },
      { id: '4', name: 'Delta', status: 'ready' },
    ]

    function Harness({
      preserveOffPage = true,
      viewMode = 'table',
    }: {
      preserveOffPage?: boolean
      viewMode?: 'table' | 'cards'
    }) {
      const [selected, setSelected] = useState<DataTableRowKey[]>(['off-page-99'])
      return (
        <div>
          <span data-testid="selected-keys">{selected.join(',')}</span>
          <AppDataTable
            viewMode={viewMode}
            columns={COLUMNS}
            rows={rows}
            rowKey={(r) => r.id}
            renderMobileCard={(r, _i, ctx) => (
              <div>
                <span>{r.name}</span>
                <button type="button" onClick={() => ctx.toggleSelected()}>
                  Toggle {r.name}
                </button>
              </div>
            )}
            mobileCardsTestId="sel-mobile"
            onRowClick={onRowClick}
            selection={{
              selectedKeys: selected,
              onSelectionChange: setSelected,
              rowCheckable: (r) => r.status !== 'locked',
              rowSelectionLabel: (r) => `Select ${r.name}`,
              selectAllLabel: 'Select all items',
              preserveOffPage,
            }}
          />
        </div>
      )
    }

    const { rerender } = render(<Harness preserveOffPage viewMode="table" />)
    const table = screen.getByRole('table')
    const headerCheckbox = within(table).getByRole('checkbox', { name: 'Select all items' })
    expect(headerCheckbox).toHaveAttribute('aria-checked', 'false')

    // Locked row checkbox is disabled
    expect(within(table).getByRole('checkbox', { name: 'Select Beta' })).toBeDisabled()

    // Click Alpha -> indeterminate header, stops propagation to onRowClick
    fireEvent.click(within(table).getByRole('checkbox', { name: 'Select Alpha' }))
    expect(onRowClick).not.toHaveBeenCalled()
    expect(screen.getByTestId('selected-keys')).toHaveTextContent('off-page-99,1')
    expect(headerCheckbox).toHaveAttribute('aria-checked', 'mixed')

    // Shift-click Delta selects Gamma & Delta while skipping locked Beta
    fireEvent.click(within(table).getByRole('checkbox', { name: 'Select Delta' }), { shiftKey: true })
    expect(screen.getByTestId('selected-keys')).toHaveTextContent('off-page-99,1,3,4')
    expect(headerCheckbox).toHaveAttribute('aria-checked', 'true')

    // Unchecking select-all preserves off-page key when preserveOffPage=true
    fireEvent.click(headerCheckbox)
    expect(screen.getByTestId('selected-keys')).toHaveTextContent('off-page-99')

    // Mobile cards mode renders select-all strip & passes selection ctx to renderMobileCard
    rerender(<Harness preserveOffPage viewMode="cards" />)
    const mobileStrip = screen.getByTestId('sel-mobile-select-all')
    expect(mobileStrip).toHaveTextContent('Select all items')
    expect(mobileStrip).toHaveTextContent('1')
    fireEvent.click(screen.getByRole('button', { name: 'Toggle Alpha' }))
    expect(screen.getByTestId('selected-keys')).toHaveTextContent('off-page-99,1')

    // With preserveOffPage=false, toggling a row drops off-page keys
    rerender(<Harness preserveOffPage={false} viewMode="table" />)
    fireEvent.click(within(screen.getByRole('table')).getByRole('checkbox', { name: 'Select Gamma' }))
    expect(screen.getByTestId('selected-keys')).toHaveTextContent('1,3')
  })

  it('supports expandable rows, sortable columns with custom headerRender, and isRowActive highlight', () => {
    const onRowClick = vi.fn()
    const onSortChange = vi.fn()
    const sortableColumns: DataTableColumn<RowItem>[] = [
      {
        key: 'name',
        label: 'Name',
        sortable: true,
        headerRender: () => <span data-testid="custom-name-hdr">Item Name</span>,
        render: (r) => r.name,
      },
      { key: 'status', label: 'Status', render: (r) => r.status },
    ]

    function ExpandHarness() {
      const [expanded, setExpanded] = useState<DataTableRowKey[]>([])
      return (
        <AppDataTable
          columns={sortableColumns}
          rows={ROWS}
          rowKey={(r) => r.id}
          renderMobileCard={(r) => <div>{r.name}</div>}
          mobileCardsTestId="exp-mobile"
          onRowClick={onRowClick}
          isRowActive={(r) => r.id === '2'}
          sort={{ key: 'name', direction: 'asc' }}
          onSortChange={onSortChange}
          expandable={{
            expandedRowKeys: expanded,
            onExpandedRowKeysChange: setExpanded,
            isRowExpandable: (r) => r.id !== '3',
            renderExpandedRow: (r) => <div data-testid={`detail-${r.id}`}>Details for {r.name}</div>,
            expandLabel: (r) => `Expand ${r.name}`,
            collapseLabel: (r) => `Collapse ${r.name}`,
          }}
        />
      )
    }

    render(
      <WorkbenchUiProvider>
        <ExpandHarness />
      </WorkbenchUiProvider>,
    )
    const table = screen.getByRole('table')

    // Sortable column has aria-sort="ascending" and custom headerRender (uses sr-only hint instead of aria-description)
    const nameHeader = within(table).getByTestId('custom-name-hdr').closest('th')
    expect(nameHeader).toHaveAttribute('aria-sort', 'ascending')
    const sortBtn = within(table).getByRole('button', { name: /Item Name/ })
    expect(sortBtn).not.toHaveAttribute('aria-description')
    fireEvent.click(sortBtn)
    expect(onSortChange).toHaveBeenCalledWith('name', 'desc')

    // Row 2 has active highlight attribute
    const dataRows = within(table).getAllByRole('row')
    expect(dataRows[2]).toHaveAttribute('data-active', 'true')

    // Row 3 is not expandable; Row 1 expands cleanly without triggering onRowClick
    expect(within(table).queryByRole('button', { name: 'Expand Gamma' })).toBeNull()
    const expandAlpha = within(table).getByRole('button', { name: 'Expand Alpha' })
    expect(expandAlpha).toHaveAttribute('aria-expanded', 'false')
    fireEvent.click(expandAlpha)
    expect(onRowClick).not.toHaveBeenCalled()
    expect(screen.getByTestId('detail-1')).toHaveTextContent('Details for Alpha')
    expect(within(table).getByRole('button', { name: 'Collapse Alpha' })).toHaveAttribute('aria-expanded', 'true')

    const expandedCell = screen.getByTestId('detail-1').closest('td')
    expect(expandedCell).toHaveAttribute('colspan', '3')
  })
})
