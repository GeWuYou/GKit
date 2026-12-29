import type { ReactNode } from 'react'
import { cn } from '../../lib/cn.js'
import type { SurfaceMode, ThemePreference } from '../../theme/bootstrap.js'
import {
  AppAppearanceMenu,
  type AccentPreset,
  type AppearancePageTabsToggle,
  type AppearanceSurfaceToggle,
} from '../ui/AppAppearanceMenu.js'
import { AppLocaleMenu, type LocaleOption } from '../ui/AppLocaleMenu.js'

export interface AppCompactAppearanceControlsProps<
  TTheme extends ThemePreference = ThemePreference,
  TLocale extends string = string,
> {
  theme: TTheme
  onThemeChange: (theme: TTheme) => void
  accent: AccentPreset
  onAccentChange: (accent: AccentPreset) => void
  allowSystemTheme?: boolean
  pageTabs?: AppearancePageTabsToggle
  surface?: AppearanceSurfaceToggle
  extraAppearanceSections?: ReactNode
  locale?: TLocale
  localeOptions?: readonly LocaleOption<TLocale>[]
  onLocaleChange?: (locale: TLocale) => void
  localeLabel?: string
  appearanceTitle?: string
  className?: string
  align?: 'start' | 'center' | 'end'
}

/**
 * Compact header/toolbar cluster combining `<AppAppearanceMenu />` and optional `<AppLocaleMenu />`.
 */
export function AppCompactAppearanceControls<
  TTheme extends ThemePreference = ThemePreference,
  TLocale extends string = string,
>({
  theme,
  onThemeChange,
  accent,
  onAccentChange,
  allowSystemTheme = true,
  pageTabs,
  surface,
  extraAppearanceSections,
  locale,
  localeOptions,
  onLocaleChange,
  localeLabel,
  appearanceTitle,
  className,
  align = 'end',
}: AppCompactAppearanceControlsProps<TTheme, TLocale>) {
  return (
    <div className={cn('inline-flex items-center gap-1', className)}>
      {locale !== undefined && onLocaleChange && (
        <AppLocaleMenu
          locale={locale}
          options={localeOptions}
          onLocaleChange={onLocaleChange}
          label={localeLabel}
          align={align}
        />
      )}
      <AppAppearanceMenu
        theme={theme}
        onThemeChange={onThemeChange}
        accent={accent}
        onAccentChange={onAccentChange}
        allowSystemTheme={allowSystemTheme}
        pageTabs={pageTabs}
        surface={surface}
        extraSections={extraAppearanceSections}
        title={appearanceTitle}
        align={align}
      />
    </div>
  )
}

export type { SurfaceMode, ThemePreference }
