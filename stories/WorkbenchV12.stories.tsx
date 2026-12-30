import { useMemo, useState } from 'react'
import type { Meta, StoryObj } from '@storybook/react'
import {
  AppDataTable,
  AppDateTimeRangePicker,
  AppNumericInput,
  AppPersonalizationDrawer,
  AppTableColumnSettings,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  MENU_GROUPS,
  PageHeader,
  WorkbenchTabStrip,
  createPersonalizationController,
  sortRowsByAccessor,
  useTableColumnSettings,
  type AppDataTableSort,
  type DataTableColumn,
  type DateTimeRangePreset,
  type DateTimeRangeValue,
  type PersonalizationPreset,
  type WorkbenchTabItem,
} from '../src/index.js'

const meta: Meta = {
  title: 'GKit/WorkbenchV12',
}

export default meta

interface AuditEventRow {
  readonly id: string
  readonly time: string
  readonly category: string
  readonly action: string
  readonly result: string
  readonly actor: string
  readonly resource: string
  readonly ip: string
  readonly requestId: string
  readonly summary: string
}

const AUDIT_ROWS: readonly AuditEventRow[] = [
  {
    id: 'evt-3',
    time: '2026-04-05 12:30',
    category: 'System',
    action: 'update',
    result: 'ok',
    actor: 'alice',
    resource: 'cluster-a',
    ip: '10.0.0.12',
    requestId: 'req-003',
    summary: 'Applied release v0.12.0',
  },
  {
    id: 'evt-2',
    time: '2026-04-05 11:15',
    category: 'Access',
    action: 'grant',
    result: 'ok',
    actor: 'bob',
    resource: 'queue-main',
    ip: '10.0.0.18',
    requestId: 'req-002',
    summary: 'Granted reviewer role',
  },
  {
    id: 'evt-1',
    time: '2026-04-05 09:05',
    category: 'Policy',
    action: 'sync',
    result: 'warn',
    actor: 'carol',
    resource: 'repo-core',
    ip: '10.0.0.21',
    requestId: 'req-001',
    summary: 'Synced branch protection',
  },
]

const AUDIT_COLUMNS: readonly DataTableColumn<AuditEventRow>[] = [
  { key: 'time', label: 'Time', pinned: true, sortable: true, defaultSortDirection: 'desc', render: (r) => r.time },
  { key: 'category', label: 'Category', sortable: true, render: (r) => r.category },
  { key: 'action', label: 'Action', render: (r) => r.action },
  { key: 'result', label: 'Result', render: (r) => r.result },
  { key: 'actor', label: 'Actor', sortable: true, render: (r) => r.actor },
  { key: 'resource', label: 'Resource', render: (r) => r.resource },
  { key: 'ip', label: 'IP Address', render: (r) => r.ip },
  { key: 'requestId', label: 'Request ID', render: (r) => r.requestId },
  { key: 'summary', label: 'Summary & Metadata', render: (r) => r.summary },
]

const DEFAULT_SORT: AppDataTableSort = { key: 'time', direction: 'desc' }

const RANGE_PRESETS: readonly DateTimeRangePreset[] = [
  {
    key: 'last-24h',
    label: 'Last 24 hours',
    range: (mode) => ({
      start: '2026-04-04T12:00:00.000Z',
      end: '2026-04-05T12:00:00.000Z',
      mode,
    }),
  },
  {
    key: 'last-7d',
    label: 'Last 7 days',
    range: (mode) => ({
      start: '2026-03-29T12:00:00.000Z',
      end: '2026-04-05T12:00:00.000Z',
      mode,
    }),
  },
]

const DEMO_PRESETS: readonly PersonalizationPreset<'cobalt' | 'emerald'>[] = [
  { id: 'cobalt', label: 'Cobalt', lightAccent: '#2563eb', darkAccent: '#60a5fa' },
  { id: 'emerald', label: 'Emerald', lightAccent: '#059669', darkAccent: '#34d399' },
]

