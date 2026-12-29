import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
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
import { cn } from '../lib/cn.js'
import { useWorkbenchUi } from '../provider/WorkbenchUiProvider.js'
import {
  AppBackdropSwitcher,
  getMediaBackdropClassName,
  getMediaBackdropStyle,
  type MediaBackdropId,
  type MediaBackdropPreset,
} from './AppBackdropSwitcher.js'
import { MediaViewportCanvas } from './MediaViewportCanvas.js'
import { SplitCurtainCompare } from './SplitCurtainCompare.js'

export type MediaCompareMode = 'side-by-side' | 'split' | 'onion-skin' | 'pixel-diff' | 'flicker'
export type MediaCompareKind = 'image' | 'audio' | 'video'

export interface MediaCompareAsset {
  id?: string
  name: string
  subtitle?: string
  kind?: MediaCompareKind
  mimeType?: string
  afterUrl?: string
  beforeUrl?: string
  beforeLabel?: string
  afterLabel?: string
  fps?: number
}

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
  footerActions?: ReactNode
  className?: string
}

const DEFAULT_MODES: readonly MediaCompareMode[] = ['side-by-side', 'split', 'onion-skin', 'pixel-diff', 'flicker']

function detectMediaKind(asset: MediaCompareAsset | null): MediaCompareKind {
  if (!asset) return 'image'
  if (asset.kind) return asset.kind
  const mime = asset.mimeType?.toLowerCase() ?? ''
  const url = asset.afterUrl ?? asset.beforeUrl ?? ''
  if (mime.startsWith('audio/') || /\.(?:wav|ogg|mp3|flac|m4a|aac|opus)(?:$|\?)/i.test(url)) return 'audio'
  if (mime.startsWith('video/') || /\.(?:mp4|webm|mov|mkv)(?:$|\?)/i.test(url)) return 'video'
  return 'image'
}

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  return target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)
}

function drawPixelDiffHeatmap(canvas: HTMLCanvasElement, imgA: HTMLImageElement, imgB: HTMLImageElement): boolean {
  const width = Math.max(imgA.naturalWidth, imgB.naturalWidth)
  const height = Math.max(imgA.naturalHeight, imgB.naturalHeight)
  if (width <= 0 || height <= 0) return false
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  const makeScratch = (img: HTMLImageElement) => {
    const c = document.createElement('canvas')
    c.width = width
    c.height = height
    const cCtx = c.getContext('2d')
    cCtx?.drawImage(img, 0, 0)
    return cCtx?.getImageData(0, 0, width, height).data ?? null
  }
  const dataA = makeScratch(imgA)
  const dataB = makeScratch(imgB)
  if (!ctx || !dataA || !dataB) return false
  const out = ctx.createImageData(width, height)
  for (let i = 0; i < dataA.length; i += 4) {
    const delta =
      Math.abs(dataA[i]! - dataB[i]!) +
      Math.abs(dataA[i + 1]! - dataB[i + 1]!) +
      Math.abs(dataA[i + 2]! - dataB[i + 2]!) +
      Math.abs(dataA[i + 3]! - dataB[i + 3]!)
    out.data.set(
      delta > 6
        ? [240, Math.max(0, 220 - Math.min(220, delta)), 60, 235]
        : [dataB[i]!, dataB[i + 1]!, dataB[i + 2]!, Math.round(dataB[i + 3]! * 0.25)],
      i,
    )
  }
  ctx.putImageData(out, 0, 0)
  return true
}

/**
 * Product-neutral media comparison lightbox supporting image modes
 * (`side-by-side`, `split`, `onion-skin`, `pixel-diff`, `flicker`),
 * audio A-B playback, video frame-stepping, calibrated D65 backdrops,
 * interactive pan/zoom, and a generic `footerActions` slot.
 */
