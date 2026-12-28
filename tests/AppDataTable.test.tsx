import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { AppDataTable, type DataTableColumn } from '../src/index.js'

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

  it('slices client pagination, applies row class/data attributes, and handles row clicks with index', () => {
    const onRowClick = vi.fn()
    const onPageChange = vi.fn()

    render(
      <AppDataTable
        columns={COLUMNS}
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

    expect(screen.getByTestId('items-mobile-cards')).toHaveTextContent('Mobile Alpha')
    expect(screen.getByTestId('items-mobile-cards')).not.toHaveTextContent('Mobile Gamma')

    const rows = screen.getAllByRole('row')
    // 1 header row + 2 data rows
    expect(rows).toHaveLength(3)
    expect(rows[2]).toHaveClass('row-paused')
    expect(rows[2]).toHaveAttribute('data-row-id', '2')
    expect(rows[2]).toHaveAttribute('data-status', 'paused')

    fireEvent.click(rows[2])
    expect(onRowClick).toHaveBeenCalledWith(ROWS[1], 1)
  })
})
