import { act, fireEvent, render, screen } from '@testing-library/react'
import { useRef, useState } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  AppShortcutDialog,
  ShortcutProvider,
  UnsavedChangesProvider,
  ariaShortcut,
  createRouteScrollStore,
  createShortcutRuntime,
  formatShortcut,
  installPressFeedback,
  matchesBinding,
  parseBinding,
  shortcutIdentity,
  useCommandBindings,
  useRegisterUnsavedChanges,
  useRouteScrollCoordinator,
  useShortcutBoundary,
  useSubmitShortcut,
  useUnsavedChanges,
  type ShortcutConflict,
} from '../src/platform/index.js'

function createPointerEvent(type: string, init: PointerEventInit = {}): PointerEvent {
  return new PointerEvent(type, {
    bubbles: true,
    cancelable: true,
    pointerId: 1,
    pointerType: 'mouse',
    button: 0,
    ...init,
  })
}

describe('installPressFeedback', () => {
  afterEach(() => {
    document.body.innerHTML = ''
    document.documentElement.removeAttribute('data-app-pointer-modality')
  })

  it('tracks multi-pointer pressing, skips disabled elements, and clears on exit/blur/visibility', () => {
    const dispose1 = installPressFeedback()
    const dispose2 = installPressFeedback()

    const btn = document.createElement('button')
    btn.textContent = 'Save'
    const disabledBtn = document.createElement('button')
    disabledBtn.disabled = true
    const ariaDisabled = document.createElement('div')
    ariaDisabled.setAttribute('role', 'button')
    ariaDisabled.setAttribute('aria-disabled', 'true')
    const outside = document.createElement('div')
    document.body.append(btn, disabledBtn, ariaDisabled, outside)

    btn.dispatchEvent(createPointerEvent('pointerdown', { pointerId: 1 }))
    expect(btn.getAttribute('data-app-pressing')).toBe('true')
    expect(document.documentElement.getAttribute('data-app-pointer-modality')).toBe('true')

    btn.dispatchEvent(createPointerEvent('pointerdown', { pointerId: 2, pointerType: 'touch' }))
    btn.dispatchEvent(createPointerEvent('pointerup', { pointerId: 1 }))
    expect(btn.getAttribute('data-app-pressing')).toBe('true')

    btn.dispatchEvent(createPointerEvent('pointerup', { pointerId: 2 }))
    expect(btn.hasAttribute('data-app-pressing')).toBe(false)

    disabledBtn.dispatchEvent(createPointerEvent('pointerdown', { pointerId: 3 }))
    ariaDisabled.dispatchEvent(createPointerEvent('pointerdown', { pointerId: 4 }))
    expect(disabledBtn.hasAttribute('data-app-pressing')).toBe(false)
    expect(ariaDisabled.hasAttribute('data-app-pressing')).toBe(false)

    btn.dispatchEvent(createPointerEvent('pointerdown', { pointerId: 5 }))
    btn.dispatchEvent(createPointerEvent('pointerout', { pointerId: 5, relatedTarget: outside }))
    expect(btn.hasAttribute('data-app-pressing')).toBe(false)

    btn.dispatchEvent(createPointerEvent('pointerdown', { pointerId: 6 }))
    window.dispatchEvent(new Event('blur'))
    expect(btn.hasAttribute('data-app-pressing')).toBe(false)

    btn.dispatchEvent(createPointerEvent('pointerdown', { pointerId: 7 }))
    Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true })
    document.dispatchEvent(new Event('visibilitychange'))
    expect(btn.hasAttribute('data-app-pressing')).toBe(false)
    Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true })

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }))
    expect(document.documentElement.hasAttribute('data-app-pointer-modality')).toBe(false)

    dispose1()
    dispose1()
    btn.dispatchEvent(createPointerEvent('pointerdown', { pointerId: 8 }))
    expect(btn.getAttribute('data-app-pressing')).toBe('true')

    dispose2()
    expect(btn.hasAttribute('data-app-pressing')).toBe(false)
    expect(document.documentElement.hasAttribute('data-app-pointer-modality')).toBe(false)
  })
})

