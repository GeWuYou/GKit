import { useCallback, useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react'
import { ChevronLeft, ChevronRight, Eye } from 'lucide-react'
import { AppActionTooltip } from '../components/ui/AppActionTooltip.js'
import { AppSegmentedControl } from '../components/ui/AppSegmentedControl.js'
import { AppSlider } from '../components/ui/AppSlider.js'
import { Badge } from '../components/ui/Badge.js'
import { Button } from '../components/ui/Button.js'
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../components/ui/Dialog.js'
import { useWorkbenchUi } from '../provider/WorkbenchUiProvider.js'
import { AppBackdropSwitcher, type MediaBackdropId, type MediaBackdropPreset } from './AppBackdropSwitcher.js'
import { CompareLightboxPinOverlay } from './CompareLightboxPinOverlay.js'
import { CompareAudioStage, CompareVideoStage } from './CompareLightboxStages.js'
import {
  DEFAULT_COMPARE_MODES,
  detectMediaKind,
  drawPixelDiffHeatmap,
  type MediaCompareAsset,
  type MediaCompareKind,
  type MediaCompareMode,
  type MediaComparePin,
  type MediaComparePinCoords,
} from './compareLightboxHelpers.js'
import { MediaViewportCanvas } from './MediaViewportCanvas.js'
import { SplitCurtainCompare } from './SplitCurtainCompare.js'
import { useCompareLightboxShortcuts } from './useCompareLightboxShortcuts.js'

export type { MediaCompareAsset, MediaCompareKind, MediaCompareMode, MediaComparePin, MediaComparePinCoords }

export interface AppCompareLightboxProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  asset: MediaCompareAsset | null
  mode?: MediaCompareMode
  defaultMode?: MediaCompareMode
  onModeChange?: (mode: MediaCompareMode) => void
  modes?: readonly MediaCompareMode[]
  backdrop?: MediaBackdropId
  defaultBackdrop?: MediaBackdropId
  onBackdropChange?: (backdrop: MediaBackdropId) => void
  backdropPresets?: readonly MediaBackdropPreset[]
  defaultPixelated?: boolean
  fps?: number
  /** Optional side panel rendered beside the comparison stage (e.g. review comments, metadata, pin list). */
  sidePanel?: ReactNode
  /** Optional review pins rendered over the image comparison stage. */
  pins?: readonly MediaComparePin[]
  /** Controlled active pin ID synchronized between numbered pins and external pin lists. */
  activePinId?: string | null
  /** Callback invoked when a numbered review pin is selected. */
  onPinSelect?: (id: string) => void
  /** Optional click-to-add pin callback (protected by a `< 4px` pointer-travel drag guard). */
  onPinAdd?: (coords: MediaComparePinCoords) => void
  /** Optional previous-asset handler for dailies/review queue navigation. */
  onPrevAsset?: () => void
  /** Optional next-asset handler for dailies/review queue navigation. */
  onNextAsset?: () => void
  /** Optional queue position indicator (e.g. `"3 / 12"`) displayed between prev/next controls. */
  positionLabel?: string
  /** Optional extra controls rendered in the sticky dialog header alongside title/subtitle. */
  headerExtra?: ReactNode
  /** Optional consumer footer actions (left-aligned in sticky footer). */
  footerActions?: ReactNode
  /** Optional extra footer content rendered alongside `footerActions` before the Close button. */
  footerExtra?: ReactNode
  className?: string
}

/**
 * Product-neutral media comparison lightbox supporting image modes
 * (`side-by-side`, `split`, `onion-skin`, `pixel-diff`, `flicker`),
 * audio A-B playback, video frame-stepping, calibrated D65 backdrops,
 * interactive pan/zoom, `ShortcutRuntime` bindings with standalone fallback,
 * review pins with drag guard, and `sidePanel` / `headerExtra` / `footerExtra` slots.
 */
