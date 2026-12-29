import { fireEvent, render, screen, within } from '@testing-library/react'
import { Pencil, Trash2 } from 'lucide-react'
import { describe, expect, it, vi } from 'vitest'
import {
  AppDataTable,
  AppFloatingBatchBar,
  AppItemActionsMenu,
  AppRefreshActions,
  AppRowActions,
  Button,
  WorkbenchUiProvider,
  useAppDataTableCompact,
  type DataTableColumn,
} from '../src/index.js'

interface DemoRow {
  id: string
  name: string
}

function CompactProbe({ label }: { label: string }) {
  const compact = useAppDataTableCompact()
  return <span data-testid={`compact-${label}`}>{compact ? 'compact' : 'table'}</span>
}

describe('AppDataTableDisplayContext & AppRowActions', () => {
  it('provides compact=true in mobile cards and switches icon row actions to text labels', () => {
    const onEdit = vi.fn()
    const onDelete = vi.fn()
    const onArchive = vi.fn()
    const onRowClick = vi.fn()

    const rows: DemoRow[] = [{ id: '1', name: 'Node A' }]
    const makeActions = () => [
      { key: 'edit', label: 'Edit', icon: <Pencil className="h-3.5 w-3.5" />, onClick: onEdit },
      {
        key: 'delete',
        label: 'Delete',
        icon: <Trash2 className="h-3.5 w-3.5" />,
        destructive: true,
        onClick: onDelete,
      },
      { key: 'archive', label: 'Archive', onClick: onArchive },
    ]

    const columns: DataTableColumn<DemoRow>[] = [
      { key: 'name', label: 'Name', render: (r) => r.name },
      {
        key: 'ctx',
        label: 'Context',
        render: () => <CompactProbe label="desktop" />,
      },
      {
        key: 'actions',
        label: 'Actions',
        render: () => <AppRowActions variant="icon" maxVisible={2} actions={makeActions()} />,
      },
    ]

    const renderTable = (viewMode: 'table' | 'cards') => (
      <WorkbenchUiProvider>
        <AppDataTable
          viewMode={viewMode}
          columns={columns}
          rows={rows}
          rowKey={(r) => r.id}
          onRowClick={onRowClick}
          mobileCardsTestId="demo-mobile-cards"
          renderMobileCard={(r) => (
            <div>
              <span>{r.name}</span>
              <CompactProbe label="mobile" />
              <AppRowActions variant="icon" maxVisible={2} actions={makeActions()} />
            </div>
          )}
        />
      </WorkbenchUiProvider>
    )

    const { rerender } = render(renderTable('table'))
    expect(screen.getByTestId('compact-desktop')).toHaveTextContent('table')
    expect(screen.queryByTestId('demo-mobile-cards')).toBeNull()

    // Desktop table renders icon-only button with aria-label and stops propagation to onRowClick
    const table = screen.getByRole('table')
    const desktopEditBtn = within(table).getByRole('button', { name: 'Edit' })
    expect(desktopEditBtn).toHaveTextContent('')
    fireEvent.click(desktopEditBtn)
    expect(onEdit).toHaveBeenCalledTimes(1)
    expect(onRowClick).not.toHaveBeenCalled()

    // Overflow button is rendered for the 3rd action
    expect(within(table).getByRole('button', { name: 'More actions' })).toBeInTheDocument()

    // Mobile cards render text labels instead of icon-only buttons and do NOT mount desktop table
    rerender(renderTable('cards'))
    expect(screen.queryByRole('table')).toBeNull()
    expect(screen.getByTestId('compact-mobile')).toHaveTextContent('compact')
    const mobile = screen.getByTestId('demo-mobile-cards')
    const mobileEditBtn = within(mobile).getByRole('button', { name: 'Edit' })
    expect(mobileEditBtn).toHaveTextContent('Edit')
    fireEvent.click(mobileEditBtn)
    expect(onEdit).toHaveBeenCalledTimes(2)
  })
})

