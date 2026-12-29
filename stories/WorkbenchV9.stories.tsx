import { useState } from 'react'
import type { Meta, StoryObj } from '@storybook/react'
import { Folder, FileText } from 'lucide-react'
import { AppCodeEditor, AppTextDiff } from '../src/editor/index.js'
import {
  AppDataTable,
  AppDropzone,
  AppExpandableContent,
  AppKeyValueEditor,
  AppMarkdown,
  AppMeter,
  AppNotificationDrawer,
  AppNotificationTrigger,
  AppRadioGroup,
  AppRefreshActions,
  AppSchemaForm,
  AppTableExportMenu,
  AppTreeView,
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  FormField,
  Input,
  PageHeader,
  type AppJsonSchema,
  type AppNotificationItem,
  type AppTreeNode,
  type DataTableColumn,
} from '../src/index.js'

const meta: Meta = {
  title: 'GKit/WorkbenchV9',
}

export default meta

const SAMPLE_SCHEMA: AppJsonSchema = {
  type: 'object',
  required: ['serviceName', 'concurrency'],
  properties: {
    serviceName: { type: 'string', title: 'Service name', placeholder: 'worker-core' },
    channel: { type: 'string', title: 'Release channel', enum: ['stable', 'beta', 'canary'] },
    concurrency: { type: 'integer', title: 'Worker concurrency', minimum: 1, maximum: 16 },
    autoRetry: { type: 'boolean', title: 'Auto retry failed tasks', description: 'Retries transient network errors.' },
    labels: { type: 'array', title: 'Labels', items: { type: 'string', placeholder: 'Add label...' } },
  },
}

const SAMPLE_TREE: AppTreeNode[] = [
  {
    id: 'workspace',
    label: 'workspace',
    icon: <Folder className="h-3.5 w-3.5" />,
    children: [
      {
        id: 'src',
        label: 'src',
        icon: <Folder className="h-3.5 w-3.5" />,
        children: [
          { id: 'editor', label: 'editor.tsx', icon: <FileText className="h-3.5 w-3.5" /> },
          { id: 'forms', label: 'forms.tsx', icon: <FileText className="h-3.5 w-3.5" /> },
        ],
      },
      { id: 'package', label: 'package.json', icon: <FileText className="h-3.5 w-3.5" /> },
    ],
  },
]

const SAMPLE_MARKDOWN = [
  '### Safe AST Markdown',
  '',
  'Supports **bold**, *italic*, ~~strikethrough~~, `inline code`, and [trusted links](https://example.com/docs).',
  '',
  '> Zero `dangerouslySetInnerHTML` — rendered strictly as React elements.',
  '',
  '| Component | Subpath | Status |',
  '| :--- | :--- | ---: |',
  '| AppCodeEditor | `./editor` | Ready |',
  '| AppTextDiff | `./editor` | Ready |',
  '',
  '```json',
  '{ "version": "0.9.0", "safe": true }',
  '```',
].join('\n')

const BEFORE_DIFF = [
  '{',
  '  "name": "@gewuyou/gkit-ui",',
  '  "version": "0.8.0",',
  '  "exports": {',
  '    ".": "./dist/index.js"',
  '  }',
  '}',
].join('\n')

const AFTER_DIFF = [
  '{',
  '  "name": "@gewuyou/gkit-ui",',
  '  "version": "0.9.0",',
  '  "exports": {',
  '    ".": "./dist/index.js",',
  '    "./editor": "./dist/editor/index.js"',
  '  }',
  '}',
].join('\n')

const EXPORT_ROWS = [
  { id: 'job-01', name: 'Build ESM', status: 'succeeded' },
  { id: 'job-02', name: 'Run Axe QA', status: 'running' },
]

