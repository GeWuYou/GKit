import { useState } from 'react'
import type { Meta, StoryObj } from '@storybook/react'
import { Edit, Layers, Play, Sparkles, Trash2 } from 'lucide-react'
import {
  ActivityQueueDrawer,
  AppActionMenu,
  AppAdaptiveFilterToolbar,
  AppAdaptivePageHeader,
  AppCombobox,
  AppConflictBanner,
  AppConnectionStatusBadge,
  AppContextMenu,
  AppDateRangePicker,
  AppDraftToolbar,
  AppInlineEditInput,
  AppOverflowText,
  AppReleaseUpdateDialog,
  AppResizableTextarea,
  AppSplitWorkbenchShell,
  AppTimeInput,
  Badge,
  Button,
  MENU_GROUPS,
  NumberScrubberInput,
  ViewModeToggle,
  useTouchLongPressContextMenu,
  type ActivityJobItem,
  type AdaptiveFilterField,
  type AdaptiveFilterValue,
  type ComboboxOption,
  type DateRangeValue,
  type MenuAction,
  type ViewMode,
} from '../src/index.js'

const meta: Meta = {
  title: 'GKit/ProWorkbenchV7',
}

export default meta

const FILTER_FIELDS_BASE = [
  {
    key: 'status',
    label: 'Status',
    group: 'Workflow',
    priority: 100,
    control: 'select' as const,
    options: [
      { value: 'active', label: 'Active' },
      { value: 'queued', label: 'Queued' },
      { value: 'paused', label: 'Paused' },
    ],
  },
  {
    key: 'owner',
    label: 'Owner',
    group: 'Workflow',
    priority: 90,
    control: 'select' as const,
    options: [
      { value: 'alice', label: 'Alice' },
      { value: 'bob', label: 'Bob' },
      { value: 'carol', label: 'Carol' },
    ],
  },
  {
    key: 'region',
    label: 'Region',
    group: 'Infra',
    priority: 80,
    control: 'select' as const,
    options: [
      { value: 'us-east', label: 'US East' },
      { value: 'eu-west', label: 'EU West' },
    ],
  },
  {
    key: 'priority',
    label: 'Priority',
    group: 'Workflow',
    priority: 70,
    control: 'select' as const,
    options: [
      { value: 'high', label: 'High' },
      { value: 'normal', label: 'Normal' },
    ],
  },
  {
    key: 'env',
    label: 'Environment',
    group: 'Infra',
    priority: 60,
    control: 'select' as const,
    options: [
      { value: 'prod', label: 'Production' },
      { value: 'staging', label: 'Staging' },
    ],
  },
  {
    key: 'tag',
    label: 'Tag',
    group: 'Metadata',
    priority: 50,
    control: 'text' as const,
    placeholder: 'Filter by tag...',
  },
] as const

const COMBOBOX_OPTIONS: ComboboxOption[] = [
  { value: 'alpha', label: 'Alpha Pipeline', description: 'Primary integration runner' },
  { value: 'beta', label: 'Beta Pipeline', description: 'Staging verification runner' },
  { value: 'gamma', label: 'Gamma Pipeline', description: 'Canary release runner' },
  { value: 'delta', label: 'Delta Pipeline', description: 'Nightly soak runner' },
]

const DEMO_JOBS: ActivityJobItem[] = [
  {
    id: 'job-1',
    title: 'Build Release Bundle',
    subtitle: 'v0.7.0 ESM + types',
    status: 'running',
    progress: 68,
    logs: ['[00:01] Compiling TypeScript declarations...', '[00:04] Copying token stylesheets...'],
  },
  {
    id: 'job-2',
    title: 'Verify Contrast Matrix',
    status: 'succeeded',
    progress: 100,
    logs: ['All 16 semantic pairs passed WCAG AA >= 4.5:1'],
  },
]