describe('AppFloatingBatchBar', () => {
  it('renders selection status, actions, clear control, and hides when visible=false', () => {
    const onApprove = vi.fn()
    const onExport = vi.fn()
    const onDelete = vi.fn()
    const onClear = vi.fn()

    const { rerender } = render(
      <WorkbenchUiProvider>
        <AppFloatingBatchBar
          data-testid="batch-bar"
          selectionLabel="3 items selected"
          scopeNote="Current page only"
          primaryAction={{ label: 'Approve', onClick: onApprove }}
          secondaryActions={[{ key: 'export', label: 'Export', onClick: onExport }]}
          alternateActions={[{ key: 'delete', label: 'Delete all', destructive: true, onSelect: onDelete }]}
          onClear={onClear}
        />
      </WorkbenchUiProvider>,
    )

    expect(screen.getByTestId('batch-bar')).toBeInTheDocument()
    expect(screen.getByRole('group', { name: '3 items selected' })).toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent('3 items selected')
    expect(screen.getByText('Current page only')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Approve' }))
    expect(onApprove).toHaveBeenCalledTimes(1)

    fireEvent.click(screen.getByRole('button', { name: 'Export' }))
    expect(onExport).toHaveBeenCalledTimes(1)

    expect(screen.getByRole('button', { name: 'More actions' })).toHaveAttribute('aria-haspopup', 'menu')

    fireEvent.click(screen.getByRole('button', { name: 'Clear selection' }))
    expect(onClear).toHaveBeenCalledTimes(1)

    rerender(
      <WorkbenchUiProvider>
        <AppFloatingBatchBar visible={false} selectionLabel="0 selected" onClear={onClear} />
      </WorkbenchUiProvider>,
    )
    expect(screen.queryByRole('group')).not.toBeInTheDocument()
  })
})

describe('AppItemActionsMenu', () => {
  it('renders accessible kebab menu trigger with 44px touch target classes', () => {
    const onDelete = vi.fn()
    render(
      <WorkbenchUiProvider>
        <AppItemActionsMenu
          menuAriaLabel="Card actions"
          items={[
            { key: 'edit', label: 'Edit', onSelect: vi.fn() },
            { key: 'delete', label: 'Delete', destructive: true, onSelect: onDelete },
          ]}
        />
      </WorkbenchUiProvider>,
    )

    const trigger = screen.getByRole('button', { name: 'Card actions' })
    expect(trigger).toHaveAttribute('aria-haspopup', 'menu')
    expect(trigger).toHaveClass('min-h-11', 'min-w-11')
  })
})

describe('AppRefreshActions', () => {
  it('renders controls, refresh button, primaryAction, and independent status rows', () => {
    const onRefresh = vi.fn()
    const { rerender } = render(
      <WorkbenchUiProvider>
        <AppRefreshActions
          loading={false}
          onRefresh={onRefresh}
          controls={<span data-testid="range-control">Last 24h</span>}
          primaryAction={<Button type="button">Create</Button>}
        />
      </WorkbenchUiProvider>,
    )

    expect(screen.getByTestId('range-control')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Create' })).toBeInTheDocument()
    expect(screen.queryByRole('status')).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Refresh' }))
    expect(onRefresh).toHaveBeenCalledTimes(1)

    rerender(
      <WorkbenchUiProvider>
        <AppRefreshActions loading pending onRefresh={onRefresh} />
      </WorkbenchUiProvider>,
    )
    expect(screen.getByRole('button', { name: 'Refresh' })).toBeDisabled()
    expect(screen.getByRole('status')).toHaveTextContent('Refreshing...')

    rerender(
      <WorkbenchUiProvider>
        <AppRefreshActions loading={false} degraded onRefresh={onRefresh} />
      </WorkbenchUiProvider>,
    )
    expect(screen.getByRole('status')).toHaveTextContent('Showing cached data; refresh failed')

    rerender(
      <WorkbenchUiProvider>
        <AppRefreshActions loading={false} statusText="Updated 2m ago" onRefresh={onRefresh} />
      </WorkbenchUiProvider>,
    )
    expect(screen.getByRole('status')).toHaveTextContent('Updated 2m ago')
  })
})