function WorkbenchV9Showcase() {
  const [notifOpen, setNotifOpen] = useState(false)
  const [notifications, setNotifications] = useState<AppNotificationItem[]>(() => {
    const now = Date.now()
    return [
      {
        id: 'n-1',
        title: 'Build bundle ready',
        description: 'GKit v0.9.0 compiled cleanly with zero governance violations.',
        createdAt: now,
        read: false,
        category: 'Build',
        tone: 'success',
      },
      {
        id: 'n-2',
        title: 'Quota threshold reached',
        description: 'Storage meter crossed 80% warning threshold.',
        createdAt: now - 24 * 60 * 60 * 1000,
        read: false,
        category: 'Storage',
        tone: 'warning',
      },
      {
        id: 'n-3',
        title: 'Weekly digest archived',
        createdAt: now - 4 * 24 * 60 * 60 * 1000,
        read: true,
        category: 'System',
        tone: 'neutral',
      },
    ]
  })

  const [refreshInterval, setRefreshInterval] = useState<number | null>(null)
  const [slug, setSlug] = useState('workbench-core')
  const [deployMode, setDeployMode] = useState<'rolling' | 'canary' | 'bluegreen'>('canary')
  const [envVars, setEnvVars] = useState<Record<string, string>>({
    NODE_ENV: 'production',
    LOG_LEVEL: 'info',
  })
  const [schemaValue, setSchemaValue] = useState<Record<string, unknown>>({
    serviceName: 'pipeline-runner',
    channel: 'stable',
    concurrency: 4,
    autoRetry: true,
    labels: ['core'],
  })
  const [codeValue, setCodeValue] = useState('{\n  "service": "workbench",\n  "version": "0.9.0"\n}')
  const [savedCount, setSavedCount] = useState(0)
  const [selectedNode, setSelectedNode] = useState<string | null>('editor')
  const [droppedCount, setDroppedCount] = useState(0)

  const unreadCount = notifications.filter((item) => !item.read).length

  return (
    <main className="min-h-screen app-canvas-bg p-4 sm:p-6 space-y-6">
      <PageHeader
        title="Workbench v0.9.0 Capabilities"
        description="Notification center, form foundation, schema forms, zero-dep code & diff editors, tree view, dropzone, meter, safe Markdown, and CSV/JSON export."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <AppRefreshActions
              loading={false}
              onRefresh={() => {}}
              autoRefresh={{ intervalMs: refreshInterval, onIntervalChange: setRefreshInterval }}
            />
            <AppTableExportMenu rows={EXPORT_ROWS} filename="workbench-jobs" />
            <Button loading size="sm" variant="secondary">
              Syncing
            </Button>
            <AppNotificationTrigger count={unreadCount} active={notifOpen} onOpen={() => setNotifOpen(true)} />
          </div>
        }
      />

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <div>
              <CardTitle>Form Foundation & Radio Group</CardTitle>
              <CardDescription>
                Accessible FormField ARIA wiring, error states, and keyboard AppRadioGroup.
              </CardDescription>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            <FormField
              id="v9-slug"
              label="Workspace slug"
              hint="Lowercase letters, numbers, and hyphens only."
              error={slug.trim().length === 0 ? 'Workspace slug is required' : null}
              required
            >
              {(ariaProps) => <Input {...ariaProps} value={slug} onChange={(event) => setSlug(event.target.value)} />}
            </FormField>

            <AppRadioGroup
              label="Rollout strategy"
              value={deployMode}
              onValueChange={setDeployMode}
              options={[
                { value: 'rolling', label: 'Rolling update', description: 'Replace instances sequentially.' },
                { value: 'canary', label: 'Canary release', description: 'Validate 10% traffic before full rollout.' },
                { value: 'bluegreen', label: 'Blue / Green', description: 'Instant cutover with warm standby.' },
              ]}
            />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div>
              <CardTitle>Schema Form & Key-Value Editor</CardTitle>
              <CardDescription>Zero-dependency JSON-schema form and duplicate-safe environment map.</CardDescription>
            </div>
          </CardHeader>
          <CardContent className="space-y-5">
            <AppSchemaForm
              schema={SAMPLE_SCHEMA}
              value={schemaValue}
              onChange={setSchemaValue}
              enumLabels={{ channel: { stable: 'Stable', beta: 'Beta', canary: 'Canary' } }}
            />
            <div className="space-y-2 border-t border-[var(--app-border)] pt-4">
              <div className="text-xs font-semibold text-[var(--app-fg)]">Environment variables</div>
              <AppKeyValueEditor value={envVars} onChange={setEnvVars} />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div>
              <CardTitle>Code Editor (./editor)</CardTitle>
              <CardDescription>
                Synchronized line-number gutter, JSON syntax diagnostics, Tab indent, and Mod+S ({savedCount} saves).
              </CardDescription>
            </div>
          </CardHeader>
          <CardContent>
            <div data-testid="qa-v9-code-editor">
              <AppCodeEditor
                value={codeValue}
                onChange={setCodeValue}
                language="json"
                ariaLabel="Configuration JSON editor"
                maxHeight={220}
                onSave={() => setSavedCount((n) => n + 1)}
              />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div>
              <CardTitle>Text Diff Viewer (./editor)</CardTitle>
              <CardDescription>
                Pure TypeScript LCS diff supporting unified and side-by-side split views.
              </CardDescription>
            </div>
          </CardHeader>
          <CardContent>
            <div data-testid="qa-v9-text-diff">
              <AppTextDiff
                before={BEFORE_DIFF}
                after={AFTER_DIFF}
                beforeLabel="v0.8.0"
                afterLabel="v0.9.0"
                maxHeight={220}
              />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div>
              <CardTitle>Tree View, Dropzone & Meters</CardTitle>
              <CardDescription>
                WAI-ARIA tree navigation, drag-and-drop validation ({droppedCount} dropped), and threshold meters.
              </CardDescription>
            </div>
          </CardHeader>
          <CardContent className="space-y-5">
            <div data-testid="qa-v9-tree">
              <AppTreeView
                nodes={SAMPLE_TREE}
                defaultExpandedIds={['workspace', 'src']}
                selectedId={selectedNode}
                onSelect={(id) => setSelectedNode(id)}
                searchable
              />
            </div>

            <AppDropzone
              accept={['.json', '.png', 'text/plain']}
              maxSizeBytes={5 * 1024 * 1024}
              onFiles={(files) => setDroppedCount((c) => c + files.length)}
            />

            <div className="space-y-3">
              <AppMeter label="Memory pool" value={48} max={100} thresholds={{ warn: 70, danger: 90 }} />
              <AppMeter
                label="Artifact storage"
                value={82}
                max={100}
                thresholds={{ warn: 70, danger: 90 }}
                formatValue={(v, m) => `${v} / ${m} GB`}
              />
              <AppMeter label="Queue pressure" value={94} max={100} thresholds={{ warn: 70, danger: 90 }} />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div>
              <CardTitle>Safe Markdown & Expandable Content</CardTitle>
              <CardDescription>AST Markdown rendering and ResizeObserver clamped content disclosure.</CardDescription>
            </div>
          </CardHeader>
          <CardContent className="space-y-5">
            <AppMarkdown content={SAMPLE_MARKDOWN} />
            <div className="border-t border-[var(--app-border)] pt-4" data-testid="qa-v9-expandable">
              <AppExpandableContent maxHeight={84}>
                <div className="space-y-2 text-sm text-[var(--app-fg-muted)]">
                  <p className="m-0">
                    Expandable content paragraph 1: ResizeObserver tracks intrinsic height across viewport changes and
                    nested media loads.
                  </p>
                  <p className="m-0">
                    Expandable content paragraph 2: Smooth height disclosure avoids layout jank while exposing an
                    accessible aria-expanded control.
                  </p>
                  <p className="m-0">
                    Expandable content paragraph 3: Users can expand full details on demand and collapse back to the
                    clamped summary.
                  </p>
                </div>
              </AppExpandableContent>
            </div>
          </CardContent>
        </Card>
        <Card className="lg:col-span-2">
          <CardHeader>
            <div>
              <CardTitle>Badge Truncation &amp; Table Column Clipping (v0.9.1)</CardTitle>
              <CardDescription>
                Inline-flex badges ellipsize cleanly and max-w table cells never paint across adjacent columns.
              </CardDescription>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              <Badge
                variant="primary"
                truncate
                data-testid="qa-v91-truncated-badge"
                className="max-w-[140px] font-mono"
              >
                B-01a2c107-d00d-705c-b4a7-085caa4c75bf
              </Badge>
            </div>
            <div data-testid="qa-v91-clipped-table">
              <AppDataTable<{ id: string; batch: string; duration: string }>
                viewMode="table"
                columns={
                  [
                    {
                      key: 'batch',
                      label: 'Outcome',
                      cellClassName: 'max-w-[200px]',
                      render: (row) => (
                        <div className="min-w-0 max-w-[200px] overflow-hidden">
                          <Badge
                            variant="primary"
                            truncate
                            data-testid="qa-v91-table-badge"
                            className="max-w-full font-mono"
                          >
                            {row.batch}
                          </Badge>
                        </div>
                      ),
                    },
                    {
                      key: 'duration',
                      label: 'Duration',
                      render: (row) => <span data-testid="qa-v91-table-duration">{row.duration}</span>,
                    },
                  ] satisfies DataTableColumn<{ id: string; batch: string; duration: string }>[]
                }
                rows={[
                  {
                    id: 'row-1',
                    batch: 'Batch B-01a2c107-d00d-705c-b4a7-085caa4c75bf',
                    duration: '9m 11s',
                  },
                ]}
                rowKey={(r) => r.id}
                renderMobileCard={(r) => <div>{r.batch}</div>}
                mobileCardsTestId="qa-v91-mobile-cards"
                responsiveBreakpoint="md"
              />
            </div>
          </CardContent>
        </Card>
      </div>

      <AppNotificationDrawer
        open={notifOpen}
        onOpenChange={setNotifOpen}
        items={notifications}
        onMarkRead={(id) =>
          setNotifications((prev) => prev.map((item) => (item.id === id ? { ...item, read: true } : item)))
        }
        onMarkAllRead={() => setNotifications((prev) => prev.map((item) => ({ ...item, read: true })))}
      />
    </main>
  )
}

export const Default: StoryObj = {
  render: () => <WorkbenchV9Showcase />,
}
