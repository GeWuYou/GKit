import { useCallback, useEffect, useId, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { cn } from '../../lib/cn.js'
import { useWorkbenchUi } from '../../provider/WorkbenchUiProvider.js'
import { Textarea, type TextareaProps } from './Controls.js'

export interface AppResizableTextareaProps extends TextareaProps {
  /** Minimum height in px. Defaults to `72`. */
  minHeight?: number
  /** Maximum height in px. Defaults to `480`. */
  maxHeight?: number
  /** Optional initial height in px. */
  defaultHeight?: number
  /** Accessible label for the textarea used in the separator handle description. */
  label?: string
  /** Optional override for the resize separator handle `aria-label`. */
  resizeLabel?: string
  /** Called whenever height changes via pointer drag, keyboard, or reset. */
  onHeightChange?: (height: number | null) => void
  containerClassName?: string
}

interface DragState {
  element: HTMLElement
  pointerId: number
  startY: number
  startHeight: number
  scale: number
  originalHeight: number | null
}

function clampHeight(height: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, height))
}

/**
 * Accessible vertically resizable textarea with a keyboard-operable `role="separator"` handle,
 * CSS zoom/transform scale compensation, pointer capture, and Escape/blur drag cancellation.
 */
export function AppResizableTextarea({
  id,
  minHeight = 72,
  maxHeight = 480,
  defaultHeight,
  label,
  resizeLabel,
  disabled = false,
  onHeightChange,
  containerClassName,
  className,
  style,
  ref,
  ...textareaProps
}: AppResizableTextareaProps) {
  const { messages } = useWorkbenchUi()
  const generatedId = useId()
  const controlId = id ?? `resizable-textarea-${generatedId}`

  const rootRef = useRef<HTMLDivElement | null>(null)
  const dragRef = useRef<DragState | null>(null)

  const [manualHeight, setManualHeight] = useState<number | null>(
    defaultHeight !== undefined ? clampHeight(defaultHeight, minHeight, maxHeight) : null,
  )
  const [measuredHeight, setMeasuredHeight] = useState<number>(defaultHeight ?? minHeight)

  const currentHeightRef = useRef(measuredHeight)
  currentHeightRef.current = manualHeight ?? measuredHeight

  const measureCurrentMetrics = useCallback(() => {
    const el = rootRef.current
    if (!el) return { height: currentHeightRef.current, scale: 1 }
    const box = el.getBoundingClientRect()
    const scale = el.offsetWidth > 0 && box.width > 0 ? box.width / el.offsetWidth : 1
    const height = box.height > 0 ? box.height / scale : currentHeightRef.current
    return { height, scale }
  }, [])

  const applyHeight = useCallback(
    (nextHeight: number) => {
      const clamped = Math.round(clampHeight(nextHeight, minHeight, maxHeight))
      setManualHeight(clamped)
      setMeasuredHeight(clamped)
      onHeightChange?.(clamped)
    },
    [minHeight, maxHeight, onHeightChange],
  )

  const resetHeight = useCallback(() => {
    const fallback = defaultHeight !== undefined ? clampHeight(defaultHeight, minHeight, maxHeight) : null
    setManualHeight(fallback)
    setMeasuredHeight(fallback ?? minHeight)
    onHeightChange?.(fallback)
  }, [defaultHeight, minHeight, maxHeight, onHeightChange])

  const clearDrag = useCallback(
    (restore: boolean) => {
      const active = dragRef.current
      dragRef.current = null
      if (!active) return
      if (active.element.hasPointerCapture?.(active.pointerId)) {
        try {
          active.element.releasePointerCapture(active.pointerId)
        } catch {
          // Ignore if capture was already released by the browser.
        }
      }
      if (restore) {
        if (active.originalHeight === null) {
          setManualHeight(null)
          setMeasuredHeight(minHeight)
          onHeightChange?.(null)
        } else {
          applyHeight(active.originalHeight)
        }
      }
    },
    [applyHeight, minHeight, onHeightChange],
  )

  useEffect(() => {
    const onWindowBlur = () => clearDrag(true)
    window.addEventListener('blur', onWindowBlur)
    return () => {
      window.removeEventListener('blur', onWindowBlur)
      clearDrag(false)
    }
  }, [clearDrag])

  useEffect(() => {
    if (disabled) clearDrag(true)
  }, [disabled, clearDrag])

  useEffect(() => {
    const el = rootRef.current
    if (!el) return
    const sync = () => {
      const { height } = measureCurrentMetrics()
      if (height > 0) setMeasuredHeight(Math.round(height))
    }
    sync()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(sync)
    observer.observe(el)
    return () => observer.disconnect()
  }, [measureCurrentMetrics])

  const handlePointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (disabled || event.button !== 0 || event.isPrimary === false) return
    event.preventDefault()
    clearDrag(false)
    const { height, scale } = measureCurrentMetrics()
    const startHeight = manualHeight ?? (height > 0 ? height : minHeight)
    dragRef.current = {
      element: event.currentTarget,
      pointerId: event.pointerId,
      startY: event.clientY,
      startHeight,
      scale,
      originalHeight: manualHeight,
    }
    event.currentTarget.focus({ preventScroll: true })
    try {
      event.currentTarget.setPointerCapture?.(event.pointerId)
    } catch {
      // Synthetic pointer events in test environments may reject pointer capture.
    }
  }

  const handlePointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const active = dragRef.current
    if (!active || active.pointerId !== event.pointerId) return
    const delta = (event.clientY - active.startY) / active.scale
    applyHeight(active.startHeight + delta)
  }

  const handlePointerUp = (event: PointerEvent<HTMLDivElement>) => {
    const active = dragRef.current
    if (!active || active.pointerId !== event.pointerId) return
    const delta = (event.clientY - active.startY) / active.scale
    applyHeight(active.startHeight + delta)
    clearDrag(false)
  }

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (disabled) return
    const el = rootRef.current
    const step = el ? Number.parseFloat(getComputedStyle(el).fontSize) || 16 : 16
    const current = manualHeight ?? measuredHeight

    if (event.key === 'Escape') {
      if (dragRef.current) {
        event.preventDefault()
        event.stopPropagation()
        clearDrag(true)
      }
      return
    }
    if (event.key === 'Enter') {
      event.preventDefault()
      event.stopPropagation()
      clearDrag(false)
      resetHeight()
      return
    }
    if (event.key === 'Home') {
      event.preventDefault()
      event.stopPropagation()
      applyHeight(minHeight)
      return
    }
    if (event.key === 'End') {
      event.preventDefault()
      event.stopPropagation()
      applyHeight(maxHeight)
      return
    }
    if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
      event.preventDefault()
      event.stopPropagation()
      const delta = step * (event.shiftKey ? 5 : 1) * (event.key === 'ArrowUp' ? -1 : 1)
      applyHeight(current + delta)
    }
  }

  const effectiveHeight = manualHeight ?? measuredHeight
  const computedResizeLabel =
    resizeLabel ?? (label ? `${messages.workbench.resizeHandle} (${label})` : messages.workbench.resizeHandle)

  return (
    <div
      ref={rootRef}
      data-slot="resizable-textarea"
      style={{
        minHeight: `${minHeight}px`,
        maxHeight: `${maxHeight}px`,
        ...(manualHeight !== null ? { height: `${manualHeight}px` } : {}),
      }}
      className={cn('relative grid w-full min-w-0', containerClassName)}
    >
      <Textarea
        ref={ref}
        id={controlId}
        disabled={disabled}
        style={style}
        className={cn('h-full min-h-full resize-none pb-4', className)}
        {...textareaProps}
      />
      {!disabled && (
        <div
          role="separator"
          aria-orientation="horizontal"
          tabIndex={0}
          aria-controls={controlId}
          aria-label={computedResizeLabel}
          aria-valuemin={Math.round(minHeight)}
          aria-valuemax={Math.round(maxHeight)}
          aria-valuenow={Math.round(effectiveHeight)}
          aria-valuetext={`${Math.round(effectiveHeight)}px`}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={() => clearDrag(true)}
          onLostPointerCapture={() => clearDrag(true)}
          onKeyDown={handleKeyDown}
          onDoubleClick={resetHeight}
          className="absolute inset-x-3 bottom-1 z-10 flex h-3 cursor-ns-resize touch-none items-center justify-center rounded-sm text-[var(--app-fg-faint)] hover:text-[var(--app-fg-muted)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--app-ring)]"
        >
          <span aria-hidden="true" className="h-1 w-8 rounded-full bg-[var(--app-border-strong)]" />
        </div>
      )}
    </div>
  )
}
