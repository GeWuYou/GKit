import { useCallback, useEffect, useRef, useState, type PointerEvent, type ReactNode, type WheelEvent } from 'react'
import { Grid2X2, Maximize2, ZoomIn, ZoomOut } from 'lucide-react'
import { AppActionTooltip } from '../components/ui/AppActionTooltip.js'
import { Button } from '../components/ui/Button.js'
import { cn } from '../lib/cn.js'
import { useWorkbenchUi } from '../provider/WorkbenchUiProvider.js'
import {
  getMediaBackdropClassName,
  getMediaBackdropStyle,
  type MediaBackdropId,
  type MediaBackdropPreset,
} from './AppBackdropSwitcher.js'

const DEFAULT_MIN_ZOOM = 0.25
const DEFAULT_MAX_ZOOM = 16
const ZOOM_STEP_FACTOR = 1.25
const WHEEL_ZOOM_FACTOR = 1.15

function clampZoom(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return 1
  return Math.min(max, Math.max(min, Math.round(value * 1000) / 1000))
}

function isEditableElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  const tag = target.tagName
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable
}

export interface MediaViewportCanvasProps {
  children: ReactNode
  backdrop?: MediaBackdropId
  backdropPresets?: readonly MediaBackdropPreset[]
  minZoom?: number
  maxZoom?: number
  /** Controlled zoom multiplier (`1` = 100%). */
  zoom?: number
  defaultZoom?: number
  onZoomChange?: (nextZoom: number) => void
  /** Controlled rendering mode (`true` = `image-rendering: pixelated`, `false` = `auto`). */
  pixelated?: boolean
  defaultPixelated?: boolean
  onPixelatedChange?: (nextPixelated: boolean) => void
  /** Show the built-in zoom/fit/pixel toolbar above the stage. Defaults to `true`. */
  showToolbar?: boolean
  /** Optional extra controls placed on the trailing edge of the toolbar. */
  toolbarEnd?: ReactNode
  /** Stage height CSS value or pixel number. Defaults to `'320px'`. */
  height?: number | string
  ariaLabel?: string
  className?: string
  stageClassName?: string
}

/**
 * Interactive pan/zoom media inspection stage with wheel zoom (`0.25x..16x`),
 * `Space`+drag and middle-button panning, pixelated vs smooth rendering toggle,
 * double-click fit reset, and calibrated neutral backdrops without raw scrollbars.
 */