export function AppCompareLightbox({
  open,
  onOpenChange,
  asset,
  mode: controlledMode,
  defaultMode = 'side-by-side',
  onModeChange,
  modes = DEFAULT_COMPARE_MODES,
  backdrop: controlledBackdrop,
  defaultBackdrop = 'checker',
  onBackdropChange,
  backdropPresets,
  defaultPixelated = false,
  fps = 24,
  sidePanel,
  pins,
  activePinId,
  onPinSelect,
  onPinAdd,
  onPrevAsset,
  onNextAsset,
  positionLabel,
  headerExtra,
  footerActions,
  footerExtra,
  className,
}: AppCompareLightboxProps) {
  const { messages } = useWorkbenchUi()
  const scopeId = useId()
  const [internalMode, setInternalMode] = useState<MediaCompareMode>(defaultMode)
  const [internalBackdrop, setInternalBackdrop] = useState<MediaBackdropId>(defaultBackdrop)
  const [zoom, setZoom] = useState(1)
  const [fitMode, setFitMode] = useState(true)
  const [pixelated, setPixelated] = useState(defaultPixelated)
  const [splitPct, setSplitPct] = useState(50)
  const [onionOpacity, setOnionOpacity] = useState(50)
  const [flickerBefore, setFlickerBefore] = useState(false)
  const [diffError, setDiffError] = useState<string | null>(null)
  const diffCanvasRef = useRef<HTMLCanvasElement | null>(null)
  const videoRef = useRef<HTMLVideoElement | null>(null)

  const mode = controlledMode ?? internalMode
  const backdrop = controlledBackdrop ?? internalBackdrop
  const kind = detectMediaKind(asset)
  const hasBefore = Boolean(asset?.beforeUrl)
  const beforeLabel = asset?.beforeLabel ?? messages.media.before
  const afterLabel = asset?.afterLabel ?? messages.media.after
  const effectiveFps = Math.max(1, asset?.fps ?? fps)

  const setMode = useCallback(
    (next: MediaCompareMode) => {
      if (controlledMode === undefined) setInternalMode(next)
      onModeChange?.(next)
    },
    [controlledMode, onModeChange],
  )

  const setBackdrop = useCallback(
    (next: MediaBackdropId) => {
      if (controlledBackdrop === undefined) setInternalBackdrop(next)
      onBackdropChange?.(next)
    },
    [controlledBackdrop, onBackdropChange],
  )

  const stepVideoFrame = useCallback(
    (direction: -1 | 1) => {
      const video = videoRef.current
      if (!video) return
      if (!video.paused) video.pause()
      const duration = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : Number.POSITIVE_INFINITY
      video.currentTime = Math.min(duration, Math.max(0, video.currentTime + direction / effectiveFps))
    },
    [effectiveFps],
  )

  useCompareLightboxShortcuts({
    open,
    kind,
    scopeId,
    flickerLabel: messages.media.flicker,
    prevFrameLabel: messages.media.prevFrame,
    nextFrameLabel: messages.media.nextFrame,
    setFlickerBefore,
    onStepVideo: stepVideoFrame,
  })

  useEffect(() => {
    if (!open || kind !== 'image' || mode !== 'pixel-diff') return
    if (!asset?.beforeUrl) return setDiffError(messages.media.noBaseline)
    if (!asset.afterUrl) return setDiffError(messages.media.diffUnavailable)
    let cancelled = false
    setDiffError(null)
    let loaded = 0
    const [imgBefore, imgAfter] = [new Image(), new Image()]
    const tryRender = () => {
      loaded += 1
      if (loaded < 2 || cancelled || !diffCanvasRef.current) return
      try {
        if (!drawPixelDiffHeatmap(diffCanvasRef.current, imgBefore, imgAfter)) {
          setDiffError(messages.media.diffUnavailable)
        }
      } catch {
        setDiffError(messages.media.diffUnavailable)
      }
    }
    for (const [img, src] of [
      [imgBefore, asset.beforeUrl],
      [imgAfter, asset.afterUrl],
    ] as const) {
      img.crossOrigin = 'anonymous'
      img.onload = tryRender
      img.onerror = () => !cancelled && setDiffError(messages.media.diffUnavailable)
      img.src = src
    }
    return () => {
      cancelled = true
    }
  }, [open, kind, mode, asset?.beforeUrl, asset?.afterUrl, messages.media.diffUnavailable, messages.media.noBaseline])

  const modeOptions = useMemo(() => {
    const labelMap: Record<MediaCompareMode, string> = {
      'side-by-side': messages.media.sideBySide,
      split: messages.media.split,
      'onion-skin': messages.media.onionSkin,
      'pixel-diff': messages.media.pixelDiff,
      flicker: messages.media.flicker,
    }
    return modes.map((value) => ({ value, label: labelMap[value] }))
  }, [modes, messages.media])

  const pinOverlay =
    (pins && pins.length > 0) || onPinAdd ? (
      <CompareLightboxPinOverlay pins={pins} activePinId={activePinId} onPinSelect={onPinSelect} onPinAdd={onPinAdd} />
    ) : undefined

  const sharedCanvasProps = {
    backdrop,
    backdropPresets,
    zoom,
    onZoomChange: setZoom,
    fitMode,
    onFitModeChange: setFitMode,
    pixelated,
    onPixelatedChange: setPixelated,
  }

  const noBaselineBadge = (
    <span className="rounded-lg border border-[var(--app-border)] bg-[var(--app-surface)] px-3 py-1.5 text-xs text-[var(--app-fg-muted)]">
      {messages.media.noBaseline}
    </span>
  )

  const stageContent = asset ? (
    <div className="min-w-0 space-y-3">
      {kind === 'image' && (
        <div className="flex min-w-0 flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--app-border)] bg-[var(--app-surface-muted)] p-2">
          <AppSegmentedControl size="xs" scrollable value={mode} onValueChange={setMode} options={modeOptions} />
          <AppBackdropSwitcher value={backdrop} onChange={setBackdrop} presets={backdropPresets} />
        </div>
      )}

      {kind === 'audio' ? (
        <CompareAudioStage asset={asset} beforeLabel={beforeLabel} afterLabel={afterLabel} />
      ) : kind === 'video' ? (
        <CompareVideoStage
          asset={asset}
          videoRef={videoRef}
          effectiveFps={effectiveFps}
          backdrop={backdrop}
          backdropPresets={backdropPresets}
          onBackdropChange={setBackdrop}
          onStepFrame={stepVideoFrame}
        />
      ) : mode === 'side-by-side' ? (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <MediaViewportCanvas
            {...sharedCanvasProps}
            ariaLabel={beforeLabel}
            toolbarEnd={<Badge variant="neutral">{beforeLabel}</Badge>}
          >
            {hasBefore ? <img src={asset.beforeUrl} alt={beforeLabel} /> : noBaselineBadge}
          </MediaViewportCanvas>
          <MediaViewportCanvas
            {...sharedCanvasProps}
            ariaLabel={afterLabel}
            stageOverlay={pinOverlay}
            toolbarEnd={<Badge variant="primary">{afterLabel}</Badge>}
          >
            {asset.afterUrl ? <img src={asset.afterUrl} alt={afterLabel} /> : null}
          </MediaViewportCanvas>
        </div>
      ) : mode === 'split' ? (
        <SplitCurtainCompare
          before={hasBefore ? <img src={asset.beforeUrl} alt={beforeLabel} /> : noBaselineBadge}
          after={asset.afterUrl ? <img src={asset.afterUrl} alt={afterLabel} /> : null}
          beforeLabel={beforeLabel}
          afterLabel={afterLabel}
          value={splitPct}
          onValueChange={setSplitPct}
          backdrop={backdrop}
          backdropPresets={backdropPresets}
          pixelated={pixelated}
          stageOverlay={pinOverlay}
          height={380}
        />
      ) : mode === 'onion-skin' ? (
        <div className="space-y-2.5">
          <MediaViewportCanvas
            {...sharedCanvasProps}
            height={360}
            ariaLabel={messages.media.onionSkin}
            stageOverlay={pinOverlay}
          >
            <div className="relative flex items-center justify-center">
              {hasBefore ? <img src={asset.beforeUrl} alt={beforeLabel} /> : noBaselineBadge}
              {asset.afterUrl ? (
                <img
                  src={asset.afterUrl}
                  alt={afterLabel}
                  data-testid="onion-skin-overlay"
                  className={hasBefore ? 'pointer-events-none absolute inset-0 h-full w-full object-contain' : ''}
                  style={{ opacity: onionOpacity / 100 }}
                />
              ) : null}
            </div>
          </MediaViewportCanvas>
          <div className="flex items-center gap-3 rounded-xl border border-[var(--app-border)] bg-[var(--app-surface-muted)] px-3 py-2">
            <span className="shrink-0 text-xs font-medium text-[var(--app-fg-muted)]">{messages.media.opacity}</span>
            <AppSlider
              min={0}
              max={100}
              step={1}
              value={onionOpacity}
              onValueChange={setOnionOpacity}
              ariaLabel={messages.media.opacity}
              testId="onion-skin-opacity-slider"
            />
            <span className="min-w-10 text-right font-mono text-xs tabular-nums text-[var(--app-fg)]">
              {onionOpacity}%
            </span>
          </div>
        </div>
      ) : mode === 'flicker' ? (
        <MediaViewportCanvas
          {...sharedCanvasProps}
          height={380}
          ariaLabel={messages.media.flicker}
          stageOverlay={pinOverlay}
          toolbarEnd={
            <Button
              size="sm"
              variant={flickerBefore ? 'default' : 'secondary'}
              disabled={!hasBefore}
              aria-pressed={flickerBefore}
              className="h-7 gap-1.5 px-2.5 text-xs"
              onPointerDown={() => setFlickerBefore(true)}
              onPointerUp={() => setFlickerBefore(false)}
              onPointerLeave={() => setFlickerBefore(false)}
              onClick={(event) => {
                if (event.detail === 0) setFlickerBefore((prev) => !prev)
              }}
            >
              <Eye className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{flickerBefore && hasBefore ? beforeLabel : afterLabel}</span>
            </Button>
          }
        >
          {flickerBefore && hasBefore ? (
            <img src={asset.beforeUrl} alt={beforeLabel} />
          ) : asset.afterUrl ? (
            <img src={asset.afterUrl} alt={afterLabel} />
          ) : null}
        </MediaViewportCanvas>
      ) : (
        <MediaViewportCanvas
          {...sharedCanvasProps}
          height={380}
          ariaLabel={messages.media.pixelDiff}
          stageOverlay={pinOverlay}
        >
          {diffError ? (
            <span
              data-testid="pixel-diff-fallback"
              className="rounded-lg border border-[var(--app-border)] bg-[var(--app-surface)] px-3 py-1.5 text-xs text-[var(--app-fg-muted)]"
            >
              {diffError}
            </span>
          ) : (
            <canvas ref={diffCanvasRef} data-testid="pixel-diff-canvas" />
          )}
        </MediaViewportCanvas>
      )}
    </div>
  ) : null

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        size="5xl"
        scrollable={false}
        stickyLayout
        closeLabel={messages.common.close}
        className={className}
      >
        <DialogHeader sticky>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <DialogTitle className="flex min-w-0 flex-wrap items-center gap-2">
              <span className="truncate">{asset?.name ?? ''}</span>
              {asset?.subtitle ? (
                <span className="font-mono text-xs font-normal text-[var(--app-fg-muted)]">{asset.subtitle}</span>
              ) : null}
            </DialogTitle>
            {(onPrevAsset || onNextAsset || positionLabel || headerExtra) && (
              <div className="flex shrink-0 items-center gap-2">
                {(onPrevAsset || onNextAsset || positionLabel) && (
                  <div data-slot="compare-asset-nav" className="flex items-center gap-1">
                    {onPrevAsset && (
                      <AppActionTooltip content={messages.media.prevAsset}>
                        <Button
                          type="button"
                          variant="outline"
                          size="iconSm"
                          aria-label={messages.media.prevAsset}
                          onClick={onPrevAsset}
                        >
                          <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                        </Button>
                      </AppActionTooltip>
                    )}
                    {positionLabel && (
                      <span
                        data-testid="compare-position-label"
                        className="px-1.5 font-mono text-xs tabular-nums text-[var(--app-fg-muted)]"
                      >
                        {positionLabel}
                      </span>
                    )}
                    {onNextAsset && (
                      <AppActionTooltip content={messages.media.nextAsset}>
                        <Button
                          type="button"
                          variant="outline"
                          size="iconSm"
                          aria-label={messages.media.nextAsset}
                          onClick={onNextAsset}
                        >
                          <ChevronRight className="h-4 w-4" aria-hidden="true" />
                        </Button>
                      </AppActionTooltip>
                    )}
                  </div>
                )}
                {headerExtra}
              </div>
            )}
          </div>
          <DialogDescription className="sr-only">{messages.media.sideBySide}</DialogDescription>
        </DialogHeader>

        <DialogBody>
          {sidePanel ? (
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_18rem]">
              {stageContent}
              <div
                data-slot="compare-side-panel"
                className="min-w-0 rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)] p-3"
              >
                {sidePanel}
              </div>
            </div>
          ) : (
            stageContent
          )}
          {diffError && mode === 'pixel-diff' && (
            <span className="sr-only" role="status">
              {diffError}
            </span>
          )}
        </DialogBody>

        <DialogFooter sticky className="justify-between">
          <div className="flex flex-wrap items-center gap-2">
            {footerActions}
            {footerExtra}
          </div>
          <Button size="sm" variant="secondary" onClick={() => onOpenChange(false)}>
            {messages.common.close}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
