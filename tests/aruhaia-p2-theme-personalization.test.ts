import { act, renderHook } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import {
  DEFAULT_DARK_SURFACE,
  DEFAULT_LIGHT_SURFACE,
  contrastRatio,
  createPersonalizationController,
  deriveThemePalette,
  normalizeHexColor,
  paletteToCssVars,
  usePersonalizationController,
  type PersonalizationPreset,
  type PersonalizationStorage,
} from '../src/theme/index.js'

const PRESETS: readonly PersonalizationPreset<'cobalt' | 'sakura'>[] = [
  { id: 'cobalt', label: 'Cobalt', lightAccent: '#2563eb', darkAccent: '#60a5fa' },
  { id: 'sakura', label: 'Sakura', lightAccent: '#db2777', darkAccent: '#f472b6' },
]

function createMemoryStorage(): { storage: PersonalizationStorage; map: Map<string, string> } {
  const map = new Map<string, string>()
  return {
    map,
    storage: {
      getItem: (k) => map.get(k) ?? null,
      setItem: (k, v) => {
        map.set(k, v)
      },
      removeItem: (k) => {
        map.delete(k)
      },
    },
  }
}

describe('deriveThemePalette', () => {
  it('normalizes 3-digit and 6-digit hex colors and rejects invalid values', () => {
    expect(normalizeHexColor('#ABC')).toBe('#aabbcc')
    expect(normalizeHexColor(' #2563EB ')).toBe('#2563eb')
    expect(normalizeHexColor('rgb(0,0,0)')).toBeNull()
    expect(normalizeHexColor('#12345')).toBeNull()
  })

  it('guarantees WCAG AA primaryText and onPrimary contrast across extreme accents', () => {
    const brightLight = deriveThemePalette('#fef08a', 'light')
    expect(contrastRatio(brightLight.primaryText, DEFAULT_LIGHT_SURFACE)).toBeGreaterThanOrEqual(4.5)
    expect(contrastRatio(brightLight.onPrimary, brightLight.primary)).toBeGreaterThanOrEqual(4.5)

    const deepDark = deriveThemePalette('#111827', 'dark')
    expect(contrastRatio(deepDark.primaryText, DEFAULT_DARK_SURFACE)).toBeGreaterThanOrEqual(4.5)
    expect(contrastRatio(deepDark.onPrimary, deepDark.primary)).toBeGreaterThanOrEqual(4.5)

    const vars = paletteToCssVars(brightLight)
    expect(vars['--app-primary']).toBe('#fef08a')
    expect(vars['--app-primary-text']).toBe(brightLight.primaryText)
  })
})

describe('createPersonalizationController', () => {
  it('supports isolated preview, commit/cancel, undo, reset, and versioned JSON persistence', () => {
    const { storage, map } = createMemoryStorage()
    const controller = createPersonalizationController({
      presets: PRESETS,
      defaultPresetId: 'cobalt',
      storageKey: 'test.personalization',
      storage,
    })

    expect(controller.getSnapshot().state.presetId).toBe('cobalt')
    expect(controller.getSnapshot().canUndo).toBe(false)

    // Preview does not mutate committed state or storage
    controller.startPreview({ presetId: 'sakura', customLightAccent: '#059669' })
    expect(controller.getSnapshot().previewing).toBe(true)
    expect(controller.getSnapshot().state.presetId).toBe('cobalt')
    expect(controller.getSnapshot().effectiveState.presetId).toBe('sakura')
    expect(controller.resolvePalette('light').primary).toBe('#059669')
    expect(map.size).toBe(0)

    // Cancel restores committed effective state
    controller.cancelPreview()
    expect(controller.getSnapshot().previewing).toBe(false)
    expect(controller.getSnapshot().effectiveState.presetId).toBe('cobalt')

    // Start preview again and commit
    controller.startPreview({ presetId: 'sakura' })
    controller.commitPreview()
    expect(controller.getSnapshot().previewing).toBe(false)
    expect(controller.getSnapshot().state.presetId).toBe('sakura')
    expect(controller.getSnapshot().canUndo).toBe(true)
    expect(JSON.parse(map.get('test.personalization')!)).toMatchObject({
      version: 1,
      state: { presetId: 'sakura' },
    })

    // Custom accent validation
    expect(controller.setCustomAccent('dark', 'not-a-color')).toBe(false)
    expect(controller.setCustomAccent('dark', '#38bdf8')).toBe(true)
    expect(controller.resolvePalette('dark').primary).toBe('#38bdf8')

    // Undo restores previous state
    expect(controller.undo()).toBe(true)
    expect(controller.getSnapshot().state.customDarkAccent).toBeNull()
    expect(controller.undo()).toBe(true)
    expect(controller.getSnapshot().state.presetId).toBe('cobalt')
    expect(controller.undo()).toBe(false)

    // Reset works cleanly
    controller.setPreset('sakura')
    controller.reset()
    expect(controller.getSnapshot().state.presetId).toBe('cobalt')
  })

  it('degrades gracefully with storageFailed when storage throws and updates React subscribers', () => {
    const throwingStorage: PersonalizationStorage = {
      getItem: () => {
        throw new Error('blocked')
      },
      setItem: () => {
        throw new Error('quota exceeded')
      },
    }

    const controller = createPersonalizationController({
      presets: PRESETS,
      storage: throwingStorage,
    })

    const { result } = renderHook(() => usePersonalizationController(controller))
    expect(result.current.storageFailed).toBe(true)

    act(() => {
      controller.setPreset('sakura')
    })
    expect(result.current.state.presetId).toBe('sakura')
    expect(result.current.storageFailed).toBe(true)
  })
})
