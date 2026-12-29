import { useRef, type PointerEvent } from 'react'
import { cn } from '../lib/cn.js'
import type { MediaComparePin, MediaComparePinCoords } from './compareLightboxHelpers.js'

const PIN_CLICK_MAX_TRAVEL_PX = 4

function clampUnit(value: number): number {
  if (!Number.isFinite(value)) return 0
  return Math.min(1, Math.max(0, Math.round(value * 10000) / 10000))
}

export interface CompareLightboxPinOverlayProps {
  pins?: readonly MediaComparePin[]
  activePinId?: string | null
  onPinSelect?: (id: string) => void
  onPinAdd?: (coords: MediaComparePinCoords) => void
}

/**
 * Interactive pin layer for `AppCompareLightbox`. Enforces a strict `< 4px` pointer-travel
 * drag guard so panning or dragging never drops accidental review pins.
 */
export function CompareLightboxPinOverlay({
  pins,
  activePinId,
  onPinSelect,
  onPinAdd,
}: CompareLightboxPinOverlayProps) {
  const originRef = useRef<{
    pointerId: number
    startX: number
    startY: number
    moved: boolean
  } | null>(null)

  const hasPins = Boolean(pins && pins.length > 0)
  if (!hasPins && !onPinAdd) return null

  const handlePointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (!onPinAdd || event.button !== 0) return
    if (event.target instanceof Element && event.target.closest('[data-compare-pin="true"]')) {
      return
    }
    originRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      moved: false,
    }
  }

  const handlePointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const origin = originRef.current
    if (!origin || origin.pointerId !== event.pointerId) return
    const dist = Math.hypot(event.clientX - origin.startX, event.clientY - origin.startY)
    if (dist >= PIN_CLICK_MAX_TRAVEL_PX) {
      origin.moved = true
    }
  }

  const handlePointerUp = (event: PointerEvent<HTMLDivElement>) => {
    const origin = originRef.current
    if (!origin || origin.pointerId !== event.pointerId) return
    originRef.current = null
    if (!onPinAdd || origin.moved) return
    const dist = Math.hypot(event.clientX - origin.startX, event.clientY - origin.startY)
    if (dist >= PIN_CLICK_MAX_TRAVEL_PX) return

    const rect = event.currentTarget.getBoundingClientRect()
    if (rect.width <= 0 || rect.height <= 0) return
    const x = clampUnit((event.clientX - rect.left) / rect.width)
    const y = clampUnit((event.clientY - rect.top) / rect.height)
    onPinAdd({ x, y })
  }

  const handlePointerCancel = (event: PointerEvent<HTMLDivElement>) => {
    if (originRef.current?.pointerId === event.pointerId) {
      originRef.current = null
    }
  }

  return (
    <div
      data-testid="compare-pin-overlay"
      data-compare-pin-overlay={onPinAdd ? 'true' : undefined}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerCancel}
      className={cn('absolute inset-0 z-10', onPinAdd ? 'pointer-events-auto cursor-crosshair' : 'pointer-events-none')}
    >
      {pins?.map((pin, idx) => {
        const isActive = activePinId !== undefined ? pin.id === activePinId : Boolean(pin.active)
        return (
          <button
            key={pin.id}
            type="button"
            data-compare-pin="true"
            data-pin-id={pin.id}
            data-active={isActive ? 'true' : undefined}
            aria-label={pin.label ?? `Pin ${idx + 1}`}
            aria-pressed={isActive}
            onPointerDown={(event) => event.stopPropagation()}
            onPointerUp={(event) => event.stopPropagation()}
            onClick={(event) => {
              event.stopPropagation()
              onPinSelect?.(pin.id)
              pin.onClick?.(pin)
            }}
            style={{
              left: `${clampUnit(pin.x) * 100}%`,
              top: `${clampUnit(pin.y) * 100}%`,
            }}
            className={cn(
              'pointer-events-auto absolute -translate-x-1/2 -translate-y-1/2 inline-flex h-6 min-w-6 items-center justify-center rounded-full border-2 px-1.5 text-[11px] font-semibold tabular-nums shadow-[var(--app-shadow-floating)] cursor-pointer transition-transform focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--app-ring)]',
              isActive
                ? 'scale-110 border-[var(--app-surface)] bg-[var(--app-danger)] text-[var(--app-on-danger)]'
                : 'border-[var(--app-surface)] bg-[var(--app-primary)] text-[var(--app-on-primary)] hover:scale-105',
            )}
          >
            {pin.label ?? idx + 1}
          </button>
        )
      })}
    </div>
  )
}
