import { useState, type ReactNode } from 'react'
import { Check, Moon, Palette, Sun } from 'lucide-react'
import { cn } from '../../lib/cn.js'
import { useWorkbenchUi } from '../../provider/WorkbenchUiProvider.js'
import { Button } from './Button.js'
import { Popover, PopoverContent, PopoverTrigger, Tooltip } from './Controls.js'

export type ThemeMode = 'light' | 'dark'
export type AccentPreset = 'cobalt' | 'sakura' | 'astral' | 'emerald'

export const ACCENT_SWATCHES: readonly { id: AccentPreset; swatchToken: string }[] = [
  { id: 'cobalt', swatchToken: 'var(--app-swatch-cobalt)' },
  { id: 'sakura', swatchToken: 'var(--app-swatch-sakura)' },
  { id: 'astral', swatchToken: 'var(--app-swatch-astral)' },
  { id: 'emerald', swatchToken: 'var(--app-swatch-emerald)' },
]

export interface AppAppearanceMenuProps {
  theme: ThemeMode
  onThemeChange: (theme: ThemeMode) => void
  accent: AccentPreset
  onAccentChange: (accent: AccentPreset) => void
  extraSections?: ReactNode
  title?: string
  modeLabel?: string
  lightLabel?: string
  darkLabel?: string
  accentLabel?: string
  presetLabels?: Partial<Record<AccentPreset, string>>
  triggerClassName?: string
  align?: 'start' | 'center' | 'end'
}

/**
 * Controlled appearance popover for light/dark theme switching, 4 GKit accent presets,
 * and optional app-owned preference sections (e.g. workspace page tabs toggle).
 */
export function AppAppearanceMenu({
  theme,
  onThemeChange,
  accent,
  onAccentChange,
  extraSections,
  title,
  modeLabel,
  lightLabel,
  darkLabel,
  accentLabel,
  presetLabels,
  triggerClassName,
  align = 'end',
}: AppAppearanceMenuProps) {
  const { messages } = useWorkbenchUi()
  const t = messages.appearance
  const [open, setOpen] = useState(false)

  const resolvedTitle = title ?? t.title
  const resolvedMode = modeLabel ?? t.mode
  const resolvedLight = lightLabel ?? t.light
  const resolvedDark = darkLabel ?? t.dark
  const resolvedAccent = accentLabel ?? t.accent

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
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => onThemeChange('light')}
              aria-pressed={theme === 'light'}
              className={cn(
                'flex cursor-pointer items-center justify-center gap-2 rounded-lg border py-2 text-xs font-medium transition-colors',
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
              onClick={() => onThemeChange('dark')}
              aria-pressed={theme === 'dark'}
              className={cn(
                'flex cursor-pointer items-center justify-center gap-2 rounded-lg border py-2 text-xs font-medium transition-colors',
                theme === 'dark'
                  ? 'border-[var(--app-primary)] bg-[var(--app-primary-soft)] text-[var(--app-primary-text)]'
                  : 'border-[var(--app-border)] bg-[var(--app-surface)] text-[var(--app-fg-muted)] hover:text-[var(--app-fg)]',
              )}
            >
              <Moon className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{resolvedDark}</span>
            </button>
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

        {extraSections}
      </PopoverContent>
    </Popover>
  )
}
