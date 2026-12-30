import { useState } from 'react'
import type { Meta, StoryObj } from '@storybook/react'
import {
  AppAnsiLogViewer,
  AppConnectionStatusBadge,
  AppDateTimeRangePicker,
  AppDrawer,
  AppOverflowText,
  AppSavedViewsBar,
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  PageHeader,
  useRegisterUnsavedChanges,
  useSavedViews,
  useUnsavedChanges,
  type DateTimeRangeValue,
} from '../src/index.js'

const meta: Meta = {
  title: 'GKit/WorkbenchV10',
}

export default meta

const ESC = String.fromCharCode(0x1b)
const BEL = String.fromCharCode(0x07)

const SAMPLE_ANSI_LOG = [
  `${ESC}]8;;https://example.test/build/42${BEL}${ESC}[1;36m[INFO]${ESC}[0m Starting verification pipeline${ESC}]8;;${BEL}`,
  `${ESC}[32m[PASS]${ESC}[0m Typecheck completed in 1.2s`,
  `${ESC}[33m[WARN]${ESC}[0m Cache miss on optional artifact`,
  `${ESC}[1;31m[FAIL]${ESC}[0m Snapshot mismatch on line 42`,
].join('\n')

function UnsavedChangesDemo() {
  const [dirty, setDirty] = useState(true)
  const [discardedCount, setDiscardedCount] = useState(0)
  const { confirmEntries } = useUnsavedChanges()

  useRegisterUnsavedChanges('/v10-draft', dirty, {
    label: 'Release Draft',
    message: 'Discard unsaved release notes draft?',
    discard: () => {
      setDirty(false)
      setDiscardedCount((n) => n + 1)
    },
  })

  return (
    <div className="flex flex-wrap items-center gap-2">
      <Badge variant={dirty ? 'warning' : 'success'} data-testid="qa-v10-draft-status">
        {dirty ? 'Dirty' : `Discarded (${discardedCount})`}
      </Badge>
      <Button
        type="button"
        size="sm"
        variant="outline"
        data-testid="qa-v10-confirm-leave"
        onClick={() => {
          void confirmEntries(['/v10-draft'])
        }}
      >
        Leave Draft
      </Button>
    </div>
  )
}

function WorkbenchV10Demo() {
  const [paused, setPaused] = useState(true)
  const [drawerOpen, setDrawerOpen] = useState(false)
  const [dateTimeRange, setDateTimeRange] = useState<DateTimeRangeValue>({
    start: '2026-04-05T08:00:00.000Z',
    end: '2026-04-05T12:30:00.000Z',
    mode: 'utc',
  })

  const savedViews = useSavedViews<{ filter: string }>({
    storageKey: 'gkit.storybook.v10.views',
    storage: null,
  })

  return (
    <div className="space-y-6 p-6">
      <PageHeader
        title="GKit v0.10.0 Workbench"
        description="ANSI log viewer, saved views bar, timezone-explicit date-time range picker, paused status pill, WCAG 1.4.13 overflow tooltip, responsive drawer, and Radix unsaved-changes guard."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <AppConnectionStatusBadge
              testId="qa-v10-status-badge"
              status="connected"
              label="Live"
              paused={paused}
              pausedLabel="Paused"
              bufferedCount={paused ? 5 : 0}
              tooltip={paused ? 'Click to resume stream' : 'Connected'}
              resumeAriaLabel="Resume live updates"
              onResume={() => setPaused(false)}
            />
            <Button
              type="button"
              size="sm"
              variant="outline"
              data-testid="qa-v10-open-auto-drawer"
              onClick={() => setDrawerOpen(true)}
            >
              Open Auto Drawer
            </Button>
          </div>
        }
      />

      <Card>
        <CardHeader>
          <CardTitle>Saved Views Bar</CardTitle>
          <CardDescription>Built-in and custom user filter views with inline validated save form.</CardDescription>
        </CardHeader>
        <CardContent>
          <AppSavedViewsBar
            testId="qa-v10-saved-views"
            builtInViews={[
              { id: 'all', label: 'All', count: 14 },
              { id: 'active', label: 'Active', count: 6 },
              { id: 'urgent', label: 'Urgent', count: 2 },
            ]}
            activeViewId={savedViews.activeViewId}
            customViews={savedViews.customViews}
            onSelectBuiltIn={(id) => savedViews.setActiveViewId(id)}
            onSelectCustom={(view) => savedViews.setActiveViewId(view.id)}
            onSaveCustom={(name) => {
              savedViews.saveView(name, { filter: savedViews.activeViewId })
            }}
            onDeleteCustom={(view) => {
              savedViews.deleteView(view.id)
            }}
          />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>ANSI Log Viewer</CardTitle>
          <CardDescription>
            Token-mapped SGR colors, OSC/CSI stripping, plain-text copy, and line search.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <AppAnsiLogViewer
            testId="qa-v10-ansi"
            title="verify-build"
            badge={<Badge variant="danger">failed</Badge>}
            content={SAMPLE_ANSI_LOG}
            showLineNumbers
          />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Date-Time Range Picker & Overflow Tooltip</CardTitle>
          <CardDescription>Explicit Local / UTC toggle and WCAG 1.4.13 focusable truncation tooltip.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <AppDateTimeRangePicker variant="inline" value={dateTimeRange} onValueChange={setDateTimeRange} />

          <div className="w-44 rounded-lg border border-[var(--app-border)] p-2">
            <AppOverflowText delayMs={0}>
              Extremely long workspace artifact identifier that overflows its narrow container
            </AppOverflowText>
          </div>

          <UnsavedChangesDemo />
        </CardContent>
      </Card>

      <AppDrawer
        open={drawerOpen}
        onOpenChange={setDrawerOpen}
        side="auto"
        title="Responsive Auto Drawer"
        description="Renders as a side drawer on desktop and a bottom sheet on narrow viewports."
      >
        <p className="m-0 text-sm text-[var(--app-fg-muted)]">Drawer content inside responsive auto placement.</p>
      </AppDrawer>
    </div>
  )
}

export const Default: StoryObj = {
  render: () => <WorkbenchV10Demo />,
}
