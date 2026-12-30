import { useMemo, useSyncExternalStore, type ReactNode } from 'react'
import { RotateCcw, Undo2 } from 'lucide-react'
import { useWorkbenchUi } from '../../provider/WorkbenchUiProvider.js'
import type { LocalFontTarget } from '../../platform/browser.js'
import { DEFAULT_DARK_ACCENT, DEFAULT_LIGHT_ACCENT } from '../../theme/derivePalette.js'
import type {
  PersonalizationController,
  PersonalizationPreset,
  PersonalizationSnapshot,
  PersonalizationState,
} from '../../theme/personalization.js'
import { AppErrorFeedback } from '../ui/AppErrorFeedback.js'
import { Badge } from '../ui/Badge.js'
import { Button } from '../ui/Button.js'
import { AppDrawer, type AppDrawerProps } from '../ui/Dialog.js'
import { PersonalizationColorControl, type PersonalizationColorSwatch } from './PersonalizationColorControl.js'
import { PersonalizationFontControl, type PersonalizationFontOption } from './PersonalizationFontControl.js'
import { ThemePresetCard } from './ThemePresetCard.js'

const FONT_TOKEN_KEY = '--app-font-sans'
const NOOP_SUBSCRIBE = () => () => {}
const NOOP_SNAPSHOT = (): null => null

export interface AppPersonalizationDrawerProps<TId extends string = string> {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Available theme presets displayed as selectable swatch cards. */
  presets: readonly PersonalizationPreset<TId>[]
  /** Optional `PersonalizationController` subscribed reactively via `useSyncExternalStore`. */
  controller?: PersonalizationController<TId>
  /** Controlled state used when `controller` is omitted. */
  state?: PersonalizationState<TId>
  /** Active color scheme for swatch previews and custom accent editing. Defaults to `'light'`. */
  mode?: 'light' | 'dark'
  /** Optional accent swatches; defaults to the accents defined on `presets`. */
  colorSwatches?: readonly PersonalizationColorSwatch[]
  /** Controlled font family value (`''` for system default). Falls back to `customTokens['--app-font-sans']`. */
  fontFamily?: string
  onFontFamilyChange?: (fontFamily: string) => void
  fontOptions?: readonly PersonalizationFontOption[]
  showFontControl?: boolean
  localFontTarget?: LocalFontTarget
  hideUnsupportedLocalFonts?: boolean
  onSelectPreset?: (presetId: TId) => void
  onCustomAccentChange?: (mode: 'light' | 'dark', hex: string | null) => void
  onUndo?: () => void
  onReset?: () => void
  canUndo?: boolean
  storageFailed?: boolean
  extraSections?: ReactNode
  title?: ReactNode
  description?: ReactNode
  side?: AppDrawerProps['side']
  size?: AppDrawerProps['size']
  className?: string
}

/**
 * Product-neutral personalization drawer built on `<AppDrawer>`, `<ThemePresetCard>`,
 * `<PersonalizationColorControl>`, and `<PersonalizationFontControl>`.
 * Works either directly with a `PersonalizationController` or with controlled props.
 */
