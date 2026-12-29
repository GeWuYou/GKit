import { useState } from 'react'
import type { Meta, StoryObj } from '@storybook/react'
import {
  AppCommandPalette,
  AppDrawer,
  AppShortcutDialog,
  Button,
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  useConfirm,
  useToastQueue,
} from '../src/index.js'

const meta: Meta = {
  title: 'GKit/Overlays',
}

export default meta

function OverlaysShowcase() {
  const [dialogOpen, setDialogOpen] = useState(false)
  const [drawerOpen, setDrawerOpen] = useState(false)
  const [paletteOpen, setPaletteOpen] = useState(false)
  const [shortcutsOpen, setShortcutsOpen] = useState(false)
  const [confirmOutcome, setConfirmOutcome] = useState<string>('idle')
  const confirm = useConfirm()
  const toasts = useToastQueue()

  return (
    <div className="min-h-screen app-canvas-bg p-4 sm:p-6 space-y-4">
      <h1 className="text-xl font-semibold text-[var(--app-fg)]">Overlays & Feedback</h1>
      <div className="flex flex-wrap items-center gap-2.5">
        <Button data-testid="qa-open-dialog" onClick={() => setDialogOpen(true)}>
          Open Dialog
        </Button>
        <Button data-testid="qa-open-drawer" variant="secondary" onClick={() => setDrawerOpen(true)}>
          Open Drawer
        </Button>
        <Button
          data-testid="qa-open-confirm"
          variant="danger"
          onClick={async () => {
            let capturedReason = ''
            const ok = await confirm({
              title: 'Delete snapshot?',
              description: (
                <div className="space-y-1">
                  <p>This action permanently removes the snapshot archive.</p>
                </div>
              ),
              confirmLabel: 'Delete',
              danger: true,
              showClose: true,
              reasonField: {
                label: 'Deletion reason',
                placeholder: 'Enter at least 4 characters...',
                required: true,
                minLength: 4,
              },
              acknowledgeLabel: 'I understand this deletion cannot be undone',
              onConfirm: (reason) => {
                capturedReason = reason ?? ''
              },
            })
            setConfirmOutcome(ok ? `confirmed:${capturedReason}` : 'cancelled')
          }}
        >
          Confirm Action
        </Button>
        <Button variant="outline" onClick={() => setPaletteOpen(true)}>
          Command Palette
        </Button>
        <Button variant="outline" onClick={() => setShortcutsOpen(true)}>
          Shortcuts
        </Button>
        <Button variant="soft" onClick={() => toasts.success('Saved workspace configuration', { title: 'Saved' })}>
          Push Toast
        </Button>
      </div>

      <div data-testid="qa-confirm-outcome" className="text-xs text-[var(--app-fg-muted)]">
        Outcome: {confirmOutcome}
      </div>

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent scrollable={false} stickyLayout size="md">
          <DialogHeader sticky>
            <DialogTitle>Sticky Modal Dialog</DialogTitle>
            <DialogDescription>Press Escape to close and restore focus to the trigger.</DialogDescription>
          </DialogHeader>
          <DialogBody>
            <div className="space-y-3">
              {Array.from({ length: 8 }).map((_, i) => (
                <p key={i} className="text-sm text-[var(--app-fg-muted)]">
                  Modal body paragraph {i + 1} verifying sticky header/footer clearance and viewport insets.
                </p>
              ))}
            </div>
          </DialogBody>
          <DialogFooter sticky>
            <Button variant="outline" onClick={() => setDialogOpen(false)}>
              Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AppDrawer
        open={drawerOpen}
        onOpenChange={setDrawerOpen}
        side="right"
        title="Inspector Drawer"
        description="Right-aligned drawer with shortcut boundary and scroll area."
        footer={
          <Button variant="outline" onClick={() => setDrawerOpen(false)}>
            Done
          </Button>
        }
      >
        <p className="text-sm text-[var(--app-fg-muted)]">Drawer body content inside bounded AppScrollArea.</p>
      </AppDrawer>

      <AppCommandPalette
        open={paletteOpen}
        onOpenChange={setPaletteOpen}
        items={[
          {
            id: 'dash',
            group: 'Navigation',
            label: 'Go to Dashboard',
            description: 'Open overview metrics',
            shortcut: 'g d',
            onSelect: () => toasts.info('Navigated to Dashboard'),
          },
          {
            id: 'disabled',
            group: 'Actions',
            label: 'Locked Action',
            disabled: true,
            onSelect: () => {},
          },
        ]}
      />

      <AppShortcutDialog open={shortcutsOpen} onOpenChange={setShortcutsOpen} />
    </div>
  )
}

export const Default: StoryObj = {
  render: () => <OverlaysShowcase />,
}
