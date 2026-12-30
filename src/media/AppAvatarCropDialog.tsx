import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
} from 'react'
import { RotateCcw, ZoomIn, ZoomOut } from 'lucide-react'
import { AppFormDialog } from '../components/ui/AppFormDialog.js'
import { AppSlider } from '../components/ui/AppSlider.js'
import { Button } from '../components/ui/Button.js'
import { cn } from '../lib/cn.js'
import {
  clampAvatarCropTransform,
  computeAvatarCoverScale,
  computeAvatarSourceRect,
  renderCroppedAvatarBlob,
  type AvatarCropImageSize,
  type AvatarCropShape,
  type AvatarCropTransform,
} from './avatarCanvas.js'

export interface AppAvatarCropDialogLabels {
  readonly title?: ReactNode
  readonly description?: ReactNode
  readonly zoomLabel?: string
  readonly zoomOutLabel?: string
  readonly zoomInLabel?: string
  readonly resetLabel?: string
  readonly cancelLabel?: string
  readonly confirmLabel?: string
  readonly stageAriaLabel?: string
  readonly stageRoleDescription?: string
  readonly keyboardHint?: string
  readonly loadErrorMessage?: string
  readonly exportErrorMessage?: string
}

export interface AppAvatarCropDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Image source (`File`, `Blob`, or URL string). `File`/`Blob` object URLs are revoked automatically. */
  source: File | Blob | string | null
  /** Visual crop stencil shape. Defaults to `'circle'`. */
  shape?: AvatarCropShape
  /** Square viewport dimension in CSS pixels. Defaults to `280`. */
  viewportSize?: number
  /** Exported image dimension in pixels. Defaults to `512`. */
  outputSize?: number
  /** Exported image MIME type. Defaults to `'image/png'`. */
  mimeType?: string
  /** Encoder quality in `[0, 1]`. Defaults to `0.92`. */
  quality?: number
  /** When true, clips the exported canvas pixels to a circle. Defaults to `false`. */
  clipCircle?: boolean
  minZoom?: number
  maxZoom?: number
  zoomStep?: number
  busy?: boolean
  labels?: AppAvatarCropDialogLabels
  onConfirm: (blob: Blob) => void | Promise<void>
  className?: string
  testId?: string
}

const INITIAL_TRANSFORM: AvatarCropTransform = { zoom: 1, offsetX: 0, offsetY: 0 }
const KEYBOARD_PAN_STEP_PX = 10
const KEYBOARD_COARSE_PAN_STEP_PX = 28

/**
 * Zero-dependency accessible avatar crop dialog built on `AppFormDialog`, `AppSlider`,
 * and HTML5 Canvas with `fill-area` clamping, pointer drag, wheel zoom, keyboard navigation,
 * and automatic `Blob` object URL lifecycle cleanup.
 */
