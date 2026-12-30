import { useState } from 'react'
import type { Meta, StoryObj } from '@storybook/react'
import { AppContentMask, AppSidePanelTransition, AppSpoilerText, AppearanceScope, Button } from '../src/index.js'
import { AppMediaFrame } from '../src/media/index.js'

const meta: Meta = {
  title: 'Workbench/V13 Primitives',
  parameters: { layout: 'padded' },
}

export default meta
type Story = StoryObj

export const ContentMaskAndSpoiler: Story = {
  render: () => (
    <div className="max-w-lg space-y-4">
      <AppContentMask notice="Sensitive diagnostic token" revealLabel="Reveal token" allowHide>
        <code className="block rounded-md border border-[var(--app-border)] p-3 text-xs">
          gkit_diag_0196e5a0_verified
        </code>
      </AppContentMask>
      <p className="text-sm">
        Inline redaction: <AppSpoilerText>secret-checksum-42</AppSpoilerText>
      </p>
    </div>
  ),
}

export const SidePanelAndMediaFrame: Story = {
  render: () => {
    function Demo() {
      const [open, setOpen] = useState(true)
      return (
        <div className="space-y-4">
          <Button type="button" size="sm" variant="outline" onClick={() => setOpen((v) => !v)}>
            {open ? 'Collapse panel' : 'Expand panel'}
          </Button>
          <div className="flex min-h-40 rounded-lg border border-[var(--app-border)]">
            <AppSidePanelTransition open={open} side="left" width="14rem" ariaLabel="Inspector">
              <div className="h-full border-r border-[var(--app-border)] p-3 text-xs">Docked rail content</div>
            </AppSidePanelTransition>
            <AppearanceScope surfaceDepth="elevated" className="flex-1 p-4">
              <AppMediaFrame
                src={null}
                alt="Preview placeholder"
                aspectRatio="16 / 9"
                fallback={<span>Zero-CLS media fallback</span>}
                className="max-w-xs"
              />
            </AppearanceScope>
          </div>
        </div>
      )
    }
    return <Demo />
  },
}
