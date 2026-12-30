import { useEffect, useId, useState } from 'react'
import { Check, RotateCcw } from 'lucide-react'
import { cn } from '../../lib/cn.js'
import { useWorkbenchUi } from '../../provider/WorkbenchUiProvider.js'
import { DEFAULT_LIGHT_ACCENT, deriveThemePalette, normalizeHexColor } from '../../theme/derivePalette.js'
import { Button } from '../ui/Button.js'
import { Input, Label } from '../ui/Controls.js'

export interface PersonalizationColorSwatch {
  readonly id?: string
  readonly label: string
  readonly hex: string
}

export interface PersonalizationColorControlProps {
  /** Active accent color in hex format (`#rrggbb`). */
  value: string
  /** Called with a validated normalized `#rrggbb` color, or `null` when reset to preset default. */
  onChange: (hex: string | null) => void
  /** Selectable accent color swatches. */
  swatches?: readonly PersonalizationColorSwatch[]
  /** Section legend label. Defaults to `messages.personalization.accentColor`. */
  label?: string
  /** Custom hex input label. Defaults to `messages.personalization.customColor`. */
  customColorLabel?: string
  /** Shows a reset button to clear custom override back to `null`. */
  isCustom?: boolean
  disabled?: boolean
  className?: string
}

/**
 * Accent color control combining preset swatches, a validated hex `<Input>`,
 * and a native `<input type="color">` picker.
 */
export function PersonalizationColorControl({
  value,
  onChange,
  swatches = [],
  label,
  customColorLabel,
  isCustom = false,
  disabled = false,
  className,
}: PersonalizationColorControlProps) {
  const { messages } = useWorkbenchUi()
  const inputId = useId()
  const errorId = `${inputId}-error`

  const normalizedValue = normalizeHexColor(value) ?? DEFAULT_LIGHT_ACCENT
  const [draft, setDraft] = useState(normalizedValue)
  const [invalid, setInvalid] = useState(false)

  useEffect(() => {
    setDraft(normalizedValue)
    setInvalid(false)
  }, [normalizedValue])

  const resolvedLabel = label ?? messages.personalization.accentColor
  const resolvedCustomLabel = customColorLabel ?? messages.personalization.customColor

  const commitDraft = (raw: string) => {
    const trimmed = raw.trim()
    if (trimmed === '') {
      if (isCustom) {
        onChange(null)
        setInvalid(false)
      } else {
        setDraft(normalizedValue)
        setInvalid(false)
      }
      return
    }
    const normalized = normalizeHexColor(trimmed)
    if (normalized) {
      setDraft(normalized)
      setInvalid(false)
      if (normalized !== normalizedValue) {
        onChange(normalized)
      }
    } else {
      setInvalid(true)
    }
  }

  return (
    <fieldset className={cn('m-0 grid min-w-0 gap-3 border-0 p-0', className)} disabled={disabled}>
      <div className="flex items-center justify-between gap-2">
        <legend className="text-sm font-semibold text-[var(--app-fg)]">{resolvedLabel}</legend>
        {isCustom && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => {
              setInvalid(false)
              onChange(null)
            }}
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{messages.common.reset}</span>
          </Button>
        )}
      </div>

      {swatches.length > 0 && (
        <div role="group" aria-label={resolvedLabel} className="flex flex-wrap items-center gap-2">
          {swatches.map((swatch) => {
            const swatchHex = normalizeHexColor(swatch.hex) ?? DEFAULT_LIGHT_ACCENT
            const active = swatchHex === normalizedValue
            const onSwatch = deriveThemePalette(swatchHex, 'light').onPrimary
            return (
              <button
                key={swatch.id ?? `${swatch.label}-${swatchHex}`}
                type="button"
                aria-label={swatch.label}
                aria-pressed={active}
                disabled={disabled}
                onClick={() => {
                  setDraft(swatchHex)
                  setInvalid(false)
                  onChange(swatchHex)
                }}
                className={cn(
                  'inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full border-2 transition-transform cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--app-ring)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--app-surface)] disabled:pointer-events-none disabled:opacity-50',
                  active ? 'border-[var(--app-fg)] scale-105' : 'border-transparent hover:scale-105',
                )}
                style={{ backgroundColor: swatchHex, color: onSwatch }}
              >
                {active && <Check className="h-4 w-4" aria-hidden="true" />}
              </button>
            )
          })}
        </div>
      )}

      <div className="grid gap-1.5">
        <Label htmlFor={inputId}>{resolvedCustomLabel}</Label>
        <div className="flex items-center gap-2">
          <input
            type="color"
            value={normalizedValue}
            aria-label={resolvedCustomLabel}
            disabled={disabled}
            onChange={(event) => {
              const next = normalizeHexColor(event.target.value)
              if (next) {
                setDraft(next)
                setInvalid(false)
                onChange(next)
              }
            }}
            className="h-9 w-11 shrink-0 cursor-pointer rounded-lg border border-[var(--app-border-control)] bg-[var(--app-surface)] p-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--app-ring)] disabled:cursor-not-allowed disabled:opacity-50"
          />
          <Input
            id={inputId}
            type="text"
            value={draft}
            placeholder="#rrggbb"
            maxLength={7}
            spellCheck={false}
            autoComplete="off"
            aria-invalid={invalid || undefined}
            aria-describedby={invalid ? errorId : undefined}
            disabled={disabled}
            onChange={(event) => {
              const nextRaw = event.target.value
              setDraft(nextRaw)
              const normalized = normalizeHexColor(nextRaw)
              if (normalized) {
                setInvalid(false)
                onChange(normalized)
              }
            }}
            onBlur={() => commitDraft(draft)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault()
                commitDraft(draft)
              }
            }}
            className="font-mono"
          />
        </div>
        {invalid && (
          <p id={errorId} role="alert" className="m-0 text-xs text-[var(--app-danger)]">
            {resolvedCustomLabel} (#rrggbb)
          </p>
        )}
      </div>
    </fieldset>
  )
}