export function AppAvatarCropDialog({
  open,
  onOpenChange,
  source,
  shape = 'circle',
  viewportSize = 280,
  outputSize = 512,
  mimeType = 'image/png',
  quality = 0.92,
  clipCircle = false,
  minZoom = 1,
  maxZoom = 4,
  zoomStep = 0.05,
  busy = false,
  labels,
  onConfirm,
  className,
  testId,
}: AppAvatarCropDialogProps) {
  const resolvedLabels = useMemo(
    () => ({
      title: labels?.title ?? 'Crop avatar',
      description: labels?.description ?? 'Drag or use arrow keys to position the image, then adjust zoom.',
      zoomLabel: labels?.zoomLabel ?? 'Zoom',
      zoomOutLabel: labels?.zoomOutLabel ?? 'Zoom out',
      zoomInLabel: labels?.zoomInLabel ?? 'Zoom in',
      resetLabel: labels?.resetLabel ?? 'Reset',
      cancelLabel: labels?.cancelLabel ?? 'Cancel',
      confirmLabel: labels?.confirmLabel ?? 'Apply crop',
      stageAriaLabel: labels?.stageAriaLabel ?? 'Avatar crop stage',
      stageRoleDescription: labels?.stageRoleDescription ?? 'Interactive image crop area',
      keyboardHint: labels?.keyboardHint ?? 'Use arrow keys to pan (Shift for larger steps), +/- to zoom, 0 to reset.',
      loadErrorMessage: labels?.loadErrorMessage ?? 'Unable to load the selected image.',
      exportErrorMessage: labels?.exportErrorMessage ?? 'Unable to export the cropped image.',
    }),
    [labels],
  )

  const [objectUrl, setObjectUrl] = useState<string | null>(null)
  const [imageSize, setImageSize] = useState<AvatarCropImageSize | null>(null)
  const [transform, setTransform] = useState<AvatarCropTransform>(INITIAL_TRANSFORM)
  const [exporting, setExporting] = useState(false)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)

  const stageRef = useRef<HTMLDivElement | null>(null)
  const imageRef = useRef<HTMLImageElement | null>(null)
  const dragRef = useRef<{ pointerId: number; startX: number; startY: number; baseX: number; baseY: number } | null>(
    null,
  )

  useEffect(() => {
    setImageSize(null)
    setTransform(INITIAL_TRANSFORM)
    setErrorMessage(null)

    if (!source) {
      setObjectUrl(null)
      return
    }
    if (typeof source === 'string') {
      setObjectUrl(source)
      return
    }
    const created = URL.createObjectURL(source)
    setObjectUrl(created)
    return () => {
      URL.revokeObjectURL(created)
    }
  }, [source])

  const applyTransform = useCallback(
    (updater: (prev: AvatarCropTransform) => AvatarCropTransform) => {
      setTransform((prev) => {
        const next = updater(prev)
        if (!imageSize) {
          return {
            zoom: Math.min(maxZoom, Math.max(minZoom, next.zoom)),
            offsetX: next.offsetX,
            offsetY: next.offsetY,
          }
        }
        return clampAvatarCropTransform(next, imageSize, viewportSize, minZoom, maxZoom)
      })
    },
    [imageSize, maxZoom, minZoom, viewportSize],
  )

  useEffect(() => {
    const stage = stageRef.current
    if (!open || !stage) return
    const handleWheel = (event: WheelEvent) => {
      event.preventDefault()
      const delta = event.deltaY < 0 ? zoomStep * 2 : -zoomStep * 2
      applyTransform((prev) => ({ ...prev, zoom: prev.zoom + delta }))
    }
    stage.addEventListener('wheel', handleWheel, { passive: false })
    return () => {
      stage.removeEventListener('wheel', handleWheel)
    }
  }, [applyTransform, open, zoomStep])

  const handleImageLoad = () => {
    const img = imageRef.current
    if (!img) return
    const nextSize: AvatarCropImageSize = {
      width: img.naturalWidth || viewportSize,
      height: img.naturalHeight || viewportSize,
    }
    setImageSize(nextSize)
    setErrorMessage(null)
    setTransform(clampAvatarCropTransform(INITIAL_TRANSFORM, nextSize, viewportSize, minZoom, maxZoom))
  }

  const handlePointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (busy || exporting || !imageSize) return
    dragRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      baseX: transform.offsetX,
      baseY: transform.offsetY,
    }
    try {
      event.currentTarget.setPointerCapture(event.pointerId)
    } catch {
      // Ignore synthetic environments without full pointer capture support.
    }
  }

  const handlePointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current
    if (!drag || drag.pointerId !== event.pointerId) return
    const dx = event.clientX - drag.startX
    const dy = event.clientY - drag.startY
    applyTransform((prev) => ({
      ...prev,
      offsetX: drag.baseX + dx,
      offsetY: drag.baseY + dy,
    }))
  }

  const handlePointerUp = (event: PointerEvent<HTMLDivElement>) => {
    if (dragRef.current?.pointerId === event.pointerId) {
      dragRef.current = null
      try {
        event.currentTarget.releasePointerCapture(event.pointerId)
      } catch {
        // Ignore synthetic environments without full pointer capture support.
      }
    }
  }

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (busy || exporting) return
    const step = event.shiftKey ? KEYBOARD_COARSE_PAN_STEP_PX : KEYBOARD_PAN_STEP_PX
    switch (event.key) {
      case 'ArrowLeft':
        event.preventDefault()
        applyTransform((prev) => ({ ...prev, offsetX: prev.offsetX - step }))
        break
      case 'ArrowRight':
        event.preventDefault()
        applyTransform((prev) => ({ ...prev, offsetX: prev.offsetX + step }))
        break
      case 'ArrowUp':
        event.preventDefault()
        applyTransform((prev) => ({ ...prev, offsetY: prev.offsetY - step }))
        break
      case 'ArrowDown':
        event.preventDefault()
        applyTransform((prev) => ({ ...prev, offsetY: prev.offsetY + step }))
        break
      case '+':
      case '=':
        event.preventDefault()
        applyTransform((prev) => ({ ...prev, zoom: prev.zoom + zoomStep * 2 }))
        break
      case '-':
      case '_':
        event.preventDefault()
        applyTransform((prev) => ({ ...prev, zoom: prev.zoom - zoomStep * 2 }))
        break
      case '0':
        event.preventDefault()
        setTransform(INITIAL_TRANSFORM)
        break
      default:
        break
    }
  }

  const handleSubmit = async () => {
    const img = imageRef.current
    if (!img || !imageSize) return
    setExporting(true)
    setErrorMessage(null)
    try {
      const rect = computeAvatarSourceRect(transform, imageSize, viewportSize, minZoom, maxZoom)
      const blob = await renderCroppedAvatarBlob(img, rect, {
        outputSize,
        mimeType,
        quality,
        clipCircle,
      })
      await onConfirm(blob)
    } catch {
      setErrorMessage(resolvedLabels.exportErrorMessage)
    } finally {
      setExporting(false)
    }
  }

  const coverScale = imageSize ? computeAvatarCoverScale(imageSize, viewportSize) : 1
  const renderedWidth = imageSize ? imageSize.width * coverScale * transform.zoom : viewportSize
  const renderedHeight = imageSize ? imageSize.height * coverScale * transform.zoom : viewportSize
  const isBusy = busy || exporting

  return (
    <AppFormDialog
      open={open}
      onOpenChange={onOpenChange}
      title={resolvedLabels.title}
      description={resolvedLabels.description}
      size="compact"
      busy={isBusy}
      validationError={errorMessage}
      onSubmit={handleSubmit}
      submitDisabled={!imageSize || !objectUrl}
      className={className}
      testId={testId}
      footer={
        <div className="flex w-full items-center justify-between gap-2">
          <Button
            variant="ghost"
            size="sm"
            disabled={isBusy}
            onClick={() => setTransform(INITIAL_TRANSFORM)}
            data-testid={testId ? `${testId}-reset` : undefined}
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            {resolvedLabels.resetLabel}
          </Button>
          <div className="flex items-center gap-2">
            <Button variant="outline" disabled={isBusy} onClick={() => onOpenChange(false)}>
              {resolvedLabels.cancelLabel}
            </Button>
            <Button
              type="submit"
              loading={isBusy}
              disabled={!imageSize || !objectUrl}
              data-testid={testId ? `${testId}-confirm` : undefined}
            >
              {resolvedLabels.confirmLabel}
            </Button>
          </div>
        </div>
      }
    >
      <div className="flex flex-col items-center gap-4">
        <div
          ref={stageRef}
          role="application"
          tabIndex={0}
          aria-label={resolvedLabels.stageAriaLabel}
          aria-roledescription={resolvedLabels.stageRoleDescription}
          data-testid={testId ? `${testId}-stage` : undefined}
          data-crop-shape={shape}
          data-zoom={transform.zoom.toFixed(2)}
          data-offset-x={Math.round(transform.offsetX)}
          data-offset-y={Math.round(transform.offsetY)}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          onKeyDown={handleKeyDown}
          style={{ width: viewportSize, height: viewportSize }}
          className={cn(
            'gkit-avatar-crop-stage gkit-media-backdrop-checker relative select-none overflow-hidden rounded-xl border border-[var(--app-border-strong)] touch-none cursor-grab active:cursor-grabbing focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--app-ring)]',
          )}
        >
          {objectUrl ? (
            <img
              ref={imageRef}
              src={objectUrl}
              alt=""
              draggable={false}
              onLoad={handleImageLoad}
              onError={() => setErrorMessage(resolvedLabels.loadErrorMessage)}
              style={{
                width: renderedWidth,
                height: renderedHeight,
                transform: `translate(-50%, -50%) translate3d(${transform.offsetX}px, ${transform.offsetY}px, 0)`,
              }}
              className="pointer-events-none absolute top-1/2 left-1/2 max-w-none select-none"
            />
          ) : null}
          <div
            aria-hidden="true"
            className={cn(
              'gkit-avatar-crop-stencil pointer-events-none absolute inset-0',
              shape === 'circle' ? 'rounded-full' : 'rounded-lg',
            )}
          />
        </div>

        <div className="flex w-full items-center gap-2">
          <Button
            variant="ghost"
            size="iconSm"
            aria-label={resolvedLabels.zoomOutLabel}
            disabled={isBusy || transform.zoom <= minZoom}
            onClick={() => applyTransform((prev) => ({ ...prev, zoom: prev.zoom - zoomStep * 4 }))}
          >
            <ZoomOut className="h-4 w-4" aria-hidden="true" />
          </Button>
          <AppSlider
            value={transform.zoom}
            min={minZoom}
            max={maxZoom}
            step={zoomStep}
            ariaLabel={resolvedLabels.zoomLabel}
            disabled={isBusy || !imageSize}
            onValueChange={(nextZoom) => applyTransform((prev) => ({ ...prev, zoom: nextZoom }))}
            testId={testId ? `${testId}-zoom` : undefined}
          />
          <Button
            variant="ghost"
            size="iconSm"
            aria-label={resolvedLabels.zoomInLabel}
            disabled={isBusy || transform.zoom >= maxZoom}
            onClick={() => applyTransform((prev) => ({ ...prev, zoom: prev.zoom + zoomStep * 4 }))}
          >
            <ZoomIn className="h-4 w-4" aria-hidden="true" />
          </Button>
        </div>

        <p className="text-center text-xs text-[var(--app-fg-muted)]">{resolvedLabels.keyboardHint}</p>
      </div>
    </AppFormDialog>
  )
}