describe('shortcuts key parser and formatting', () => {
  it('parses single chords, 2-key sequences, formats labels, ARIA strings, and canonical identities', () => {
    const macMod = parseBinding('Mod+K', 'mac')
    const winMod = parseBinding('Mod+K', 'windows')
    expect(macMod.isSequence).toBe(false)
    expect(macMod.chords[0]).toMatchObject({ key: 'k', meta: true, ctrl: false })
    expect(winMod.chords[0]).toMatchObject({ key: 'k', ctrl: true, meta: false })

    const seq = parseBinding('g d', 'linux')
    expect(seq.isSequence).toBe(true)
    expect(seq.chords.map((c) => c.key)).toEqual(['g', 'd'])

    expect(matchesBinding(new KeyboardEvent('keydown', { key: 'k', metaKey: true }), macMod, 'mac')).toBe(true)
    expect(matchesBinding(new KeyboardEvent('keydown', { key: '?', shiftKey: true }), parseBinding('?', 'linux'))).toBe(
      true,
    )
    expect(matchesBinding(new KeyboardEvent('keydown', { key: '?' }), parseBinding('?', 'linux'))).toBe(true)
    expect(
      matchesBinding(
        new KeyboardEvent('keydown', { key: '¡', code: 'Digit1', altKey: true }),
        parseBinding('Alt+1', 'mac'),
      ),
    ).toBe(true)

    expect(formatShortcut('Mod+Shift+P', 'mac')).toBe('⇧⌘P')
    expect(formatShortcut('Mod+Shift+P', 'windows')).toBe('Ctrl+Shift+P')
    expect(formatShortcut('g d', 'linux')).toBe('G D')

    expect(ariaShortcut('Mod+K', 'mac')).toBe('Meta+K')
    expect(ariaShortcut('Mod+K', 'windows')).toBe('Control+K')
    expect(ariaShortcut('Ctrl+Shift+P', 'linux')).toBe('Control+Shift+P')
    expect(ariaShortcut('Space', 'linux')).toBe('Space')

    expect(shortcutIdentity('Mod+k', 'windows')).toBe(shortcutIdentity('Ctrl+K', 'windows'))
    expect(shortcutIdentity('Mod+k', 'mac')).toBe(shortcutIdentity('Meta+K', 'mac'))
  })
})

describe('createShortcutRuntime', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
    document.body.innerHTML = ''
  })

  it('enforces scope precedence, DOM depth, and blocking overlay isolation', () => {
    const runtime = createShortcutRuntime({ platform: 'linux', warnOnConflict: false })
    const log: string[] = []
    const outer = document.createElement('div')
    const inner = document.createElement('div')
    outer.appendChild(inner)
    document.body.appendChild(outer)

    runtime.register(
      { id: 'g', kind: 'global' },
      [{ id: 'a', label: 'A', execute: () => void log.push('global') }],
      [{ command: 'a', keys: ['Mod+K'] }],
    )
    runtime.register(
      { id: 'p', kind: 'page' },
      [{ id: 'b', label: 'B', execute: () => void log.push('page') }],
      [{ command: 'b', keys: ['Mod+K'] }],
    )
    runtime.register(
      { id: 'l1', kind: 'local', root: () => outer },
      [{ id: 'c', label: 'C', execute: () => void log.push('local-outer') }],
      [{ command: 'c', keys: ['Mod+K'] }],
    )
    runtime.register(
      { id: 'l2', kind: 'local', root: () => inner },
      [{ id: 'd', label: 'D', execute: () => void log.push('local-inner') }],
      [{ command: 'd', keys: ['Mod+K'] }],
    )

    runtime.dispatch(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true }))
    expect(log).toEqual(['local-inner'])

    const unregisterOverlay = runtime.register({ id: 'modal', kind: 'overlay', blocking: true }, [], [])
    expect(runtime.dispatch(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true }))).toBe(false)
    expect(log).toEqual(['local-inner'])

    unregisterOverlay()
    runtime.dispatch(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true }))
    expect(log).toEqual(['local-inner', 'local-inner'])
  })

  it('handles 2-key sequences with timeout and Escape/modifier/blur cancellation', () => {
    const runtime = createShortcutRuntime({ platform: 'linux', sequenceTimeoutMs: 900, warnOnConflict: false })
    const uninstall = runtime.install(document)
    const visited: string[] = []

    runtime.register(
      { id: 'nav', kind: 'global' },
      [
        { id: 'go-dash', label: 'Dashboard', execute: () => void visited.push('dash') },
        { id: 'go-queue', label: 'Queue', execute: () => void visited.push('queue') },
      ],
      [
        { command: 'go-dash', keys: ['g d'] },
        { command: 'go-queue', keys: ['g q'] },
      ],
    )

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'g', bubbles: true }))
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'd', bubbles: true }))
    expect(visited).toEqual(['dash'])

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'g', bubbles: true }))
    vi.advanceTimersByTime(950)
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'q', bubbles: true }))
    expect(visited).toEqual(['dash'])

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'g', bubbles: true }))
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'q', bubbles: true }))
    expect(visited).toEqual(['dash'])

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'g', bubbles: true }))
    window.dispatchEvent(new Event('blur'))
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'q', bubbles: true }))
    expect(visited).toEqual(['dash'])

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'g', bubbles: true }))
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Control', bubbles: true }))
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'q', bubbles: true }))
    expect(visited).toEqual(['dash'])

    uninstall()
  })

  it('filters IME/Dead/AltGraph/229, excludes editable inputs, locks async commands, and reports conflicts', async () => {
    const conflicts: ShortcutConflict[] = []
    const runtime = createShortcutRuntime({ platform: 'linux', onConflict: (c) => conflicts.push(c) })
    let runs = 0
    const deferred: { resolve?: () => void } = {}

    runtime.register(
      { id: 's1', kind: 'global' },
      [
        {
          id: 'save',
          label: 'Save',
          execute: () => {
            runs += 1
            return new Promise<void>((resolve) => {
              deferred.resolve = resolve
            })
          },
        },
        { id: 'dup', label: 'Dup', execute: () => {} },
      ],
      [
        { command: 'save', keys: ['Mod+S'] },
        { command: 'dup', keys: ['Ctrl+S'] },
      ],
    )

    expect(conflicts).toHaveLength(1)
    expect(conflicts[0]?.commandIds).toEqual(['save', 'dup'])

    runtime.setOverrides({ dup: ['Mod+Shift+S'] })
    expect(runtime.getConflicts()).toHaveLength(0)
    expect(runtime.getAriaKeyShortcuts('dup')).toBe('Control+Shift+S')

    expect(runtime.dispatch(new KeyboardEvent('keydown', { key: 's', ctrlKey: true, isComposing: true }))).toBe(false)
    expect(runtime.dispatch(new KeyboardEvent('keydown', { key: 'Dead' }))).toBe(false)
    expect(runtime.dispatch(new KeyboardEvent('keydown', { key: 'AltGraph' }))).toBe(false)
    const ime229 = new KeyboardEvent('keydown', { key: 's', ctrlKey: true })
    Object.defineProperty(ime229, 'keyCode', { value: 229 })
    expect(runtime.dispatch(ime229)).toBe(false)

    const input = document.createElement('input')
    document.body.appendChild(input)
    const inputEvt = new KeyboardEvent('keydown', { key: 's', ctrlKey: true, bubbles: true })
    Object.defineProperty(inputEvt, 'target', { value: input })
    expect(runtime.dispatch(inputEvt)).toBe(false)

    expect(runtime.dispatch(new KeyboardEvent('keydown', { key: 's', ctrlKey: true }))).toBe(true)
    expect(runtime.dispatch(new KeyboardEvent('keydown', { key: 's', ctrlKey: true }))).toBe(true)
    expect(runs).toBe(1)

    deferred.resolve?.()
    await Promise.resolve()
    await Promise.resolve()
    runtime.dispatch(new KeyboardEvent('keydown', { key: 's', ctrlKey: true }))
    expect(runs).toBe(2)
  })
})

