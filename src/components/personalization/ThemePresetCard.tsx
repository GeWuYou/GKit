import { useMemo } from 'react'
import { Check } from 'lucide-react'
import { cn } from '../../lib/cn.js'
import {
  DEFAULT_DARK_ACCENT,
  DEFAULT_DARK_SURFACE,
  DEFAULT_LIGHT_ACCENT,
  DEFAULT_LIGHT_SURFACE,
  deriveThemePalette,
} from '../../theme/derivePalette.js'
import type { PersonalizationPreset } from '../../theme/personalization.js'
import { Badge } from '../ui/Badge.js'

export interface ThemePresetCardProps<TId extends string = string> {
  preset: PersonalizationPreset<TId>
  selected: boolean
  mode?: 'light' | 'dark'
  onSelect: (presetId: TId) => void
  description?: string
  badgeLabel?: string
  disabled?: boolean
  className?: string
}

/**
 * Selectable personalization preset swatch card with `aria-pressed` state and
 * derived WCAG-checked preview chips computed via `deriveThemePalette`.
 */
export function ThemePresetCard<TId extends string = string>({
  preset,
  selected,
  mode = 'light',
  onSelect,
  description,
  badgeLabel,
  disabled = false,
  className,
}: ThemePresetCardProps<TId>) {
  const accent = mode === 'dark' ? preset.darkAccent || DEFAULT_DARK_ACCENT : preset.lightAccent || DEFAULT_LIGHT_ACCENT
  const previewSurface = mode === 'dark' ? DEFAULT_DARK_SURFACE : DEFAULT_LIGHT_SURFACE

  const palette = useMemo(
    () => deriveThemePalette(accent, mode, { surfaceColor: previewSurface }),
    [accent, mode, previewSurface],
  )

  return (
    <button
      type="button"
      data-action-layout="tile"
      data-preset-id={preset.id}
      aria-pressed={selected}
      disabled={disabled}
      onClick={() => onSelect(preset.id)}
      className={cn(
        'group flex w-full min-w-0 flex-col gap-2.5 rounded-xl border p-3 text-left transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--app-ring)] disabled:pointer-events-none disabled:opacity-50',
        selected
          ? 'border-[var(--app-primary)] bg-[var(--app-primary-soft)] shadow-xs'
          : 'border-[var(--app-border)] bg-[var(--app-surface)] hover:border-[var(--app-border-strong)] hover:bg-[var(--app-surface-hover)]',
        className,
      )}
    >
      <span
        aria-hidden="true"
        className="grid w-full min-w-0 gap-2 rounded-lg border p-2.5"
        style={{
          backgroundColor: previewSurface,
          borderColor: palette.primaryBorder,
        }}
      >
        <span className="flex items-center justify-between gap-2">
          <span className="h-2.5 w-1/2 rounded-full" style={{ backgroundColor: palette.primary }} />
          <span
            className="inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full"
            style={{ backgroundColor: palette.primary, color: palette.onPrimary }}
          >
            {selected && <Check className="h-2.5 w-2.5" />}
          </span>
        </span>
        <span
          className="grid gap-1.5 rounded-md border p-2"
          style={{
            backgroundColor: palette.primarySoft,
            borderColor: palette.primaryBorder,
          }}
        >
          <span className="h-1.5 w-3/4 rounded-full" style={{ backgroundColor: palette.primaryText }} />
          <span className="h-1.5 w-1/2 rounded-full opacity-60" style={{ backgroundColor: palette.primaryText }} />
        </span>
      </span>

      <span className="flex w-full min-w-0 items-center justify-between gap-2">
        <span className="min-w-0 truncate text-sm font-semibold text-[var(--app-fg)]">{preset.label}</span>
        {badgeLabel && (
          <Badge variant={selected ? 'primary' : 'neutral'} className="shrink-0">
            {badgeLabel}
          </Badge>
        )}
      </span>

      {description && (
        <span className="line-clamp-2 text-xs leading-relaxed text-[var(--app-fg-muted)]">{description}</span>
      )}
    </button>
  )
}
