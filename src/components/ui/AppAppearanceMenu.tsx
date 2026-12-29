import { useState, type ReactNode } from 'react'
import { Check, Monitor, Moon, Palette, Sun } from 'lucide-react'
import { cn } from '../../lib/cn.js'
import { useWorkbenchUi } from '../../provider/WorkbenchUiProvider.js'
import type { SurfaceMode, ThemePreference } from '../../theme/bootstrap.js'
import { Button } from './Button.js'
import { Popover, PopoverContent, PopoverTrigger, Switch, Tooltip } from './Controls.js'

export type ThemeMode = 'light' | 'dark'
export type AccentPreset = 'cobalt' | 'sakura' | 'astral' | 'emerald'

export const ACCENT_SWATCHES: readonly { id: AccentPreset; swatchToken: string }[] = [
  { id: 'cobalt', swatchToken: 'var(--app-swatch-cobalt)' },
  { id: 'sakura', swatchToken: 'var(--app-swatch-sakura)' },
  { id: 'astral', swatchToken: 'var(--app-swatch-astral)' },
  { id: 'emerald', swatchToken: 'var(--app-swatch-emerald)' },
]

export interface AppearancePageTabsToggle {
  enabled: boolean
  onChange: (enabled: boolean) => void
  label?: string
}

export interface AppearanceSurfaceToggle {
  value: SurfaceMode
  onChange: (value: SurfaceMode) => void
  label?: string
}

export interface AppAppearanceMenuProps<TTheme extends ThemePreference = ThemeMode> {
  theme: TTheme
  onThemeChange: (theme: TTheme) => void
  accent: AccentPreset
  onAccentChange: (accent: AccentPreset) => void
  /** Show a third `'system'` option in the theme selector. Auto-enabled when `theme === 'system'`. */
  allowSystemTheme?: boolean
  /** Optional built-in workspace page tabs toggle rendered cleanly inside the popover. */
  pageTabs?: AppearancePageTabsToggle
  /** Optional built-in calibrated neutral surface toggle rendered inside the popover. */
  surface?: AppearanceSurfaceToggle
  extraSections?: ReactNode
  title?: string
  modeLabel?: string
  lightLabel?: string
  darkLabel?: string
  systemLabel?: string
  accentLabel?: string
  presetLabels?: Partial<Record<AccentPreset, string>>
  triggerClassName?: string
  align?: 'start' | 'center' | 'end'
}

/**
 * Controlled appearance popover for light/dark/system theme switching, 4 GKit accent presets,
 * optional workspace page tabs & calibrated surface toggles, and custom preference sections.
 */
