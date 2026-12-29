import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react'
import { cn } from '../../lib/cn.js'
import { useWorkbenchUi } from '../../provider/WorkbenchUiProvider.js'

export interface NumberScrubberInputProps {
  value: number
  onChange: (value: number) => void
  onCommit?: (value: number) => void
  /** Invoked when a horizontal pointer scrub begins (pairs with `useDraftState.beginTransaction`). */
  onScrubStart?: () => void
  /** Invoked when a horizontal pointer scrub ends (pairs with `useDraftState.commitTransaction`). */
  onScrubEnd?: (value: number) => void
  /** Draggable label displayed inside the left handle (e.g. `'X'`, `'Scale'`, `'Blur'`). */
  label?: string
  /** Optional unit suffix displayed on the right (e.g. `'px'`, `'%'`, `'deg'`). */
  unit?: string
  min?: number
  max?: number
  /** Base increment step. Defaults to `1`. */
  step?: number
  /** Multiplier applied while holding `Shift` (coarse or custom). Defaults to `10`. */
  shiftMultiplier?: number
  /** Multiplier applied while holding `Alt` (fine adjustment). Defaults to `0.1`. */
  altMultiplier?: number
  /** Horizontal pointer distance in pixels per step. Defaults to `4`. */
  pixelsPerStep?: number
  /** Decimal precision for rounding. Auto-inferred from `step` and `altMultiplier` if omitted. */
  precision?: number
  disabled?: boolean
  ariaLabel?: string
  /** Optional custom `aria-valuetext`; defaults to `<value> <unit>` when `unit` is set. */
  ariaValueText?: string
  className?: string
}

function decimalsOf(num: number): number {
  if (!Number.isFinite(num)) return 0
  const str = String(num)
  if (str.includes('e-')) {
    const [, exp] = str.split('e-')
    return Number(exp) || 0
  }
  const dot = str.indexOf('.')
  return dot >= 0 ? str.length - dot - 1 : 0
}

function clampValue(value: number, min?: number, max?: number): number {
  let out = value
  if (min !== undefined && out < min) out = min
  if (max !== undefined && out > max) out = max
  return out
}

function roundToPrecision(value: number, precision: number): number {
  const factor = 10 ** Math.max(0, Math.min(8, precision))
  const rounded = Math.round(value * factor) / factor
  return Object.is(rounded, -0) ? 0 : rounded
}

/**
 * Figma-style numeric scrubber input combining a horizontal pointer-capture drag label,
 * direct numeric editing, optional unit suffix, `Shift` coarse / `Alt` fine stepping,
 * and keyboard `ArrowUp`/`ArrowDown` + `Enter`/blur commit.
 */