export function AppCompareLightbox({
  open,
  onOpenChange,
  asset,
  mode: controlledMode,
  defaultMode = 'side-by-side',
  onModeChange,
  modes = DEFAULT_MODES,
  backdrop: controlledBackdrop,
  defaultBackdrop = 'checker',
  onBackdropChange,
  backdropPresets,
  defaultPixelated = false,
  fps = 24,
  footerActions,
  className,
}: AppCompareLightboxProps) {
  const { messages } = useWorkbenchUi()
  const [internalMode, setInternalMode] = useState<MediaCompareMode>(defaultMode)
  const [internalBackdrop, setInternalBackdrop] = useState<MediaBackdropId>(defaultBackdrop)
  const [zoom, setZoom] = useState(1)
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

  useEffect(() => {
    if (!open || kind !== 'image') return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() === 'c' && !e.repeat && !isEditableTarget(e.target)) setFlickerBefore(true)
    }
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() === 'c') setFlickerBefore(false)
    }
    const onBlur = () => setFlickerBefore(false)
    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('keyup', onKeyUp)
    window.addEventListener('blur', onBlur)
    return () => {
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('keyup', onKeyUp)
      window.removeEventListener('blur', onBlur)
    }
  }, [open, kind])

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

  const sharedCanvasProps = {
    backdrop,
    backdropPresets,
    zoom,
    onZoomChange: setZoom,
    pixelated,
    onPixelatedChange: setPixelated,
  }

  const noBaselineBadge = (
    <span className="rounded-lg border border-[var(--app-border)] bg-[var(--app-surface)] px-3 py-1.5 text-xs text-[var(--app-fg-muted)]">
      {messages.media.noBaseline}
    </span>
  )

  const renderAudioStage = (item: MediaCompareAsset) => (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
      {[
        { label: beforeLabel, variant: 'neutral' as const, url: item.beforeUrl, empty: messages.media.noBaseline },
        { label: afterLabel, variant: 'primary' as const, url: item.afterUrl, empty: '' },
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

  const stepButtons: readonly { dir: -1 | 1; label: string }[] = [
    { dir: -1, label: messages.media.prevFrame },
    { dir: 1, label: messages.media.nextFrame },
  ]

  const renderVideoStage = (item: MediaCompareAsset) => (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--app-border)] bg-[var(--app-surface-muted)] p-2">
        <div className="flex items-center gap-1.5">
          {stepButtons.map(({ dir, label }) => (
            <AppActionTooltip key={dir} content={label}>
              <Button variant="secondary" size="sm" aria-label={label} onClick={() => stepVideoFrame(dir)}>
                {dir < 0 && <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />}
                <span>{label}</span>
                {dir > 0 && <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />}
              </Button>
            </AppActionTooltip>
          ))}
          <span className="px-1.5 font-mono text-xs tabular-nums text-[var(--app-fg-muted)]">{effectiveFps} fps</span>
        </div>
        <AppBackdropSwitcher value={backdrop} onChange={setBackdrop} presets={backdropPresets} />
      </div>
      <div
        className={cn(
          'flex items-center justify-center overflow-hidden rounded-xl border border-[var(--app-border)] p-3',
          getMediaBackdropClassName(backdrop, backdropPresets),
        )}
        style={getMediaBackdropStyle(backdrop, backdropPresets)}
      >
        {item.afterUrl ? (
          <video ref={videoRef} controls src={item.afterUrl} className="max-h-[56dvh] max-w-full rounded-lg" />
        ) : null}
      </div>
    </div>
  )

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
          <DialogTitle className="flex flex-wrap items-center gap-2">
            <span>{asset?.name ?? ''}</span>
            {asset?.subtitle ? (
              <span className="font-mono text-xs font-normal text-[var(--app-fg-muted)]">{asset.subtitle}</span>
            ) : null}
          </DialogTitle>
          <DialogDescription className="sr-only">{messages.media.sideBySide}</DialogDescription>
        </DialogHeader>

        <DialogBody>
          {asset ? (
            <div className="space-y-3">
              {kind === 'image' && (
                <div className="flex min-w-0 flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--app-border)] bg-[var(--app-surface-muted)] p-2">
                  <AppSegmentedControl
                    size="xs"
                    scrollable
                    value={mode}
                    onValueChange={setMode}
                    options={modeOptions}
                  />
                  <AppBackdropSwitcher value={backdrop} onChange={setBackdrop} presets={backdropPresets} />
                </div>
              )}

              {kind === 'audio' ? (
                renderAudioStage(asset)
              ) : kind === 'video' ? (
                renderVideoStage(asset)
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
                  height={380}
                />
              ) : mode === 'onion-skin' ? (
                <div className="space-y-2.5">
                  <MediaViewportCanvas {...sharedCanvasProps} height={360} ariaLabel={messages.media.onionSkin}>
                    <div className="relative flex items-center justify-center">
                      {hasBefore ? <img src={asset.beforeUrl} alt={beforeLabel} /> : noBaselineBadge}
                      {asset.afterUrl ? (
                        <img
                          src={asset.afterUrl}
                          alt={afterLabel}
                          data-testid="onion-skin-overlay"
                          className={
                            hasBefore ? 'pointer-events-none absolute inset-0 h-full w-full object-contain' : ''
                          }
                          style={{ opacity: onionOpacity / 100 }}
                        />
                      ) : null}
                    </div>
                  </MediaViewportCanvas>
                  <div className="flex items-center gap-3 rounded-xl border border-[var(--app-border)] bg-[var(--app-surface-muted)] px-3 py-2">
                    <span className="shrink-0 text-xs font-medium text-[var(--app-fg-muted)]">
                      {messages.media.opacity}
                    </span>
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
                <MediaViewportCanvas {...sharedCanvasProps} height={380} ariaLabel={messages.media.pixelDiff}>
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
          ) : null}
        </DialogBody>

        <DialogFooter sticky className="justify-between">
          <div className="flex flex-wrap items-center gap-2">{footerActions}</div>
          <Button size="sm" variant="secondary" onClick={() => onOpenChange(false)}>
            {messages.common.close}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
