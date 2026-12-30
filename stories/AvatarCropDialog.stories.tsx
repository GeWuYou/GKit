import { useState } from 'react'
import type { Meta, StoryObj } from '@storybook/react'
import { AppAvatarCropDialog } from '../src/media/index.js'
import { Button } from '../src/components/ui/Button.js'

const SAMPLE_AVATAR_DATA_URL =
  'data:image/svg+xml;utf8,' +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="640" height="420" viewBox="0 0 640 420">' +
      '<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">' +
      '<stop offset="0%" stop-color="#2563eb"/><stop offset="100%" stop-color="#ec4899"/>' +
      '</linearGradient></defs>' +
      '<rect width="640" height="420" fill="url(#g)"/>' +
      '<circle cx="320" cy="180" r="88" fill="#ffffff" fill-opacity="0.88"/>' +
      '<rect x="190" y="285" width="260" height="90" rx="45" fill="#ffffff" fill-opacity="0.72"/>' +
      '</svg>',
  )

function AvatarCropStoryDemo({ shape }: { shape: 'circle' | 'square' }) {
  const [open, setOpen] = useState(true)
  const [lastSize, setLastSize] = useState<number | null>(null)

  return (
    <div className="flex flex-col items-start gap-3 p-6">
      <Button onClick={() => setOpen(true)}>Open avatar cropper ({shape})</Button>
      {lastSize !== null ? (
        <p className="text-sm text-[var(--app-fg-muted)]">Exported cropped PNG ({lastSize} bytes)</p>
      ) : null}
      <AppAvatarCropDialog
        open={open}
        onOpenChange={setOpen}
        source={SAMPLE_AVATAR_DATA_URL}
        shape={shape}
        onConfirm={(blob) => {
          setLastSize(blob.size)
          setOpen(false)
        }}
        testId={`story-avatar-crop-${shape}`}
      />
    </div>
  )
}

const meta: Meta<typeof AvatarCropStoryDemo> = {
  title: 'Media/AppAvatarCropDialog',
  component: AvatarCropStoryDemo,
}

export default meta
type Story = StoryObj<typeof AvatarCropStoryDemo>

export const CircleStencil: Story = {
  args: { shape: 'circle' },
}

export const SquareStencil: Story = {
  args: { shape: 'square' },
}
