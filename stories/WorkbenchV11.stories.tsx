import { useState } from 'react'
import type { Meta, StoryObj } from '@storybook/react'
import {
  AppCardCornerRibbon,
  AppFormDialog,
  AppMarqueeText,
  AppPagedDialog,
  AppPagination,
  AppTableExpandButton,
  Button,
  Input,
  Label,
  WorkbenchProviders,
} from '../src/index.js'

function WorkbenchV11Showcase() {
  const [formOpen, setFormOpen] = useState(false)
  const [pagedOpen, setPagedOpen] = useState(false)
  const [expanded, setExpanded] = useState(false)
  const [page, setPage] = useState(1)

  return (
    <WorkbenchProviders locale="en">
      <div className="space-y-6 p-6">
        <div className="flex flex-wrap items-center gap-3">
          <Button onClick={() => setFormOpen(true)}>Open AppFormDialog</Button>
          <Button variant="outline" onClick={() => setPagedOpen(true)}>
            Open AppPagedDialog
          </Button>
          <AppTableExpandButton expanded={expanded} onClick={() => setExpanded((v) => !v)} />
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 max-w-xl">
          <div className="relative h-28 overflow-hidden rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)] p-4">
            <AppCardCornerRibbon tone="success">Published</AppCardCornerRibbon>
            <div className="w-40">
              <AppMarqueeText text="Very Long Asset Name That Smoothly Loops When Overflowing" />
            </div>
          </div>
          <div className="relative h-28 overflow-hidden rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)] p-4">
            <AppCardCornerRibbon tone="info" compact>
              Indexed
            </AppCardCornerRibbon>
            <p className="text-xs text-[var(--app-fg-muted)]">Compact frosted status pill</p>
          </div>
        </div>

        <AppFormDialog
          open={formOpen}
          onOpenChange={setFormOpen}
          title="Configure Policy"
          description="Submit with button or Cmd/Ctrl+Enter."
          onSubmit={() => setFormOpen(false)}
          footer={
            <>
              <Button type="button" variant="outline" onClick={() => setFormOpen(false)}>
                Cancel
              </Button>
              <Button type="submit">Save</Button>
            </>
          }
        >
          <div className="space-y-1.5">
            <Label htmlFor="story-rule-name">Rule Name</Label>
            <Input id="story-rule-name" defaultValue="security-checks" />
          </div>
        </AppFormDialog>

        <AppPagedDialog
          open={pagedOpen}
          onOpenChange={setPagedOpen}
          title="History Picker"
          pagination={<AppPagination page={page} pageSize={10} total={35} onPageChange={setPage} />}
        >
          <div className="text-sm text-[var(--app-fg)]">Showing page {page} items...</div>
        </AppPagedDialog>
      </div>
    </WorkbenchProviders>
  )
}

const meta: Meta<typeof WorkbenchV11Showcase> = {
  title: 'Workbench/V11 Core Components',
  component: WorkbenchV11Showcase,
}

export default meta
type Story = StoryObj<typeof WorkbenchV11Showcase>

export const Default: Story = {}