const SAMPLE_RELEASE_NOTES = [
  '## Highlights',
  '- Added **Adaptive Filter v2** and [Pro Workbench Docs](https://example.com/docs/v07) with [API Guide](https://example.com/api).',
  '- See migration notes at https://example.com/migration/v07.',
  ...Array.from({ length: 14 }, (_, i) => `- Improvement #${i + 1}: refined keyboard focus management.`),
].join('\n')

function ProWorkbenchV7Showcase() {
  const [search, setSearch] = useState('')
  const [filterValues, setFilterValues] = useState<Record<string, AdaptiveFilterValue>>({
    status: 'active',
    owner: '',
    region: 'us-east',
    priority: '',
    env: '',
    tag: '',
  })
  const [comboValue, setComboValue] = useState('alpha')
  const [dateRange, setDateRange] = useState<DateRangeValue>({ start: '2026-04-01', end: '2026-04-12' })
  const [timeVal, setTimeVal] = useState('14:30')
  const [inlineLabel, setInlineLabel] = useState('Release Pipeline Alpha')
  const [scalePct, setScalePct] = useState(100)
  const [viewMode, setViewMode] = useState<ViewMode>('split')
  const [showConflict, setShowConflict] = useState(true)
  const [releaseOpen, setReleaseOpen] = useState(false)
  const [queueOpen, setQueueOpen] = useState(false)
  const [notes, setNotes] = useState('Keyboard resizable notes area')
  const contextMenu = useTouchLongPressContextMenu<string>()

  const fields: AdaptiveFilterField[] = FILTER_FIELDS_BASE.map((f) => ({
    ...f,
    value: filterValues[f.key] ?? '',
    reset: '',
  }))

  const menuActions: MenuAction[] = [
    {
      key: 'run',
      group: MENU_GROUPS.primary,
      order: 10,
      label: 'Run pipeline',
      icon: <Play className="h-3.5 w-3.5" />,
      onSelect: () => {},
    },
    {
      key: 'rename',
      group: MENU_GROUPS.edit,
      order: 10,
      label: 'Rename',
      icon: <Edit className="h-3.5 w-3.5" />,
      onSelect: () => {},
    },
    {
      key: 'delete',
      group: MENU_GROUPS.danger,
      order: 90,
      label: 'Delete',
      destructive: true,
      icon: <Trash2 className="h-3.5 w-3.5" />,
      onSelect: () => {},
    },
  ]

  return (
    <div className="h-[780px] w-full bg-[var(--app-bg)] p-3">
      <AppSplitWorkbenchShell
        className="h-full rounded-xl border border-[var(--app-border)]"
        defaultLeftSize={240}
        defaultRightSize={280}
        header={
          <div className="px-4 py-2.5">
            <AppAdaptivePageHeader
              title="Pro Workbench v0.7"
              description="Resizable split layout, adaptive filters, combobox, and release tooling."
              primaryActions={
                <div className="flex items-center gap-2">
                  <Button
                    data-testid="qa-open-release-dialog"
                    size="sm"
                    variant="outline"
                    onClick={() => setReleaseOpen(true)}
                  >
                    <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Updates</span>
                  </Button>
                  <Button data-testid="qa-open-queue" size="sm" onClick={() => setQueueOpen(true)}>
                    <Layers className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Queue</span>
                  </Button>
                </div>
              }
              secondaryActions={[
                { key: 'export', label: 'Export config', onSelect: () => {} },
                { key: 'audit', label: 'Audit tokens', onSelect: () => {} },
              ]}
            />
          </div>
        }
        leftRail={
          <div className="space-y-3 p-3" data-testid="qa-left-rail">
            <div className="text-xs font-semibold uppercase tracking-wide text-[var(--app-fg-muted)]">
              Inspector Inputs
            </div>
            <AppCombobox
              options={COMBOBOX_OPTIONS}
              value={comboValue}
              onValueChange={setComboValue}
              placeholder="Select pipeline..."
              ariaLabel="Pipeline selector"
            />
            <NumberScrubberInput
              label="Scale"
              value={scalePct}
              onChange={setScalePct}
              min={25}
              max={400}
              step={5}
              unit="%"
            />
            <AppTimeInput
              value={timeVal}
              onValueChange={setTimeVal}
              timeZone="UTC"
              showLocalPreview
              ariaLabel="Schedule time"
            />
            <AppDateRangePicker value={dateRange} onValueChange={setDateRange} ariaLabel="Schedule window" />
          </div>
        }
        rightInspector={
          <div className="space-y-2 p-3 text-xs text-[var(--app-fg-muted)]" data-testid="qa-right-inspector">
            <div className="font-semibold text-[var(--app-fg)]">Selection Summary</div>
            <div>Pipeline: {comboValue || 'None'}</div>
            <div>Label: {inlineLabel}</div>
            <div>Scale: {scalePct}%</div>
            <div>Time (UTC): {timeVal}</div>
          </div>
        }
      >
        <div className="space-y-4 p-4" data-testid="qa-split-stage">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <ViewModeToggle value={viewMode} onValueChange={setViewMode} ariaLabel="View mode" />
            <div className="flex flex-wrap items-center gap-2">
              <AppDraftToolbar
                isDirty={showConflict}
                canUndo
                canRedo={false}
                onUndo={() => {}}
                onRedo={() => {}}
                onDiscard={() => setShowConflict(false)}
                onSave={() => setShowConflict(false)}
              />
              <AppConnectionStatusBadge status="connected" label="Live" tooltip="SSE stream connected" />
              <AppActionMenu actions={menuActions} label="Item actions">
                <Button size="sm" variant="outline">
                  Item actions
                </Button>
              </AppActionMenu>
            </div>
          </div>

          {showConflict && (
            <AppConflictBanner
              onKeepLocal={() => setShowConflict(false)}
              onReloadSource={() => setShowConflict(false)}
            />
          )}

          <div data-testid="qa-adaptive-filter-wrap">
            <AppAdaptiveFilterToolbar
              label="Workbench filters"
              searchValue={search}
              onSearchChange={setSearch}
              fields={fields}
              maxInline={2}
              onFieldChange={(key, value) => setFilterValues((prev) => ({ ...prev, [key]: value }))}
              onResetAll={() => setFilterValues({ status: '', owner: '', region: '', priority: '', env: '', tag: '' })}
            />
          </div>

          <div
            {...contextMenu.getTriggerProps('card-1')}
            className="app-surface-card space-y-2 p-3"
            data-testid="qa-context-card"
          >
            <div className="flex items-center justify-between gap-2">
              <AppOverflowText className="max-w-[220px] text-sm font-medium text-[var(--app-fg)]">
                Very long workspace asset title that truncates cleanly and exposes a tooltip only when overflowing
              </AppOverflowText>
              <Badge variant="primary">{viewMode}</Badge>
            </div>
            <AppInlineEditInput value={inlineLabel} onCommit={setInlineLabel} ariaLabel="Inline pipeline label" />
            <AppResizableTextarea
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              aria-label="Workbench notes"
              minHeight={72}
              maxHeight={220}
            />
          </div>
          <AppContextMenu menu={contextMenu.menu} onClose={contextMenu.close} actions={menuActions} label="Card menu" />
        </div>
      </AppSplitWorkbenchShell>

      <AppReleaseUpdateDialog
        open={releaseOpen}
        onOpenChange={setReleaseOpen}
        currentVersion="0.6.0"
        latestVersion="0.7.0"
        commit="fd4ffb2c9a"
        status="available"
        manifestVerified
        releaseNotes={SAMPLE_RELEASE_NOTES}
        releaseUrl="https://example.com/releases/v0.7.0"
        assetSha256="e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855"
        onCheckNow={() => {}}
        onApplyNow={() => {}}
      />

      <ActivityQueueDrawer open={queueOpen} onOpenChange={setQueueOpen} items={DEMO_JOBS} />
    </div>
  )
}

export const Default: StoryObj = {
  render: () => <ProWorkbenchV7Showcase />,
}
