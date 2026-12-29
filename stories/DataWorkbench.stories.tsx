import { useState } from 'react'
import type { Meta, StoryObj } from '@storybook/react'
import { Inbox, LayoutDashboard, Settings } from 'lucide-react'
import {
  AppDataTable,
  AppFloatingBatchDock,
  AppWorkbenchShell,
  Badge,
  Button,
  EmptyState,
  Skeleton,
  WorkbenchTabStrip,
  useDeferredPending,
  useWorkbenchTabs,
  type DataTableColumn,
  type DataTableRowKey,
} from '../src/index.js'

const meta: Meta = {
  title: 'GKit/DataWorkbench',
}

export default meta

interface DemoRecord {
  id: string
  name: string
  status: 'ready' | 'queued'
}

const DEMO_ROWS: DemoRecord[] = [
  { id: 'r1', name: 'Pipeline Alpha', status: 'ready' },
  { id: 'r2', name: 'Pipeline Beta', status: 'queued' },
  { id: 'r3', name: 'Pipeline Gamma', status: 'ready' },
  { id: 'r4', name: 'Pipeline Delta', status: 'queued' },
]

const COLUMNS: DataTableColumn<DemoRecord>[] = [
  { key: 'name', label: 'Name', sortable: true, required: true, render: (r) => r.name },
  {
    key: 'status',
    label: 'Status',
    render: (r) => <Badge variant={r.status === 'ready' ? 'success' : 'warning'}>{r.status}</Badge>,
  },
]

function DataWorkbenchShowcase() {
  const [selected, setSelected] = useState<DataTableRowKey[]>([])
  const [page, setPage] = useState(1)
  const [loading, setLoading] = useState(false)
  const showSkeleton = useDeferredPending(loading, { delayMs: 0, minVisibleMs: 120 })
  const tabs = useWorkbenchTabs({
    homeTab: { id: 'overview', path: '/', label: 'Overview', pinned: true },
    initialTabs: [
      { id: 'overview', path: '/', label: 'Overview', pinned: true },
      { id: 'settings', path: '/settings', label: 'Settings' },
    ],
  })

  return (
    <AppWorkbenchShell
      pathname="/"
      pageTitle="Workbench QA Stage"
      brand={<span className="font-semibold text-sm text-[var(--app-fg)]">GKit Demo</span>}
      navGroups={[
        {
          title: 'Workspace',
          items: [
            { id: 'overview', to: '/', label: 'Overview', icon: LayoutDashboard, exact: true, mobilePrimary: true },
            { id: 'settings', to: '/settings', label: 'Settings', icon: Settings, mobilePrimary: true },
          ],
        },
      ]}
      tabStrip={
        <WorkbenchTabStrip
          tabs={tabs.tabs.map((t) => ({ id: t.id, label: t.label, pinned: t.pinned }))}
          activeId={tabs.activeId}
          onSelect={tabs.focusTab}
          onClose={tabs.closeTab}
        />
      }
    >
      <div className="space-y-6">
        <div className="flex flex-wrap items-center gap-2">
          <Button
            data-testid="qa-toggle-loading"
            size="sm"
            variant="outline"
            onClick={() => setLoading((prev) => !prev)}
          >
            Toggle Loading
          </Button>
        </div>

        <section className="app-surface-card p-4" data-testid="qa-skeleton-stage">
          {showSkeleton ? (
            <div className="space-y-2">
              <Skeleton className="h-8 w-full" />
              <Skeleton className="h-8 w-2/3" />
            </div>
          ) : (
            <div data-testid="qa-loaded-content" className="text-sm text-[var(--app-fg)]">
              Loaded content ready
            </div>
          )}
        </section>

        <section className="app-surface-card overflow-hidden">
          <AppDataTable
            columns={COLUMNS}
            rows={DEMO_ROWS}
            rowKey={(r) => r.id}
            mobileCardsTestId="qa-mobile-cards"
            renderMobileCard={(r, _i, ctx) => (
              <div className="app-surface-card p-3 flex items-center justify-between gap-2">
                <span className="font-medium text-sm">{r.name}</span>
                <Button size="sm" variant="outline" onClick={() => ctx.toggleSelected()}>
                  {ctx.checked ? 'Selected' : 'Select'}
                </Button>
              </div>
            )}
            selection={{
              selectedKeys: selected,
              onSelectionChange: setSelected,
            }}
            pagination={{
              mode: 'client',
              page,
              pageSize: 2,
              onPageChange: setPage,
            }}
          />
          <AppFloatingBatchDock
            selectedCount={selected.length}
            selectionLabel={`${selected.length} selected`}
            onClear={() => setSelected([])}
          />
        </section>

        <section
          data-testid="qa-empty-container"
          className="app-surface-card flex min-h-56 w-full items-center justify-center p-6"
        >
          <EmptyState
            icon={Inbox}
            title="Nothing queued"
            description="New items will appear here automatically."
            className="w-full"
          />
        </section>
      </div>
    </AppWorkbenchShell>
  )
}

export const Default: StoryObj = {
  render: () => <DataWorkbenchShowcase />,
}