describe('ShortcutProvider, hooks, and AppShortcutDialog', () => {
  it('supports standalone useShortcutBoundary, scoped useSubmitShortcut, and ? dialog', () => {
    function StandaloneBoundary() {
      useShortcutBoundary({ active: true })
      return <span>standalone-ok</span>
    }

    const { unmount } = render(<StandaloneBoundary />)
    expect(screen.getByText('standalone-ok')).toBeInTheDocument()
    unmount()

    const onSubmit = vi.fn()
    const onGlobalAction = vi.fn()

    function Harness() {
      const formRef = useRef<HTMLFormElement | null>(null)
      const [modalOpen, setModalOpen] = useState(false)
      useCommandBindings(
        { id: 'page', kind: 'page' },
        [{ id: 'refresh', label: 'Refresh Data', group: 'Actions', execute: onGlobalAction }],
        [{ command: 'refresh', keys: ['r'] }],
      )
      useSubmitShortcut({ ref: formRef, onSubmit })
      useShortcutBoundary({ active: modalOpen, blocking: true })

      return (
        <div>
          <form ref={formRef}>
            <input aria-label="inside-input" />
          </form>
          <input aria-label="outside-input" />
          <button type="button" onClick={() => setModalOpen((v) => !v)}>
            toggle-modal
          </button>
          <AppShortcutDialog />
        </div>
      )
    }

    render(
      <ShortcutProvider platform="linux">
        <Harness />
      </ShortcutProvider>,
    )

    fireEvent.keyDown(screen.getByLabelText('inside-input'), { key: 'Enter', ctrlKey: true })
    expect(onSubmit).toHaveBeenCalledTimes(1)

    fireEvent.keyDown(screen.getByLabelText('outside-input'), { key: 'Enter', ctrlKey: true })
    expect(onSubmit).toHaveBeenCalledTimes(1)

    fireEvent.keyDown(document, { key: 'r' })
    expect(onGlobalAction).toHaveBeenCalledTimes(1)

    fireEvent.click(screen.getByText('toggle-modal'))
    fireEvent.keyDown(document, { key: 'r' })
    expect(onGlobalAction).toHaveBeenCalledTimes(1)

    fireEvent.click(screen.getByText('toggle-modal'))
    fireEvent.keyDown(document, { key: '?', shiftKey: true })
    expect(screen.getByRole('heading', { name: 'Keyboard Shortcuts' })).toBeInTheDocument()
    expect(screen.getByText('Refresh Data')).toBeInTheDocument()
  })
})