export function AppPersonalizationDrawer<TId extends string = string>({
  open,
  onOpenChange,
  presets,
  controller,
  state: controlledState,
  mode = 'light',
  colorSwatches,
  fontFamily: controlledFontFamily,
  onFontFamilyChange,
  fontOptions,
  showFontControl = true,
  localFontTarget,
  hideUnsupportedLocalFonts = false,
  onSelectPreset,
  onCustomAccentChange,
  onUndo,
  onReset,
  canUndo: controlledCanUndo,
  storageFailed: controlledStorageFailed,
  extraSections,
  title,
  description,
  side = 'auto',
  size = 'md',
  className,
}: AppPersonalizationDrawerProps<TId>) {
  const { messages } = useWorkbenchUi()
  const t = messages.personalization

  const controllerSnapshot = useSyncExternalStore<PersonalizationSnapshot<TId> | null>(
    controller ? controller.subscribe : NOOP_SUBSCRIBE,
    controller ? controller.getSnapshot : NOOP_SNAPSHOT,
    controller ? controller.getSnapshot : NOOP_SNAPSHOT,
  )

  const fallbackPreset = presets[0]
  const activeState: PersonalizationState<TId> = controllerSnapshot?.effectiveState ??
    controlledState ?? {
      presetId: (fallbackPreset?.id ?? '') as TId,
      customLightAccent: null,
      customDarkAccent: null,
      surfaceDepth: fallbackPreset?.surfaceDepth ?? 'soft',
      customTokens: {},
    }

  const effectiveCanUndo = controlledCanUndo ?? controllerSnapshot?.canUndo ?? false
  const effectiveStorageFailed = controlledStorageFailed ?? controllerSnapshot?.storageFailed ?? false

  const activePreset = useMemo(
    () => presets.find((item) => item.id === activeState.presetId) ?? fallbackPreset,
    [activeState.presetId, fallbackPreset, presets],
  )

  const customAccentForMode = mode === 'dark' ? activeState.customDarkAccent : activeState.customLightAccent
  const activeAccent =
    customAccentForMode ??
    (mode === 'dark'
      ? (activePreset?.darkAccent ?? DEFAULT_DARK_ACCENT)
      : (activePreset?.lightAccent ?? DEFAULT_LIGHT_ACCENT))

  const resolvedSwatches = useMemo<readonly PersonalizationColorSwatch[]>(() => {
    if (colorSwatches) return colorSwatches
    return presets.map((preset) => ({
      id: preset.id,
      label: preset.label,
      hex: mode === 'dark' ? preset.darkAccent : preset.lightAccent,
    }))
  }, [colorSwatches, mode, presets])

  const effectiveFontFamily = controlledFontFamily ?? activeState.customTokens[FONT_TOKEN_KEY] ?? ''

  const handleSelectPreset = (presetId: TId) => {
    controller?.setPreset(presetId)
    onSelectPreset?.(presetId)
  }

  const handleAccentChange = (hex: string | null) => {
    controller?.setCustomAccent(mode, hex)
    onCustomAccentChange?.(mode, hex)
  }

  const handleFontChange = (nextFont: string) => {
    if (controller) {
      controller.update({ customTokens: { [FONT_TOKEN_KEY]: nextFont } })
    }
    onFontFamilyChange?.(nextFont)
  }

  const handleUndo = () => {
    controller?.undo()
    onUndo?.()
  }

  const handleReset = () => {
    controller?.reset()
    onReset?.()
  }

  const footer = (
    <div className="flex w-full flex-wrap items-center justify-between gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" variant="outline" size="sm" onClick={handleReset}>
          <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
          <span>{t.resetDefaults}</span>
        </Button>
        <Button type="button" variant="ghost" size="sm" disabled={!effectiveCanUndo} onClick={handleUndo}>
          <Undo2 className="h-3.5 w-3.5" aria-hidden="true" />
          <span>{t.undo}</span>
        </Button>
      </div>
      <Button type="button" variant="secondary" size="sm" onClick={() => onOpenChange(false)}>
        {messages.common.done}
      </Button>
    </div>
  )

  return (
    <AppDrawer
      open={open}
      onOpenChange={onOpenChange}
      side={side}
      size={size}
      title={title ?? t.title}
      description={description ?? t.description}
      footer={footer}
      className={className}
    >
      <div className="grid min-w-0 gap-6">
        {effectiveStorageFailed && <AppErrorFeedback tone="warning" message={t.storageFailed} />}

        <section aria-label={t.presets} className="grid min-w-0 gap-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="m-0 text-sm font-semibold text-[var(--app-fg)]">{t.presets}</h3>
            {activePreset && <Badge variant="primary">{activePreset.label}</Badge>}
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {presets.map((preset) => (
              <ThemePresetCard
                key={preset.id}
                preset={preset}
                mode={mode}
                selected={activeState.presetId === preset.id}
                onSelect={handleSelectPreset}
              />
            ))}
          </div>
        </section>

        <div className="border-t border-[var(--app-border)] pt-5">
          <PersonalizationColorControl
            value={activeAccent}
            isCustom={customAccentForMode !== null}
            swatches={resolvedSwatches}
            onChange={handleAccentChange}
          />
        </div>

        {showFontControl && (
          <div className="border-t border-[var(--app-border)] pt-5">
            <PersonalizationFontControl
              value={effectiveFontFamily}
              options={fontOptions}
              localFontTarget={localFontTarget}
              hideUnsupportedLocalFonts={hideUnsupportedLocalFonts}
              onChange={handleFontChange}
            />
          </div>
        )}

        {extraSections}
      </div>
    </AppDrawer>
  )
}
