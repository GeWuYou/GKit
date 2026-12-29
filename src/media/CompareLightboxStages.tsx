import type { RefObject } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { AppActionTooltip } from '../components/ui/AppActionTooltip.js'
import { Badge } from '../components/ui/Badge.js'
import { Button } from '../components/ui/Button.js'
import { cn } from '../lib/cn.js'
import { useWorkbenchUi } from '../provider/WorkbenchUiProvider.js'
import {
  AppBackdropSwitcher,
  getMediaBackdropClassName,
  getMediaBackdropStyle,
  type MediaBackdropId,
  type MediaBackdropPreset,
} from './AppBackdropSwitcher.js'
import type { MediaCompareAsset } from './compareLightboxHelpers.js'

export interface CompareAudioStageProps {
  asset: MediaCompareAsset
  beforeLabel: string
  afterLabel: string
}

export function CompareAudioStage({ asset, beforeLabel, afterLabel }: CompareAudioStageProps) {
  const { messages } = useWorkbenchUi()
  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
      {[
        { label: beforeLabel, variant: 'neutral' as const, url: asset.beforeUrl, empty: messages.media.noBaseline },
        { label: afterLabel, variant: 'primary' as const, url: asset.afterUrl, empty: '' },
      ].map((card) => (
        <div
          key={card.label}
          className="space-y-2 rounded-xl border border-[var(--app-border)] bg-[var(--app-surface-muted)] p-4"
        >
          <Badge variant={card.variant}>{card.label}</Badge>
          {card.url ? (
            <audio controls src={card.url} className="w-full" />
          ) : card.empty ? (
            <p className="text-xs text-[var(--app-fg-muted)]">{card.empty}</p>
          ) : null}
        </div>
      ))}
    </div>
  )
}

export interface CompareVideoStageProps {
  asset: MediaCompareAsset
  videoRef: RefObject<HTMLVideoElement | null>
  effectiveFps: number
  backdrop: MediaBackdropId
  backdropPresets?: readonly MediaBackdropPreset[]
  onBackdropChange: (backdrop: MediaBackdropId) => void
  onStepFrame: (direction: -1 | 1) => void
}

export function CompareVideoStage({
  asset,
  videoRef,
  effectiveFps,
  backdrop,
  backdropPresets,
  onBackdropChange,
  onStepFrame,
}: CompareVideoStageProps) {
  const { messages } = useWorkbenchUi()
  const stepButtons: readonly { dir: -1 | 1; label: string }[] = [
    { dir: -1, label: messages.media.prevFrame },
    { dir: 1, label: messages.media.nextFrame },
  ]

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--app-border)] bg-[var(--app-surface-muted)] p-2">
        <div className="flex items-center gap-1.5">
          {stepButtons.map(({ dir, label }) => (
            <AppActionTooltip key={dir} content={label}>
              <Button variant="secondary" size="sm" aria-label={label} onClick={() => onStepFrame(dir)}>
                {dir < 0 && <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />}
                <span>{label}</span>
                {dir > 0 && <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />}
              </Button>
            </AppActionTooltip>
          ))}
          <span className="px-1.5 font-mono text-xs tabular-nums text-[var(--app-fg-muted)]">{effectiveFps} fps</span>
        </div>
        <AppBackdropSwitcher value={backdrop} onChange={onBackdropChange} presets={backdropPresets} />
      </div>
      <div
        className={cn(
          'flex items-center justify-center overflow-hidden rounded-xl border border-[var(--app-border)] p-3',
          getMediaBackdropClassName(backdrop, backdropPresets),
        )}
        style={getMediaBackdropStyle(backdrop, backdropPresets)}
      >
        {asset.afterUrl ? (
          <video ref={videoRef} controls src={asset.afterUrl} className="max-h-[56dvh] max-w-full rounded-lg" />
        ) : null}
      </div>
    </div>
  )
}
