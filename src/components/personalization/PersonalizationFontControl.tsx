import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { Type } from 'lucide-react'
import { cn } from '../../lib/cn.js'
import {
  localFontAvailability,
  normalizeLocalFontFamily,
  readLocalFontFamilies,
  type LocalFontReadResult,
  type LocalFontTarget,
} from '../../platform/browser.js'
import { useWorkbenchUi } from '../../provider/WorkbenchUiProvider.js'
import { AppCombobox, type ComboboxOption } from '../ui/AppCombobox.js'
import { Button } from '../ui/Button.js'
import { Label } from '../ui/Controls.js'

export interface PersonalizationFontOption {
  readonly value: string
  readonly label: string
  readonly description?: string
}

export interface PersonalizationFontControlProps {
  /** Selected font family name (`''` means system default). */
  value: string
  onChange: (fontFamily: string) => void
  /** Optional preset font options in addition to system default and loaded local fonts. */
  options?: readonly PersonalizationFontOption[]
  /** Label for the font selector. Defaults to `messages.personalization.fontFamily`. */
  label?: string
  /** Optional `LocalFontTarget` override (primarily for testing). */
  localFontTarget?: LocalFontTarget
  /** Hide the local fonts trigger completely when the browser does not support Local Font Access. Defaults to `false`. */
  hideUnsupportedLocalFonts?: boolean
  disabled?: boolean
  className?: string
}

/**
 * Font family selector built on `<AppCombobox>` with an optional user-triggered
 * `readLocalFontFamilies()` button that gracefully disables or hides when unsupported.
 */
export function PersonalizationFontControl({
  value,
  onChange,
  options = [],
  label,
  localFontTarget,
  hideUnsupportedLocalFonts = false,
  disabled = false,
  className,
}: PersonalizationFontControlProps) {
  const { messages } = useWorkbenchUi()
  const fieldId = useId()
  const [localFamilies, setLocalFamilies] = useState<readonly string[]>([])
  const [loading, setLoading] = useState(false)
  const [lastResult, setLastResult] = useState<LocalFontReadResult['status'] | null>(null)
  const mountedRef = useRef(true)

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
    }
  }, [])

  const availability = localFontAvailability(localFontTarget)
  const resolvedLabel = label ?? messages.personalization.fontFamily
  const systemDefaultLabel = messages.personalization.systemDefaultFont

  const comboboxOptions = useMemo<ComboboxOption[]>(() => {
    const out: ComboboxOption[] = [{ value: '', label: systemDefaultLabel }]
    const seen = new Set<string>([''])

    for (const opt of options) {
      const normalized = normalizeLocalFontFamily(opt.value)
      if (!normalized || seen.has(normalized)) continue
      seen.add(normalized)
      out.push({
        value: normalized,
        label: opt.label,
        description: opt.description,
      })
    }

    const currentNormalized = normalizeLocalFontFamily(value)
    if (currentNormalized && !seen.has(currentNormalized)) {
      seen.add(currentNormalized)
      out.push({ value: currentNormalized, label: currentNormalized })
    }

    for (const family of localFamilies) {
      if (seen.has(family)) continue
      seen.add(family)
      out.push({ value: family, label: family })
    }

    return out
  }, [localFamilies, options, systemDefaultLabel, value])

  const handleLoadLocalFonts = async () => {
    if (loading || availability !== 'available') return
    setLoading(true)
    const result = await readLocalFontFamilies(localFontTarget)
    if (!mountedRef.current) return
    setLoading(false)
    setLastResult(result.status)
    if (result.status === 'ok') {
      setLocalFamilies(result.families)
    }
  }

  const showLocalFontButton = availability === 'available' || !hideUnsupportedLocalFonts

  return (
    <div className={cn('grid min-w-0 gap-2', className)}>
      <Label htmlFor={fieldId} className="text-sm font-semibold text-[var(--app-fg)]">
        {resolvedLabel}
      </Label>

      <AppCombobox
        id={fieldId}
        value={value}
        onValueChange={(next) => onChange(normalizeLocalFontFamily(next))}
        options={comboboxOptions}
        allowCustomValue
        clearable={value.length > 0}
        disabled={disabled}
        placeholder={systemDefaultLabel}
        ariaLabel={resolvedLabel}
      />

      {showLocalFontButton && (
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            loading={loading}
            disabled={disabled || availability !== 'available'}
            onClick={handleLoadLocalFonts}
          >
            <Type className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{messages.personalization.loadLocalFonts}</span>
          </Button>
          {lastResult === 'ok' && (
            <span role="status" className="text-xs tabular-nums text-[var(--app-fg-muted)]">
              {localFamilies.length}
            </span>
          )}
        </div>
      )}
    </div>
  )
}