function WorkbenchV12Demo() {
  const [sort, setSort] = useState<AppDataTableSort | null>(DEFAULT_SORT)
  const [rowAction, setRowAction] = useState('none')
  const [range, setRange] = useState<DateTimeRangeValue>({ start: null, end: null, mode: 'utc' })
  const [retryCount, setRetryCount] = useState(3)
  const [drawerOpen, setDrawerOpen] = useState(false)
  const [activeTabId, setActiveTabId] = useState('queues')
  const [tabAction, setTabAction] = useState('none')
  const [tabs, setTabs] = useState<WorkbenchTabItem[]>([
    { id: 'home', label: 'Overview', pinned: true, pinnable: false, closable: false },
    { id: 'queues', label: 'Queues', closable: true },
    { id: 'events', label: 'Events', closable: true },
  ])

  const controller = useMemo(
    () => createPersonalizationController({ presets: DEMO_PRESETS, defaultPresetId: 'cobalt', storage: null }),
    [],
  )

  const colSettings = useTableColumnSettings('gkit-v12-audit', AUDIT_COLUMNS)

  const sortedRows = useMemo(
    () =>
      sortRowsByAccessor(AUDIT_ROWS, sort, {
        time: (r) => r.time,
        category: (r) => r.category,
        actor: (r) => r.actor,
      }),
    [sort],
  )

  return (
    <div className="space-y-6 p-6">
      <PageHeader
        title="GKit v0.12.0 Workbench UX Overhaul"
        description="Scrollable column settings, compact popover DateTimeRangePicker, tri-state sorting, row and tab context menus, AppNumericInput, and AppPersonalizationDrawer."
        actions={
          <Button type="button" size="sm" variant="outline" onClick={() => setDrawerOpen(true)}>
            Personalization
          </Button>
        }
      />

      <Card>
        <CardHeader>
          <CardTitle>Tab Strip Context Menu & Compact Toolbar</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <WorkbenchTabStrip
              testId="qa-v12-tabs"
              tabs={tabs}
              activeId={activeTabId}
              showInlinePinButton={false}
              onSelect={setActiveTabId}
              onRefresh={(id) => setTabAction(`refresh:${id}`)}
              onTogglePin={(id) => {
                setTabs((prev) => prev.map((t) => (t.id === id ? { ...t, pinned: !t.pinned } : t)))
                setTabAction(`pin:${id}`)
              }}
              onClose={(id) => {
                setTabs((prev) => prev.filter((t) => t.id !== id))
                setTabAction(`close:${id}`)
              }}
            />
            <span data-testid="qa-v12-tab-status" className="text-xs text-[var(--app-fg-muted)]">
              {tabAction}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div data-testid="qa-v12-range-wrap">
              <AppDateTimeRangePicker
                value={range}
                onValueChange={setRange}
                presets={RANGE_PRESETS}
                defaultMode="utc"
              />
            </div>
            <div className="w-28">
              <AppNumericInput
                aria-label="Retry limit"
                value={retryCount}
                min={1}
                max={20}
                integer
                onValueChange={setRetryCount}
              />
            </div>
            <AppTableColumnSettings controller={colSettings} />
            <span data-testid="qa-v12-range-status" className="text-xs text-[var(--app-fg-muted)]">
              {range.start ? `${range.start}..${range.end}` : 'empty'}
            </span>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Audit Table (9 Columns, Tri-State Sort, Row Context Menu)</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="flex items-center gap-4 text-xs text-[var(--app-fg-muted)]">
            <span data-testid="qa-v12-sort-status">{sort ? `${sort.key}:${sort.direction}` : 'none'}</span>
            <span data-testid="qa-v12-row-action">{rowAction}</span>
          </div>
          <AppDataTable
            columns={colSettings.visibleColumns}
            rows={sortedRows}
            rowKey={(r) => r.id}
            sort={sort}
            defaultSort={DEFAULT_SORT}
            sortCycle="tri-state"
            onSortModelChange={setSort}
            renderMobileCard={(r) => <div>{r.summary}</div>}
            mobileCardsTestId="qa-v12-mobile-cards"
            rowContextMenu={{
              label: (row) => `Actions for ${row.id}`,
              getActions: (row) => [
                {
                  key: 'inspect',
                  label: 'Inspect event',
                  group: MENU_GROUPS.primary,
                  order: 10,
                  onSelect: () => setRowAction(`inspect:${row.id}`),
                },
                {
                  key: 'copy',
                  label: 'Copy request ID',
                  group: MENU_GROUPS.share,
                  order: 10,
                  onSelect: () => setRowAction(`copy:${row.requestId}`),
                },
              ],
            }}
          />
        </CardContent>
      </Card>

      <AppPersonalizationDrawer
        open={drawerOpen}
        onOpenChange={setDrawerOpen}
        presets={DEMO_PRESETS}
        controller={controller}
      />
    </div>
  )
}

export const Default: StoryObj = {
  render: () => <WorkbenchV12Demo />,
}
