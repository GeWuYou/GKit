import { useState } from 'react'
import type { Meta, StoryObj } from '@storybook/react'
import {
  AppAvatar,
  AppCheckbox,
  AppSegmentedControl,
  AppSelect,
  AppearanceScope,
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Input,
  Label,
  PageHeader,
  Switch,
} from '../src/index.js'

const meta: Meta = {
  title: 'GKit/Foundation',
}

export default meta

function FoundationShowcase() {
  const [checked, setChecked] = useState(true)
  const [switched, setSwitched] = useState(true)
  const [selectVal, setSelectVal] = useState('alpha')
  const [segment, setSegment] = useState<'all' | 'active' | 'archived'>('all')

  return (
    <div className="min-h-screen app-canvas-bg p-4 sm:p-6 space-y-6">
      <PageHeader
        title="Foundation & Tokens"
        description="Layered Tailwind CSS v4 compatibility, WCAG AA contrast, calibrated surfaces, and accessible controls."
        actions={
          <>
            <Button variant="outline">Secondary</Button>
            <Button variant="default">Primary</Button>
            <Button variant="danger">Danger Soft</Button>
            <Button variant="dangerSolid" data-testid="qa-danger-solid">
              Danger Solid
            </Button>
          </>
        }
      />

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <Card data-testid="qa-layer-override-card" className="rounded-none p-8">
          <CardHeader className="px-0 pt-0">
            <div>
              <CardTitle>Tailwind @layer Cascade Probe</CardTitle>
              <CardDescription>Utility classes cleanly override @layer components defaults.</CardDescription>
            </div>
            <Badge variant="success" dot>
              Verified
            </Badge>
          </CardHeader>
          <CardContent className="px-0 pb-0 pt-4 space-y-4">
            <div className="flex flex-wrap items-center gap-3">
              <AppAvatar alt="Ada Lovelace" status="online" statusLabel="Online" />
              <AppAvatar alt="Grace Hopper" shape="rounded" status="away" />
              <AppSegmentedControl
                ariaLabel="Filter mode"
                value={segment}
                onValueChange={setSegment}
                options={[
                  { value: 'all', label: 'All', count: 12 },
                  { value: 'active', label: 'Active', count: 8 },
                  { value: 'archived', label: 'Archived', count: 4 },
                ]}
              />
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="qa-input">Workspace Name</Label>
                <Input id="qa-input" defaultValue="workbench-core" />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="qa-select">Channel</Label>
                <AppSelect
                  id="qa-select"
                  layout="field"
                  ariaLabel="Channel"
                  value={selectVal}
                  onValueChange={setSelectVal}
                  options={[
                    { value: 'alpha', label: 'Alpha Stream' },
                    { value: 'stable', label: 'Stable Release' },
                  ]}
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-4">
              <label className="inline-flex items-center gap-2 text-sm">
                <AppCheckbox checked={checked} onCheckedChange={setChecked} ariaLabel="Enable sync" />
                <span>Enable sync</span>
              </label>
              <label className="inline-flex items-center gap-2 text-sm">
                <Switch checked={switched} onCheckedChange={setSwitched} aria-label="Auto refresh" />
                <span>Auto refresh</span>
              </label>
            </div>
          </CardContent>
        </Card>

        <AppearanceScope
          surface="calibrated"
          data-testid="qa-calibrated-scope"
          className="app-canvas-bg rounded-2xl border border-[var(--app-border)] p-5 space-y-3"
        >
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-semibold text-[var(--app-fg)]">Calibrated Neutral Surface</h2>
            <Badge variant="neutral">D65 Neutral</Badge>
          </div>
          <p className="text-sm text-[var(--app-fg-muted)]">
            Disables radial gradient washes and enforces strictly achromatic neutral grays for accurate inspection.
          </p>
          <div
            data-testid="qa-calibrated-faint-muted"
            className="rounded-lg bg-[var(--app-surface-muted)] px-3 py-2 text-xs text-[var(--app-fg-faint)]"
          >
            Calibrated faint label on muted surface
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <Input
              data-testid="qa-calibrated-input"
              aria-label="Calibrated control"
              defaultValue="1.4.11 border probe"
              className="max-w-[14rem]"
            />
            <Switch
              data-testid="qa-calibrated-switch"
              checked={false}
              onCheckedChange={() => {}}
              aria-label="Unchecked calibrated switch"
            />
          </div>
          <div data-testid="qa-calibrated-surface-card" className="app-surface-card p-4 text-sm text-[var(--app-fg)]">
            Calibrated card surface sample
          </div>
          <AppearanceScope
            theme="dark"
            accent="emerald"
            data-testid="qa-nested-dark-emerald-scope"
            className="rounded-xl border border-[var(--app-border)] bg-[var(--app-bg)] p-3 text-xs text-[var(--app-fg)]"
          >
            <span
              data-testid="qa-nested-emerald-pill"
              className="inline-flex rounded-md border border-[var(--app-primary-border)] bg-[var(--app-primary-soft)] px-2 py-1 text-[var(--app-primary-text)]"
            >
              Nested Dark Emerald Scope
            </span>
          </AppearanceScope>
        </AppearanceScope>
      </div>
    </div>
  )
}

export const Default: StoryObj = {
  render: () => <FoundationShowcase />,
}