export function AppAppearanceMenu<TTheme extends ThemePreference = ThemeMode>({
  theme,
  onThemeChange,
  accent,
  onAccentChange,
  allowSystemTheme = false,
  pageTabs,
  surface,
  extraSections,
  title,
  modeLabel,
  lightLabel,
  darkLabel,
  systemLabel,
  accentLabel,
  presetLabels,
  triggerClassName,
  align = 'end',
}: AppAppearanceMenuProps<TTheme>) {
  const { messages } = useWorkbenchUi()
  const t = messages.appearance
  const [open, setOpen] = useState(false)

  const resolvedTitle = title ?? t.title
  const resolvedMode = modeLabel ?? t.mode
  const resolvedLight = lightLabel ?? t.light
  const resolvedDark = darkLabel ?? t.dark
  const resolvedSystem = systemLabel ?? t.system
  const resolvedAccent = accentLabel ?? t.accent
  const showSystem = allowSystemTheme || theme === 'system'

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <Tooltip content={resolvedTitle} side="bottom" disabled={open}>
        <PopoverTrigger asChild>
          <Button variant="ghost" size="icon" aria-label={resolvedTitle} className={triggerClassName}>
            <Palette className="h-4 w-4" aria-hidden="true" />
          </Button>
        </PopoverTrigger>
      </Tooltip>
      <PopoverContent align={align} className="space-y-4">
        <div className="text-sm font-semibold text-[var(--app-fg)]">{resolvedTitle}</div>

        <div className="space-y-2">
          <div className="text-xs font-medium text-[var(--app-fg-muted)]">{resolvedMode}</div>
          <div className={cn('grid gap-2', showSystem ? 'grid-cols-3' : 'grid-cols-2')}>
            <button
              type="button"
              onClick={() => onThemeChange('light' as TTheme)}
              aria-pressed={theme === 'light'}
              className={cn(
                'flex cursor-pointer items-center justify-center gap-1.5 rounded-lg border py-2 text-xs font-medium transition-colors',
                theme === 'light'
                  ? 'border-[var(--app-primary)] bg-[var(--app-primary-soft)] text-[var(--app-primary-text)]'
                  : 'border-[var(--app-border)] bg-[var(--app-surface)] text-[var(--app-fg-muted)] hover:text-[var(--app-fg)]',
              )}
            >
              <Sun className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{resolvedLight}</span>
            </button>
            <button
              type="button"
              onClick={() => onThemeChange('dark' as TTheme)}
              aria-pressed={theme === 'dark'}
              className={cn(
                'flex cursor-pointer items-center justify-center gap-1.5 rounded-lg border py-2 text-xs font-medium transition-colors',
                theme === 'dark'
                  ? 'border-[var(--app-primary)] bg-[var(--app-primary-soft)] text-[var(--app-primary-text)]'
                  : 'border-[var(--app-border)] bg-[var(--app-surface)] text-[var(--app-fg-muted)] hover:text-[var(--app-fg)]',
              )}
            >
              <Moon className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{resolvedDark}</span>
            </button>
            {showSystem && (
              <button
                type="button"
                onClick={() => onThemeChange('system' as TTheme)}
                aria-pressed={theme === 'system'}
                className={cn(
                  'flex cursor-pointer items-center justify-center gap-1.5 rounded-lg border py-2 text-xs font-medium transition-colors',
                  theme === 'system'
                    ? 'border-[var(--app-primary)] bg-[var(--app-primary-soft)] text-[var(--app-primary-text)]'
                    : 'border-[var(--app-border)] bg-[var(--app-surface)] text-[var(--app-fg-muted)] hover:text-[var(--app-fg)]',
                )}
              >
                <Monitor className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{resolvedSystem}</span>
              </button>
            )}
          </div>
        </div>

        <div className="space-y-2">
          <div className="text-xs font-medium text-[var(--app-fg-muted)]">{resolvedAccent}</div>
          <div className="grid grid-cols-2 gap-2">
            {ACCENT_SWATCHES.map((sw) => {
              const active = accent === sw.id
              const swatchLabel = presetLabels?.[sw.id] ?? t.presets[sw.id]
              return (
                <button
                  key={sw.id}
                  type="button"
                  onClick={() => onAccentChange(sw.id)}
                  aria-pressed={active}
                  className={cn(
                    'flex cursor-pointer items-center gap-2 rounded-lg border px-2.5 py-2 text-xs font-medium transition-colors',
                    active
                      ? 'border-[var(--app-primary)] bg-[var(--app-primary-soft)] text-[var(--app-primary-text)]'
                      : 'border-[var(--app-border)] bg-[var(--app-surface)] text-[var(--app-fg-muted)] hover:text-[var(--app-fg)]',
                  )}
                >
                  <span
                    className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full text-[var(--app-on-primary)]"
                    style={{ backgroundColor: sw.swatchToken }}
                    aria-hidden="true"
                  >
                    {active && <Check className="h-2.5 w-2.5" />}
                  </span>
                  <span className="truncate">{swatchLabel}</span>
                </button>
              )
            })}
          </div>
        </div>

        {pageTabs && (
          <div className="flex items-center justify-between gap-3 border-t border-[var(--app-border)] pt-3">
            <span className="text-xs font-medium text-[var(--app-fg)]">{pageTabs.label ?? t.pageTabs}</span>
            <Switch
              checked={pageTabs.enabled}
              onCheckedChange={pageTabs.onChange}
              aria-label={pageTabs.label ?? t.pageTabs}
            />
          </div>
        )}

        {surface && (
          <div className="flex items-center justify-between gap-3 border-t border-[var(--app-border)] pt-3">
            <span className="text-xs font-medium text-[var(--app-fg)]">{surface.label ?? t.surfaceCalibrated}</span>
            <Switch
              checked={surface.value === 'calibrated'}
              onCheckedChange={(checked) => surface.onChange(checked ? 'calibrated' : 'default')}
              aria-label={surface.label ?? t.surfaceCalibrated}
            />
          </div>
        )}

        {extraSections}
      </PopoverContent>
    </Popover>
  )
}