describe('useRouteScrollCoordinator and UnsavedChangesProvider', () => {
  it('saves, resets on new forward route, restores on pop/revisit, and enforces LRU bound', () => {
    const store = createRouteScrollStore(2)

    function ScrollHarness({ routeKey, navType }: { routeKey: string; navType?: 'push' | 'replace' | 'pop' }) {
      const ref = useRef<HTMLDivElement | null>(null)
      useRouteScrollCoordinator({ routeKey, viewportRef: ref, storage: store, navigationType: navType })
      return <div ref={ref} data-testid="viewport" />
    }

    const { rerender } = render(<ScrollHarness routeKey="/a" />)
    const viewport = screen.getByTestId('viewport')
    viewport.scrollTop = 240
    viewport.scrollLeft = 12
    fireEvent.scroll(viewport)

    rerender(<ScrollHarness routeKey="/b" navType="push" />)
    expect(viewport.scrollTop).toBe(0)
    expect(viewport.scrollLeft).toBe(0)

    viewport.scrollTop = 120
    fireEvent.scroll(viewport)

    rerender(<ScrollHarness routeKey="/a" navType="pop" />)
    expect(viewport.scrollTop).toBe(240)
    expect(viewport.scrollLeft).toBe(12)

    rerender(<ScrollHarness routeKey="/c" navType="push" />)
    expect(viewport.scrollTop).toBe(0)
    viewport.scrollTop = 64
    fireEvent.scroll(viewport)
    expect(store.get('/b')).toBeUndefined()
    expect(store.get('/a')).toEqual({ top: 240, left: 12 })
    expect(store.get('/c')).toEqual({ top: 64, left: 0 })
  })

  it('tracks dirty entries, runs confirmNavigation, and toggles beforeunload guard', async () => {
    const providerConfirm = vi.fn().mockResolvedValue(false)
    let latestCtx: ReturnType<typeof useUnsavedChanges> | null = null

    function DirtyForm({ dirty }: { dirty: boolean }) {
      useRegisterUnsavedChanges('profile-form', dirty, 'Profile')
      latestCtx = useUnsavedChanges()
      return <span>{latestCtx.hasUnsavedChanges ? 'dirty' : 'clean'}</span>
    }

    const { rerender } = render(
      <UnsavedChangesProvider onConfirmNavigation={providerConfirm}>
        <DirtyForm dirty={false} />
      </UnsavedChangesProvider>,
    )

    expect(screen.getByText('clean')).toBeInTheDocument()
    await expect(latestCtx!.confirmNavigation()).resolves.toBe(true)
    expect(providerConfirm).not.toHaveBeenCalled()

    rerender(
      <UnsavedChangesProvider onConfirmNavigation={providerConfirm}>
        <DirtyForm dirty={true} />
      </UnsavedChangesProvider>,
    )

    expect(screen.getByText('dirty')).toBeInTheDocument()
    expect(latestCtx!.dirtyEntries).toEqual([{ id: 'profile-form', label: 'Profile' }])

    const beforeUnload = new Event('beforeunload', { cancelable: true })
    window.dispatchEvent(beforeUnload)
    expect(beforeUnload.defaultPrevented).toBe(true)

    await expect(latestCtx!.confirmNavigation()).resolves.toBe(false)
    expect(providerConfirm).toHaveBeenCalledWith([{ id: 'profile-form', label: 'Profile' }])

    const customGuard = vi.fn().mockResolvedValue(true)
    await expect(latestCtx!.confirmNavigation(customGuard)).resolves.toBe(true)
    expect(customGuard).toHaveBeenCalledTimes(1)

    await act(async () => {
      rerender(
        <UnsavedChangesProvider onConfirmNavigation={providerConfirm}>
          <DirtyForm dirty={false} />
        </UnsavedChangesProvider>,
      )
    })
    expect(latestCtx!.hasUnsavedChanges).toBe(false)
  })
})
