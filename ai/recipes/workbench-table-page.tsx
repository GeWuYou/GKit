/**
 * @recipe-title Operational Workbench Table Page
 * @recipe-summary Standard list view with AppResponsivePage, AppAdaptivePageHeader, AppRefreshActions, AppListPanel, AppDataTable, AppPagination, and AppFloatingBatchBar.
 */
import { useState } from 'react'
import {
  AppDataTable,
  AppFloatingBatchBar,
  AppListPanel,
  AppRefreshActions,
  type DataTableColumn,
  type DataTableRowKey,
} from '@gewuyou/gkit-ui/data'
import {
  AppAdaptivePageHeader,
  AppPagination,
  AppResponsivePage,
  Badge,
  Button,
  EmptyState,
} from '@gewuyou/gkit-ui/primitives'

interface DemoRow {
  readonly id: string
  readonly name: string
  readonly status: 'ready' | 'paused'
}

const DEMO_ROWS: readonly DemoRow[] = [
  { id: 'row-1', name: 'Primary Pipeline', status: 'ready' },
  { id: 'row-2', name: 'Nightly Archive', status: 'paused' },
]

const COLUMNS: readonly DataTableColumn<DemoRow>[] = [
  { key: 'name', label: 'Name', render: (row) => row.name },
  {
    key: 'status',
    label: 'Status',
    render: (row) => <Badge variant={row.status === 'ready' ? 'success' : 'neutral'}>{row.status}</Badge>,
  },
]

export function WorkbenchTablePageRecipe() {
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(20)
  const [selectedKeys, setSelectedKeys] = useState<DataTableRowKey[]>([])

  return (
    <AppResponsivePage measure="wide">
      <AppAdaptivePageHeader
        title="Jobs"
        description="Operational records backed by a single desktop table and mobile card definition."
        primaryActions={
          <AppRefreshActions
            loading={false}
            onRefresh={() => undefined}
            primaryAction={<Button size="sm">New Job</Button>}
          />
        }
      />

      <AppListPanel
        footer={
          <AppPagination
            page={page}
            pageSize={pageSize}
            total={DEMO_ROWS.length}
            onPageChange={setPage}
            onPageSizeChange={(next) => {
              setPageSize(next)
              setPage(1)
            }}
          />
        }
      >
        <AppDataTable
          columns={COLUMNS}
          rows={DEMO_ROWS}
          rowKey={(row) => row.id}
          mobileCardsTestId="jobs-mobile-cards"
          selection={{
            selectedKeys,
            onSelectionChange: setSelectedKeys,
          }}
          empty={<EmptyState title="No jobs yet" description="Create a job to get started." />}
          renderMobileCard={(row) => (
            <div className="p-3">
              <div className="font-medium">{row.name}</div>
              <div className="text-xs text-[var(--app-fg-muted)]">{row.status}</div>
            </div>
          )}
        />
      </AppListPanel>

      <AppFloatingBatchBar
        visible={selectedKeys.length > 0}
        selectionLabel={`${selectedKeys.length} selected`}
        primaryAction={{ label: 'Pause selected', onClick: () => setSelectedKeys([]) }}
        onClear={() => setSelectedKeys([])}
      />
    </AppResponsivePage>
  )
}
