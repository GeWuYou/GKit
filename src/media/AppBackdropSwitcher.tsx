import type { CSSProperties } from 'react'
import { cn } from '../lib/cn.js'
import { useWorkbenchUi } from '../provider/WorkbenchUiProvider.js'

export type BuiltinMediaBackdropId = 'dark' | 'mid' | 'light' | 'white' | 'clay' | 'checker'
export type MediaBackdropId = BuiltinMediaBackdropId | (string & {})

export interface MediaBackdropPreset {
  id: MediaBackdropId
  /** Optional display label; falls back to built-in `messages.media.backdrop*` labels or `id`. */
  label?: string
  /** Optional CSS class applied to the stage/swatch (e.g. `gkit-media-backdrop-dark`). */
  className?: string
  /** Optional inline CSS style applied to the stage/swatch. */
  style?: CSSProperties
}

export const DEFAULT_MEDIA_BACKDROPS: readonly MediaBackdropPreset[] = [
  { id: 'dark', className: 'gkit-media-backdrop-dark' },
  { id: 'mid', className: 'gkit-media-backdrop-mid' },
  { id: 'light', className: 'gkit-media-backdrop-light' },
  { id: 'checker', className: 'gkit-media-backdrop-checker' },
]

export const EXTENDED_MEDIA_BACKDROPS: readonly MediaBackdropPreset[] = [
  { id: 'dark', className: 'gkit-media-backdrop-dark' },
  { id: 'mid', className: 'gkit-media-backdrop-mid' },
  { id: 'light', className: 'gkit-media-backdrop-light' },
  { id: 'white', className: 'gkit-media-backdrop-white' },
  { id: 'clay', className: 'gkit-media-backdrop-clay' },
  { id: 'checker', className: 'gkit-media-backdrop-checker' },
]

const CHECKER_STYLE: CSSProperties = {
  backgroundColor: 'var(--gkit-media-backdrop-checker-a)',
  backgroundImage:
    'linear-gradient(45deg, var(--gkit-media-backdrop-checker-b) 25%, transparent 25%), ' +
    'linear-gradient(-45deg, var(--gkit-media-backdrop-checker-b) 25%, transparent 25%), ' +
    'linear-gradient(45deg, transparent 75%, var(--gkit-media-backdrop-checker-b) 75%), ' +
    'linear-gradient(-45deg, transparent 75%, var(--gkit-media-backdrop-checker-b) 75%)',
  backgroundSize: '16px 16px',
  backgroundPosition: '0 0, 0 8px, 8px -8px, -8px 0px',
}

/**
 * Resolves the calibrated CSS style for a built-in D65 neutral backdrop or custom consumer preset.
 */
export function getMediaBackdropStyle(
  backdrop: MediaBackdropId,
  presets?: readonly MediaBackdropPreset[],
): CSSProperties {
  const custom = presets?.find((item) => item.id === backdrop)
  if (custom?.style) {
    return custom.style
  }
  if (backdrop === 'dark') {
    return { backgroundColor: 'var(--gkit-media-backdrop-dark)' }
  }
  if (backdrop === 'mid') {
    return { backgroundColor: 'var(--gkit-media-backdrop-mid)' }
  }
  if (backdrop === 'light') {
    return { backgroundColor: 'var(--gkit-media-backdrop-light)' }
  }
  if (backdrop === 'white') {
    return { backgroundColor: 'var(--gkit-media-backdrop-white)' }
  }
  if (backdrop === 'clay') {
    return { backgroundColor: 'var(--gkit-media-backdrop-clay)' }
  }
  if (backdrop === 'checker') {
    return CHECKER_STYLE
  }
  return custom?.className ? {} : CHECKER_STYLE
}

/**
 * Resolves the CSS class name associated with a built-in or custom media backdrop preset.
 */
export function getMediaBackdropClassName(backdrop: MediaBackdropId, presets?: readonly MediaBackdropPreset[]): string {
  const custom = presets?.find((item) => item.id === backdrop)
  if (custom?.className) return custom.className
  if (backdrop === 'dark') return 'gkit-media-backdrop-dark'
  if (backdrop === 'mid') return 'gkit-media-backdrop-mid'
  if (backdrop === 'light') return 'gkit-media-backdrop-light'
  if (backdrop === 'white') return 'gkit-media-backdrop-white'
  if (backdrop === 'clay') return 'gkit-media-backdrop-clay'
  if (backdrop === 'checker') return 'gkit-media-backdrop-checker'
  return ''
}

export interface AppBackdropSwitcherProps {
  value: MediaBackdropId
  onChange: (next: MediaBackdropId) => void
  /** Optional custom presets; defaults to D65 achromatic neutral `DEFAULT_MEDIA_BACKDROPS`. */
  presets?: readonly MediaBackdropPreset[]
  ariaLabel?: string
  size?: 'xs' | 'sm'
  className?: string
}

/**
 * Calibrated D65 achromatic neutral backdrop switcher (`dark`, `mid`, `light`, `checker`)
 * with optional consumer-defined presets.
 */
export function AppBackdropSwitcher({
  value,
  onChange,
  presets = DEFAULT_MEDIA_BACKDROPS,
  ariaLabel,
  size = 'xs',
  className,
}: AppBackdropSwitcherProps) {
  const { messages } = useWorkbenchUi()

  const resolveLabel = (preset: MediaBackdropPreset): string => {
    if (preset.label) return preset.label
    if (preset.id === 'dark') return messages.media.backdropDark
    if (preset.id === 'mid') return messages.media.backdropMid
    if (preset.id === 'light') return messages.media.backdropLight
    if (preset.id === 'white') return messages.media.backdropWhite
    if (preset.id === 'clay') return messages.media.backdropClay
    if (preset.id === 'checker') return messages.media.backdropChecker
    return preset.id
  }

  return (
    <div
      role="group"
      aria-label={ariaLabel}
      className={cn(
        'inline-flex items-center gap-0.5 rounded-lg border border-[var(--app-border)] bg-[var(--app-surface-muted)] p-0.5',
        className,
      )}
    >
      {presets.map((preset) => {
        const active = value === preset.id
        const label = resolveLabel(preset)
        return (
          <button
            key={preset.id}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(preset.id)}
            className={cn(
              'inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-md font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--app-ring)]',
              size === 'xs' ? 'px-2 py-1 text-xs' : 'px-2.5 py-1.5 text-xs',
              active
                ? 'bg-[var(--app-surface)] text-[var(--app-fg)] shadow-[var(--app-shadow-header)]'
                : 'text-[var(--app-fg-muted)] hover:text-[var(--app-fg)]',
            )}
          >
            <span
              aria-hidden="true"
              className={cn(
                'h-3 w-3 shrink-0 rounded-xs border border-[var(--app-border-strong)]',
                getMediaBackdropClassName(preset.id, presets),
              )}
              style={getMediaBackdropStyle(preset.id, presets)}
            />
            <span>{label}</span>
          </button>
        )
      })}
    </div>
  )
}