export function MediaViewportCanvas({
  children,
  backdrop = 'checker',
  backdropPresets,
  minZoom = DEFAULT_MIN_ZOOM,
  maxZoom = DEFAULT_MAX_ZOOM,
  zoom: controlledZoom,
  defaultZoom = 1,
  onZoomChange,
  pixelated: controlledPixelated,
  defaultPixelated = false,
  onPixelatedChange,
  showToolbar = true,
  toolbarEnd,
  height = 320,
  ariaLabel,
  className,
  stageClassName,
}: MediaViewportCanvasProps) {
  const { messages } = useWorkbenchUi()

  const [internalZoom, setInternalZoom] = useState(() => clampZoom(defaultZoom, minZoom, maxZoom))
  const [internalPixelated, setInternalPixelated] = useState(defaultPixelated)
  const [isFitMode, setIsFitMode] = useState(true)
  const [pan, setPan] = useState({ x: 0, y: 0 })
  const [spacePressed, setSpacePressed] = useState(false)
  const [isPanning, setIsPanning] = useState(false)

  const dragOriginRef = useRef<{
    pointerId: number
    startX: number
    startY: number
    panX: number
    panY: number
  } | null>(null)

  const zoom = controlledZoom !== undefined ? clampZoom(controlledZoom, minZoom, maxZoom) : internalZoom
  const pixelated = controlledPixelated !== undefined ? controlledPixelated : internalPixelated

  const setZoom = useCallback(
    (next: number, fit = false) => {
      const clamped = clampZoom(next, minZoom, maxZoom)
      setIsFitMode(fit)
      if (controlledZoom === undefined) {
        setInternalZoom(clamped)
      }
      onZoomChange?.(clamped)
    },
    [controlledZoom, maxZoom, minZoom, onZoomChange],
  )

  const setPixelated = useCallback(
    (next: boolean) => {
      if (controlledPixelated === undefined) {
        setInternalPixelated(next)
      }
      onPixelatedChange?.(next)
    },
    [controlledPixelated, onPixelatedChange],
  )

  const resetToFit = useCallback(() => {
    setPan({ x: 0, y: 0 })
    setZoom(1, true)
  }, [setZoom])

  const resetToActualSize = useCallback(() => {
    setPan({ x: 0, y: 0 })
    setZoom(1, false)
  }, [setZoom])

  const handleZoomIn = useCallback(() => {
    setZoom(zoom * ZOOM_STEP_FACTOR, false)
  }, [setZoom, zoom])

  const handleZoomOut = useCallback(() => {
    setZoom(zoom / ZOOM_STEP_FACTOR, false)
  }, [setZoom, zoom])

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.code === 'Space' && !event.repeat && !isEditableElement(event.target)) {
        setSpacePressed(true)
      }
    }
    const onKeyUp = (event: KeyboardEvent) => {
      if (event.code === 'Space') {
        setSpacePressed(false)
      }
    }
    const onWindowBlur = () => {
      setSpacePressed(false)
      setIsPanning(false)
      dragOriginRef.current = null
    }
    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('keyup', onKeyUp)
    window.addEventListener('blur', onWindowBlur)
    return () => {
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('keyup', onKeyUp)
      window.removeEventListener('blur', onWindowBlur)
    }
  }, [])

  const handleWheel = useCallback(
    (event: WheelEvent<HTMLDivElement>) => {
      if (event.deltaY === 0) return
      event.preventDefault()
      const next = event.deltaY < 0 ? zoom * WHEEL_ZOOM_FACTOR : zoom / WHEEL_ZOOM_FACTOR
      setZoom(next, false)
    },
    [setZoom, zoom],
  )

  const handlePointerDown = useCallback(
    (event: PointerEvent<HTMLDivElement>) => {
      const canPan = event.button === 1 || (event.button === 0 && spacePressed)
      if (!canPan) return
      event.preventDefault()
      dragOriginRef.current = {
        pointerId: event.pointerId,
        startX: event.clientX,
        startY: event.clientY,
        panX: pan.x,
        panY: pan.y,
      }
      setIsPanning(true)
      event.currentTarget.setPointerCapture?.(event.pointerId)
    },
    [pan.x, pan.y, spacePressed],
  )

  const handlePointerMove = useCallback((event: PointerEvent<HTMLDivElement>) => {
    const origin = dragOriginRef.current
    if (!origin || origin.pointerId !== event.pointerId) return
    setPan({
      x: origin.panX + (event.clientX - origin.startX),
      y: origin.panY + (event.clientY - origin.startY),
    })
  }, [])

  const endPan = useCallback((event: PointerEvent<HTMLDivElement>) => {
    const origin = dragOriginRef.current
    if (!origin || origin.pointerId !== event.pointerId) return
    dragOriginRef.current = null
    setIsPanning(false)
    if (event.currentTarget.hasPointerCapture?.(event.pointerId)) {
      event.currentTarget.releasePointerCapture?.(event.pointerId)
    }
  }, [])

  const stageHeightStyle = typeof height === 'number' ? `${height}px` : height
  const zoomPercent = Math.round(zoom * 100)

  return (
    <div
      className={cn(
        'flex flex-col overflow-hidden rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)]',
        className,
      )}
    >
      {showToolbar && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--app-border)] bg-[var(--app-surface-muted)] px-2.5 py-1.5">
          <div className="flex flex-wrap items-center gap-1">
            <AppActionTooltip content={messages.media.zoomOut}>
              <Button
                variant="ghost"
                size="iconSm"
                aria-label={messages.media.zoomOut}
                disabled={zoom <= minZoom}
                onClick={handleZoomOut}
              >
                <ZoomOut className="h-3.5 w-3.5" aria-hidden="true" />
              </Button>
            </AppActionTooltip>

            <span
              data-testid="media-zoom-readout"
              className="min-w-11 text-center font-mono text-xs font-medium tabular-nums text-[var(--app-fg)]"
            >
              {zoomPercent}%
            </span>

            <AppActionTooltip content={messages.media.zoomIn}>
              <Button
                variant="ghost"
                size="iconSm"
                aria-label={messages.media.zoomIn}
                disabled={zoom >= maxZoom}
                onClick={handleZoomIn}
              >
                <ZoomIn className="h-3.5 w-3.5" aria-hidden="true" />
              </Button>
            </AppActionTooltip>

            <Button
              variant={!isFitMode && zoomPercent === 100 ? 'secondary' : 'ghost'}
              size="sm"
              className="h-7 px-2 text-xs"
              onClick={resetToActualSize}
            >
              {messages.media.actualSize}
            </Button>

            <Button
              variant={isFitMode ? 'secondary' : 'ghost'}
              size="sm"
              className="h-7 gap-1 px-2 text-xs"
              onClick={resetToFit}
            >
              <Maximize2 className="h-3 w-3" aria-hidden="true" />
              <span>{messages.media.fit}</span>
            </Button>

            <Button
              variant={pixelated ? 'soft' : 'ghost'}
              size="sm"
              aria-pressed={pixelated}
              className="h-7 gap-1 px-2 text-xs"
              onClick={() => setPixelated(!pixelated)}
            >
              <Grid2X2 className="h-3 w-3" aria-hidden="true" />
              <span>{pixelated ? messages.media.pixelMode : messages.media.smoothMode}</span>
            </Button>
          </div>

          {toolbarEnd ? <div className="flex items-center gap-1.5">{toolbarEnd}</div> : null}
        </div>
      )}

      <div
        role="region"
        aria-label={ariaLabel}
        data-testid="media-viewport-stage"
        data-fit-mode={isFitMode ? 'true' : 'false'}
        data-pixelated={pixelated ? 'true' : 'false'}
        onWheel={handleWheel}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={endPan}
        onPointerCancel={endPan}
        onDoubleClick={resetToFit}
        className={cn(
          'relative flex w-full items-center justify-center overflow-hidden select-none',
          isPanning ? 'cursor-grabbing' : spacePressed ? 'cursor-grab' : 'cursor-default',
          getMediaBackdropClassName(backdrop, backdropPresets),
          stageClassName,
        )}
        style={{
          height: stageHeightStyle,
          ...getMediaBackdropStyle(backdrop, backdropPresets),
        }}
      >
        <div
          data-testid="media-viewport-transform"
          className={cn(
            'flex max-h-full max-w-full items-center justify-center p-4',
            isFitMode &&
              '[&_img]:max-h-full [&_img]:max-w-full [&_img]:object-contain [&_canvas]:max-h-full [&_canvas]:max-w-full',
            pixelated
              ? '[&_img]:[image-rendering:pixelated] [&_canvas]:[image-rendering:pixelated]'
              : '[&_img]:[image-rendering:auto] [&_canvas]:[image-rendering:auto]',
          )}
          style={{
            transform: `translate3d(${pan.x}px, ${pan.y}px, 0) scale(${zoom})`,
            transformOrigin: 'center center',
            imageRendering: pixelated ? 'pixelated' : 'auto',
          }}
        >
          {children}
        </div>
      </div>
    </div>
  )
}
