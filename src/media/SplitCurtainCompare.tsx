import { useCallback, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react'
import { MoveHorizontal } from 'lucide-react'
import { Badge } from '../components/ui/Badge.js'
import { cn } from '../lib/cn.js'
import { useWorkbenchUi } from '../provider/WorkbenchUiProvider.js'
import {
  getMediaBackdropClassName,
  getMediaBackdropStyle,
  type MediaBackdropId,
  type MediaBackdropPreset,
} from './AppBackdropSwitcher.js'

function clampPercent(value: number): number {
  if (!Number.isFinite(value)) return 50
  return Math.min(100, Math.max(0, Math.round(value * 10) / 10))
}

export interface SplitCurtainCompareProps {
  before: ReactNode
  after: ReactNode
  beforeLabel?: string
  afterLabel?: string
  /** Controlled split position percentage (`0..100`). */
  value?: number
  defaultValue?: number
  onValueChange?: (position: number) => void
  backdrop?: MediaBackdropId
  backdropPresets?: readonly MediaBackdropPreset[]
  showLabels?: boolean
  pixelated?: boolean
  ariaLabel?: string
  /** Optional overlay layer rendered inside the split stage below the draggable handle (`z-10`). */
  stageOverlay?: ReactNode
  className?: string
  height?: number | string
}

/**
 * Aligned before/after media comparison with a direct draggable vertical split handle,
 * pointer capture across the stage, and full keyboard slider semantics.
 */
export function SplitCurtainCompare({
  before,
  after,
  beforeLabel,
  afterLabel,
  value: controlledValue,
  defaultValue = 50,
  onValueChange,
  backdrop = 'checker',
  backdropPresets,
  showLabels = true,
  pixelated = false,
  ariaLabel,
  stageOverlay,
  className,
  height = 340,
}: SplitCurtainCompareProps) {
  const { messages } = useWorkbenchUi()
  const [internalValue, setInternalValue] = useState(() => clampPercent(defaultValue))
  const [dragging, setDragging] = useState(false)
  const stageRef = useRef<HTMLDivElement | null>(null)

  const position = controlledValue !== undefined ? clampPercent(controlledValue) : internalValue
  const resolvedBeforeLabel = beforeLabel ?? messages.media.before
  const resolvedAfterLabel = afterLabel ?? messages.media.after
  const resolvedAriaLabel = ariaLabel ?? messages.media.split

  const updatePosition = useCallback(
    (next: number) => {
      const clamped = clampPercent(next)
      if (controlledValue === undefined) {
        setInternalValue(clamped)
      }
      onValueChange?.(clamped)
    },
    [controlledValue, onValueChange],
  )

  const updateFromClientX = useCallback(
    (clientX: number) => {
      const stage = stageRef.current
      if (!stage) return
      const rect = stage.getBoundingClientRect()
      if (rect.width <= 0) return
      const ratio = ((clientX - rect.left) / rect.width) * 100
      updatePosition(ratio)
    },
    [updatePosition],
  )

  const handlePointerDown = useCallback(
    (event: PointerEvent<HTMLDivElement>) => {
      if (event.button !== 0) return
      event.stopPropagation()
      event.preventDefault()
      setDragging(true)
      event.currentTarget.setPointerCapture?.(event.pointerId)
      updateFromClientX(event.clientX)
    },
    [updateFromClientX],
  )

  const handlePointerMove = useCallback(
    (event: PointerEvent<HTMLDivElement>) => {
      if (!dragging) return
      event.stopPropagation()
      updateFromClientX(event.clientX)
    },
    [dragging, updateFromClientX],
  )

  const handlePointerUp = useCallback(
    (event: PointerEvent<HTMLDivElement>) => {
      if (!dragging) return
      event.stopPropagation()
      setDragging(false)
      if (event.currentTarget.hasPointerCapture?.(event.pointerId)) {
        event.currentTarget.releasePointerCapture?.(event.pointerId)
      }
    },
    [dragging],
  )

  const handleKeyDown = useCallback(
    (event: KeyboardEvent<HTMLDivElement>) => {
      const step = event.shiftKey ? 10 : 1
      if (event.key === 'ArrowLeft') {
        event.preventDefault()
        updatePosition(position - step)
      } else if (event.key === 'ArrowRight') {
        event.preventDefault()
        updatePosition(position + step)
      } else if (event.key === 'PageDown') {
        event.preventDefault()
        updatePosition(position - 10)
      } else if (event.key === 'PageUp') {
        event.preventDefault()
        updatePosition(position + 10)
      } else if (event.key === 'Home') {
        event.preventDefault()
        updatePosition(0)
      } else if (event.key === 'End') {
        event.preventDefault()
        updatePosition(100)
      }
    },
    [position, updatePosition],
  )

  const handleStagePointerDown = useCallback(
    (event: PointerEvent<HTMLDivElement>) => {
      if (
        event.target instanceof Element &&
        event.target.closest('[data-compare-pin-overlay="true"], [data-compare-pin="true"]')
      ) {
        return
      }
      handlePointerDown(event)
    },
    [handlePointerDown],
  )

  const stageHeight = typeof height === 'number' ? `${height}px` : height
  const roundedPosition = Math.round(position)

  return (
    <div
      ref={stageRef}
      data-testid="split-curtain-stage"
      onPointerDown={handleStagePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      className={cn(
        'relative flex w-full items-center justify-center overflow-hidden rounded-xl border border-[var(--app-border)] select-none touch-none cursor-ew-resize',
        pixelated
          ? '[&_img]:[image-rendering:pixelated] [&_canvas]:[image-rendering:pixelated]'
          : '[&_img]:[image-rendering:auto] [&_canvas]:[image-rendering:auto]',
        getMediaBackdropClassName(backdrop, backdropPresets),
        className,
      )}
      style={{
        height: stageHeight,
        ...getMediaBackdropStyle(backdrop, backdropPresets),
      }}
    >
      {/* After layer (full underlying stage) */}
      <div className="pointer-events-none flex h-full w-full items-center justify-center p-4 [&_img]:max-h-full [&_img]:max-w-full [&_img]:object-contain">
        {after}
      </div>

      {/* Before layer (clipped to left portion of identical bounds) */}
      <div
        data-testid="split-curtain-before-layer"
        className="pointer-events-none absolute inset-0 flex items-center justify-center p-4 [&_img]:max-h-full [&_img]:max-w-full [&_img]:object-contain"
        style={{ clipPath: `inset(0 ${100 - position}% 0 0)` }}
      >
        {before}
      </div>

      {showLabels && (
        <>
          <div className="pointer-events-none absolute left-3 top-3">
            <Badge variant="neutral">{resolvedBeforeLabel}</Badge>
          </div>
          <div className="pointer-events-none absolute right-3 top-3">
            <Badge variant="primary">{resolvedAfterLabel}</Badge>
          </div>
        </>
      )}

      {stageOverlay}

      {/* Draggable vertical curtain divider & accessible slider handle */}
      <div
        role="slider"
        tabIndex={0}
        aria-label={resolvedAriaLabel}
        aria-orientation="horizontal"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={roundedPosition}
        aria-valuetext={`${roundedPosition}%`}
        data-testid="split-curtain-handle"
        onKeyDown={handleKeyDown}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        className="group absolute inset-y-0 z-20 -translate-x-1/2 flex w-6 cursor-ew-resize items-center justify-center focus-visible:outline-none"
        style={{ left: `${position}%` }}
      >
        <span aria-hidden="true" className="h-full w-0.5 bg-[var(--app-primary)] shadow-[var(--app-shadow-floating)]" />
        <span
          aria-hidden="true"
          className={cn(
            'absolute flex h-8 w-8 items-center justify-center rounded-full border border-[var(--app-primary-border)] bg-[var(--app-surface-raised)] text-[var(--app-fg)] shadow-[var(--app-shadow-floating)] transition-transform group-focus-visible:ring-2 group-focus-visible:ring-[var(--app-ring)]',
            dragging && 'scale-105 border-[var(--app-primary)]',
          )}
        >
          <MoveHorizontal className="h-4 w-4" aria-hidden="true" />
        </span>
      </div>
    </div>
  )
}
