import { useState } from 'react'
import { Input, type InputProps } from './Controls.js'

interface AppNumericInputBaseProps extends Omit<
  InputProps,
  'type' | 'value' | 'defaultValue' | 'onChange' | 'min' | 'max' | 'step'
> {
  min?: number
  max?: number
  step?: number | 'any'
  /** Restrict parsed and committed values to integers. Defaults to `false`. */
  integer?: boolean
}

export interface AppNumericInputRequiredProps extends AppNumericInputBaseProps {
  /** Keep empty input from committing `null`; blurs back to the committed value. */
  allowEmpty?: false
  value: number
  onValueChange: (next: number) => void
}

export interface AppNumericInputNullableProps extends AppNumericInputBaseProps {
  /** Allow clearing the input to commit `null`. */
  allowEmpty: true
  value: number | null | undefined
  onValueChange: (next: number | null) => void
}

export type AppNumericInputProps = AppNumericInputRequiredProps | AppNumericInputNullableProps

function formatNumericValue(value: number | null | undefined): string {
  return typeof value === 'number' && Number.isFinite(value) ? String(value) : ''
}

function clampNumericValue(value: number, min?: number, max?: number): number {
  let next = value
  if (typeof min === 'number' && Number.isFinite(min) && next < min) {
    next = min
  }
  if (typeof max === 'number' && Number.isFinite(max) && next > max) {
    next = max
  }
  return Object.is(next, -0) ? 0 : next
}

function normalizeCommitValue(value: number, integer: boolean, min?: number, max?: number): number {
  const normalized = integer ? Math.round(value) : value
  return clampNumericValue(normalized, min, max)
}

/**
 * Controlled draft-preserving numeric `<Input>` preventing the `Number('') === 0` "030"
 * snap bug when users clear and retype digits. Supports `min`, `max`, `step`, `integer`,
 * and `allowEmpty`, clamping and normalizing on blur.
 */
export function AppNumericInput(props: AppNumericInputProps) {
  const {
    value,
    onValueChange,
    min,
    max,
    step,
    integer = false,
    allowEmpty = false,
    inputMode,
    onFocus,
    onBlur,
    ...rest
  } = props

  const [focused, setFocused] = useState(false)
  const [draft, setDraft] = useState(() => formatNumericValue(value))

  const displayValue = focused ? draft : formatNumericValue(value)

  const emitValue = (next: number | null) => {
    ;(onValueChange as (next: number | null) => void)(next)
  }

  return (
    <Input
      {...rest}
      type="number"
      inputMode={inputMode ?? (integer ? 'numeric' : 'decimal')}
      min={min}
      max={max}
      step={step ?? (integer ? 1 : undefined)}
      value={displayValue}
      onFocus={(event) => {
        setFocused(true)
        setDraft(formatNumericValue(value))
        onFocus?.(event)
      }}
      onChange={(event) => {
        const raw = event.target.value
        setDraft(raw)
        const trimmed = raw.trim()
        if (trimmed === '') {
          if (allowEmpty) emitValue(null)
          return
        }
        const parsed = Number(trimmed)
        if (!Number.isFinite(parsed)) return
        if (integer && !Number.isInteger(parsed)) return
        emitValue(parsed)
      }}
      onBlur={(event) => {
        setFocused(false)
        const trimmed = draft.trim()
        if (trimmed === '') {
          if (allowEmpty) {
            emitValue(null)
            setDraft('')
          } else {
            setDraft(formatNumericValue(value))
          }
          onBlur?.(event)
          return
        }
        const parsed = Number(trimmed)
        if (Number.isFinite(parsed)) {
          const committed = normalizeCommitValue(parsed, integer, min, max)
          emitValue(committed)
          setDraft(String(committed))
        } else {
          setDraft(formatNumericValue(value))
        }
        onBlur?.(event)
      }}
    />
  )
}
