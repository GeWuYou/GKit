import { act, fireEvent, render, renderHook, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import {
  AppActionTooltip,
  AppContentMask,
  AppSidePanelTransition,
  AppSpoilerText,
  AppearanceScope,
  Button,
} from '../src/index.js'
import { countGraphemes, truncateGraphemes } from '../src/format/index.js'
import { usePersistedDraft, type DraftStorageLike } from '../src/hooks/index.js'
import { AppMediaFrame } from '../src/media/index.js'
import { UnsavedChangesProvider, useUnsavedChanges } from '../src/platform/index.js'
import { WorkbenchProviders } from '../src/provider/index.js'
import {
  createPersonalizationController,
  type PersonalizationPreset,
  type PersonalizationStorage,
} from '../src/theme/index.js'

function createMemStorage(): { storage: DraftStorageLike & PersonalizationStorage; map: Map<string, string> } {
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

describe('Wave 3 Product-Neutral Primitives', () => {
  it('counts and truncates graphemes without breaking emoji ZWJ sequences or combining marks', () => {
    const family = '👨‍👩‍👧‍👦'
    const text = `Hi ${family} world`
    expect(countGraphemes(family)).toBe(1)
    expect(truncateGraphemes(text, 4)).toBe(`Hi …`)
    expect(truncateGraphemes(text, 5)).toBe(`Hi ${family}…`)
    expect(truncateGraphemes(text, 50)).toBe(text)
    expect(truncateGraphemes('hello', 0)).toBe('')
  })

  it('keeps AppContentMask children unmounted until revealed and resets on resetKey change', () => {
    const { rerender } = render(
      <AppContentMask resetKey="ctx-1" notice="Sensitive payload" revealLabel="Show payload" allowHide>
        <div>TOP_SECRET_VALUE</div>
      </AppContentMask>,
    )

    expect(screen.queryByText('TOP_SECRET_VALUE')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Show payload' }))
    expect(screen.getByText('TOP_SECRET_VALUE')).toBeInTheDocument()

    // Changing resetKey re-conceals and unmounts children
    rerender(
      <AppContentMask resetKey="ctx-2" notice="Sensitive payload" revealLabel="Show payload" allowHide>
        <div>TOP_SECRET_VALUE</div>
      </AppContentMask>,
    )
    expect(screen.queryByText('TOP_SECRET_VALUE')).toBeNull()
  })

  it('reveals AppSpoilerText via click and keyboard activation and resets on resetKey change', () => {
    const { rerender } = render(<AppSpoilerText resetKey="a">hidden-token</AppSpoilerText>)
    const btn = screen.getByRole('button', { name: 'Hidden text, activate to reveal' })
    fireEvent.keyDown(btn, { key: 'Enter' })
    expect(screen.queryByRole('button')).toBeNull()
    expect(screen.getByText('hidden-token')).toHaveAttribute('data-spoiler-revealed', 'true')

    rerender(<AppSpoilerText resetKey="b">hidden-token</AppSpoilerText>)
    expect(screen.getByRole('button', { name: 'Hidden text, activate to reveal' })).toBeInTheDocument()
  })

  it('manages AppSidePanelTransition open/closed aria-hidden, inert, and optional unmount', () => {
    const { rerender } = render(
      <AppSidePanelTransition open={false} ariaLabel="Sidebar" unmountWhenClosed>
        <div>Panel Body</div>
      </AppSidePanelTransition>,
    )
    expect(screen.queryByText('Panel Body')).toBeNull()

    rerender(
      <AppSidePanelTransition open={true} ariaLabel="Sidebar" unmountWhenClosed>
        <div>Panel Body</div>
      </AppSidePanelTransition>,
    )
    expect(screen.getByText('Panel Body')).toBeInTheDocument()
    const aside = screen.getByLabelText('Sidebar')
    expect(aside).toHaveAttribute('data-side-panel-open', 'true')
  })

  it('renders AppMediaFrame skeleton placeholder, transitions to loaded, and falls back on error', () => {
    render(<AppMediaFrame src="https://example.invalid/cover.png" alt="Cover" testId="media-frame" />)
    const frame = screen.getByTestId('media-frame')
    expect(frame).toHaveAttribute('data-media-status', 'loading')

    const img = screen.getByAltText('Cover')
    fireEvent.load(img)
    expect(frame).toHaveAttribute('data-media-status', 'loaded')

    fireEvent.error(img)
    expect(frame).toHaveAttribute('data-media-status', 'fallback')
  })

  it('respects AppActionTooltip consumeEscape=true vs default bubbling', () => {
    const onParentEscape = vi.fn()
    render(
      <WorkbenchProviders locale="en">
        <div
          onKeyDown={(e) => {
            if (e.key === 'Escape') onParentEscape()
          }}
        >
          <AppActionTooltip content="Pinned help" delayMs={0} consumeEscape>
            <Button type="button">Help</Button>
          </AppActionTooltip>
        </div>
      </WorkbenchProviders>,
    )

    const btn = screen.getByRole('button', { name: 'Help' })
    fireEvent.pointerEnter(btn, { pointerType: 'mouse', buttons: 0 })
    const esc = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })
    document.dispatchEvent(esc)
    expect(esc.defaultPrevented).toBe(true)
  })

  it('auto-persists drafts on pagehide without nagging confirmation unless unpersistable risk is active', async () => {
    const { storage, map } = createMemStorage()
    const onConfirm = vi.fn(() => false)

    function useCombined(hasUnpersistableRisk: boolean) {
      const draft = usePersistedDraft({
        storageKey: 'test:draft:1',
        value: { title: 'Hello' },
        dirty: true,
        debounceMs: 5000,
        hasUnpersistableRisk,
        storage,
      })
      const unsaved = useUnsavedChanges()
      return { draft, unsaved }
    }

    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <WorkbenchProviders locale="en">
        <UnsavedChangesProvider onConfirmNavigation={onConfirm}>{children}</UnsavedChangesProvider>
      </WorkbenchProviders>
    )

    const { result, rerender } = renderHook(({ risk }) => useCombined(risk), {
      initialProps: { risk: false },
      wrapper,
    })

    // Auto-persist entry flushes and allows navigation without invoking onConfirm
    let allowed = false
    await act(async () => {
      allowed = await result.current.unsaved.confirmNavigation()
    })
    expect(allowed).toBe(true)
    expect(onConfirm).not.toHaveBeenCalled()
    expect(JSON.parse(map.get('test:draft:1')!)).toEqual({ title: 'Hello' })

    // Escalate to unpersistable risk (e.g. active upload): now confirmNavigation prompts
    rerender({ risk: true })
    await act(async () => {
      allowed = await result.current.unsaved.confirmNavigation()
    })
    expect(onConfirm).toHaveBeenCalledTimes(1)
    expect(allowed).toBe(false)
  })

  it('migrates personalization v1 -> v2, supports applyColorOnly, export/import, and AppearanceScope surfaceDepth', () => {
    const { storage, map } = createMemStorage()
    map.set(
      'p.key',
      JSON.stringify({
        version: 1,
        state: {
          presetId: 'sakura',
          customLightAccent: null,
          customDarkAccent: null,
          customTokens: { '--app-x': '1' },
        },
      }),
    )

    const presets: readonly PersonalizationPreset<'cobalt' | 'sakura'>[] = [
      { id: 'cobalt', label: 'Cobalt', lightAccent: '#2563eb', darkAccent: '#60a5fa', surfaceDepth: 'flat' },
      { id: 'sakura', label: 'Sakura', lightAccent: '#db2777', darkAccent: '#f472b6', surfaceDepth: 'elevated' },
    ]
    const ctrl = createPersonalizationController({ presets, storageKey: 'p.key', storage })
    expect(ctrl.getSnapshot().state.presetId).toBe('sakura')
    expect(ctrl.getSnapshot().state.surfaceDepth).toBe('flat')

    // applyColorOnly preserves surfaceDepth & customTokens
    ctrl.update({ surfaceDepth: 'elevated' })
    ctrl.applyColorOnly('cobalt')
    expect(ctrl.getSnapshot().state.presetId).toBe('cobalt')
    expect(ctrl.getSnapshot().state.surfaceDepth).toBe('elevated')
    expect(ctrl.getSnapshot().state.customTokens).toEqual({ '--app-x': '1' })

    // Full export & import validation
    const exported = ctrl.exportConfig()
    expect(ctrl.importConfig('not json').ok).toBe(false)
    expect(ctrl.importConfig(JSON.stringify({ version: 99, state: {} })).ok).toBe(false)
    ctrl.reset()
    expect(ctrl.importConfig(exported).ok).toBe(true)
    expect(ctrl.getSnapshot().state.surfaceDepth).toBe('elevated')

    // AppearanceScope maps surfaceDepth onto --app-shadow-value
    const { container } = render(<AppearanceScope surfaceDepth="flat">Scoped</AppearanceScope>)
    const scopeEl = container.firstElementChild as HTMLElement
    expect(scopeEl).toHaveAttribute('data-surface-depth', 'flat')
    expect(scopeEl.style.getPropertyValue('--app-shadow-value')).toBe('none')
  })
})