export function NumberScrubberInput({
  value,
  onChange,
  onCommit,
  onScrubStart,
  onScrubEnd,
  label,
  unit,
  min,
  max,
  step = 1,
  shiftMultiplier = 10,
  altMultiplier = 0.1,
  pixelsPerStep = 4,
  precision,
  disabled = false,
  ariaLabel,
  ariaValueText,
  className,
}: NumberScrubberInputProps) {
  const { messages } = useWorkbenchUi()
  const resolvedPrecision = useMemo(() => {
    if (precision !== undefined) return Math.max(0, precision)
    return Math.max(decimalsOf(step), decimalsOf(step * altMultiplier), decimalsOf(value))
  }, [altMultiplier, precision, step, value])

  const formatNum = useCallback((n: number) => String(roundToPrecision(n, resolvedPrecision)), [resolvedPrecision])

  const [text, setText] = useState(() => formatNum(value))
  const [scrubbing, setScrubbing] = useState(false)
  const latestValueRef = useRef(value)
  latestValueRef.current = value
  const cancellingRef = useRef(false)

  const scrubRef = useRef<{
    pointerId: number
    startValue: number
    lastX: number
    accumulatedValue: number
    residualPx: number
    lastEmitted: number
  } | null>(null)

  useEffect(() => {
    if (!scrubbing) {
      setText(formatNum(value))
    }
  }, [value, scrubbing, formatNum])

  const normalize = useCallback(
    (raw: number) => roundToPrecision(clampValue(raw, min, max), resolvedPrecision),
    [max, min, resolvedPrecision],
  )

  const applyScrubPosition = useCallback(
    (clientX: number, shiftKey: boolean, altKey: boolean) => {
      const state = scrubRef.current
      if (!state) return
      const dx = clientX - state.lastX
      if (dx === 0) return
      state.lastX = clientX
      const pxStep = Math.max(1, pixelsPerStep)
      const totalPx = state.residualPx + dx
      const deltaSteps = Math.trunc(totalPx / pxStep)
      state.residualPx = totalPx - deltaSteps * pxStep
      if (deltaSteps === 0) return
      const effectiveStep = step * (shiftKey ? shiftMultiplier : altKey ? altMultiplier : 1)
      state.accumulatedValue = clampValue(state.accumulatedValue + deltaSteps * effectiveStep, min, max)
      const next = normalize(state.accumulatedValue)
      if (next !== state.lastEmitted) {
        state.lastEmitted = next
        setText(formatNum(next))
        onChange(next)
      }
    },
    [altMultiplier, formatNum, max, min, normalize, onChange, pixelsPerStep, shiftMultiplier, step],
  )

  const finishScrub = useCallback(() => {
    const state = scrubRef.current
    if (!state) return
    const finalValue = state.lastEmitted
    scrubRef.current = null
    setScrubbing(false)
    setText(formatNum(finalValue))
    onScrubEnd?.(finalValue)
    if (finalValue !== state.startValue) {
      onCommit?.(finalValue)
    }
  }, [formatNum, onCommit, onScrubEnd])

  useEffect(() => {
    if (!scrubbing) return
    const handleMove = (event: globalThis.PointerEvent) => {
      applyScrubPosition(event.clientX, event.shiftKey, event.altKey)
    }
    const handleUp = () => {
      finishScrub()
    }
    window.addEventListener('pointermove', handleMove)
    window.addEventListener('pointerup', handleUp)
    window.addEventListener('pointercancel', handleUp)
    return () => {
      window.removeEventListener('pointermove', handleMove)
      window.removeEventListener('pointerup', handleUp)
      window.removeEventListener('pointercancel', handleUp)
    }
  }, [applyScrubPosition, finishScrub, scrubbing])

  const handleLabelPointerDown = (event: ReactPointerEvent<HTMLSpanElement>) => {
    if (disabled || (event.button !== 0 && event.pointerType === 'mouse')) return
    event.preventDefault()
    scrubRef.current = {
      pointerId: event.pointerId,
      startValue: latestValueRef.current,
      lastX: event.clientX,
      accumulatedValue: latestValueRef.current,
      residualPx: 0,
      lastEmitted: latestValueRef.current,
    }
    try {
      event.currentTarget.setPointerCapture(event.pointerId)
    } catch {
      // Ignore synthetic pointer events in test environments.
    }
    setScrubbing(true)
    onScrubStart?.()
  }

  const handleLabelPointerMove = (event: ReactPointerEvent<HTMLSpanElement>) => {
    if (!scrubRef.current) return
    applyScrubPosition(event.clientX, event.shiftKey, event.altKey)
  }

  const handleLabelPointerUp = (event: ReactPointerEvent<HTMLSpanElement>) => {
    if (!scrubRef.current) return
    try {
      if (event.currentTarget.hasPointerCapture(event.pointerId)) {
        event.currentTarget.releasePointerCapture(event.pointerId)
      }
    } catch {
      // Ignore synthetic pointer events.
    }
    finishScrub()
  }

  const commitText = useCallback(
    (rawText: string) => {
      const parsed = Number(rawText.trim())
      if (rawText.trim() === '' || !Number.isFinite(parsed)) {
        setText(formatNum(latestValueRef.current))
        return
      }
      const next = normalize(parsed)
      setText(formatNum(next))
      if (next !== latestValueRef.current) {
        onChange(next)
      }
      onCommit?.(next)
    },
    [formatNum, normalize, onChange, onCommit],
  )

  const handleInputKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (disabled) return
    if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
      event.preventDefault()
      const dir = event.key === 'ArrowUp' ? 1 : -1
      const mult = event.shiftKey ? shiftMultiplier : event.altKey ? altMultiplier : 1
      const next = normalize(latestValueRef.current + dir * step * mult)
      setText(formatNum(next))
      if (next !== latestValueRef.current) {
        onChange(next)
        onCommit?.(next)
      }
    } else if (event.key === 'PageUp' || event.key === 'PageDown') {
      event.preventDefault()
      const dir = event.key === 'PageUp' ? 1 : -1
      const next = normalize(latestValueRef.current + dir * step * shiftMultiplier)
      setText(formatNum(next))
      if (next !== latestValueRef.current) {
        onChange(next)
        onCommit?.(next)
      }
    } else if (event.key === 'Home' && min !== undefined) {
      event.preventDefault()
      const next = normalize(min)
      setText(formatNum(next))
      if (next !== latestValueRef.current) {
        onChange(next)
        onCommit?.(next)
      }
    } else if (event.key === 'End' && max !== undefined) {
      event.preventDefault()
      const next = normalize(max)
      setText(formatNum(next))
      if (next !== latestValueRef.current) {
        onChange(next)
        onCommit?.(next)
      }
    } else if (event.key === 'Enter') {
      event.preventDefault()
      commitText(text)
      cancellingRef.current = true
      event.currentTarget.blur()
    } else if (event.key === 'Escape') {
      event.preventDefault()
      cancellingRef.current = true
      setText(formatNum(latestValueRef.current))
      event.currentTarget.blur()
    }
  }

  return (
    <div
      data-slot="number-scrubber"
      data-scrubbing={scrubbing ? 'true' : undefined}
      className={cn(
        'inline-flex h-8 min-w-[6.5rem] items-center overflow-hidden rounded-[var(--app-radius-control)] border border-[var(--app-border-control)] bg-[var(--app-surface)] text-xs text-[var(--app-fg)] shadow-2xs transition-colors focus-within:border-[var(--app-primary)] focus-within:ring-2 focus-within:ring-[var(--app-ring)]',
        scrubbing && 'border-[var(--app-primary)] ring-2 ring-[var(--app-ring)] select-none',
        disabled && 'opacity-50',
        className,
      )}
    >
      {label !== undefined && (
        <span
          data-slot="scrubber-handle"
          onPointerDown={handleLabelPointerDown}
          onPointerMove={handleLabelPointerMove}
          onPointerUp={handleLabelPointerUp}
          onPointerCancel={handleLabelPointerUp}
          className={cn(
            'inline-flex h-full shrink-0 select-none items-center border-r border-[var(--app-border)] bg-[var(--app-surface-muted)]/75 px-2 font-medium text-[var(--app-fg-muted)] transition-colors',
            !disabled && 'cursor-ew-resize hover:bg-[var(--app-surface-hover)] hover:text-[var(--app-fg)]',
            scrubbing && 'bg-[var(--app-primary-soft)] text-[var(--app-primary-text)]',
          )}
        >
          {label}
        </span>
      )}

      <input
        type="text"
        inputMode="decimal"
        role="spinbutton"
        aria-label={ariaLabel ?? label ?? messages.scrubber.ariaLabel}
        aria-valuemin={min}
        aria-valuemax={max}
        aria-valuenow={value}
        aria-valuetext={ariaValueText ?? (unit ? `${formatNum(value)} ${unit}` : undefined)}
        disabled={disabled}
        value={text}
        onChange={(event) => setText(event.target.value)}
        onKeyDown={handleInputKeyDown}
        onBlur={() => {
          if (cancellingRef.current) {
            cancellingRef.current = false
            return
          }
          commitText(text)
        }}
        className="h-full min-w-0 flex-1 bg-transparent px-2 text-right font-mono text-xs tabular-nums text-[var(--app-fg)] focus:outline-none"
      />

      {unit && (
        <span aria-hidden="true" className="shrink-0 select-none pr-2 font-mono text-[11px] text-[var(--app-fg-faint)]">
          {unit}
        </span>
      )}
    </div>
  )
}
